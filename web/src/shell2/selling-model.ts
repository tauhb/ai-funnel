/** Pure helpers of the Bán hàng pages (Selling.tsx). */

export interface QuoteRow {
  kind: 'quote' | 'estimate';
  id: string;
  number: string;
  name: string;
  contact_id: string | null;
  title: string;
  total_cents: number;
  currency: string;
  status: string;
  at: string;
  valid_until: string | null;
  /** Deal quotes only: which version of the offer this is, and whether its deposit or full payment came in */
  revision?: number;
  paid?: boolean;
}

export const QUOTE_STATE: Record<string, [string, 'ok' | 'wait' | 'bad' | '']> = {
  draft: ['Bản nháp', ''],
  sent: ['Đã gửi', 'wait'],
  viewed: ['Khách đã xem', 'wait'],
  accepted: ['Đã chấp nhận', 'ok'],
  paid: ['Đã chấp nhận', 'ok'],
  declined: ['Từ chối', 'bad'],
  expired: ['Hết hạn', 'bad'],
};

/** The quote to chase first: one the customer opened without answering, else the one sent longest ago. */
export function quoteToChase(rows: QuoteRow[]): { row: QuoteRow; viewed: boolean } | null {
  const viewed = rows.filter((r) => r.status === 'viewed').sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  if (viewed) return { row: viewed, viewed: true };
  const sent = rows.filter((r) => r.status === 'sent').sort((a, b) => (a.at < b.at ? -1 : 1))[0];
  return sent ? { row: sent, viewed: false } : null;
}

export interface OrderRow {
  id: string;
  number: string;
  name: string;
  email: string;
  items: { name: string; variant?: string; qty: number }[];
  total_cents: number;
  currency: string;
  status: string;
  fulfilment: string;
  cod?: boolean;
  created_at: string;
}
export type OrderTab = 'todo' | 'shipping' | 'all';

export const PAY_STATE: Record<string, [string, 'ok' | 'wait' | 'bad' | '']> = {
  pending: ['Chờ thanh toán', 'wait'],
  paid: ['Đã thu', 'ok'],
  cancelled: ['Đã hủy', ''],
  refunded: ['Đã hoàn tiền', 'bad'],
};
export const SHIP_STATE: Record<string, [string, 'ok' | 'wait' | 'bad' | '']> = {
  unfulfilled: ['Chưa gửi', 'wait'],
  processing: ['Đang đóng gói', 'wait'],
  shipped: ['Đang giao', 'wait'],
  delivered: ['Đã giao', 'ok'],
  returned: ['Giao không thành', 'bad'],
  cancelled: ['Đã hủy', ''],
};

/** The delivery state shown for an order; null while there is nothing to deliver yet (unpaid or cancelled). */
export const shipState = (o: Pick<OrderRow, 'status' | 'fulfilment' | 'cod'>) => (o.status === 'paid' || (o.cod && o.status === 'pending') ? (SHIP_STATE[o.fulfilment] ?? null) : null);

/** What a tab shows: to do = paid and not sent, or waiting for the money. */
export function ordersOf(rows: OrderRow[], tab: OrderTab): OrderRow[] {
  if (tab === 'all') return rows;
  if (tab === 'shipping') return rows.filter((o) => (o.status === 'paid' || (o.cod && o.status === 'pending')) && o.fulfilment === 'shipped');
  return rows.filter((o) => (o.status === 'pending' && o.fulfilment !== 'shipped') || (o.status === 'paid' && ['unfulfilled', 'processing'].includes(o.fulfilment)));
}

/** "Serum B5 × 2, Kem chống nắng và 1 món khác". */
export function itemsLine(items: OrderRow['items']): string {
  const head = items.slice(0, 2).map((i) => `${i.name}${i.qty > 1 ? ` × ${i.qty}` : ''}`);
  const rest = items.length - head.length;
  return head.join(', ') + (rest > 0 ? ` và ${rest} món khác` : '');
}

/** "450.000", "450 000 ₫" → 45000000 cents. Null when it is not a price. Currencies with cents take "12,50" or "12.50". */
export function parsePrice(text: string, currency: string): number | null {
  const t = text.trim();
  if (currency === 'VND') {
    const d = t.replace(/[.,\s₫đ]/gi, '');
    return /^\d{1,13}$/.test(d) ? Number(d) * 100 : null;
  }
  const n = t.replace(/\s/g, '').replace(',', '.');
  return /^\d{1,10}(\.\d{1,2})?$/.test(n) ? Math.round(Number(n) * 100) : null;
}
export const priceText = (cents: number, currency: string) => (currency === 'VND' ? Math.round(cents / 100).toLocaleString('vi-VN') : (cents / 100).toFixed(2).replace('.', ','));

/** How the money came in, in the owner's words (older rows carry upstream's German). */
export function methodLabel(method: string, auto: boolean): string {
  const m = method.trim().toLowerCase();
  if (m.includes('vietqr')) return 'VietQR';
  if (['überweisung', 'ueberweisung', 'bank transfer', 'transfer', 'bank', 'chuyển khoản'].includes(m)) return 'Chuyển khoản';
  if (['karte', 'card', 'kreditkarte', 'thẻ'].includes(m)) return 'Thẻ';
  if (['lastschrift', 'sepa-lastschrift', 'sepa'].includes(m)) return 'Ghi nợ tự động';
  if (['bar', 'cash', 'tiền mặt'].includes(m)) return 'Tiền mặt';
  if (m.includes('gutschein') || m.includes('gift')) return 'Thẻ quà tặng';
  return method || (auto ? 'Thanh toán online' : 'Ghi tay');
}

/** "2 phễu, 3 form, 5 quy trình" – only what is in it. */
export function contentsLine(s: Record<string, unknown>): string {
  const parts = (
    [
      ['funnels', 'phễu và website'],
      ['forms', 'form'],
      ['calendars', 'lịch'],
      ['workflows', 'quy trình'],
      ['pipelines', 'quy trình bán'],
      ['templates', 'mẫu tin'],
      ['courses', 'khóa học'],
    ] as const
  )
    .filter(([k]) => Number(s[k]) > 0)
    .map(([k, l]) => `${Number(s[k])} ${l}`);
  return parts.slice(0, 4).join(', ') || 'Trống';
}
