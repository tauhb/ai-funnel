import { fmtMoney } from '../i18n';
import { defaultCurrency } from '../i18n/regional';

/**
 * Trả góp of the new frame (PaymentPlansHome.tsx): the rows of /api/payment-plans… (server/modules/creator-plans.ts) and the
 * pure helpers – the schedule of a purchase (the first instalment is paid at checkout, the next ones one interval apart, as
 * server/services/creator-plans.ts scheduleOf), the next due day, what counts as overdue, and the words.
 */

export interface Plan {
  id: string;
  product_id: string;
  name: string;
  installments: number;
  interval: 'week' | 'month';
  interval_count: number;
  amount_cents: number;
  first_amount_cents: number | null;
  on_default: 'pause' | 'revoke' | 'keep';
  active: boolean;
  label: string;
  total_cents: number;
  currency: string;
  purchases: number;
  running: number;
  completed: number;
  defaulted: number;
}

export interface Purchase {
  id: string;
  plan_id: string | null;
  product_id: string;
  product_name: string;
  contact_id: string | null;
  contact?: { id: string | null; name: string; email: string };
  plan_name: string;
  installments: number;
  amount_cents: number;
  first_amount_cents: number | null;
  currency: string;
  interval: 'week' | 'month';
  interval_count: number;
  on_default: 'pause' | 'revoke' | 'keep';
  status: 'active' | 'completed' | 'defaulted' | 'canceled';
  access: 'active' | 'paused' | 'revoked';
  paid_count: number;
  paid_cents: number;
  failed_count: number;
  last_failed_at: string | null;
  started_at: string;
  completed_at: string | null;
  defaulted_at: string | null;
  default_reason: string;
  total_cents: number;
  open_cents: number;
  label: string;
}

export interface PurchaseDetail extends Purchase {
  payments: { id: string; number: number; amount_cents: number; invoice_id: string | null; paid_at: string }[];
  jobs: { kind: string; status: string; attempts: number; error: string; next_at: string }[];
}

export interface Product {
  id: string;
  name: string;
  price_cents: number;
  currency: string;
  tax_rate: number | null;
  recurring: string | null;
}

export const money = (cents: number, currency = defaultCurrency()) => fmtMoney(cents || 0, currency || defaultCurrency(), (currency || defaultCurrency()) === 'VND' ? { maximumFractionDigits: 0 } : {});
export const num = (n: number) => (n || 0).toLocaleString('vi-VN');

/** The same day a number of weeks or months later (the 31st of a short month becomes its last day, like Stripe). */
export function addPeriod(start: Date, interval: 'week' | 'month', n: number): Date {
  if (interval === 'week') return new Date(start.getTime() + n * 7 * 864e5);
  const d = new Date(start);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d;
}

type Terms = Pick<Purchase, 'installments' | 'interval' | 'interval_count' | 'amount_cents' | 'first_amount_cents'>;

/** Each instalment: number, due day and amount. */
export function scheduleOf(p: Terms, start: Date): { n: number; at: Date; amount_cents: number }[] {
  return Array.from({ length: p.installments }, (_, i) => ({ n: i + 1, at: addPeriod(start, p.interval, i * p.interval_count), amount_cents: i === 0 ? (p.first_amount_cents ?? p.amount_cents) : p.amount_cents }));
}

export const totalOf = (p: Terms) => (p.first_amount_cents ?? p.amount_cents) + (p.installments - 1) * p.amount_cents;

/** The next instalment still to pay (null when the plan has ended). */
export function nextDue(p: Purchase): { n: number; at: Date; amount_cents: number } | null {
  if (p.status === 'completed' || p.status === 'canceled' || p.paid_count >= p.installments) return null;
  return scheduleOf(p, new Date(p.started_at))[p.paid_count] ?? null;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Overdue: Stripe gave up (defaulted), or an instalment's day has passed without the payment. */
export function isOverdue(p: Purchase, today = new Date()): boolean {
  if (p.status === 'defaulted') return true;
  const n = nextDue(p);
  return !!n && p.status === 'active' && startOfDay(n.at) < startOfDay(today);
}

/** Due within the next `days` days (today included), not overdue. */
export function dueSoon(p: Purchase, days = 7, today = new Date()): boolean {
  const n = nextDue(p);
  if (!n || p.status !== 'active' || isOverdue(p, today)) return false;
  const diff = (startOfDay(n.at) - startOfDay(today)) / 864e5;
  return diff >= 0 && diff <= days;
}

export type Filter = '' | 'active' | 'soon' | 'overdue' | 'completed' | 'ended';
export const FILTERS: [Filter, string][] = [
  ['', 'Tất cả'],
  ['active', 'Đang trả'],
  ['soon', 'Sắp đến hạn'],
  ['overdue', 'Quá hạn'],
  ['completed', 'Đã xong'],
  ['ended', 'Đã dừng'],
];
export function matches(p: Purchase, f: Filter, today = new Date()): boolean {
  if (f === 'active') return p.status === 'active';
  if (f === 'soon') return dueSoon(p, 7, today);
  if (f === 'overdue') return isOverdue(p, today);
  if (f === 'completed') return p.status === 'completed';
  if (f === 'ended') return p.status === 'canceled';
  return true;
}

/** [text, tone] of the status pill (t2-st ok | wait | bad). */
export function statusOf(p: Purchase, today = new Date()): readonly [string, string] {
  if (p.status === 'completed') return ['Đã xong', 'ok'];
  if (p.status === 'canceled') return ['Đã dừng', ''];
  if (isOverdue(p, today)) return ['Quá hạn', 'bad'];
  if (dueSoon(p, 7, today)) return ['Sắp đến hạn', 'wait'];
  return ['Đang trả', 'ok'];
}

export const ACCESS: Record<string, string> = { active: 'Đang có quyền truy cập', paused: 'Quyền truy cập tạm dừng', revoked: 'Đã thu hồi quyền truy cập' };
export const ON_DEFAULT: [Plan['on_default'], string, string][] = [
  ['pause', 'Tạm dừng quyền truy cập', 'Mở lại ngay khi khách trả tiếp'],
  ['revoke', 'Thu hồi quyền truy cập', 'Khách mất quyền vào khóa học / sản phẩm'],
  ['keep', 'Giữ quyền truy cập', 'Chỉ báo cho bạn biết'],
];
export const REASON: Record<string, string> = { payment_failed: 'Không thu được kỳ thanh toán', unpaid: 'Stripe ngừng thu', canceled: 'Khách hủy', by_admin: 'Bạn đã dừng trả góp' };

/** "hằng tháng", "mỗi 2 tuần" */
export function everyText(interval: 'week' | 'month', n: number): string {
  if (interval === 'week') return n === 1 ? 'hằng tuần' : `mỗi ${n} tuần`;
  return n === 1 ? 'hằng tháng' : n === 12 ? 'hằng năm' : `mỗi ${n} tháng`;
}

/** "3 kỳ × 1.997.000 ₫ hằng tháng" – with a deposit "4.500.000 ₫ + 3 kỳ × 2.500.000 ₫ hằng tháng". */
export function termsText(p: Terms, currency: string): string {
  const every = everyText(p.interval, p.interval_count);
  if (p.first_amount_cents && p.first_amount_cents !== p.amount_cents) return `${money(p.first_amount_cents, currency)} + ${p.installments - 1} kỳ × ${money(p.amount_cents, currency)} ${every}`;
  return `${p.installments} kỳ × ${money(p.amount_cents, currency)} ${every}`;
}

/** First letter of the name for the round badge. */
export const initial = (name: string) => (name.trim().split(/\s+/).pop()?.[0] ?? '?').toUpperCase();

/** What is wrong with a plan being written (empty = fine); mirrors cleanPlan on the server. */
export function planProblem(f: { product?: Product; installments: number; interval: 'week' | 'month'; interval_count: number; amount: number | null; first: number | null; firstText: string }, minCents: number): string {
  if (!f.product) return 'Chọn một sản phẩm bán một lần.';
  if (!(f.installments >= 2 && f.installments <= 60)) return 'Số kỳ: từ 2 đến 60.';
  if (!(f.interval_count >= 1 && f.interval_count <= (f.interval === 'week' ? 52 : 12))) return f.interval === 'week' ? 'Khoảng cách: 1 đến 52 tuần.' : 'Khoảng cách: 1 đến 12 tháng.';
  if (f.amount === null || f.amount < minCents) return `Mỗi kỳ ít nhất ${money(minCents, f.product.currency)}.`;
  if (f.firstText.trim() && (f.first === null || f.first < minCents)) return `Kỳ đầu ít nhất ${money(minCents, f.product.currency)} – hoặc để trống.`;
  return '';
}
