/** Pure helpers of the Cơ hội screen (shell v2) – kept apart so the tests can run them without a browser. */

export interface Deal {
  id: string;
  name: string;
  value: number;
  currency: string;
  stage_id: string;
  contact_id: string;
  pipeline_id?: string;
  status?: string;
  /** The customer's name as people read it (server: contactName, family name first in Vietnamese). */
  contact_name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  assigned_to?: string | null;
  lost_reason?: string;
  expected_close_date?: string | null;
  stage_changed_at?: string | null;
  created_at?: string;
}

export interface Stage {
  id: string;
  name: string;
  color?: string | null;
  probability?: number | null;
}

export interface Pipeline {
  id: string;
  name: string;
  stages: Stage[];
  open_count: number;
  lost_reasons?: string[] | null;
  lost_reason_options?: string[];
}

/** Whole days the expected close date lies behind `today` (YYYY-MM-DD); 0 when not late or none. */
export function daysLate(d: Pick<Deal, 'expected_close_date'>, today: string): number {
  const e = d.expected_close_date?.slice(0, 10);
  if (!e || e >= today) return 0;
  return Math.round((Date.parse(today) - Date.parse(e)) / 864e5);
}

/** Whole days a deal has been in its stage (since it last moved, or since it was made). */
export function daysInStage(d: Pick<Deal, 'stage_changed_at' | 'created_at'>, now = Date.now()): number {
  const since = Date.parse(d.stage_changed_at || d.created_at || '');
  return Number.isNaN(since) ? 0 : Math.max(0, Math.floor((now - since) / 864e5));
}

/**
 * The deals of each stage (in the pipeline's order), their sum in `currency` and, apart, the sums in other currencies
 * (amounts in different currencies are never added up).
 */
export function columns(stages: Stage[], deals: Deal[], currency: string) {
  return stages.map((s) => {
    const list = deals.filter((d) => d.stage_id === s.id);
    const other: Record<string, number> = {};
    let sum = 0;
    for (const d of list) {
      const c = d.currency || currency;
      if (c === currency) sum += d.value || 0;
      else other[c] = (other[c] ?? 0) + (d.value || 0);
    }
    return { ...s, deals: list, sum, other };
  });
}

/** The stage next to `stageId` in direction `dir` (keyboard move), or undefined at the edge. */
export function neighbour(stages: { id: string }[], stageId: string, dir: -1 | 1): string | undefined {
  const i = stages.findIndex((s) => s.id === stageId);
  return i < 0 ? undefined : stages[i + dir]?.id;
}

/** The letter on a person's avatar: the given name's first letter – the last word in a Vietnamese name ("Nguyễn Thảo Vy" → V). */
export function avatarLetter(name: string | undefined | null): string {
  const w = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  const pick = w.length ? (w[w.length - 1].includes('@') ? w[0] : w[w.length - 1]) : '';
  return (pick[0] ?? '?').toLocaleUpperCase('vi-VN');
}

/** The pipeline to open: the one asked for (link or last choice), else the one with the most open deals. '' = every pipeline. */
export function pickPipeline<P extends { id: string; open_count?: number }>(list: P[], wanted: string, allowAll: boolean): P | null {
  if (wanted === '' && allowAll) return null;
  return list.find((p) => p.id === wanted) ?? [...list].sort((a, b) => (b.open_count ?? 0) - (a.open_count ?? 0))[0] ?? null;
}

export type Status = 'open' | 'won' | 'lost' | 'all';
export const STATUS_LABEL: Record<string, string> = { open: 'Đang mở', won: 'Đã thắng', lost: 'Đã thua', abandoned: 'Bỏ dở', all: 'Tất cả' };

/** Columns of the list: five by default, the rest behind "+". */
export const DEFAULT_COLS = ['name', 'contact_name', 'stage_id', 'value', 'assigned_to'];
export const EXTRA_COLS: [string, string][] = [
  ['pipeline_id', 'Quy trình'],
  ['status', 'Trạng thái'],
  ['expected_close_date', 'Ngày chốt dự kiến'],
  ['stage_changed_at', 'Ngày ở giai đoạn'],
  ['contact_phone', 'Điện thoại'],
  ['contact_email', 'Email'],
  ['contact_company', 'Công ty'],
  ['tags', 'Thẻ'],
  ['source', 'Nguồn'],
  ['lost_reason', 'Lý do thua'],
  ['created_at', 'Ngày tạo'],
  ['updated_at', 'Ngày sửa'],
];

/** Show or hide a column; the default five keep their place, extras follow in the order of EXTRA_COLS, custom ones last. */
export function toggleColumn(cols: string[], key: string): string[] {
  if (cols.includes(key)) return cols.length > 1 ? cols.filter((c) => c !== key) : cols;
  const order = [...DEFAULT_COLS, ...EXTRA_COLS.map(([k]) => k)];
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  return [...cols, key].sort((a, b) => rank(a) - rank(b));
}

/** The query string of GET /api/opportunities for the board, the list and the CSV export. */
export function dealQuery(o: { pipeline?: string; status: Status; q: string; sort?: string; filters?: unknown[] }): string {
  const p = new URLSearchParams({ status: o.status });
  if (o.pipeline) p.set('pipeline_id', o.pipeline);
  if (o.q.trim()) p.set('q', o.q.trim());
  if (o.sort) p.set('sort', o.sort);
  if (o.filters?.length) p.set('filters', JSON.stringify(o.filters));
  return p.toString();
}
