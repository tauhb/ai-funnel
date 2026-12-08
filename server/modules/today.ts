import type { Module } from '../core/app.js';
import type { Param } from '../core/db.js';
import { ymdInTz } from '../core/time.js';
import { defaultCurrency, defaultTimezone } from '../i18n/locale.js';
import { paidRevenueSql } from '../services/invoice-model.js';
import { mayRead } from '../services/area-access.js';
import { overdue } from '../services/mobile.js';
import { personName } from '../services/person-name.js';
import { resolve, scopeClause } from '../services/record-access.js';

/**
 * "Hôm nay" (shell v2, research/revamp phase 2): one answer to "what needs me right now?" for the sub-account.
 *
 *   GET /api/today  location – {
 *     waiting:  conversations whose last inbound message has no reply yet (open inbox), longest first,
 *     kpis:     today's appointments, new contacts in 7 days (and the 7 before), paid revenue in 30 days (and the 30 before),
 *     todo:     overdue invoices, new contacts nobody owns, overdue tasks – only what is not zero,
 *     schedule: today's appointments in the sub-account's time zone (not cancelled / blocked)
 *   }
 * A person with a limited view (record-access rules) sees their own conversations, contacts and tasks only.
 */

const DAY = 864e5;

/** UTC instant of local midnight of `ymd` in `tz` (good to the minute across DST, enough for "today" ranges). */
export function localMidnight(ymd: string, tz: string): Date {
  const guess = new Date(`${ymd}T00:00:00Z`);
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(guess);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asLocal = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return new Date(guess.getTime() - (asLocal - guess.getTime()));
}

export const todayModule: Module = {
  name: 'today',
  register(app) {
    const { db, router } = app;

    router.get('/api/today', 'location', (ctx) => {
      const loc = ctx.locationId;
      const can = {
        conversations: mayRead(app, ctx, '/api/messages'),
        contacts: mayRead(app, ctx, '/api/contacts'),
        calendars: mayRead(app, ctx, '/api/appointments'),
        payments: mayRead(app, ctx, '/api/invoices'),
        tasks: mayRead(app, ctx, '/api/tasks'),
      };
      const access = resolve(app, ctx);
      const part = (e: 'contacts' | 'tasks' | 'conversations', alias: string) => {
        const c = scopeClause(access, e, alias);
        return { sql: c ? ` AND ${c.sql}` : '', params: c?.params ?? [] };
      };
      const vs = part('conversations', 'v');
      const cs = part('contacts', 'c');
      const ts = part('tasks', 't');
      const now = new Date();
      const nowIso = now.toISOString();
      const tz = app.location(loc)?.timezone || defaultTimezone();
      const today = ymdInTz(now, tz);
      const dayStart = localMidnight(today, tz).toISOString();
      const dayEnd = new Date(Date.parse(dayStart) + DAY).toISOString();
      const one = (sql: string, ...p: Param[]) => Number(Object.values(db.get(sql, ...p) ?? { n: 0 })[0] ?? 0);
      const name = (r: { first_name?: string | null; last_name?: string | null; email?: string | null; phone?: string | null }) =>
        personName({ ...r, email: r.phone || r.email, phone: null }, 'Khách chưa có tên');

      // Waiting for a reply: the last inbound message is newer than the last outbound one, the conversation is open.
      const waitingSql = `FROM conversations v JOIN contacts c ON c.id = v.contact_id
        WHERE v.location_id = ? AND v.last_in_at IS NOT NULL AND v.last_in_at > COALESCE(v.last_out_at, '') AND COALESCE(v.inbox_status, 'open') = 'open'${vs.sql}`;
      const waitingCount = !can.conversations ? 0 : one(`SELECT COUNT(*) ${waitingSql}`, loc, ...vs.params);
      const waiting = !can.conversations ? [] : db
        .all<any>(
          `SELECT v.id, v.contact_id, v.last_message, v.last_in_at, c.first_name, c.last_name, c.email, c.phone,
             (SELECT m.channel FROM messages m WHERE m.conversation_id = v.id AND m.direction = 'in' ORDER BY m.created_at DESC LIMIT 1) AS channel,
             (SELECT m.body FROM messages m WHERE m.conversation_id = v.id AND m.direction = 'in' ORDER BY m.created_at DESC LIMIT 1) AS last_in
           ${waitingSql} ORDER BY v.last_in_at ASC LIMIT 5`,
          loc,
          ...vs.params,
        )
        .map((r) => ({ id: r.id, contact_id: r.contact_id, name: name(r), first: String(r.first_name || '').trim() || name(r), channel: r.channel ?? '', text: String(r.last_in || r.last_message || '').slice(0, 140), minutes: Math.max(0, Math.round((now.getTime() - Date.parse(r.last_in_at)) / 6e4)) }));

      // KPIs
      const since7 = new Date(now.getTime() - 7 * DAY).toISOString();
      const since14 = new Date(now.getTime() - 14 * DAY).toISOString();
      const since30 = new Date(now.getTime() - 30 * DAY).toISOString();
      const since60 = new Date(now.getTime() - 60 * DAY).toISOString();
      const fresh = db.get<{ a: number; b: number }>(
        `SELECT COALESCE(SUM(c.created_at >= ?), 0) AS a, COALESCE(SUM(c.created_at < ?), 0) AS b FROM contacts c WHERE c.location_id = ? AND c.created_at >= ?${cs.sql}`,
        since7,
        since7,
        loc,
        since14,
        ...cs.params,
      );
      const currency = (db.get<{ currency: string }>(`SELECT currency FROM invoices WHERE location_id = ? AND kind = 'invoice' GROUP BY currency ORDER BY COUNT(*) DESC, currency LIMIT 1`, loc)?.currency ?? defaultCurrency()).toUpperCase();
      const revenue = (from: string, to: string) => one(`SELECT COALESCE(SUM(${paidRevenueSql()}),0) FROM invoices WHERE location_id = ? AND status = 'paid' AND currency = ? AND paid_at >= ? AND paid_at < ?`, loc, currency, from, to);

      // Today's schedule
      const schedule = !can.calendars ? [] : db
        .all<any>(
          `SELECT a.id, a.title, a.start_at, a.end_at, a.status, a.contact_id, c.first_name, c.last_name, c.email, c.phone, u.name AS staff
           FROM appointments a LEFT JOIN contacts c ON c.id = a.contact_id LEFT JOIN users u ON u.id = a.assignee_id
           WHERE a.location_id = ? AND a.start_at >= ? AND a.start_at < ? AND a.status NOT IN ('cancelled', 'blocked')
           ORDER BY a.start_at LIMIT 50`,
          loc,
          dayStart,
          dayEnd,
        )
        .map((r) => ({ id: r.id, title: r.title, start_at: r.start_at, end_at: r.end_at, status: r.status, contact_id: r.contact_id, name: r.contact_id ? name(r) : '', staff: r.staff ?? '' }));

      // To do: only what is not zero, the most urgent first
      const todo: { kind: string; count: number; title: string; detail: string; to: string; action: string }[] = [];
      const late = !can.payments ? [] : db.all<any>(
        `SELECT i.id, i.number, i.due_at, i.currency, MAX(0, i.total_cents - i.paid_cents - i.credited_cents - i.deducted_cents) AS open_cents, c.first_name, c.last_name, c.email, c.phone
         FROM invoices i LEFT JOIN contacts c ON c.id = i.contact_id
         WHERE i.location_id = ? AND i.kind = 'invoice' AND i.status = 'sent' AND i.due_at IS NOT NULL AND substr(i.due_at, 1, 10) < ?
         ORDER BY i.due_at LIMIT 20`,
        loc,
        today,
      );
      if (late.length) {
        const f = late[0];
        const days = Math.max(1, Math.round((Date.parse(today) - Date.parse(String(f.due_at).slice(0, 10))) / DAY));
        todo.push({
          kind: 'invoice',
          count: late.length,
          title: late.length === 1 ? `${f.number} quá hạn ${days} ngày` : `${late.length} hóa đơn quá hạn`,
          detail: late.length === 1 ? `${name(f)} · còn ${Math.round(f.open_cents / 100).toLocaleString('vi-VN')} ${f.currency === 'VND' ? '₫' : f.currency}` : `Lâu nhất: ${f.number}, ${name(f)}, ${days} ngày`,
          to: late.length === 1 ? `invoices/${f.id}` : 'invoices',
          action: 'Mở hóa đơn',
        });
      }
      const unowned = !can.contacts ? [] : db.all<any>(`SELECT c.id, c.first_name, c.last_name, c.email, c.phone FROM contacts c WHERE c.location_id = ? AND c.assigned_to IS NULL AND c.created_at >= ?${cs.sql} ORDER BY c.created_at DESC LIMIT 20`, loc, since7, ...cs.params);
      if (unowned.length)
        todo.push({
          kind: 'unowned',
          count: unowned.length,
          title: `${unowned.length} khách mới chưa ai phụ trách`,
          detail: unowned.slice(0, 3).map(name).join(', ') + (unowned.length > 3 ? '…' : ''),
          to: 'contacts',
          action: 'Giao người',
        });
      const overdueBefore = nowIso > `${today}T00:00:00.000Z` ? nowIso : `${today}T00:00:00.000Z`;
      const lateTasks = !can.tasks ? 0 : one(`SELECT COUNT(*) FROM tasks t WHERE t.location_id = ? AND t.done = 0 AND t.due_at < ? AND ${overdue('t.due_at')}${ts.sql}`, loc, overdueBefore, today, nowIso, ...ts.params);
      if (lateTasks) todo.push({ kind: 'tasks', count: lateTasks, title: `${lateTasks} việc quá hạn`, detail: 'Việc được giao đã qua hạn mà chưa xong', to: 'tasks', action: 'Xem việc' });

      return {
        can,
        today,
        timezone: tz,
        now: nowIso,
        waiting: { count: waitingCount, items: waiting },
        kpis: {
          appointments: can.calendars ? { today: schedule.length, upcoming: schedule.filter((a: { start_at: string }) => a.start_at >= nowIso).length } : null,
          contacts: can.contacts ? { last7: Number(fresh?.a ?? 0), prev7: Number(fresh?.b ?? 0) } : null,
          revenue: can.payments ? { currency, last30: revenue(since30, nowIso), prev30: revenue(since60, since30) } : null,
        },
        todo: todo.slice(0, 3),
        schedule,
      };
    });
  },
};
