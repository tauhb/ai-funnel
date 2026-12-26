import type { Tone } from './shop-model';
import { localYmd } from '../format';

/** Thẻ quà tặng of shell v2 (GiftCardsHome.tsx, GiftCardIssue.tsx): the card as /api/gift-cards gives it, labels and small helpers. */

export type GcState = 'active' | 'used' | 'expired' | 'disabled';

export interface GiftCard {
  id: string;
  code: string;
  code_masked: string;
  initial_cents: number;
  balance_cents: number;
  available_cents: number;
  currency: string;
  status: 'active' | 'disabled';
  state: GcState;
  expires_at: string | null;
  contact_id: string | null;
  contact_name: string;
  contact_email: string;
  recipient_name: string;
  recipient_email: string;
  message: string;
  source: string;
  order_id: string | null;
  note: string;
  created_at: string;
}

export interface GcList {
  cards: GiftCard[];
  count: number;
  outstanding_cents: number;
  live_count: number;
  used_month_cents: number;
  currency: string;
}

export interface GcLine {
  id: string;
  kind: 'issue' | 'redeem' | 'refund' | 'adjust';
  amount_cents: number;
  ref_type: string;
  ref_id: string;
  note: string;
  created_at: string;
}

export interface GcFull extends GiftCard {
  ledger: GcLine[];
  holds: { ref: string; amount_cents: number; expires_at: string }[];
}

export const STATE: Record<GcState, readonly [string, Tone]> = {
  active: ['Còn hiệu lực', 'ok'],
  used: ['Đã dùng hết', ''],
  expired: ['Hết hạn', 'wait'],
  disabled: ['Đã khóa', 'bad'],
};

export const KIND: Record<GcLine['kind'], string> = { issue: 'Phát hành', redeem: 'Đã dùng', refund: 'Hoàn lại', adjust: 'Điều chỉnh' };

export const SOURCE: Record<string, string> = { manual: 'Phát hành tay', store: 'Bán online' };

/** Where a ledger line came from, in words. */
export function refText(l: GcLine): string {
  // The server writes technical notes in German for payments ("Zahlung <ref>") and refunds ("Erstattung"): not shown.
  if (l.note && l.note !== 'Erstattung' && !l.note.startsWith('Zahlung ')) return l.note;
  if (l.ref_type === 'manual' && l.ref_id) return l.ref_id;
  if (l.ref_type === 'invoice') return 'Trả hóa đơn';
  if (l.ref_type === 'store_order') return 'Đơn hàng online';
  if (l.ref_type === 'booking') return 'Đặt lịch';
  if (l.kind === 'refund') return 'Hoàn tiền';
  return '';
}

export type GcTab = 'active' | 'used' | 'expired' | 'disabled' | 'all';
export const TABS: [GcTab, string][] = [
  ['active', 'Còn hiệu lực'],
  ['used', 'Đã dùng hết'],
  ['expired', 'Hết hạn'],
  ['disabled', 'Đã khóa'],
  ['all', 'Tất cả'],
];

/** Who the card is for: the linked contact (contactName on the server), else the recipient's name or e-mail. */
export const holder = (c: Pick<GiftCard, 'contact_name' | 'recipient_name' | 'recipient_email'>) => c.contact_name || c.recipient_name || c.recipient_email || '';

export function matches(c: GiftCard, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  const code = s.replace(/[^a-z0-9]/g, '');
  return (!!code && c.code.toLowerCase().replace(/-/g, '').includes(code)) || [c.contact_name, c.recipient_name, c.recipient_email, c.contact_email, c.note].some((x) => (x || '').toLowerCase().includes(s));
}

/** "500.000" or "50,5" typed in the vi-VN way → cents (dots group thousands, a comma is the decimal mark). */
export function parseAmount(v: string): number {
  const t = v.replace(/[\s.₫đ€]/gi, '').replace(',', '.');
  if (!t || !/^\d+(\.\d{0,2})?$/.test(t)) return 0;
  return Math.round(Number(t) * 100);
}

/** dd/mm, with the year when it is not this year (an expiry is often next year). */
export function dayText(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  const dm = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  return d.getFullYear() === new Date().getFullYear() ? dm : `${dm}/${d.getFullYear()}`;
}

/** YYYY-MM-DD for <input type="date">, n months from today. */
export function monthsAhead(n: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + n);
  return localYmd(d);
}
