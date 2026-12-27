import { describe, expect, it } from 'vitest';
import { couponState, filterProducts, NO_ORDER_FILTER, NO_PRODUCT_FILTER, orderState, orderTab, ordersOf, parseImport, productState, productType, tabCounts, typeText, type Order, type ProductRow } from '../web/src/shell2/shop-model';

const p = (x: Partial<ProductRow>): ProductRow => ({ id: 'p', name: 'Serum', description: '', price_cents: 0, currency: 'VND', tax_rate: null, recurring: null, active: true, payment_link: null, sold30: 0, stock: null, low: false, ...x });
const o = (x: Partial<Order>): Order => ({ id: 'o', number: 'ML-1', name: '', email: '', items: [], total_cents: 0, currency: 'VND', status: 'paid', fulfilment: 'unfulfilled', created_at: new Date().toISOString(), ...x });

describe('Sản phẩm', () => {
  it('type: recurring first, then the store kind, else stock means goods and nothing means a service', () => {
    expect(productType(p({ recurring: 'month', in_store: true, kind: 'digital' }))).toBe('recurring');
    expect(typeText(p({ recurring: 'year' }))).toBe('Định kỳ năm');
    expect(productType(p({ in_store: true, kind: 'gift_card' }))).toBe('gift_card');
    expect(productType(p({ stock: 3 }))).toBe('physical');
    expect(productType(p({}))).toBe('service');
  });
  it('state: off, sold out unless backorders, low, hidden from the store', () => {
    expect(productState(p({ active: false, stock: 0 }))).toBe('off');
    expect(productState(p({ stock: 0 }))).toBe('out');
    expect(productState(p({ stock: 0, allow_backorder: true }))).toBe('on');
    expect(productState(p({ stock: 2, low: true }))).toBe('low');
    expect(productState(p({ in_store: true, published: false }))).toBe('hidden');
  });
  it('filter: search without diacritics, chips, products off sale only when asked for', () => {
    const rows = [p({ id: 'a', name: 'Kem chống nắng' }), p({ id: 'b', name: 'Son kem', active: false }), p({ id: 'c', name: 'Tư vấn', collection_ids: ['k1'] })];
    expect(filterProducts(rows, { ...NO_PRODUCT_FILTER, q: 'chong nang' }).map((r) => r.id)).toEqual(['a']);
    expect(filterProducts(rows, NO_PRODUCT_FILTER).map((r) => r.id)).toEqual(['a', 'c']);
    expect(filterProducts(rows, { ...NO_PRODUCT_FILTER, states: ['off'] }).map((r) => r.id)).toEqual(['b']);
    expect(filterProducts(rows, { ...NO_PRODUCT_FILTER, collections: ['k1'] }).map((r) => r.id)).toEqual(['c']);
  });
  it('import: "name; price" lines, bad lines by number', () => {
    expect(parseImport('Serum C; 450.000\n\nKem\t320 000 ₫\nSon kem; abc', 'VND')).toEqual({
      rows: [
        { name: 'Serum C', price_cents: 45_000_000 },
        { name: 'Kem', price_cents: 32_000_000 },
      ],
      bad: [4],
    });
  });
});

describe('Đơn hàng', () => {
  it('tabs: new = unpaid or waiting to go out, working = packing or on the way, refunds incl. partial, cancelled in none', () => {
    expect(orderTab(o({ status: 'pending' }))).toBe('new');
    expect(orderTab(o({}))).toBe('new');
    expect(orderTab(o({ fulfilment: 'shipped' }))).toBe('working');
    expect(orderTab(o({ fulfilment: 'delivered' }))).toBe('done');
    expect(orderTab(o({ fulfilment: 'delivered', refunded_cents: 100 }))).toBe('refunded');
    expect(orderTab(o({ status: 'cancelled', fulfilment: 'cancelled' }))).toBeNull();
    expect(tabCounts([o({}), o({ status: 'refunded' }), o({ fulfilment: 'processing' })])).toEqual({ new: 1, working: 1, done: 0, refunded: 1 });
  });
  it('pill: payment while it matters, then delivery', () => {
    expect(orderState(o({ status: 'pending' }))[0]).toBe('Chờ thanh toán');
    expect(orderState(o({ fulfilment: 'shipped' }))).toEqual(['Đang giao', 'wait']);
    expect(orderState(o({ fulfilment: 'delivered' }))).toEqual(['Đã giao', 'ok']);
    expect(orderState(o({ refunded_cents: 5 }))[0]).toBe('Hoàn một phần');
  });
  it('a search or filter looks at every order, cancelled ones too', () => {
    const old = new Date(Date.now() - 40 * 864e5).toISOString();
    const rows = [o({ id: '1', number: 'ML-1', contact_name: 'Nguyễn Thị Mai' }), o({ id: '2', number: 'ML-2', status: 'cancelled', fulfilment: 'cancelled', created_at: old })];
    expect(ordersOf(rows, 'new', NO_ORDER_FILTER).map((r) => r.id)).toEqual(['1']);
    expect(ordersOf(rows, 'new', { ...NO_ORDER_FILTER, q: 'thi mai' }).map((r) => r.id)).toEqual(['1']);
    expect(ordersOf(rows, 'new', { ...NO_ORDER_FILTER, pay: ['cancelled'] }).map((r) => r.id)).toEqual(['2']);
    expect(ordersOf(rows, 'new', { ...NO_ORDER_FILTER, days: 30 }).map((r) => r.id)).toEqual(['1']);
  });
});

describe('cash on delivery and discount codes', () => {
  const cod = (fulfilment: string, more: Partial<Order> = {}) => o({ status: 'pending', fulfilment, cod: true, confirmed_at: null, ...more });
  it('waits for the call, then for the money – never shown as an unpaid online order', () => {
    expect(orderTab(cod('unfulfilled'))).toBe('new');
    expect(orderTab(cod('shipped'))).toBe('working');
    expect(orderState(cod('unfulfilled'))[0]).toBe('Chờ xác nhận');
    expect(orderState(cod('unfulfilled', { confirmed_at: 'x' }))[0]).toBe('Chờ gửi');
    expect(orderState(cod('shipped'))[0]).toBe('Đang giao, chờ thu tiền');
    expect(orderState(cod('returned', { status: 'cancelled' }))[0]).toBe('Giao không thành');
  });
  it('a code is running, switched off, expired or used up', () => {
    const c = { active: true, expires_at: null, max_uses: null, uses: 3 };
    expect(couponState(c)[0]).toBe('Đang chạy');
    expect(couponState({ ...c, active: false })[0]).toBe('Đang tắt');
    expect(couponState({ ...c, expires_at: '2020-01-01T00:00:00Z' })[0]).toBe('Hết hạn');
    expect(couponState({ ...c, max_uses: 3 })[0]).toBe('Hết lượt');
  });
});
