/** Pure helpers of Sản phẩm & dịch vụ (ProductsBoard.tsx) and Đơn hàng (OrdersBoard.tsx) of shell v2. */
import { parsePrice, priceText } from './selling-model';
export { parsePrice };

export type Tone = 'ok' | 'wait' | 'bad' | '';

// --- products ----------------------------------------------------------------------------------------------------------

export interface ProductRow {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  currency: string;
  tax_rate: number | null;
  recurring: 'month' | 'year' | null;
  active: boolean;
  payment_link: string | null;
  sold30: number;
  stock: number | null;
  low: boolean;
  /** store fields (GET /api/billing/products?all=1) */
  kind?: 'physical' | 'digital' | 'gift_card';
  in_store?: boolean;
  published?: boolean;
  image?: string | null;
  collection_ids?: string[];
  variants?: number;
  allow_backorder?: boolean;
}

export type ProductType = 'physical' | 'digital' | 'gift_card' | 'service' | 'recurring';
export const TYPE_LABEL: Record<ProductType, string> = {
  physical: 'Hàng hóa',
  digital: 'Sản phẩm số',
  gift_card: 'Thẻ quà tặng',
  service: 'Dịch vụ',
  recurring: 'Định kỳ',
};

/** What a product is: a recurring price first, then the store kind; a product that never went to the store is a service. */
export function productType(p: Pick<ProductRow, 'recurring' | 'kind' | 'in_store' | 'stock'>): ProductType {
  if (p.recurring) return 'recurring';
  if (p.in_store && p.kind) return p.kind;
  return p.stock !== null && p.stock !== undefined ? 'physical' : 'service';
}
export const typeText = (p: Pick<ProductRow, 'recurring' | 'kind' | 'in_store' | 'stock'>) =>
  p.recurring === 'month' ? 'Định kỳ tháng' : p.recurring === 'year' ? 'Định kỳ năm' : TYPE_LABEL[productType(p)];

export type ProductState = 'on' | 'low' | 'out' | 'hidden' | 'off';
export const PRODUCT_STATE: Record<ProductState, [string, Tone]> = {
  on: ['Đang bán', 'ok'],
  low: ['Sắp hết', 'wait'],
  out: ['Hết hàng', 'bad'],
  hidden: ['Ẩn khỏi shop', ''],
  off: ['Ngừng bán', ''],
};
export function productState(p: Pick<ProductRow, 'active' | 'stock' | 'low' | 'in_store' | 'published' | 'allow_backorder'>): ProductState {
  if (!p.active) return 'off';
  if (p.stock !== null && p.stock !== undefined && p.stock <= 0 && !p.allow_backorder) return 'out';
  if (p.low) return 'low';
  if (p.in_store && !p.published) return 'hidden';
  return 'on';
}

export interface ProductFilter {
  q: string;
  types: ProductType[];
  states: ProductState[];
  collections: string[];
}
export const NO_PRODUCT_FILTER: ProductFilter = { q: '', types: [], states: [], collections: [] };
export const productFilterCount = (f: ProductFilter) => f.types.length + f.states.length + f.collections.length;

/** Search (name and description, without diacritics) and the chips of "Lọc"; products off sale only when asked for. */
export function filterProducts(rows: ProductRow[], f: ProductFilter): ProductRow[] {
  const q = fold(f.q.trim());
  return rows.filter((p) => {
    const st = productState(p);
    if (f.states.length ? !f.states.includes(st) : st === 'off') return false;
    if (f.types.length && !f.types.includes(productType(p))) return false;
    if (f.collections.length && !f.collections.some((c) => p.collection_ids?.includes(c))) return false;
    return !q || fold(`${p.name} ${p.description}`).includes(q);
  });
}

/** "đơn hàng" → "don hang": search that forgives missing diacritics. */
export const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd');

/** Lines "Tên; Giá" (or tab / comma before the price) pasted from a sheet → products to create; bad lines come back by number. */
export function parseImport(text: string, currency: string): { rows: { name: string; price_cents: number }[]; bad: number[] } {
  const rows: { name: string; price_cents: number }[] = [];
  const bad: number[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t) return;
    const m = t.match(/^(.+?)\s*[;\t|]\s*([\d.,\s₫đ]+)\s*(?:₫|đ|vnd)?$/i) ?? t.match(/^(.+?),\s*([\d.\s]+)\s*(?:₫|đ|vnd)?$/i);
    const cents = m ? parsePrice(m[2], currency) : null;
    if (!m || cents === null || !m[1].trim()) return void bad.push(i + 1);
    rows.push({ name: m[1].trim().slice(0, 200), price_cents: cents });
  });
  return { rows, bad };
}

export const centsText = (cents: number | null | undefined, currency: string) => (cents === null || cents === undefined ? '' : priceText(cents, currency));

// --- orders ------------------------------------------------------------------------------------------------------------

export interface OrderLine {
  name: string;
  variant?: string;
  sku?: string;
  qty: number;
  total_cents?: number;
}
export interface Order {
  id: string;
  number: string;
  name: string;
  contact_name?: string;
  contact_id?: string | null;
  email: string;
  items: OrderLine[];
  total_cents: number;
  refunded_cents?: number;
  currency: string;
  status: 'pending' | 'paid' | 'cancelled' | 'refunded' | string;
  fulfilment: 'unfulfilled' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | string;
  tracking_number?: string;
  phone?: string;
  /** cash on delivery: sent before it is paid */
  cod?: boolean;
  confirmed_at?: string | null;
  created_at: string;
}
type StateOf = Pick<Order, 'status' | 'fulfilment' | 'refunded_cents' | 'cod' | 'confirmed_at'>;
/** A cash-on-delivery order whose money has not come yet. */
export const codOpen = (o: Pick<Order, 'cod' | 'status'>) => !!o.cod && o.status === 'pending';

export type OrderTab = 'new' | 'working' | 'done' | 'refunded' | 'carts';
export const ORDER_TABS: [OrderTab, string][] = [
  ['new', 'Mới'],
  ['working', 'Đang xử lý'],
  ['done', 'Đã giao'],
  ['refunded', 'Hoàn tiền'],
  ['carts', 'Giỏ bỏ dở'],
];

/** Which tab an order sits in; cancelled orders in none (they show under Lọc → Đã hủy). */
export function orderTab(o: StateOf): Exclude<OrderTab, 'carts'> | null {
  if (o.status === 'refunded' || (o.refunded_cents ?? 0) > 0) return 'refunded';
  if (codOpen(o)) return o.fulfilment === 'unfulfilled' ? 'new' : 'working';
  if (o.status === 'pending') return 'new';
  if (o.status !== 'paid') return null;
  if (o.fulfilment === 'unfulfilled') return 'new';
  if (o.fulfilment === 'processing' || o.fulfilment === 'shipped') return 'working';
  if (o.fulfilment === 'delivered') return 'done';
  return null;
}

/** The one pill of a row: payment first while it matters, then the delivery. */
export function orderState(o: StateOf): [string, Tone] {
  if (o.fulfilment === 'returned') return ['Giao không thành', 'bad'];
  if (o.status === 'cancelled') return ['Đã hủy', ''];
  if (o.status === 'refunded') return ['Đã hoàn tiền', 'bad'];
  if (codOpen(o)) return [o.fulfilment === 'shipped' ? 'Đang giao, chờ thu tiền' : o.fulfilment === 'processing' ? 'Đang đóng gói' : o.confirmed_at ? 'Chờ gửi' : 'Chờ xác nhận', 'wait'];
  if (o.status === 'pending') return ['Chờ thanh toán', 'wait'];
  if ((o.refunded_cents ?? 0) > 0) return ['Hoàn một phần', 'bad'];
  return (
    ({ unfulfilled: ['Chờ gửi', 'wait'], processing: ['Đang đóng gói', 'wait'], shipped: ['Đang giao', 'wait'], delivered: ['Đã giao', 'ok'], cancelled: ['Đã hủy', ''] }) as Record<string, [string, Tone]>
  )[o.fulfilment] ?? [o.fulfilment, ''];
}
export const PAY_LABEL: Record<string, [string, Tone]> = {
  pending: ['Chờ thanh toán', 'wait'],
  paid: ['Đã thu tiền', 'ok'],
  cancelled: ['Đã hủy', ''],
  refunded: ['Đã hoàn tiền', 'bad'],
};
export const SHIP_LABEL: Record<string, [string, Tone]> = {
  unfulfilled: ['Chờ gửi', 'wait'],
  processing: ['Đang đóng gói', 'wait'],
  shipped: ['Đang giao', 'wait'],
  delivered: ['Đã giao', 'ok'],
  cancelled: ['Không giao', ''],
};

export type PayFilter = 'pending' | 'paid' | 'refunded' | 'cancelled';
export interface OrderFilter {
  q: string;
  pay: PayFilter[];
  days: number;
}
export const NO_ORDER_FILTER: OrderFilter = { q: '', pay: [], days: 0 };
export const orderFilterOn = (f: OrderFilter) => !!f.q.trim() || f.pay.length > 0 || f.days > 0;

/** A search or a filter looks at every order (cancelled ones too); otherwise the tab decides. */
export function ordersOf(rows: Order[], tab: OrderTab, f: OrderFilter, now = Date.now()): Order[] {
  if (!orderFilterOn(f)) return rows.filter((o) => orderTab(o) === tab);
  const q = fold(f.q.trim());
  const since = f.days ? now - f.days * 864e5 : 0;
  return rows.filter((o) => {
    if (f.pay.length && !f.pay.includes(o.status as PayFilter)) return false;
    if (since && Date.parse(o.created_at) < since) return false;
    return !q || fold(`${o.number} ${o.contact_name ?? ''} ${o.name} ${o.email} ${o.phone ?? ''} ${o.tracking_number ?? ''}`).includes(q);
  });
}
export function tabCounts(rows: Order[]): Record<Exclude<OrderTab, 'carts'>, number> {
  const n = { new: 0, working: 0, done: 0, refunded: 0 };
  for (const o of rows) {
    const t = orderTab(o);
    if (t) n[t]++;
  }
  return n;
}

/** "Serum B5 × 2, Kem chống nắng và 1 món khác". */
export function itemsLine(items: OrderLine[]): string {
  const head = items.slice(0, 2).map((i) => `${i.name}${i.qty > 1 ? ` × ${i.qty}` : ''}`);
  const rest = items.length - head.length;
  return head.join(', ') + (rest > 0 ? ` và ${rest} món khác` : '');
}

/** The first letter of a name for the round avatar ("Nguyễn Thị Mai" → "M": Vietnamese names are called by the last word). */
export const initial = (name?: string | null) => (name?.trim().split(/\s+/).pop()?.[0] ?? '?').toUpperCase();

// --- parcels (ShopShipping.tsx) --------------------------------------------------------------------------------------------------

export interface Parcel {
  id: string;
  order_id: string;
  code: string;
  status_label: string;
  phase: 'unknown' | 'waiting' | 'moving' | 'back' | 'delivered' | 'returned' | 'cancelled' | 'trouble';
  active: boolean;
  test: boolean;
  cod_cents: number;
  cod_remote_cents: number;
  cod_state: '' | 'held' | 'late' | 'transferred';
  fee_cents: number;
  reason: string;
  issue: string;
  expected_at: string | null;
  ended_at: string | null;
  transferred_at: string | null;
  error: string;
  tracking_url: string;
}
export const parcelPill = (p: Pick<Parcel, 'phase' | 'status_label'>): [string, Tone] => [p.status_label, p.phase === 'delivered' ? 'ok' : p.phase === 'cancelled' ? '' : ['back', 'returned', 'trouble'].includes(p.phase) ? 'bad' : 'wait'];
export const codText = (p: Pick<Parcel, 'cod_state'>, lateDays: number): [string, Tone] => (p.cod_state === 'transferred' ? ['Đã chuyển', 'ok'] : p.cod_state === 'late' ? [`Quá ${lateDays} ngày`, 'bad'] : ['GHN đang giữ', 'wait']);

// --- the store tabs (ShopStore.tsx) ---------------------------------------------------------------------------------------------

export type ShopTab = 'orders' | 'products' | 'collections' | 'coupons' | 'reviews' | 'shipping' | 'site' | 'settings';
export const SHOP_TABS: [ShopTab, string, string][] = [
  ['orders', 'Đơn hàng', 'shop'],
  ['shipping', 'Giao hàng', 'shop/shipping'],
  ['products', 'Trên cửa hàng', 'shop/products'],
  ['collections', 'Bộ sưu tập', 'shop/collections'],
  ['coupons', 'Mã giảm giá', 'shop/coupons'],
  ['reviews', 'Đánh giá', 'shop/reviews'],
  ['site', 'Website', 'shop/site'],
  ['settings', 'Thiết lập', 'shop/settings'],
];
export const STORE_KIND: Record<string, string> = { physical: 'Hàng giao tận nơi', digital: 'Hàng số (không giao)', gift_card: 'Thẻ quà tặng' };

/** An amount as people type it: whole đồng for VND ("150.000" or "150000"), otherwise with a decimal comma. */
export const amountIn = (cents: number | null | undefined, cur: string) => (cents == null ? '' : cur === 'VND' ? String(Math.round(cents / 100)) : (cents / 100).toFixed(2).replace('.', ','));
export function amountOut(s: string): number | null {
  const v = String(s ?? '').replace(/[€₫đ\s]/gi, '').replace(/\./g, '').replace(',', '.');
  if (!v) return null;
  const n = Math.round(Number(v) * 100);
  return Number.isFinite(n) ? n : null;
}

export interface Coupon {
  id: string;
  code: string;
  kind: 'percent' | 'amount';
  value: number;
  min_order_cents: number;
  max_uses: number | null;
  expires_at: string | null;
  active: boolean;
  uses: number;
}
/** "10% cho đơn từ 300.000 ₫" */
export const couponText = (c: Pick<Coupon, 'kind' | 'value' | 'min_order_cents'>, money: (cents: number) => string) =>
  `${c.kind === 'percent' ? `${c.value}%` : money(c.value)}${c.min_order_cents ? ` cho đơn từ ${money(c.min_order_cents)}` : ''}`;
export function couponState(c: Pick<Coupon, 'active' | 'expires_at' | 'max_uses' | 'uses'>, now = Date.now()): [string, Tone] {
  if (!c.active) return ['Đang tắt', ''];
  if (c.expires_at && Date.parse(c.expires_at) < now) return ['Hết hạn', 'bad'];
  if (c.max_uses !== null && c.uses >= c.max_uses) return ['Hết lượt', 'bad'];
  return ['Đang chạy', 'ok'];
}

const COUNTRY_VI: Record<string, string> = {
  VN: 'Việt Nam', TH: 'Thái Lan', SG: 'Singapore', MY: 'Malaysia', KH: 'Campuchia', LA: 'Lào', JP: 'Nhật Bản', KR: 'Hàn Quốc', AU: 'Úc', US: 'Mỹ',
  GB: 'Anh', DE: 'Đức', AT: 'Áo', CH: 'Thuỵ Sĩ', FR: 'Pháp', NL: 'Hà Lan', BE: 'Bỉ', IT: 'Ý', ES: 'Tây Ban Nha', PL: 'Ba Lan', CZ: 'Séc', DK: 'Đan Mạch',
  SE: 'Thuỵ Điển', FI: 'Phần Lan', NO: 'Na Uy', IE: 'Ireland', PT: 'Bồ Đào Nha', GR: 'Hy Lạp', HU: 'Hungary', LU: 'Luxembourg',
};
/** A delivery country in Vietnamese where known, else the server's name, else the code. */
export const countryName = (code: string, names: Record<string, string> = {}) => COUNTRY_VI[code] ?? names[code] ?? code;
