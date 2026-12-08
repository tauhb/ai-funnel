/**
 * Pure helpers of Chấm công and Lợi nhuận dự án in shell v2 (TimeHome.tsx, ProfitHome.tsx): hours as "7,5 giờ", money in VND
 * without decimals, days as "T2 07/12", the week grid by project and the periods of the profit view. No React, no fetching –
 * tests/time-profit-v2.test.ts covers them.
 */

const nf1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const vndFmt = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

/** Seconds as hours: "7,5" (no unit; 0 → ""). */
export const hoursNum = (seconds: number) => (seconds ? nf1.format(Math.round((seconds / 3600) * 10) / 10 || 0.1) : '');
/** Seconds as "7,5 giờ" ("0 giờ" when nothing). */
export const hoursText = (seconds: number) => `${seconds ? hoursNum(seconds) : '0'} giờ`;
/** Hours (a number of hours, e.g. from the profit report) as "7,5 giờ". */
export const hText = (hours: number) => `${nf1.format(Math.round(hours * 10) / 10)} giờ`;
/** Cents as "1.250.000 ₫". */
export const vnd = (cents: number) => vndFmt.format(Math.round((cents || 0) / 100));
/** A share in per cent: "38,7%" (null → "—"). */
export const pctText = (p: number | null | undefined) => (p === null || p === undefined ? '—' : `${nf1.format(p)}%`);

/** "1:05:09" for a running clock. */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const at = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
/** "07/12". */
export const ddmm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
/** Monday = 0 … Sunday = 6. */
export const weekday = (ymd: string) => (at(ymd).getUTCDay() + 6) % 7;
/** "T2" … "CN". */
export const wdShort = (ymd: string) => WD[weekday(ymd)];
/** "T2 07/12". */
export const dayLabel = (ymd: string) => `${wdShort(ymd)} ${ddmm(ymd)}`;
export const addDays = (ymd: string, n: number) => new Date(at(ymd).getTime() + n * 864e5).toISOString().slice(0, 10);
export const mondayOf = (ymd: string) => addDays(ymd, -weekday(ymd));
/** "30/11 – 06/12". */
export const weekRange = (monday: string) => `${ddmm(monday)} – ${ddmm(addDays(monday, 6))}`;

/** "1:30", "1,5h", "1.5 h", "45m", "2" (hours) → minutes; null when it cannot be read. */
export function parseMinutes(text: string): number | null {
  const s = text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/giờ|gio|g$/, 'h')
    .replace(/phút|phut|p$/, 'm');
  if (!s) return null;
  let m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (m) return Number(m[1]) * 60 + Number(m[2]) || null;
  m = /^(\d+(?:[.,]\d+)?)h(?:(\d{1,2})m?)?$/.exec(s);
  if (m) return Math.round(Number(m[1].replace(',', '.')) * 60 + Number(m[2] ?? 0)) || null;
  m = /^(\d+)m$/.exec(s);
  if (m) return Number(m[1]) || null;
  m = /^(\d+(?:[.,]\d+)?)$/.exec(s);
  if (m) return Math.round(Number(m[1].replace(',', '.')) * 60) || null;
  return null;
}

export interface EntryLike {
  id: string;
  day: string;
  seconds: number;
  billable: boolean;
  project_id: string | null;
  project_name: string;
  project_color: string;
  task_id: string | null;
  task_title: string;
}

export interface GridRow {
  key: string;
  project_id: string | null;
  name: string;
  color: string;
  days: Record<string, number>;
  total: number;
}

/** The week as rows per project × the seven days (seconds), projects with most time first; "" stands for time without a project. */
export function weekGrid(entries: EntryLike[], days: string[]) {
  const rows = new Map<string, GridRow>();
  const totals: Record<string, number> = Object.fromEntries(days.map((d) => [d, 0]));
  let total = 0;
  let billable = 0;
  for (const e of entries) {
    if (!days.includes(e.day)) continue;
    const key = e.project_id ?? '';
    const r = rows.get(key) ?? {
      key,
      project_id: e.project_id,
      name: e.project_name || 'Không gắn dự án',
      color: e.project_color,
      days: {},
      total: 0,
    };
    r.days[e.day] = (r.days[e.day] ?? 0) + e.seconds;
    r.total += e.seconds;
    rows.set(key, r);
    totals[e.day] += e.seconds;
    total += e.seconds;
    if (e.billable) billable += e.seconds;
  }
  return {
    rows: [...rows.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'vi')),
    totals,
    total,
    billable,
  };
}

/** Entries by day, newest day first, each day's sum. */
export function byDay<T extends { day: string; seconds: number }>(entries: T[]) {
  const map = new Map<string, T[]>();
  for (const e of entries) map.set(e.day, [...(map.get(e.day) ?? []), e]);
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([day, list]) => ({
      day,
      list,
      total: list.reduce((s, e) => s + e.seconds, 0),
    }));
}

/** One day's entries grouped by project – the phone's day list. */
export function dayProjects(entries: EntryLike[], day: string) {
  return weekGrid(
    entries.filter((e) => e.day === day),
    [day],
  ).rows;
}

export type Period = 'year' | 'quarter' | 'month' | 'custom';
/** The first and last day of a period around today (custom keeps the given days). */
export function periodRange(p: Period, today: string, custom?: { from: string; to: string }): { from: string; to: string } {
  const y = today.slice(0, 4);
  const m = Number(today.slice(5, 7));
  if (p === 'month') return { from: `${today.slice(0, 7)}-01`, to: today };
  if (p === 'quarter')
    return {
      from: `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`,
      to: today,
    };
  if (p === 'custom' && custom) return custom;
  return { from: `${y}-01-01`, to: today };
}

/** The months touched by a range ("2026-10", …), at most the last 12, each with its first and last day inside the range. */
export function monthsOf(from: string, to: string) {
  const out: { key: string; from: string; to: string }[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const endKey = to.slice(0, 7);
  for (let i = 0; i < 240; i++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > endKey) break;
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    out.push({
      key,
      from: key === from.slice(0, 7) ? from : `${key}-01`,
      to: key === endKey ? to : last,
    });
    m += 1;
    if (m > 12) ((m = 1), (y += 1));
  }
  return out.slice(-12);
}

export const BUDGET_TEXT: Record<string, [string, string]> = {
  warn: ['Sắp hết ngân sách', 'wait'],
  over: ['Vượt ngân sách', 'bad'],
};
