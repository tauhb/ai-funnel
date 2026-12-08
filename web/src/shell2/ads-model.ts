import type { Range } from './reports-model';

/** Pure helpers of Quảng cáo (shell v2, AdsHome.tsx) – kept apart so the tests run them without a browser. */

export type Platform = 'meta' | 'google';
export type Tone = 'ok' | 'wait' | 'bad' | '';

export interface Metrics {
  spend_cents: number;
  impressions: number;
  clicks: number;
  ctr: number | null;
  platform_leads: number;
  crm_leads: number;
  cpl_cents: number | null;
  revenue_cents: number;
  roas: number | null;
  currency: string;
}

export interface CampaignRow {
  key: string;
  id: string | null;
  remote_id: string | null;
  platform: Platform;
  name: string;
  kind: string | null;
  goal: string;
  status: string;
  managed: boolean;
  budget_cents: number | null;
  budget_type: 'daily' | 'lifetime' | null;
  currency: string;
  last_error: string | null;
  metrics: Metrics | null;
}

export interface Totals {
  spend_cents: number;
  impressions: number;
  clicks: number;
  platform_leads: number;
  crm_leads: number;
  revenue_cents: number;
  cpl_cents: number | null;
  roas: number | null;
}

export const PLATFORM_NAME: Record<Platform, string> = { meta: 'Meta', google: 'Google' };
export const PLATFORM_FULL: Record<Platform, string> = { meta: 'Meta (Facebook & Instagram)', google: 'Google Ads' };

/** Status text and dot colour (t2-st). */
export const STATUS: Record<string, readonly [string, Tone]> = {
  active: ['Đang chạy', 'ok'],
  paused: ['Tạm dừng', 'wait'],
  draft: ['Bản nháp', ''],
  publishing: ['Đang tạo…', 'wait'],
  error: ['Lỗi', 'bad'],
  ended: ['Đã kết thúc', ''],
  deleted: ['Đã xoá', ''],
  other: ['Không rõ', ''],
};
export const statusOf = (s: string) => STATUS[s] ?? STATUS.other;

/** Draft-like rows open the wizard; ended ones have no actions. */
export const isDraft = (s: string) => s === 'draft' || s === 'error' || s === 'publishing';

/** The id the status/budget routes take: AI Funnel's id or "platform:remote id". */
export const refOf = (r: Pick<CampaignRow, 'id' | 'platform' | 'remote_id'>) => r.id ?? `${r.platform}:${r.remote_id}`;

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (s: string) => new Date(`${s}T12:00:00`);

/** A range of the chooser (preset or own dates) as whole days, inclusive. */
export function rangeDays(range: Range, now = new Date()): { from: string; to: string } {
  if (typeof range === 'object') return range;
  const to = ymd(now);
  const back = (n: number) => ymd(new Date(now.getTime() - (n - 1) * 864e5));
  if (range === 'last_7_days') return { from: back(7), to };
  if (range === 'this_month') return { from: `${to.slice(0, 8)}01`, to };
  if (range === 'last_90_days') return { from: back(90), to };
  return { from: back(30), to };
}

/** The period of the same length just before. */
export function previousDays(r: { from: string; to: string }): { from: string; to: string } {
  const len = Math.round((day(r.to).getTime() - day(r.from).getTime()) / 864e5) + 1;
  const to = new Date(day(r.from).getTime() - 864e5);
  return { from: ymd(new Date(to.getTime() - (len - 1) * 864e5)), to: ymd(to) };
}

/** Every day of the range as a key, so days without spend show as gaps. */
export function everyDay(r: { from: string; to: string }): string[] {
  const out: string[] = [];
  for (let t = day(r.from).getTime(); t <= day(r.to).getTime() && out.length < 400; t += 864e5) out.push(ymd(new Date(t)));
  return out;
}

/** Whole VND typed by hand ("1.500.000", "1500000 ₫", "1,5tr") as cents; 0 when not a number. */
export function parseVnd(v: string): number {
  const s = v.trim().toLowerCase().replace(/\s|₫|đ|vnd/g, '');
  const tr = /^(\d+(?:[.,]\d+)?)(tr|triệu|k|n|nghìn)$/.exec(s);
  if (tr) return Math.round(Number(tr[1].replace(',', '.')) * (tr[2] === 'k' || tr[2] === 'n' || tr[2] === 'nghìn' ? 1e3 : 1e6)) * 100;
  const digits = s.replace(/[.,]/g, '');
  return /^\d+$/.test(digits) ? Number(digits) * 100 : 0;
}

/** Which rows the picker leaves: everything, one platform ("p:meta") or one campaign (its key). */
export function pickRows(rows: CampaignRow[], pick: string): CampaignRow[] {
  if (!pick) return rows;
  if (pick.startsWith('p:')) return rows.filter((r) => r.platform === pick.slice(2));
  return rows.filter((r) => r.key === pick);
}

/** The report filter of a pick (query string part). */
export function pickQuery(rows: CampaignRow[], pick: string): string {
  if (pick.startsWith('p:')) return `&platform=${pick.slice(2)}`;
  const r = rows.find((x) => x.key === pick);
  return r?.remote_id ? `&platform=${r.platform}&campaign=${encodeURIComponent(r.remote_id)}` : '';
}

/** Sum of the shown rows' numbers (when the picker narrows the list). */
export function sumRows(rows: CampaignRow[]): Totals {
  const t = rows.reduce(
    (s, r) => {
      const m = r.metrics;
      if (!m) return s;
      return { spend_cents: s.spend_cents + m.spend_cents, impressions: s.impressions + m.impressions, clicks: s.clicks + m.clicks, platform_leads: s.platform_leads + m.platform_leads, crm_leads: s.crm_leads + m.crm_leads, revenue_cents: s.revenue_cents + m.revenue_cents };
    },
    { spend_cents: 0, impressions: 0, clicks: 0, platform_leads: 0, crm_leads: 0, revenue_cents: 0 },
  );
  return { ...t, cpl_cents: t.crm_leads ? Math.round(t.spend_cents / t.crm_leads) : null, roas: t.spend_cents ? Math.round((t.revenue_cents / t.spend_cents) * 100) / 100 : null };
}

/** Running first, then paused, drafts, errors; ended last; within a group by spend. */
export function sortRows(rows: CampaignRow[]): CampaignRow[] {
  const rank = (s: string) => ({ error: 0, active: 1, paused: 2, publishing: 3, draft: 4 } as Record<string, number>)[s] ?? 5;
  return [...rows].sort((a, b) => rank(a.status) - rank(b.status) || (b.metrics?.spend_cents ?? 0) - (a.metrics?.spend_cents ?? 0));
}
