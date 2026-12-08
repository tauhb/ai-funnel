import type { IconName } from '../icons';
/** Pure helpers of the Báo cáo page (shell v2) – kept apart so the tests can run them without a browser. */

/** Where the last seven days stand: "cao nhất 10 tuần", "thấp nhất 10 tuần", "nhiều hơn / ít hơn tuần trước", or nothing. */
export function standing(weeks: number[]): string {
  const last = weeks[weeks.length - 1];
  const before = weeks.slice(0, -1);
  if (!before.some((n) => n > 0) || !last) return '';
  if (before.every((n) => last > n)) return `cao nhất ${weeks.length} tuần`;
  if (before.every((n) => last < n)) return `thấp nhất ${weeks.length} tuần`;
  const prev = before[before.length - 1];
  return last > prev ? 'nhiều hơn tuần trước' : last < prev ? 'ít hơn tuần trước' : 'bằng tuần trước';
}

/** Round axis steps (0 … top) that hold `max`: at most four lines; whole numbers. */
export function ticks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((f) => f * pow).find((v) => v >= raw && (v >= 10 || Number.isInteger(v))) ?? 10 * pow);
  const out = [0];
  while (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

const dec = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
/** "850", "12 N", "2,5 Tr", "1,2 Tỷ" – the short amounts of the axis. */
export function shortNum(n: number): string {
  if (n >= 1e9) return `${dec(n / 1e9)} Tỷ`;
  if (n >= 1e6) return `${dec(n / 1e6)} Tr`;
  if (n >= 1e4) return `${dec(n / 1e3)} N`;
  return dec(n);
}

/** "02/12" */
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const OUTCOME: Record<string, string> = { showed: 'Khách đã đến', noshow: 'Khách không đến', cancelled: 'Đã hủy', confirmed: 'Chưa ghi kết quả' };

export type ReportTab = 'contacts' | 'revenue' | 'appointments' | 'staff';
export const REPORT_TABS: [ReportTab, string][] = [
  ['contacts', 'Khách & nguồn'],
  ['revenue', 'Doanh thu'],
  ['appointments', 'Lịch hẹn'],
  ['staff', 'Nhân viên'],
];

// --- Báo cáo v2: range, key numbers, standard reports -----------------------------------------------------------------

/** A range as the report engine takes it: a preset key or whole days (inclusive). */
export type Range = string | { from: string; to: string };

/** The four choices at the top of the home page; "custom" opens the two date fields. */
export const QUICK_RANGES: [string, string][] = [
  ['last_7_days', '7 ngày'],
  ['last_30_days', '30 ngày'],
  ['this_month', 'Tháng này'],
  ['custom', 'Tùy chọn'],
];

/** The time unit of a trend for a range: days up to ~6 weeks, then weeks, then months. */
export function bucketFor(range: Range, now = new Date()): 'day' | 'week' | 'month' {
  let days = 30;
  if (typeof range === 'object') days = (Date.parse(range.to) - Date.parse(range.from)) / 864e5 + 1;
  else if (/^(today|yesterday|this_week|last_week|last_7_days|last_30_days|this_month|last_month)$/.test(range)) days = 30;
  else if (/^(last_90_days|this_quarter|last_quarter)$/.test(range)) days = 90;
  else if (range === 'this_year') days = (now.getTime() - new Date(now.getFullYear(), 0, 1).getTime()) / 864e5;
  else days = 365;
  return days <= 45 ? 'day' : days <= 120 ? 'week' : 'month';
}

/** "01/12" for a day or week key (YYYY-MM-DD), "12/2026" for a month key (YYYY-MM); other keys as they are. */
export function bucketText(key: string): string {
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (m) return `${m[3]}/${m[2]}`;
  m = /^(\d{4})-(\d{2})$/.exec(key);
  if (m) return `${m[2]}/${m[1]}`;
  return key;
}

/** Change against the period before, in whole per cent; null when there is nothing to compare with. */
export function change(cur: number | null | undefined, prev: number | null | undefined): number | null {
  if (cur == null || prev == null || !prev) return null;
  return Math.round(((cur - prev) / Math.abs(prev)) * 100);
}

/** "+12%", "−8%", "±0%". */
export function changeText(n: number): string {
  return n > 0 ? `+${n}%` : n < 0 ? `−${Math.abs(n)}%` : '±0%';
}

export type Fmt = 'number' | 'money' | 'percent' | 'minutes';

/** One key number of the home page: a measure of a report source, counted over the range. */
export interface Kpi {
  key: string;
  label: string;
  source: string;
  measure: string;
  date?: string;
  fmt: Fmt;
  /** A rise is bad news (red). */
  down?: boolean;
  /** The standard report it opens. */
  report: string;
}

export const KPIS: Kpi[] = [
  { key: 'revenue', label: 'Doanh thu', source: 'invoices', measure: 'calc:paid_amount', date: 'paid_at', fmt: 'money', report: 'revenue' },
  { key: 'contacts', label: 'Khách mới', source: 'contacts', measure: 'count', fmt: 'number', report: 'contacts' },
  { key: 'won', label: 'Cơ hội thắng', source: 'opportunities', measure: 'calc:won_value', date: 'won_at', fmt: 'money', report: 'deals' },
  { key: 'appointments', label: 'Lịch hẹn', source: 'appointments', measure: 'count', fmt: 'number', report: 'appointments' },
  { key: 'calls', label: 'Cuộc gọi', source: 'calls', measure: 'count', fmt: 'number', report: 'calls' },
];

/** A ready-made report: a trend of its first measure and a breakdown by one field, both over the chosen range. */
export interface Standard {
  key: string;
  label: string;
  icon: IconName;
  source: string;
  measures: string[];
  fmts: Fmt[];
  /** The field of the breakdown table, and the table's title. */
  dim: string;
  by: string;
  /** Short column names of the table's measures (the engine's own are long). */
  cols: string[];
  /** The date field of the range and the trend (the source's own when left out). */
  date?: string;
  /** The breakdown from another source (revenue per product comes from the invoice lines). */
  table?: { source: string; measures: string[]; dim: string; date?: string; filters?: { field: string; op: string; value?: unknown }[] };
}

export const STANDARD: Standard[] = [
  { key: 'revenue', label: 'Doanh thu', icon: 'invoices', source: 'invoices', measures: ['calc:paid_amount'], fmts: ['money'], dim: 'status', by: 'Theo sản phẩm', cols: ['Doanh thu', 'Số lượng'], date: 'paid_at', table: { source: 'invoice_items', measures: ['calc:paid_revenue', 'sum:qty'], dim: 'product', date: 'paid_at', filters: [{ field: 'status', op: 'eq', value: 'paid' }] } },
  { key: 'contacts', label: 'Khách hàng', icon: 'contacts', source: 'contacts', measures: ['count', 'calc:deal_rate', 'calc:customer_rate'], fmts: ['number', 'percent', 'percent'], dim: 'source', by: 'Theo nguồn', cols: ['Khách mới', 'Thành cơ hội', 'Thành khách mua'] },
  { key: 'deals', label: 'Cơ hội', icon: 'opportunities', source: 'opportunities', measures: ['count', 'calc:won_value', 'calc:win_rate'], fmts: ['number', 'money', 'percent'], dim: 'stage', by: 'Theo giai đoạn', cols: ['Cơ hội', 'Giá trị thắng', 'Tỉ lệ thắng'] },
  { key: 'ads', label: 'Quảng cáo & nguồn', icon: 'ads', source: 'attribution', measures: ['count', 'calc:visitors', 'calc:contacts'], fmts: ['number', 'number', 'number'], dim: 'campaign', by: 'Theo chiến dịch', cols: ['Lượt chạm', 'Người truy cập', 'Khách hàng'] },
  { key: 'calls', label: 'Cuộc gọi', icon: 'phone', source: 'calls', measures: ['count', 'calc:answer_rate', 'calc:minutes'], fmts: ['number', 'percent', 'minutes'], dim: 'user', by: 'Theo nhân viên', cols: ['Cuộc gọi', 'Tỉ lệ nghe máy', 'Phút gọi'] },
  { key: 'appointments', label: 'Lịch hẹn', icon: 'calendars', source: 'appointments', measures: ['count', 'calc:show_rate', 'calc:cancel_rate'], fmts: ['number', 'percent', 'percent'], dim: 'status', by: 'Theo kết quả', cols: ['Lịch hẹn', 'Tỉ lệ đến', 'Tỉ lệ hủy'] },
  { key: 'email', label: 'Email & tin nhắn', icon: 'email', source: 'messages', measures: ['count', 'calc:open_rate', 'calc:click_rate'], fmts: ['number', 'percent', 'percent'], dim: 'channel', by: 'Theo kênh', cols: ['Tin nhắn', 'Tỉ lệ mở', 'Tỉ lệ nhấp'] },
];

/** Reports read from /api/reports/overview (fixed 30 days): the staff table and who paid most. */
export const OVERVIEW_REPORTS: [string, string, IconName][] = [
  ['staff', 'Nhân viên', 'community'],
  ['payers', 'Khách trả nhiều nhất', 'trophy'],
];

/** Scale of a chart axis: 0 … a round top, about four lines. */
export function axisTop(max: number): number {
  const t = ticks(max);
  return t[t.length - 1];
}

export const VISIBLE: Record<string, string> = { private: 'Chỉ tôi', team: 'Cả nhóm', admins: 'Mọi admin' };

const WEEKDAY = ['thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy', 'Chủ nhật'];
/** "Thứ Hai hằng tuần, 8:00" – when a schedule sends. */
export function scheduleText(s: { frequency: string; weekday: number; monthday: number; hour: number }): string {
  const at = `${s.hour}:00`;
  if (s.frequency === 'daily') return `Hằng ngày, ${at}`;
  if (s.frequency === 'weekly') return `${WEEKDAY[(s.weekday || 1) - 1]} hằng tuần, ${at}`.replace(/^./, (c) => c.toUpperCase());
  return `Ngày ${s.monthday} hằng tháng, ${at}`;
}

/** A draft handed from a report to the builder ("Sửa trong trình dựng" of a ready-made report). */
let draft: { config: unknown; title: string } | null = null;
export const setBuilderDraft = (d: { config: unknown; title: string } | null) => void (draft = d);
export const takeBuilderDraft = () => {
  const d = draft;
  draft = null;
  return d;
};
