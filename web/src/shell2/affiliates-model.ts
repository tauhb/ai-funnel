import { fmtMoney } from '../i18n';
import { defaultCurrency } from '../i18n/regional';

/**
 * Cộng tác viên of the new frame (AffiliatesHome.tsx, AffiliatePayout.tsx): the rows the API returns and their words.
 * Data: server/modules/affiliates.ts (programs, affiliates with their numbers, commissions pending → approved → paid, payouts).
 */

export interface Program {
  id: string;
  name: string;
  slug: string;
  active: number;
  commission_type: 'percent' | 'fixed';
  commission_value: number;
  attribution: 'first' | 'last';
  cookie_days: number;
  recurring: number;
  payout_threshold_cents: number;
  hold_days: number;
  landing_url: string;
  public_signup: number;
  auto_approve: number;
  terms: string;
  portal_url: string;
  signup_url: string;
  affiliates: number;
}

export interface Affiliate {
  id: string;
  program_id: string;
  program_name: string;
  contact_id?: string | null;
  name: string;
  display_name: string;
  email: string;
  code: string;
  status: 'active' | 'pending' | 'blocked';
  payout_method: 'sepa' | 'paypal';
  iban: string;
  bic: string;
  paypal_email: string;
  notes: string;
  link: string;
  portal_url: string;
  clicks: number;
  leads: number;
  sales: number;
  revenue_cents: number;
  pending_cents: number;
  approved_cents: number;
  paid_cents: number;
  payable_cents: number;
  payout_threshold_cents: number;
  created_at: string;
}

export interface Commission {
  id: string;
  affiliate_id: string;
  affiliate_display: string;
  code: string;
  contact_id?: string | null;
  customer_name: string;
  customer_email?: string | null;
  invoice_number?: string | null;
  kind: string;
  base_cents: number;
  amount_cents: number;
  currency: string;
  status: string;
  note: string;
  payout_id?: string | null;
  created_at: string;
}

export interface Payout {
  id: string;
  affiliate_id: string;
  affiliate_display: string;
  email: string;
  amount_cents: number;
  currency: string;
  method: 'sepa' | 'paypal';
  reference: string;
  status: 'open' | 'paid';
  created_at: string;
  paid_at?: string | null;
  commissions: number;
  has_iban: number;
  has_paypal: number;
}

export interface Overview {
  programs: number;
  affiliates: number;
  pending_affiliates: number;
  clicks: number;
  leads: number;
  sales: number;
  revenue_cents: number;
  pending_cents: number;
  approved_cents: number;
  paid_cents: number;
}

/** Money without decimals in VND (and whole units elsewhere too: these are summaries). */
export const money = (cents: number, currency = defaultCurrency()) => fmtMoney(cents || 0, currency || defaultCurrency(), currency === 'VND' || !currency ? { maximumFractionDigits: 0 } : {});
export const num = (n: number) => (n || 0).toLocaleString('vi-VN');

/** [label, tone of .t2-st] */
export const AFF_STATUS: Record<string, readonly [string, string]> = {
  active: ['Hoạt động', 'ok'],
  pending: ['Chờ duyệt', 'wait'],
  blocked: ['Đã chặn', 'bad'],
};
export const COM_STATUS: Record<string, readonly [string, string]> = {
  pending: ['Chờ duyệt', 'wait'],
  approved: ['Chờ trả', 'ok'],
  paid: ['Đã trả', ''],
  reversed: ['Đã huỷ', 'bad'],
};
export const KIND: Record<string, string> = { sale: 'Đơn hàng', recurring: 'Gia hạn gói', clawback: 'Trừ lại (hoàn tiền)', manual: 'Ghi có tay' };
export const METHOD = (m: string, german: boolean) => (m === 'paypal' ? 'PayPal' : german ? 'SEPA' : 'Chuyển khoản');

export type ComFilter = 'pending' | 'approved' | 'paid' | 'reversed' | '';
export const COM_TABS: readonly (readonly [ComFilter, string])[] = [
  ['pending', 'Chờ duyệt'],
  ['approved', 'Chờ trả'],
  ['paid', 'Đã trả'],
  ['reversed', 'Đã huỷ'],
  ['', 'Tất cả'],
];

export type Tab = 'affiliates' | 'commissions' | 'payouts' | 'programs';
export const TABS: readonly (readonly [Tab, string])[] = [
  ['affiliates', 'Cộng tác viên'],
  ['commissions', 'Hoa hồng'],
  ['payouts', 'Chi trả'],
  ['programs', 'Chương trình'],
];
export const tabOf = (t?: string): Tab => (TABS.some(([k]) => k === t) ? (t as Tab) : 'affiliates');

/** What the affiliate earned in all (pending + approved + paid). */
export const earned = (a: Pick<Affiliate, 'pending_cents' | 'approved_cents' | 'paid_cents'>) => a.pending_cents + a.approved_cents + a.paid_cents;
/** Still owed: waiting for approval or approved, not paid yet. */
export const owed = (a: Pick<Affiliate, 'pending_cents' | 'approved_cents'>) => a.pending_cents + a.approved_cents;

/** "20% doanh thu" / "1.500.000 ₫ mỗi đơn" */
export const ruleText = (p: Pick<Program, 'commission_type' | 'commission_value'>) =>
  p.commission_type === 'fixed' ? `${money(p.commission_value)} mỗi đơn` : `${String(p.commission_value).replace('.', ',')}% doanh thu`;
/** The program's terms in one line. */
export const termsText = (p: Program) =>
  [ruleText(p), `lượt nhấp ${p.attribution === 'first' ? 'đầu' : 'cuối'}`, `cookie ${p.cookie_days} ngày`, p.recurring ? 'cả kỳ gia hạn' : '', `chi từ ${money(p.payout_threshold_cents)}`].filter(Boolean).join(' · ');

/** The payout period: the month in progress, "12/2026" (the server writes it into the transfer reference). */
export const periodText = (d = new Date()) => `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

/** First letter for the round avatar. */
export const initial = (name: string) => (name.trim().split(/\s+/).pop() ?? '?').slice(0, 1).toUpperCase();
