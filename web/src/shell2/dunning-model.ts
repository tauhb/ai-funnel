import { money } from './payment-plans-model';

/**
 * Nhắc nợ of the new frame (DunningHome.tsx): the rows of /api/dunning… (server/modules/dunning.ts, dunning-invoices.ts),
 * one list of what is overdue (failed subscription/instalment payments = cases, and overdue invoices), and the reminder
 * sequence of the settings told as plain steps (services/dunning-model.ts DunningSettings).
 */

export interface Case {
  id: string;
  contact_id: string | null;
  product_id: string | null;
  product_name: string;
  stripe_invoice: string;
  plan_subscription_id: string | null;
  status: 'open' | 'failed' | 'recovered' | 'closed';
  amount_cents: number;
  currency: string;
  attempts: number;
  next_attempt_at: string | null;
  first_failed_at: string;
  last_failed_at: string;
  access_paused: boolean;
  final_at: string | null;
  recovered_at: string | null;
  closed_reason: string;
  reason: string;
  contact: { id: string | null; name: string; email: string };
}
export interface CaseDetail extends Case {
  events: { at: string; kind: string; detail: string }[];
}

export interface OverdueInvoice {
  id: string;
  number: string;
  title: string;
  total_cents: number;
  currency: string;
  due_at: string;
  days_overdue: number;
  url: string;
  contact: { id: string | null; name: string; company: string };
  level: number;
  level_label: string;
  last_status: string | null;
  last_sent_at: string | null;
  next_label: string | null;
  next_total_cents: number;
  held: boolean;
}

export interface Notice {
  id: string;
  invoice_id: string;
  invoice_number: string;
  label: string;
  level: number;
  status: 'pending' | 'sent' | 'failed' | 'dismissed' | 'canceled' | string;
  subject: string;
  body: string;
  principal_cents: number;
  prior_fee_cents: number;
  fee_cents: number;
  interest_cents: number;
  interest_rate: number;
  flat_fee_cents: number;
  total_cents: number;
  currency: string;
  deadline_at: string | null;
  days_overdue: number;
  sent_at: string | null;
  error: string;
  pdf_url: string;
  contact: { id: string | null; name: string; company: string };
}

export interface Overview {
  cases: { open: number; failed: number; recovered_30d: number; at_risk_cents: number; recovered_cents: number };
  notices: { pending: number; sent_30d: number };
  stripe: { connected: boolean };
  settings: { sub_enabled: boolean; invoice_mode: 'off' | 'approval' | 'auto' };
}

export interface SubSettings {
  enabled: boolean;
  retry_mode: 'stripe' | 'own';
  retry_days: number[];
  reminder_days: number[];
  send_sms: boolean;
  final_after_days: number;
  access_on_final: 'pause' | 'keep';
  cancel_on_final: boolean;
  billing_method: 'setup' | 'portal';
  link_days: number;
  [k: string]: unknown;
}
export interface Level {
  key: string;
  label: string;
  days: number;
  fee_cents: number;
  deadline_days: number;
  subject: string;
  body: string;
}
export interface InvSettings {
  mode: 'off' | 'approval' | 'auto';
  levels: Level[];
  interest: { enabled: boolean; base_rate: number; b2c_margin: number; b2b_margin: number; from_level: number; customer_type: 'auto' | 'b2c' | 'b2b' };
  b2b_flat_fee_cents: number;
  flat_fee_from_level: number;
  carry_fees: boolean;
  min_gap_days: number;
  min_amount_cents: number;
  sms: boolean;
}
export interface Settings {
  sub: SubSettings;
  inv: InvSettings;
}

// --- one list of what is overdue -------------------------------------------------------------------------------------------

export type RowKind = 'case' | 'invoice';
export interface Row {
  key: string;
  kind: RowKind;
  id: string;
  name: string;
  what: string;
  sub: string;
  amount: number;
  currency: string;
  since: string;
  days: number;
  step: readonly [string, string];
  done: boolean;
  pending: boolean;
}

const DAY = 864e5;
const daysSince = (iso: string, now: Date) => Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / DAY));

export const CASE_STATE: Record<Case['status'], readonly [string, string]> = {
  open: ['Đang thu lại', 'wait'],
  failed: ['Thu thất bại', 'bad'],
  recovered: ['Đã thu được', 'ok'],
  closed: ['Đã đóng', ''],
};

export function caseRow(c: Case, now = new Date()): Row {
  const step: readonly [string, string] = c.status === 'open' ? [`Đang thu lại · lần ${c.attempts}`, 'wait'] : CASE_STATE[c.status];
  return {
    key: `c-${c.id}`,
    kind: 'case',
    id: c.id,
    name: c.contact?.name || 'Chưa gắn khách',
    what: c.product_name || 'Gói đăng ký',
    sub: c.plan_subscription_id ? 'Trả góp' : 'Gói đăng ký',
    amount: c.amount_cents,
    currency: c.currency,
    since: c.first_failed_at,
    days: daysSince(c.first_failed_at, now),
    step,
    done: c.status === 'recovered' || c.status === 'closed',
    pending: false,
  };
}

export function invoiceRow(i: OverdueInvoice): Row {
  const step: readonly [string, string] = i.held
    ? ['Dừng nhắc', '']
    : i.last_status === 'pending'
      ? [`Chờ duyệt: ${i.level_label}`, 'wait']
      : i.next_label
        ? [i.level ? `Đã gửi ${i.level_label}` : 'Chưa nhắc', i.level >= 2 ? 'bad' : 'wait']
        : ['Đã nhắc đủ bước', 'bad'];
  return {
    key: `i-${i.id}`,
    kind: 'invoice',
    id: i.id,
    name: i.contact?.name || i.contact?.company || 'Chưa gắn khách',
    what: `Hóa đơn ${i.number}`,
    sub: i.title || 'Hóa đơn',
    amount: i.total_cents,
    currency: i.currency,
    since: i.due_at,
    days: i.days_overdue,
    step,
    done: false,
    pending: i.last_status === 'pending',
  };
}

export type Filter = '' | 'subs' | 'invoices' | 'pending' | 'done';
export const FILTERS: [Filter, string][] = [
  ['', 'Đang quá hạn'],
  ['subs', 'Gói & trả góp'],
  ['invoices', 'Hóa đơn'],
  ['pending', 'Chờ duyệt'],
  ['done', 'Đã xử lý'],
];
export function matches(r: Row, f: Filter): boolean {
  if (f === 'done') return r.done;
  if (r.done) return false;
  if (f === 'subs') return r.kind === 'case';
  if (f === 'invoices') return r.kind === 'invoice';
  if (f === 'pending') return r.pending;
  return true;
}

// --- the reminder sequence in plain words --------------------------------------------------------------------------------

export type SwitchKey = { kind: 'remind'; day: number } | { kind: 'retry'; day: number } | { kind: 'sms' } | { kind: 'pause' } | { kind: 'cancel' } | { kind: 'inv-sms' } | { kind: 'interest' } | { kind: 'carry' };
export interface PlainStep {
  key: string;
  when: string;
  text: string;
  detail?: string;
  on: boolean;
  sw?: SwitchKey;
  level?: number;
}

const dayText = (d: number) => (d === 0 ? 'Ngay khi lỗi' : `Sau ${d} ngày`);

/**
 * The steps after a failed subscription or instalment payment. `known` are reminder/retry days switched off during this visit,
 * so their row stays (with the switch off) and can be switched on again.
 */
export function subSteps(s: SubSettings, known: { remind: number[]; retry: number[] } = { remind: [], retry: [] }): PlainStep[] {
  const out: (PlainStep & { day: number; order: number })[] = [];
  const remind = [...new Set([...s.reminder_days, ...known.remind])].sort((a, b) => a - b);
  remind.forEach((d, i) =>
    out.push({ key: `r${d}`, day: d, order: 1, when: dayText(d), text: i === 0 && d === s.reminder_days[0] ? 'Gửi email kèm link để khách tự cập nhật thẻ' : 'Nhắc lại qua email', detail: s.send_sms ? 'kèm SMS' : undefined, on: s.reminder_days.includes(d), sw: { kind: 'remind', day: d } }),
  );
  if (s.retry_mode === 'stripe') out.push({ key: 'retry', day: 0.5, order: 2, when: 'Trong lúc chờ', text: 'Stripe tự thu lại vài lần (Smart Retries)', on: true });
  else
    [...new Set([...s.retry_days, ...known.retry])]
      .sort((a, b) => a - b)
      .forEach((d) => out.push({ key: `t${d}`, day: d, order: 0, when: dayText(d), text: 'Tự thu lại khoản tiền', on: s.retry_days.includes(d), sw: { kind: 'retry', day: d } }));
  out.push({ key: 'sms', day: 0.6, order: 3, when: 'Mỗi lần nhắc', text: 'Gửi thêm SMS', on: s.send_sms, sw: { kind: 'sms' } });
  const finalDay = s.final_after_days || 9999;
  out.push({ key: 'pause', day: finalDay, order: 4, when: s.final_after_days ? `Sau ${s.final_after_days} ngày` : 'Khi Stripe ngừng thu', text: 'Tạm dừng quyền truy cập của khách', detail: 'mở lại ngay khi khách trả', on: s.access_on_final === 'pause', sw: { kind: 'pause' } });
  out.push({ key: 'cancel', day: finalDay, order: 5, when: s.final_after_days ? `Sau ${s.final_after_days} ngày` : 'Khi Stripe ngừng thu', text: 'Hủy gói trên Stripe', on: s.cancel_on_final, sw: { kind: 'cancel' } });
  return out.sort((a, b) => a.day - b.day || a.order - b.order).map(({ day: _d, order: _o, ...x }) => x);
}

/** The letters for an overdue invoice: each level with its day, fee and deadline, then the extras. */
export function invSteps(s: InvSettings, currency: string): PlainStep[] {
  const steps: PlainStep[] = s.levels.map((l, i) => ({
    key: l.key,
    level: i,
    when: `Quá hạn ${l.days} ngày`,
    text: `Gửi “${l.label}”`,
    detail: [l.fee_cents ? `phí ${money(l.fee_cents, currency)}` : 'không phí', `hạn trả ${l.deadline_days} ngày`, s.interest.enabled && i + 1 >= s.interest.from_level ? 'tính lãi chậm trả' : ''].filter(Boolean).join(' · '),
    on: s.mode !== 'off',
  }));
  steps.push({ key: 'inv-sms', when: 'Mỗi lần nhắc', text: 'Báo thêm qua SMS', on: s.sms, sw: { kind: 'inv-sms' } });
  steps.push({ key: 'interest', when: `Từ bước ${s.interest.from_level}`, text: 'Tính lãi chậm trả', on: s.interest.enabled, sw: { kind: 'interest' } });
  steps.push({ key: 'carry', when: 'Từ bước 2', text: 'Cộng dồn phí nhắc của các thư trước', on: s.carry_fees !== false, sw: { kind: 'carry' } });
  return steps;
}

/** The settings after one switch was flipped. */
export function flip(st: Settings, sw: SwitchKey): Settings {
  const sub = { ...st.sub };
  const inv = { ...st.inv };
  const toggle = (list: number[], d: number) => (list.includes(d) ? list.filter((x) => x !== d) : [...list, d].sort((a, b) => a - b));
  if (sw.kind === 'remind') sub.reminder_days = toggle(sub.reminder_days, sw.day);
  if (sw.kind === 'retry') sub.retry_days = toggle(sub.retry_days, sw.day);
  if (sw.kind === 'sms') sub.send_sms = !sub.send_sms;
  if (sw.kind === 'pause') sub.access_on_final = sub.access_on_final === 'pause' ? 'keep' : 'pause';
  if (sw.kind === 'cancel') sub.cancel_on_final = !sub.cancel_on_final;
  if (sw.kind === 'inv-sms') inv.sms = !inv.sms;
  if (sw.kind === 'interest') inv.interest = { ...inv.interest, enabled: !inv.interest.enabled };
  if (sw.kind === 'carry') inv.carry_fees = inv.carry_fees === false;
  return { sub, inv };
}

export const EVENT: Record<string, string> = {
  opened: 'Thanh toán lỗi, mở hồ sơ nhắc',
  failed: 'Thanh toán lỗi',
  reminder: 'Đã gửi nhắc',
  retry: 'Đã thử thu lại',
  final: 'Thu thất bại hẳn',
  recovered: 'Đã thu được',
  closed: 'Đã đóng',
  access_off: 'Tạm dừng quyền truy cập',
  access_on: 'Mở lại quyền truy cập',
  card_updated: 'Khách đã cập nhật thẻ',
};

export const NOTICE_STATE: Record<string, readonly [string, string]> = {
  pending: ['Chờ duyệt', 'wait'],
  sent: ['Đã gửi', 'ok'],
  failed: ['Gửi lỗi', 'bad'],
  dismissed: ['Đã bỏ', ''],
  canceled: ['Đã rút', ''],
};

export const numList = (s: string) => [...new Set(s.split(/[\s,;]+/).filter(Boolean).map(Number).filter((x) => Number.isFinite(x) && x >= 0))].sort((a, b) => a - b);
