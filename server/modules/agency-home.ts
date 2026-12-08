import type { Module } from '../core/app.js';
import { visibleLocations } from '../core/permissions.js';
import { defaultCurrency } from '../i18n/locale.js';
import { viText } from '../i18n/vi.js';
import { PAYING, monthlyValue, type Interval } from '../services/saas.js';

/**
 * Tổng quan Agency (shell v2, research/revamp/aifunnel-prototype.html a-home): which of my businesses needs me?
 *
 *   GET /api/agency/home  admin – { total, active, mrr: { currency, cents } | null, contacts: { last7, prev7 }, businesses: [...] }
 *
 * Each business carries its most urgent `issue`, worst first: the plan is unpaid or paused, the trial ends within a week,
 * customers wait for a reply for more than a day, nobody of the team did anything there for a week. No issue = used regularly.
 * `active` counts the businesses somebody worked in during the last 7 days.
 */

const DAY = 864e5;
export type IssueKind = 'unpaid' | 'paused' | 'trial' | 'waiting' | 'idle';
export interface Signals {
  status: string | null;
  trial_end: string | null;
  waiting: number;
  waitingDays: number;
  idleDays: number;
}

/** The most urgent thing about a business (`rank`: lower = more urgent), or null. */
export function issueOf(s: Signals, now: number): { kind: IssueKind; rank: number; text: string } | null {
  if (s.status === 'past_due') return { kind: 'unpaid', rank: 0, text: 'Gói chưa được thanh toán' };
  const left = s.status === 'trialing' && s.trial_end ? Math.ceil((Date.parse(s.trial_end) - now) / DAY) : null;
  if (left !== null && left <= 7) return { kind: 'trial', rank: 1 + Math.max(0, left) / 100, text: left > 0 ? `Dùng thử còn ${left} ngày` : 'Đã hết dùng thử' };
  if (s.status === 'paused') return { kind: 'paused', rank: 2, text: 'Gói đang tạm dừng' };
  if (s.waiting > 0) return { kind: 'waiting', rank: 3 + 1 / (2 + s.waitingDays), text: `${s.waiting} khách chờ trả lời, lâu nhất ${s.waitingDays} ngày` };
  if (s.idleDays >= 7) return { kind: 'idle', rank: 4 + 1 / (2 + s.idleDays), text: `${s.idleDays} ngày chưa ai làm việc` };
  return null;
}

export const agencyHomeModule: Module = {
  name: 'agency-home',
  register(app) {
    const { db, router } = app;

    router.get('/api/agency/home', 'admin', (ctx) => {
      const now = Date.now();
      const iso = (ms: number) => new Date(ms).toISOString();
      const rows = visibleLocations(app, ctx.user, db.all<{ id: string; name: string; created_at: string }>('SELECT id, name, created_at FROM locations ORDER BY name'));
      const map = <T extends { location_id: string }>(list: T[]) => new Map(list.map((r) => [r.location_id, r]));

      const profiles = map(db.all<{ location_id: string; line: string | null }>(`SELECT location_id, COALESCE(NULLIF(json_extract(data, '$.tagline'), ''), json_extract(data, '$.category')) AS line FROM project_profiles`));
      const subs = map(
        db.all<{ location_id: string; status: string; interval: Interval; trial_end: string | null; plan: string; currency: string; price_month_cents: number; price_year_cents: number }>(
          `SELECT s.location_id, s.status, s.interval, s.trial_end, p.name AS plan, p.currency, p.price_month_cents, p.price_year_cents FROM saas_subscriptions s JOIN saas_plans p ON p.id = s.plan_id`,
        ),
      );
      const waiting = map(
        db.all<{ location_id: string; n: number; oldest: string }>(
          `SELECT location_id, COUNT(*) AS n, MIN(last_in_at) AS oldest FROM conversations
           WHERE last_in_at IS NOT NULL AND last_in_at > COALESCE(last_out_at, '') AND last_in_at < ? AND COALESCE(inbox_status, 'open') = 'open' GROUP BY location_id`,
          iso(now - DAY),
        ),
      );
      const worked = map(db.all<{ location_id: string; at: string }>(`SELECT location_id, MAX(at) AS at FROM audit_log WHERE location_id IS NOT NULL AND user_id IS NOT NULL GROUP BY location_id`));
      const fresh = map(
        db.all<{ location_id: string; a: number; b: number }>(`SELECT location_id, SUM(created_at >= ?) AS a, SUM(created_at < ?) AS b FROM contacts WHERE created_at >= ? GROUP BY location_id`, iso(now - 7 * DAY), iso(now - 7 * DAY), iso(now - 14 * DAY)),
      );

      const businesses = rows.map((l) => {
        const s = subs.get(l.id);
        const w = waiting.get(l.id);
        const idleDays = Math.floor((now - Date.parse(worked.get(l.id)?.at ?? l.created_at)) / DAY);
        const issue = issueOf({ status: s?.status ?? null, trial_end: s?.trial_end ?? null, waiting: w?.n ?? 0, waitingDays: w ? Math.floor((now - Date.parse(w.oldest)) / DAY) : 0, idleDays }, now);
        return { id: l.id, name: l.name, line: viText(profiles.get(l.id)?.line ?? ''), idle_days: idleDays, issue, plan: s ? viText(s.plan) : '', contacts7: Number(fresh.get(l.id)?.a ?? 0) };
      });

      // Recurring revenue in the currency of most paying plans; null while the agency sells no plans.
      const paying = rows.map((l) => subs.get(l.id)).filter((s): s is NonNullable<typeof s> => !!s && (PAYING as readonly string[]).includes(s.status));
      const byCur = new Map<string, number>();
      for (const s of paying) byCur.set(s.currency, (byCur.get(s.currency) ?? 0) + monthlyValue(s, s.interval));
      const top = [...byCur].sort((a, b) => b[1] - a[1])[0];
      const sells = !!db.get('SELECT id FROM saas_plans LIMIT 1');

      return {
        total: rows.length,
        active: businesses.filter((b) => b.idle_days < 7).length,
        mrr: sells ? { currency: top?.[0] ?? defaultCurrency(), cents: top?.[1] ?? 0 } : null,
        contacts: { last7: rows.reduce((n, l) => n + Number(fresh.get(l.id)?.a ?? 0), 0), prev7: rows.reduce((n, l) => n + Number(fresh.get(l.id)?.b ?? 0), 0) },
        businesses,
      };
    });
  },
};
