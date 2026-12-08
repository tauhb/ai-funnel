import type { Module } from '../core/app.js';
import { defaultCurrency } from '../i18n/locale.js';
import { contactName } from '../services/contacts.js';
import { mayRead } from '../services/area-access.js';
import { paidRevenueSql } from '../services/invoice-model.js';
import { contactScopeClause, resolve, scopeClause } from '../services/record-access.js';
import { sourceLabel } from '../services/source-label.js';

/**
 * Báo cáo (shell v2, research/revamp phase 3): is it going up or down, and where does it come from?
 *
 *   GET /api/reports/overview  location – {
 *     weeks:        [10 ISO starts]   ten windows of 7 days, the last one ends now,
 *     contacts:     { weeks: [10], list: [{ label, n }] }              new contacts; their sources in the last 7 days
 *     revenue:      { currency, weeks: [10], list: [{ label, n }] }    paid revenue (cents); who paid most in 30 days
 *     appointments: { weeks: [10], list: [{ key, n }] }                by start; what became of those of the last 30 days
 *     staff:        [{ id, name, replied, appointments, won, won_value }]   30 days; null = figure of an area this login lacks
 *   }
 * A part is null for logins without its area, and follows the person's view (record-access rules).
 */

const DAY = 864e5;
export const WEEKS = 10;

/** Which of the ten windows a moment falls into (9 = the last seven days), or -1. */
export function weekIndex(ms: number, now: number): number {
  const back = Math.floor((now - ms) / (7 * DAY));
  return back >= 0 && back < WEEKS ? WEEKS - 1 - back : -1;
}

export const reportsOverviewModule: Module = {
  name: 'reports-overview',
  register(app) {
    const { db, router } = app;

    router.get('/api/reports/overview', 'location', (ctx) => {
      const loc = ctx.locationId;
      const now = Date.now();
      const iso = (ms: number) => new Date(ms).toISOString();
      const from = iso(now - WEEKS * 7 * DAY);
      const until = iso(now);
      const since7 = iso(now - 7 * DAY);
      const since30 = iso(now - 30 * DAY);
      const access = resolve(app, ctx);
      const can = {
        contacts: mayRead(app, ctx, '/api/contacts'),
        payments: mayRead(app, ctx, '/api/invoices'),
        calendars: mayRead(app, ctx, '/api/appointments'),
        conversations: mayRead(app, ctx, '/api/conversations'),
        deals: mayRead(app, ctx, '/api/opportunities'),
      };
      const and = (c: { sql: string } | undefined) => (c ? ` AND ${c.sql}` : '');
      const weekly = (rows: { at: string; v: number }[]) => {
        const out = Array<number>(WEEKS).fill(0);
        for (const r of rows) {
          const i = weekIndex(Date.parse(r.at), now);
          if (i >= 0) out[i] += r.v;
        }
        return out;
      };

      const contacts = () => {
        const s = scopeClause(access, 'contacts', 'c');
        const p = s?.params ?? [];
        const rows = db.all<{ at: string; v: number }>(`SELECT c.created_at AS at, 1 AS v FROM contacts c WHERE c.location_id = ? AND c.created_at > ? AND c.created_at <= ?${and(s)}`, loc, from, until, ...p);
        // Several stored spellings can share one label ("fb", "Facebook"): added up after labelling.
        const by = new Map<string, number>();
        for (const r of db.all<{ source: string; n: number }>(`SELECT COALESCE(TRIM(c.source), '') AS source, COUNT(*) AS n FROM contacts c WHERE c.location_id = ? AND c.created_at > ? AND c.created_at <= ?${and(s)} GROUP BY 1`, loc, since7, until, ...p)) {
          const label = r.source ? sourceLabel(r.source) : 'Không rõ nguồn';
          by.set(label, (by.get(label) ?? 0) + r.n);
        }
        return { weeks: weekly(rows), list: [...by].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n).slice(0, 6) };
      };

      const revenue = () => {
        const currency = (db.get<{ currency: string }>(`SELECT currency FROM invoices WHERE location_id = ? AND kind = 'invoice' GROUP BY currency ORDER BY COUNT(*) DESC, currency = ? DESC LIMIT 1`, loc, defaultCurrency())?.currency ?? defaultCurrency()).toUpperCase();
        const s = contactScopeClause(access, 'i.contact_id');
        const p = s?.params ?? [];
        const where = `i.location_id = ? AND i.status = 'paid' AND UPPER(i.currency) = ? AND i.paid_at > ? AND i.paid_at <= ?${and(s)}`;
        const rows = db.all<{ at: string; v: number }>(`SELECT i.paid_at AS at, ${paidRevenueSql('i.')} AS v FROM invoices i WHERE ${where}`, loc, currency, from, until, ...p);
        const list = db
          .all<any>(
            `SELECT c.first_name, c.last_name, c.email, c.phone, c.company, SUM(${paidRevenueSql('i.')}) AS n
             FROM invoices i LEFT JOIN contacts c ON c.id = i.contact_id WHERE ${where} GROUP BY i.contact_id HAVING n > 0 ORDER BY n DESC LIMIT 6`,
            loc,
            currency,
            since30,
            until,
            ...p,
          )
          .map((r) => ({ label: contactName(r) || r.company || 'Khách lẻ', n: r.n as number }));
        return { currency, weeks: weekly(rows), list };
      };

      const appointments = () => {
        const s = contactScopeClause(access, 'a.contact_id');
        const p = s?.params ?? [];
        const where = `a.location_id = ? AND a.status != 'blocked' AND a.start_at > ? AND a.start_at <= ?${and(s)}`;
        const rows = db.all<{ at: string; v: number }>(`SELECT a.start_at AS at, 1 AS v FROM appointments a WHERE ${where} AND a.status != 'cancelled'`, loc, from, until, ...p);
        const list = db.all<{ key: string; n: number }>(`SELECT a.status AS key, COUNT(*) AS n FROM appointments a WHERE ${where} GROUP BY 1 ORDER BY n DESC`, loc, since30, until, ...p);
        return { weeks: weekly(rows), list };
      };

      const staff = () => {
        const cs = scopeClause(access, 'conversations', 'v');
        const as = contactScopeClause(access, 'a.contact_id');
        const ds = scopeClause(access, 'deals', 'o');
        const currency = defaultCurrency();
        const tally = (rows: { id: string; n: number }[]) => new Map(rows.map((r) => [r.id, r.n]));
        const replied = can.conversations
          ? tally(db.all(`SELECT m.user_id AS id, COUNT(DISTINCT m.contact_id) AS n FROM messages m JOIN conversations v ON v.id = m.conversation_id WHERE m.location_id = ? AND m.direction = 'out' AND m.status NOT IN ('draft', 'failed') AND m.user_id IS NOT NULL AND m.created_at > ? AND m.created_at <= ?${and(cs)} GROUP BY 1`, loc, since30, until, ...(cs?.params ?? [])))
          : null;
        const appts = can.calendars
          ? tally(db.all(`SELECT a.assignee_id AS id, COUNT(*) AS n FROM appointments a WHERE a.location_id = ? AND a.assignee_id IS NOT NULL AND a.status NOT IN ('cancelled', 'blocked') AND a.start_at > ? AND a.start_at <= ?${and(as)} GROUP BY 1`, loc, since30, until, ...(as?.params ?? [])))
          : null;
        // A login whose rules hide the value of deals gets none here either.
        const hideValue = !!access && access.hidden.deals.has('value');
        const won = can.deals
          ? new Map(db.all<{ id: string; n: number; v: number }>(`SELECT o.assigned_to AS id, COUNT(*) AS n, COALESCE(SUM(CASE WHEN COALESCE(NULLIF(o.currency, ''), ?) = ? THEN o.value END), 0) AS v FROM opportunities o WHERE o.location_id = ? AND o.status = 'won' AND o.assigned_to IS NOT NULL AND o.closed_at > ? AND o.closed_at <= ?${and(ds)} GROUP BY 1`, currency, currency, loc, since30, until, ...(ds?.params ?? [])).map((r) => [r.id, r]))
          : null;
        return db
          .all<{ id: string; name: string; email: string; role: string; locations: string }>('SELECT id, name, email, role, locations FROM users ORDER BY name')
          .map((u) => ({
            u,
            row: {
              id: u.id,
              name: u.name || u.email,
              replied: replied && (replied.get(u.id) ?? 0),
              appointments: appts && (appts.get(u.id) ?? 0),
              won: won && (won.get(u.id)?.n ?? 0),
              won_value: won && !hideValue ? { currency, cents: Math.round((won.get(u.id)?.v ?? 0) * 100) } : null,
            },
          }))
          // The people of this business; agency people and those of a limited view only when they did something here.
          .filter(({ u, row }) => row.replied || row.appointments || row.won || (!access && u.role !== 'admin' && (JSON.parse(u.locations || '[]') as string[]).includes(loc)))
          .map(({ row }) => row)
          .sort((a, b) => (b.won_value?.cents ?? 0) - (a.won_value?.cents ?? 0) || (b.won ?? 0) - (a.won ?? 0) || (b.replied ?? 0) - (a.replied ?? 0));
      };

      return {
        weeks: Array.from({ length: WEEKS }, (_, i) => iso(now - (WEEKS - i) * 7 * DAY)),
        contacts: can.contacts ? contacts() : null,
        revenue: can.payments ? revenue() : null,
        appointments: can.calendars ? appointments() : null,
        staff: can.conversations || can.calendars || can.deals ? staff() : null,
      };
    });
  },
};
