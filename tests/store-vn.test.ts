import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { buildQuote, carriersFor, cleanSettings, shippingOptions, taxModeFor, trackingUrl, type QuoteProduct } from '../server/services/store-model.js';
import { VN_PROVINCES, wardsOf } from '../server/services/vn-divisions.js';

/**
 * The store in Vietnam (docs/store.md#vietnam): the listed price is what the buyer pays, orders with a name and a phone number and
 * the two-level address, cash on delivery, goods held by open orders, discount codes in the cart, delivery fees per province.
 */

let t: Awaited<ReturnType<typeof startTestApp>>;
let loc = '';
let shirt = '';
let article = '';
const SHIRT = 199_000_00;
const NET = 184_259_00;
const HANOI = '01';
const WARD = 'Phường Hoàn Kiếm';
const pub = (path: string, body: unknown) => t.api.raw(`/api/public/store/shop-viet${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, data: (await r.json()) as any }));
const buy = (extra: Record<string, unknown> = {}) => pub('/checkout', { items: [{ product_id: shirt, qty: 1 }], country: 'VN', name: 'Nguyễn Văn An', phone: '0912 345 678', province: HANOI, ward: WARD, street: '12 Hàng Bài', provider: 'cod', ...extra });
const row = (number: string) => t.app.db.get<any>('SELECT * FROM store_orders WHERE number = ?', number)!;
const stock = () => Number(t.app.db.get<{ n: number }>('SELECT COALESCE(SUM(qty), 0) AS n FROM inv_stock WHERE article_id = ?', article)!.n);
const setStock = (n: number) => t.app.db.run('UPDATE inv_stock SET qty = ? WHERE article_id = ?', n, article);
const step = (id: string, body: unknown) => t.api.patch(`/api/store/orders/${id}`, body);
const settings = (body: unknown) => t.api.put('/api/store/settings', body);
const closeAll = () => t.app.db.run(`UPDATE store_orders SET status = 'cancelled' WHERE status = 'pending'`);

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  loc = t.api.location;
  shirt = (await t.api.post('/api/products', { name: 'Áo thun', price_cents: NET, tax_rate: 8, currency: 'VND' })).data.id;
  article = (await t.api.post('/api/inventory/articles', { sku: 'AO-1', name: 'Áo thun', product_id: shirt, initial_qty: 50 })).data.id;
  const s = await settings({
    enabled: true, slug: 'shop-viet', name: 'Shop Việt', currency: 'VND', countries: ['VN'], terms_required: false, cod_enabled: true, notify_email: 'shop@example.com',
    shipping: [{ id: 'std', name: 'Giao tiêu chuẩn', type: 'flat', price_cents: 35_000_00 }, { id: 'hn', name: 'Nội thành', type: 'flat', price_cents: 20_000_00, provinces: [HANOI] }],
  });
  expect(s.data.shipping[1].provinces).toEqual([HANOI]);
  expect((await t.api.put(`/api/store/products/${shirt}`, { published: true, kind: 'physical', weight_g: 300 })).status).toBe(200);
  expect((await t.api.put('/api/pay/vietqr', { bin: '970436', account: '0123456789', holder: 'NGUYEN VAN A' })).status).toBe(200);
});
afterAll(async () => t?.close());

describe('money', () => {
  const p: QuoteProduct = { product_id: 'p', article_id: null, name: 'Áo', variant: '', sku: '', net_cents: NET, tax_rate: 8, weight_g: 300, kind: 'physical', stock: null, image: '' };
  const free = cleanSettings({ currency: 'VND', countries: ['VN'], shipping: [{ id: 'f', name: 'Miễn phí', type: 'flat', price_cents: 0 }] });
  const paid = cleanSettings({ currency: 'VND', countries: ['VN'], shipping: [{ id: 'f', name: 'Giao', type: 'flat', price_cents: 30_000_00 }] });

  it('goods within the own country are no export', () => {
    const base = { smallBusiness: false, physical: true, buyerVat: false, sellerVat: false };
    expect(taxModeFor({ ...base, country: 'VN', sellerCountry: 'VN' })).toBe('standard');
    expect(taxModeFor({ ...base, country: 'US', sellerCountry: 'VN' })).toBe('export');
    expect(taxModeFor({ ...base, country: 'VN', sellerCountry: 'DE' })).toBe('export');
  });

  it('any quantity costs exactly the listed price, with and without delivery and a discount', () => {
    for (let qty = 1; qty <= 99; qty++)
      for (const [s, ship] of [[free, 0], [paid, 30_000_00]] as const)
        for (const off of [0, 19_900_00]) {
          const q = buildQuote({ items: [{ p, qty }], settings: s, mode: 'standard', country: 'VN', discount: off ? { code: 'X', cents: off } : undefined });
          expect(q.total_cents, `${qty} × , ${ship}, ${off}`).toBe(SHIRT * qty + ship - off);
          expect(q.tax_cents).toBeGreaterThan(0);
        }
  });
});

describe('delivery', () => {
  it('knows the 34 provinces and their 3,321 communes', () => {
    expect(VN_PROVINCES).toHaveLength(34);
    expect(VN_PROVINCES.slice(0, 2).map((p) => p[1])).toEqual(['Hà Nội', 'TP. Hồ Chí Minh']);
    expect(VN_PROVINCES.reduce((n, [c]) => n + wardsOf(c).length, 0)).toBe(3321);
    expect(wardsOf('xx')).toEqual([]);
  });

  it('a province with a rate of its own gets that one, the others the general rate', async () => {
    const q = async (province: string) => (await pub('/quote', { items: [{ product_id: shirt, qty: 2 }], country: 'VN', province })).data;
    const hn = await q(HANOI);
    expect(hn.shipping_options.map((o: any) => o.price_cents)).toEqual([20_000_00]);
    expect(hn).toMatchObject({ mode: 'standard', goods_cents: 2 * SHIRT, total_cents: 2 * SHIRT + 20_000_00 });
    expect((await q('79')).shipping_options.map((o: any) => o.price_cents)).toEqual([35_000_00]);
    const only = cleanSettings({ shipping: [{ id: 'a', price_cents: 1, provinces: [HANOI] }] }).shipping;
    expect(shippingOptions(only, { country: 'VN', weight_g: 1, goods_gross_cents: 1 })).toEqual([]);
  });

  it('offers the carriers of the countries it delivers to', () => {
    expect(carriersFor(['VN']).map(([k]) => k)).toEqual(['ghn', 'ghtk', 'viettelpost', 'vnpost', 'jt', 'spx', 'ninjavan', 'other']);
    expect(carriersFor(['DE'])[0][0]).toBe('dhl');
    expect(trackingUrl('ghn', 'ABC 1')).toBe('https://donhang.ghn.vn/?order_code=ABC%201');
  });
});

describe('ordering with name, phone and address', () => {
  it('needs no e-mail address, but a real phone number and a commune of the province', async () => {
    expect((await buy({ phone: '123' })).status).toBe(400);
    expect((await buy({ name: '' })).status).toBe(400);
    expect((await buy({ ward: 'Phường Bịa' })).status).toBe(400);
    const r = await buy();
    expect(r.status).toBe(200);
    expect(r.data.redirect).toBe(`/store/shop-viet/order/${r.data.order.token}`);
    const o = row(r.data.order.number);
    expect(o).toMatchObject({ email: '', phone: '+84912345678', name: 'Nguyễn Văn An', provider: 'cod', status: 'pending', total_cents: SHIRT + 20_000_00 });
    expect(JSON.parse(o.address)).toMatchObject({ street: '12 Hàng Bài', ward: WARD, city: 'Hà Nội', province: HANOI });
    expect(t.app.db.get<any>('SELECT phone, city FROM contacts WHERE id = ?', o.contact_id)).toEqual({ phone: '+84912345678', city: 'Hà Nội' });
    const page = await (await t.api.raw(r.data.redirect)).text();
    expect(page).toContain('Shop sẽ gọi cho bạn để xác nhận');
    expect(page).toContain('Phường Hoàn Kiếm, Hà Nội');
    closeAll();
  });

  it('the checkout page asks for them and serves the communes', async () => {
    const page = await (await t.api.raw('/store/shop-viet/checkout')).text();
    for (const id of ['vn_name', 'vn_phone', 'vn_province', 'vn_ward', 'vn_street']) expect(page).toContain(`id="${id}"`);
    expect(page).toMatch(/<div id="intl" hidden>/);
    const w = (await (await t.api.raw(`/api/public/store/shop-viet/wards?province=${HANOI}`)).json()) as any;
    expect(w.wards).toContain(WARD);
  });
});

describe('cash on delivery', () => {
  it('the mail about a parcel on its way is Vietnamese as a whole', async () => {
    const before = process.env.PGHL_SERVER_LANG;
    process.env.PGHL_SERVER_LANG = 'vi';
    try {
      const { number } = (await buy({ email: 'an@example.com' })).data.order;
      const id = row(number).id;
      await step(id, { confirm: true });
      expect((await step(id, { fulfilment: 'shipped', carrier: 'ghn', tracking_number: 'GHN9' })).status).toBe(200);
      const mail = t.app.db.get<{ subject: string; body: string }>("SELECT subject, body FROM messages WHERE contact_id = ? AND channel = 'email' ORDER BY rowid DESC LIMIT 1", row(number).contact_id)!;
      expect(mail.subject).toContain(number);
      expect(mail.body).toMatch(new RegExp(`^Xin chào \\S+,\n\nđơn hàng ${number} của bạn đang được giao\\.\nĐơn vị giao hàng: .*, mã vận đơn: GHN9\nTheo dõi đơn hàng: https://donhang\\.ghn\\.vn/\\S+\n\nTrạng thái đơn hàng: \\S+\n\nTrân trọng\n`));
      expect(`${mail.subject}\n${mail.body}`).not.toMatch(/[äöüß]|Bestellung|unterwegs|Versand|Sendung/);
    } finally {
      if (before === undefined) delete process.env.PGHL_SERVER_LANG;
      else process.env.PGHL_SERVER_LANG = before;
      closeAll();
    }
  });

  it('confirm → sent → delivered: stock leaves once, revenue and the paid invoice only with the money', async () => {
    setStock(10);
    const { number } = (await buy({ items: [{ product_id: shirt, qty: 2 }] })).data.order;
    const id = row(number).id;
    expect((await t.api.get('/api/store/orders?fulfilment=open')).data).toHaveLength(0);
    expect((await step(id, { fulfilment: 'delivered' })).status).toBe(409);
    expect((await step(id, { confirm: true })).data.confirmed_at).toBeTruthy();
    expect((await t.api.get('/api/store/orders?fulfilment=open')).data).toHaveLength(1);
    expect((await t.api.get(`/api/store/orders/${id}/packing-slip`)).status).toBe(200);
    expect(stock()).toBe(10);
    const sent = await step(id, { fulfilment: 'shipped', carrier: 'ghn', tracking_number: 'GHN1' });
    expect(sent.data).toMatchObject({ status: 'pending', fulfilment: 'shipped', tracking_url: 'https://donhang.ghn.vn/?order_code=GHN1' });
    expect(stock()).toBe(8);
    expect((await t.api.get('/api/store/settings')).data.stats.revenue_cents).toBe(0);
    expect((await step(id, { fulfilment: 'cancelled' })).status).toBe(409);
    const done = await step(id, { fulfilment: 'delivered' });
    await t.app.events.flush();
    expect(done.data).toMatchObject({ status: 'paid', fulfilment: 'delivered', provider: 'cod' });
    expect(stock()).toBe(8);
    expect((await t.api.get('/api/store/settings')).data.stats.revenue_cents).toBe(2 * SHIRT + 20_000_00);
    const inv = t.app.db.get<any>('SELECT * FROM invoices WHERE id = ?', done.data.invoice_id)!;
    expect(inv).toMatchObject({ status: 'paid', total_cents: 2 * SHIRT + 20_000_00, paid_cents: 2 * SHIRT + 20_000_00 });
    expect(inv.finalised_at).toBeTruthy();
    expect((await step(id, { fulfilment: 'delivered' })).status).toBe(200);
    expect((await t.api.post(`/api/store/orders/${id}/refund`, {})).data.status).toBe('refunded');
  });

  it('returned: the goods are back in stock and nothing was earned', async () => {
    setStock(5);
    const before = (await t.api.get('/api/store/settings')).data.stats.revenue_cents;
    const id = row((await buy()).data.order.number).id;
    await step(id, { fulfilment: 'shipped' });
    expect(stock()).toBe(4);
    const r = await step(id, { fulfilment: 'returned' });
    expect(r.data).toMatchObject({ status: 'cancelled', fulfilment: 'returned', invoice_id: null });
    expect(stock()).toBe(5);
    expect((await step(id, { fulfilment: 'returned' })).status).toBe(409);
    expect(stock()).toBe(5);
    expect((await t.api.get('/api/store/settings')).data.stats.revenue_cents).toBe(before);
  });

  it('is off unless the shop wants it, has an upper limit and a brake on unconfirmed orders per phone', async () => {
    const ids = async () => (await pub('/quote', { items: [{ product_id: shirt, qty: 1 }], country: 'VN', province: HANOI })).data.providers.map((p: any) => p.id);
    expect(await ids()).toEqual(['vietqr', 'cod']);
    await settings({ cod_max_cents: 100_000_00 });
    expect(await ids()).toEqual(['vietqr']);
    expect((await buy()).status).toBe(400);
    await settings({ cod_enabled: false, cod_max_cents: 0 });
    expect(await ids()).toEqual(['vietqr']);
    await settings({ cod_enabled: true });
    for (let i = 0; i < 3; i++) expect((await buy()).status).toBe(200);
    expect((await buy()).status).toBe(429);
    closeAll();
  });
});

describe('goods held by open orders', () => {
  it('the last one goes to one buyer; a cancelled order gives it back', async () => {
    setStock(1);
    const first = await buy();
    expect(first.status).toBe(200);
    expect((await buy({ phone: '0987654321' })).status).toBe(400);
    expect((await step(row(first.data.order.number).id, { fulfilment: 'cancelled' })).data.status).toBe('cancelled');
    expect((await buy({ phone: '0987654321' })).status).toBe(200);
    closeAll();
  });

  it('an online order holds for 30 minutes; money that comes later still counts and the team is told when the goods are gone', async () => {
    setStock(1);
    const a = await buy({ provider: 'vietqr' });
    expect(a.data.redirect).toContain('/pay/vietqr/');
    expect((await buy({ phone: '0987654321' })).status).toBe(400);
    t.app.db.run('UPDATE store_orders SET created_at = ? WHERE number = ?', new Date(Date.now() - 31 * 60_000).toISOString(), a.data.order.number);
    const b = await buy({ phone: '0987654321' });
    expect(b.status).toBe(200);
    const sid = row(a.data.order.number).pay_session_id;
    expect((await t.api.post(`/api/pay/vietqr/sessions/${sid}/confirm`, {})).status).toBe(200);
    const o = row(a.data.order.number);
    expect(o.status).toBe('paid');
    expect(JSON.parse(o.meta).stock_short).toBe('Áo thun');
    closeAll();
  });
});

describe('discount codes', () => {
  it('percent and amount, minimum order, end date and uses – the invoice agrees', async () => {
    setStock(50);
    const post = (b: unknown) => t.api.post('/api/store/coupons', b);
    expect((await post({ code: 'giảm', kind: 'percent', value: 10 })).status).toBe(400);
    expect((await post({ code: 'GIAM10', kind: 'percent', value: 101 })).status).toBe(400);
    expect((await post({ code: 'giam10', kind: 'percent', value: 10, max_uses: 1 })).data).toMatchObject({ code: 'GIAM10', uses: 0 });
    expect((await post({ code: 'GIAM10', kind: 'percent', value: 5 })).status).toBe(400);
    await post({ code: 'BOT50K', kind: 'amount', value: 50_000_00, min_order_cents: 300_000_00 });
    await post({ code: 'HETHAN', kind: 'percent', value: 10, expires_at: '2020-01-01' });
    const q = async (coupon_code: string, qty = 1) => (await pub('/quote', { items: [{ product_id: shirt, qty }], country: 'VN', province: HANOI, coupon_code })).data;
    expect(await q('giam10')).toMatchObject({ discount_cents: 19_900_00, coupon_error: '', total_cents: SHIRT - 19_900_00 + 20_000_00 });
    expect((await q('BOT50K')).coupon_error).toContain('300.000');
    expect(await q('BOT50K', 2)).toMatchObject({ discount_cents: 50_000_00, total_cents: 2 * SHIRT - 50_000_00 + 20_000_00 });
    expect((await q('HETHAN')).coupon_error).toContain('hết hạn');
    expect((await q('KHONGCO')).coupon_error).toContain('không đúng');

    const r = await buy({ coupon_code: 'GIAM10' });
    expect(r.status).toBe(200);
    expect((await buy({ coupon_code: 'GIAM10' })).status).toBe(400);
    const id = row(r.data.order.number).id;
    await step(id, { fulfilment: 'shipped' });
    const done = await step(id, { fulfilment: 'delivered' });
    expect(t.app.db.get<any>('SELECT total_cents, status FROM invoices WHERE id = ?', done.data.invoice_id)).toEqual({ total_cents: SHIRT - 19_900_00 + 20_000_00, status: 'paid' });
    expect((await t.api.get('/api/store/coupons')).data.find((c: any) => c.code === 'GIAM10').uses).toBe(1);
  });

  it('belongs to its sub-account', async () => {
    expect((await t.api.patch('/api/store/coupons/nope', { active: false })).status).toBe(404);
    expect(t.app.db.get<any>('SELECT COUNT(DISTINCT location_id) AS n FROM store_coupons')!.n).toBe(1);
    expect(loc).toBeTruthy();
  });
});
