import type { Module } from '../core/app.js';
import type { Param } from '../core/db.js';
import { notFound } from '../core/http.js';
import { hiddenUser } from '../core/permissions.js';
import { zonedToUtc } from '../core/time.js';
import { defaultCurrency, defaultTimezone } from '../i18n/locale.js';
import { viText } from '../i18n/vi.js';
import { contactName, getContact } from '../services/contacts.js';
import { paidRevenueSql } from '../services/invoice-model.js';
import { maskRow, resolve, scopeClause } from '../services/record-access.js';
import { mayRead } from '../services/area-access.js';
import { sourceLabel } from '../services/source-label.js';

/**
 * Khách hàng (shell v2, research/revamp phase 3): the customer list by stage and the 360° panel.
 *
 *   GET /api/customers?stage=all|new|care|bought&q=&offset=   rows + the count of every stage
 *   GET /api/customers/:id                                    the panel: stage, money spent, owner, recent history, open things
 *
 * One stage per customer, the furthest wins:
 *   bought – a paid invoice or a won deal;
 *   care   – an open deal, or the team has written to them;
 *   new    – nobody has worked with them yet.
 * People with a limited view (record-access rules) see their own customers, with hidden fields blanked.
 */

export type Stage = 'new' | 'care' | 'bought';
export const STAGES: Stage[] = ['new', 'care', 'bought'];
const PAGE = 50;

/** The stage of every contact of a location, as SQL (needs the location id three times: `stageParams`). */
export const stageSql = (alias = 'c') => `CASE
  WHEN ${alias}.id IN (SELECT contact_id FROM invoices WHERE location_id = ? AND status = 'paid' AND contact_id IS NOT NULL
                       UNION SELECT contact_id FROM opportunities WHERE location_id = ? AND status = 'won') THEN 'bought'
  WHEN ${alias}.id IN (SELECT contact_id FROM opportunities WHERE location_id = ? AND status = 'open'
                       UNION SELECT contact_id FROM conversations WHERE location_id = ? AND last_out_at IS NOT NULL) THEN 'care'
  ELSE 'new' END`;
const stageParams = (loc: string) => [loc, loc, loc, loc];

export const customersModule: Module = {
  name: 'customers',
  register(app) {
    const { db, router } = app;

    // The classic contact list by stage: GET /api/contacts?stage=new|care|bought (shell v3).
    app.services.contactFilters = [
      ...(app.services.contactFilters ?? []),
      (f: { query?: URLSearchParams }) => {
        const s = f.query?.get('stage') as Stage;
        return STAGES.includes(s) ? { sql: `(${stageSql('contacts').replaceAll('?', 'contacts.location_id')}) = ?`, params: [s] } : undefined;
      },
    ];

    router.get('/api/customers', 'location', (ctx) => {
      const loc = ctx.locationId;
      const access = resolve(app, ctx);
      const scope = scopeClause(access, 'contacts', 'c');
      const where = ['c.location_id = ?'];
      const params: Param[] = [loc];
      if (scope) (where.push(scope.sql), params.push(...scope.params));
      const q = (ctx.query.get('q') ?? '').trim();
      if (q) {
        where.push(`(c.first_name || ' ' || c.last_name || ' ' || c.last_name || ' ' || c.first_name || ' ' || c.email || ' ' || c.phone || ' ' || c.company) LIKE ?`);
        params.push(`%${q}%`);
      }
      const all = [...stageParams(loc), ...params];

      const counts = { all: 0, new: 0, care: 0, bought: 0 } as Record<'all' | Stage, number>;
      for (const r of db.all<{ stage: Stage; n: number }>(`SELECT stage, COUNT(*) AS n FROM (SELECT ${stageSql()} AS stage FROM contacts c WHERE ${where.join(' AND ')}) GROUP BY stage`, ...all)) {
        counts[r.stage] = r.n;
        counts.all += r.n;
      }
      const stage = STAGES.includes(ctx.query.get('stage') as Stage) ? (ctx.query.get('stage') as Stage) : null;
      const offset = Math.max(0, Math.floor(Number(ctx.query.get('offset')) || 0));
      const rows = db.all<any>(
        // The ids of the page first (index ix_contacts_loc_recent, stops after the page), then the rows.
        `SELECT c.*, p.stage, u.name AS owner FROM (
           SELECT c.id, ${stageSql()} AS stage, COALESCE(c.last_activity_at, c.created_at) AS at FROM contacts c
           WHERE ${where.join(' AND ')}${stage ? ` AND ${stageSql()} = ?` : ''}
           ORDER BY COALESCE(c.last_activity_at, c.created_at) DESC LIMIT ? OFFSET ?
         ) p JOIN contacts c ON c.id = p.id LEFT JOIN users u ON u.id = c.assigned_to ORDER BY p.at DESC`,
        ...all,
        ...(stage ? stageParams(loc) : []),
        ...(stage ? [stage] : []),
        PAGE,
        offset,
      );
      const since = new Date(Date.now() - 7 * 864e5).toISOString();
      const fresh = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM contacts c WHERE ${where.join(' AND ')} AND c.created_at >= ?`, ...params, since)?.n ?? 0;
      return {
        counts,
        new_7d: fresh,
        total: stage ? counts[stage] : counts.all,
        page: PAGE,
        customers: rows.map((r) => {
          const m = maskRow(access, 'contacts', r);
          return { id: m.id, name: contactName(m), phone: m.phone, email: m.email, source: sourceLabel(m.source), stage: r.stage as Stage, owner: r.owner ?? '', last_at: m.last_activity_at || m.created_at };
        }),
      };
    });

    /**
     * The customer table (shell v2, research/mau-ho-so): one row per customer with what is edited in its cells – the owner, the
     * follow-up date and the open deal (its stage and value; the most recently touched one when there are several). Writes go
     * through the usual routes (PATCH /api/contacts/:id, PUT /api/contacts/:id/follow-up, POST/PATCH /api/opportunities).
     *   GET /api/customers/table?view=all|due|mine&q=&sort=recent|value|-value|follow&offset=&limit=
     * due = a follow-up date before the end of today (the location's day), mine = assigned to the caller.
     */
    router.get('/api/customers/table', 'location', (ctx) => {
      const loc = ctx.locationId;
      const access = resolve(app, ctx);
      const scope = scopeClause(access, 'contacts', 'c');
      const deals = mayRead(app, ctx, '/api/opportunities');
      const ds = scopeClause(access, 'deals', 'o');
      const tz = app.location(loc)?.timezone || defaultTimezone();
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
      const dayEnd = new Date(zonedToUtc(today, '00:00', tz).getTime() + 864e5).toISOString();

      const where = ['c.location_id = ?'];
      const params: Param[] = [loc];
      if (scope) (where.push(scope.sql), params.push(...scope.params));
      const q = (ctx.query.get('q') ?? '').trim();
      if (q) {
        where.push(`(c.first_name || ' ' || c.last_name || ' ' || c.last_name || ' ' || c.first_name || ' ' || c.email || ' ' || c.phone || ' ' || c.company) LIKE ?`);
        params.push(`%${q}%`);
      }
      // The stage the app works out (Khách mới / Đang chăm sóc / Đã mua) narrows every view.
      const st = ctx.query.get('stage') as Stage;
      if (STAGES.includes(st)) (where.push(`${stageSql()} = ?`), params.push(...stageParams(loc), st));
      const VIEWS: Record<string, { sql: string; params: Param[] }> = {
        all: { sql: '1 = 1', params: [] },
        due: { sql: 'c.id IN (SELECT contact_id FROM contact_followups WHERE location_id = ? AND due_at < ?)', params: [loc, dayEnd] },
        mine: { sql: 'c.assigned_to = ?', params: [ctx.user?.id ?? ''] },
      };
      const counts = Object.fromEntries(
        Object.entries(VIEWS).map(([k, v]) => [k, db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM contacts c WHERE ${where.join(' AND ')} AND ${v.sql}`, ...params, ...v.params)!.n]),
      ) as Record<'all' | 'due' | 'mine', number>;
      const view = VIEWS[ctx.query.get('view') ?? ''] ? (ctx.query.get('view') as string) : 'all';

      // The open deal of each customer: the most recently touched one the caller may see.
      const dealSql = deals
        ? `(SELECT o.id FROM opportunities o WHERE o.location_id = ? AND o.contact_id = c.id AND o.status = 'open'${ds ? ` AND ${ds.sql}` : ''} ORDER BY o.updated_at DESC LIMIT 1)`
        : 'NULL';
      const dealParams: Param[] = deals ? [loc, ...(ds?.params ?? [])] : [];
      const SORTS: Record<string, string> = {
        recent: 'COALESCE(c.last_activity_at, c.created_at) DESC',
        value: 'COALESCE(o.value, -1) ASC, c.created_at DESC',
        '-value': 'COALESCE(o.value, -1) DESC, c.created_at DESC',
        follow: 'f.due_at IS NULL, f.due_at ASC, c.created_at DESC',
      };
      const sort = SORTS[ctx.query.get('sort') ?? ''] ?? SORTS.recent;
      const limit = Math.min(200, Math.max(1, Math.floor(Number(ctx.query.get('limit')) || PAGE)));
      const offset = Math.max(0, Math.floor(Number(ctx.query.get('offset')) || 0));
      const base = `FROM contacts c LEFT JOIN opportunities o ON o.id = ${dealSql} LEFT JOIN contact_followups f ON f.contact_id = c.id
        WHERE ${where.join(' AND ')} AND ${VIEWS[view].sql}`;
      const baseParams = [...dealParams, ...params, ...VIEWS[view].params];
      const rows = db.all<any>(
        `SELECT c.*, ${stageSql()} AS stage, o.id AS deal_id, o.pipeline_id AS deal_pipeline, o.stage_id AS deal_stage, o.value AS deal_value,
           o.currency AS deal_currency, o.name AS deal_name, f.due_at AS follow_at, u.name AS owner
         ${base.replace('LEFT JOIN contact_followups f', 'LEFT JOIN users u ON u.id = c.assigned_to LEFT JOIN contact_followups f')}
         ORDER BY ${sort} LIMIT ? OFFSET ?`,
        ...stageParams(loc),
        ...baseParams,
        limit,
        offset,
      );
      const sum = deals ? (db.get<{ v: number }>(`SELECT COALESCE(SUM(o.value), 0) AS v ${base}`, ...baseParams)?.v ?? 0) : null;

      const pipelines = !deals
        ? []
        : db.all<any>('SELECT id, name, stages FROM pipelines WHERE location_id = ? ORDER BY created_at', loc).map((p) => ({
            id: p.id as string,
            name: p.name as string,
            stages: (JSON.parse(p.stages || '[]') as any[]).map((s) => ({ id: s.id as string, name: s.name as string, color: (s.color as string) ?? null })),
          }));
      // The pipeline for new deals and the board: the one with the most open deals, else the first.
      const busiest = deals ? db.get<{ pipeline_id: string }>(`SELECT pipeline_id FROM opportunities WHERE location_id = ? AND status = 'open' GROUP BY pipeline_id ORDER BY COUNT(*) DESC LIMIT 1`, loc) : undefined;
      const users = db
        .all<any>(`SELECT id, name, email, role FROM users WHERE role = 'admin' OR EXISTS (SELECT 1 FROM json_each(users.locations) WHERE value = ?) ORDER BY name`, loc)
        .filter((u) => !hiddenUser(app, u, loc))
        .map((u) => ({ id: u.id as string, name: (u.name || u.email) as string }));
      return {
        view,
        counts,
        total: counts[view as 'all'],
        page: limit,
        today,
        sum,
        currency: defaultCurrency(),
        deals,
        pipelines,
        pipeline_id: busiest?.pipeline_id ?? pipelines[0]?.id ?? null,
        users,
        me: ctx.user?.id ?? null,
        rows: rows.map((r) => {
          const m = maskRow(access, 'contacts', r);
          const deal = r.deal_id ? maskRow(access, 'deals', { id: r.deal_id, pipeline_id: r.deal_pipeline, stage_id: r.deal_stage, value: r.deal_value, currency: r.deal_currency, name: r.deal_name }) : null;
          return {
            id: m.id,
            name: contactName(m),
            first_name: m.first_name ?? '',
            last_name: m.last_name ?? '',
            phone: m.phone ?? '',
            email: m.email ?? '',
            source: sourceLabel(m.source),
            tags: Array.isArray(m.tags) ? m.tags : JSON.parse(m.tags || '[]'),
            created_at: m.created_at,
            stage: r.stage as Stage,
            owner_id: r.assigned_to ?? null,
            owner: r.owner ?? '',
            follow_at: r.follow_at ?? null,
            deal,
          };
        }),
      };
    });

    router.get('/api/customers/:id', 'location', (ctx) => {
      const loc = ctx.locationId;
      const access = resolve(app, ctx);
      const scope = scopeClause(access, 'contacts', 'c');
      const seen = db.get(`SELECT c.id FROM contacts c WHERE c.id = ? AND c.location_id = ?${scope ? ` AND ${scope.sql}` : ''}`, ctx.params.id, loc, ...(scope?.params ?? []));
      const raw = seen && getContact(app, loc, ctx.params.id);
      if (!raw) throw notFound('Không tìm thấy khách hàng');
      const c = maskRow(access, 'contacts', raw);
      const stage = db.get<{ stage: Stage }>(`SELECT ${stageSql()} AS stage FROM contacts c WHERE c.id = ?`, ...stageParams(loc), c.id)!.stage;
      const owner = c.assigned_to ? (db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', c.assigned_to)?.name ?? '') : '';
      // Money: paid invoices in their main currency.
      const money = !mayRead(app, ctx, '/api/invoices') ? null : db.get<{ currency: string; cents: number }>(
        `SELECT currency, COALESCE(SUM(${paidRevenueSql()}), 0) AS cents FROM invoices WHERE location_id = ? AND contact_id = ? AND status = 'paid'
         GROUP BY currency ORDER BY cents DESC LIMIT 1`,
        loc,
        c.id,
      );
      const conv = db.get<{ id: string }>('SELECT id FROM conversations WHERE location_id = ? AND contact_id = ? ORDER BY last_message_at DESC LIMIT 1', loc, c.id);
      const ds = scopeClause(access, 'deals', 'o');
      const openDeals = !mayRead(app, ctx, '/api/opportunities')
        ? null
        : maskRow(access, 'deals', db.get<{ n: number; value: number }>(`SELECT COUNT(*) AS n, COALESCE(SUM(o.value), 0) AS value FROM opportunities o WHERE o.location_id = ? AND o.contact_id = ? AND o.status = 'open'${ds ? ` AND ${ds.sql}` : ''}`, loc, c.id, ...(ds?.params ?? []))!);
      const nextAppt = !mayRead(app, ctx, '/api/appointments') ? undefined : db.get<{ id: string; title: string; start_at: string }>(
        `SELECT id, title, start_at FROM appointments WHERE location_id = ? AND contact_id = ? AND start_at >= ? AND status NOT IN ('cancelled', 'blocked') ORDER BY start_at LIMIT 1`,
        loc,
        c.id,
        new Date().toISOString(),
      );
      const history = db.all<{ type: string; summary: string; created_at: string }>('SELECT type, summary, created_at FROM activities WHERE location_id = ? AND contact_id = ? ORDER BY created_at DESC LIMIT 5', loc, c.id)
        // Stored texts are upstream's German on older rows: through the instance dictionary (a no-op outside Vietnamese).
        .map((h) => ({ ...h, summary: viText(h.summary) }));
      return {
        id: c.id,
        name: contactName(c),
        first_name: c.first_name,
        phone: c.phone,
        email: c.email,
        source: sourceLabel(c.source),
        tags: c.tags,
        stage,
        owner,
        first_at: c.created_at,
        spent: money === null ? null : { currency: (money?.currency ?? defaultCurrency()).toUpperCase(), cents: money?.cents ?? 0 },
        conversation_id: conv?.id ?? null,
        open_deals: openDeals && { count: openDeals.n, value: openDeals.value },
        next_appointment: nextAppt ?? null,
        history,
      };
    });
  },
};
