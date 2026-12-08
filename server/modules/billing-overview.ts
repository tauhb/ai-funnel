import type { Module } from '../core/app.js';
import { ymdInTz } from '../core/time.js';
import { defaultCurrency, defaultTimezone } from '../i18n/locale.js';
import { contactName } from '../services/contacts.js';
import { paidRevenueSql } from '../services/invoice-model.js';

/**
 * Hóa đơn (shell v2, research/revamp phase 3 – Bán hàng): who owes me money, and what came in?
 *
 *   GET /api/billing/overview  location – {
 *     currency,
 *     open:    { cents, count }   sent invoices with something left to pay,
 *     overdue: { cents, count }   of those, past their due date,
 *     paid:    { last30, prev30 } paid revenue (as the dashboard counts it),
 *     rows:    open invoices by due date, then the ones paid in the last 30 days (at most 40 in all)
 *   }
 * Amounts in the location's main invoice currency; invoices in another currency are left out.
 */

const DAY = 864e5;
const OPEN = 'MAX(0, i.total_cents - i.deducted_cents - i.paid_cents - i.credited_cents)';

export const billingOverviewModule: Module = {
  name: 'billing-overview',
  register(app) {
    const { db, router } = app;

    router.get('/api/billing/overview', 'location', (ctx) => {
      const loc = ctx.locationId;
      const tz = app.location(loc)?.timezone || defaultTimezone();
      const today = ymdInTz(new Date(), tz);
      const now = Date.now();
      const iso = (ms: number) => new Date(ms).toISOString();
      const currency = (db.get<{ currency: string }>(`SELECT currency FROM invoices WHERE location_id = ? AND kind = 'invoice' GROUP BY currency ORDER BY COUNT(*) DESC, currency = ? DESC LIMIT 1`, loc, defaultCurrency())?.currency ?? defaultCurrency()).toUpperCase();
      const openWhere = `i.location_id = ? AND i.kind = 'invoice' AND i.status = 'sent' AND i.currency = ? AND ${OPEN} > 0`;
      const sums = db.get<{ cents: number; count: number; late_cents: number; late_count: number }>(
        `SELECT COALESCE(SUM(${OPEN}), 0) AS cents, COUNT(*) AS count,
           COALESCE(SUM(CASE WHEN substr(i.due_at, 1, 10) < ? THEN ${OPEN} END), 0) AS late_cents,
           COALESCE(SUM(substr(i.due_at, 1, 10) < ?), 0) AS late_count
         FROM invoices i WHERE ${openWhere}`,
        today,
        today,
        loc,
        currency,
      )!;
      const paid = (from: number, to: number) =>
        db.get<{ v: number }>(`SELECT COALESCE(SUM(${paidRevenueSql()}), 0) AS v FROM invoices WHERE location_id = ? AND status = 'paid' AND currency = ? AND paid_at >= ? AND paid_at < ?`, loc, currency, iso(from), iso(to))!.v;

      const person = `c.first_name, c.last_name, c.email, c.phone, c.company`;
      const open = db.all<any>(
        `SELECT i.id, i.number, i.title, i.due_at, i.total_cents, ${OPEN} AS open_cents, i.contact_id, ${person}
         FROM invoices i LEFT JOIN contacts c ON c.id = i.contact_id
         WHERE ${openWhere} ORDER BY i.due_at IS NULL, i.due_at, i.issued_at LIMIT 40`,
        loc,
        currency,
      );
      const done = db.all<any>(
        `SELECT i.id, i.number, i.title, i.paid_at, i.total_cents, i.contact_id, ${person}
         FROM invoices i LEFT JOIN contacts c ON c.id = i.contact_id
         WHERE i.location_id = ? AND i.kind = 'invoice' AND i.status = 'paid' AND i.currency = ? AND i.paid_at >= ?
         ORDER BY i.paid_at DESC LIMIT ?`,
        loc,
        currency,
        iso(now - 30 * DAY),
        Math.max(0, 40 - open.length),
      );
      const who = (r: any) => contactName(r) || r.company || 'Khách lẻ';
      const late = (due: string | null) => (due && due.slice(0, 10) < today ? Math.max(1, Math.round((Date.parse(today) - Date.parse(due.slice(0, 10))) / DAY)) : 0);
      return {
        currency,
        today,
        open: { cents: sums.cents, count: sums.count },
        overdue: { cents: sums.late_cents, count: sums.late_count },
        paid: { last30: paid(now - 30 * DAY, now), prev30: paid(now - 60 * DAY, now - 30 * DAY) },
        rows: [
          ...open.map((r) => ({ id: r.id, number: r.number, title: r.title ?? '', name: who(r), contact_id: r.contact_id, state: 'open' as const, left_cents: r.open_cents, total_cents: r.total_cents, due_at: r.due_at, days_late: late(r.due_at) })),
          ...done.map((r) => ({ id: r.id, number: r.number, title: r.title ?? '', name: who(r), contact_id: r.contact_id, state: 'paid' as const, left_cents: 0, total_cents: r.total_cents, paid_at: r.paid_at, days_late: 0 })),
        ],
      };
    });
  },
};
