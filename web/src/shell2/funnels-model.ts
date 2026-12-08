/** Phễu & website in the new frame (FunnelsHome.tsx): pure helpers for the list, tested in tests/shell2-funnels-model.test.ts. */

export type Kind = 'all' | 'funnel' | 'website';
export type Sort = 'recent' | 'name' | 'visitors';

export interface FunnelRow {
  id: string;
  name: string;
  kind: 'funnel' | 'website';
  slug?: string;
  url: string;
  pages: number;
  views: number;
  domain?: string | null;
  domain_status?: { status: string; message?: string };
  updated_at: string;
  created_at?: string;
  cover?: { title?: string; sub?: string; button?: string; image?: string };
}

export interface FunnelStats {
  visitors: number;
  conversions: number;
  conv_rate: number;
}

export const KINDS: [Kind, string][] = [
  ['all', 'Tất cả'],
  ['funnel', 'Phễu'],
  ['website', 'Website'],
];

export const SORTS: [Sort, string][] = [
  ['recent', 'Mới sửa'],
  ['name', 'Tên'],
  ['visitors', 'Nhiều khách'],
];

/** The start templates of "Trống" (server/modules/funnels.ts TEMPLATES). */
export const STARTS: [string, string][] = [
  ['leadmagnet', 'Thu lead (đăng ký + cảm ơn)'],
  ['booking', 'Đặt lịch hẹn'],
  ['website', 'Website (trang chủ + trang pháp lý)'],
  ['blank', 'Trống'],
];

export const DOMAIN_STATE: Record<string, [string, 'ok' | 'wait' | 'bad']> = {
  active: ['HTTPS đang chạy', 'ok'],
  pending_dns: ['chờ DNS', 'wait'],
  pending: ['đang thiết lập', 'wait'],
  unverified: ['chưa xác minh', 'wait'],
  error: ['lỗi tên miền', 'bad'],
};

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

/** Search (name, domain, address; without diacritics), the kind and the order. */
export function shownFunnels(rows: FunnelRow[], opts: { q: string; kind: Kind; sort: Sort; stats: Map<string, FunnelStats> }): FunnelRow[] {
  const q = fold(opts.q.trim());
  const out = rows.filter((r) => (opts.kind === 'all' || r.kind === opts.kind) && (!q || fold(`${r.name} ${r.domain ?? ''} ${r.url}`).includes(q)));
  if (opts.sort === 'name') out.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  else if (opts.sort === 'visitors') out.sort((a, b) => (opts.stats.get(b.id)?.visitors ?? 0) - (opts.stats.get(a.id)?.visitors ?? 0));
  else out.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return out;
}

export function kindCounts(rows: FunnelRow[]): Record<Kind, number> {
  const c: Record<Kind, number> = { all: rows.length, funnel: 0, website: 0 };
  for (const r of rows) c[r.kind === 'website' ? 'website' : 'funnel']++;
  return c;
}

/** "5,2%" (one decimal under 10 %), "—" without visitors. */
export function rateText(s?: FunnelStats): string {
  if (!s || !s.visitors) return '—';
  const p = s.conv_rate * 100;
  return `${p.toLocaleString('vi-VN', { maximumFractionDigits: p < 10 ? 1 : 0 })}%`;
}

/** One of six shades of the accent for each site's preview, in the order the sites were made: neighbours differ, a site keeps its shade. */
export function huesOf(rows: Pick<FunnelRow, 'id' | 'created_at'>[]): Map<string, number> {
  const byAge = [...rows].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? '') || a.id.localeCompare(b.id));
  return new Map(byAge.map((r, i) => [r.id, i % 6]));
}

/** The address without the protocol, for the card. */
export const hostOf = (r: FunnelRow) => r.domain || r.url.replace(/^https?:\/\//, '').replace(/\/$/, '');
