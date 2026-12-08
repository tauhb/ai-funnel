import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { contactName } from '../server/services/contacts';
import { soldByProduct } from '../server/modules/selling-overview';
import { currentSub, NAV2, visibleNav, activeKey, agencyCurrent, agencyTitle } from '../web/src/shell2/nav2';
import { contentsLine, itemsLine, methodLabel, ordersOf, parsePrice, priceText, quoteToChase, shipState } from '../web/src/shell2/selling-model';
import { startTestApp } from './helpers.js';

/** Bán hàng of shell v2: Báo giá, Đơn hàng, Sản phẩm, Thanh toán (modules/selling-overview.ts). */
vi.setConfig({ hookTimeout: 60_000 });

describe('menu', () => {
  const sales = NAV2.find((n) => n.key === 'sales')!;
  it('marks the page below an area, not the area', () => {
    expect(currentSub(sales.subs!, 'invoices/payments')).toBe('invoices/payments');
    expect(currentSub(sales.subs!, 'invoices/abc')).toBe('invoices');
    expect(currentSub(sales.subs!, 'sales/quotes')).toBe('sales/quotes');
    expect(currentSub(sales.subs!, 'sales/quoten')).toBeUndefined();
    expect(activeKey(NAV2, 'sales')).toBe('sales');
  });
  it('asks for the area of a page', () => {
    const [it] = visibleNav([sales], (r) => r === 'invoices');
    expect(it.subs!.map((s) => s.route)).toEqual(['invoices', 'invoices/payments']);
  });
  it('knows the team page', () => {
    expect([agencyCurrent(['agency', 'team']), agencyTitle('team'), agencyTitle('system')]).toEqual(['agency/team', 'Đội ngũ', 'Hệ thống']);
  });
});

describe('helpers', () => {
  it('reads and writes prices', () => {
    expect([parsePrice('450.000', 'VND'), parsePrice('450 000 ₫', 'VND'), parsePrice('1,200,000đ', 'VND')]).toEqual([45_000_000, 45_000_000, 120_000_000]);
    expect([parsePrice('12,50', 'EUR'), parsePrice('12', 'USD'), parsePrice('abc', 'VND'), parsePrice('', 'VND'), parsePrice('-5', 'VND')]).toEqual([1250, 1200, null, null, null]);
    expect(priceText(45_000_000, 'VND')).toBe('450.000');
    expect(parsePrice(priceText(1250, 'EUR'), 'EUR')).toBe(1250);
  });
  it('sorts orders into tabs', () => {
    const o = (status: string, fulfilment: string) => ({ status, fulfilment }) as any;
    const all = [o('paid', 'unfulfilled'), o('paid', 'processing'), o('paid', 'shipped'), o('paid', 'delivered'), o('pending', 'unfulfilled'), o('refunded', 'cancelled')];
    expect([ordersOf(all, 'todo').length, ordersOf(all, 'shipping').length, ordersOf(all, 'all').length]).toEqual([3, 1, 6]);
    expect([shipState(all[4]), shipState(all[2])?.[0]]).toEqual([null, 'Đang giao']);
    expect(itemsLine([{ name: 'A', qty: 2 }, { name: 'B', qty: 1 }, { name: 'C', qty: 1 }])).toBe('A × 2, B và 1 món khác');
  });
  it('picks the quote to chase', () => {
    const r = (id: string, status: string, at: string) => ({ id, status, at }) as any;
    expect(quoteToChase([r('a', 'sent', '2026-01-01'), r('b', 'viewed', '2026-02-01')])).toMatchObject({ viewed: true, row: { id: 'b' } });
    expect(quoteToChase([r('a', 'sent', '2026-02-01'), r('b', 'sent', '2026-01-01')])).toMatchObject({ viewed: false, row: { id: 'b' } });
    expect(quoteToChase([r('a', 'draft', '2026-01-01')])).toBeNull();
  });
  it('names things', () => {
    expect([methodLabel('Überweisung', false), methodLabel('VietQR', true), methodLabel('', false)]).toEqual(['Chuyển khoản', 'VietQR', 'Ghi tay']);
    expect(contentsLine({ funnels: 2, workflows: 5, courses: 0 })).toBe('2 phễu và website, 5 quy trình');
    expect([...soldByProduct([{ id: 'p', name: 'Gội đầu' }], [{ product_id: 'p', qty: 2 }, { name: ' gội đầu ', qty: 1 }, { name: 'Khác', qty: 9 }])]).toEqual([['p', 3]]);
  });
});

describe('API', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  const iso = (days: number) => new Date(Date.now() + days * 864e5).toISOString();
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
  });
  afterAll(async () => t.close());

  it('products: edits keep the interval, sales and stock show', async () => {
    const loc = t.api.location;
    const p = (await t.api.post('/api/products', { name: 'Gội đầu', price_cents: 150_000_00, currency: 'VND' })).data;
    expect((await t.api.patch(`/api/products/${p.id}`, { recurring: 'month' })).data.recurring).toBe('month');
    expect((await t.api.patch(`/api/products/${p.id}`, { recurring: '' })).data.recurring).toBeNull();
    t.app.db.insert('invoices', { id: 'i1', location_id: loc, kind: 'invoice', number: 'HD-1', status: 'sent', currency: 'VND', items: JSON.stringify([{ name: 'Gội đầu', qty: 3, price_cents: 150_000_00, tax_rate: 0 }]), subtotal_cents: 450_000_00, total_cents: 450_000_00, public_token: 'i1', issued_at: iso(-1), created_at: iso(-1), updated_at: iso(-1) });
    const list = (await t.api.get('/api/billing/products')).data.products;
    expect(list).toEqual([expect.objectContaining({ id: p.id, sold30: 3, stock: null, low: false })]);
  });

  it('products ?all=1: taken off sale too, with the store fields', async () => {
    const p = (await t.api.post('/api/products', { name: 'Son kem', price_cents: 245_000_00, currency: 'VND' })).data;
    await t.api.put(`/api/store/products/${p.id}`, { kind: 'physical', published: true, images: ['https://example.com/a.jpg'] });
    await t.api.patch(`/api/products/${p.id}`, { active: false });
    expect((await t.api.get('/api/billing/products')).data.products.some((x: any) => x.id === p.id)).toBe(false);
    const all = (await t.api.get('/api/billing/products?all=1')).data.products;
    expect(all.find((x: any) => x.id === p.id)).toMatchObject({ active: false, kind: 'physical', in_store: true, published: true, image: 'https://example.com/a.jpg' });
    expect(all.find((x: any) => x.name === 'Gội đầu')).toMatchObject({ in_store: false });
  });


  it('payments: waits for a VietQR transfer, then shows it as received', async () => {
    const loc = t.api.location;
    const ins = (id: string, ref: string, extra: Record<string, unknown> = {}) =>
      t.app.db.insert('pay_sessions', { id, location_id: loc, provider: 'vietqr', purpose: 'invoice', ref_id: ref, amount_cents: 450_000_00, currency: 'VND', status: 'open', meta: JSON.stringify({ vietqr_code: 'AF123' }), created_at: iso(-1), updated_at: iso(-1), ...extra });
    ins('ps_aaaaaaaaaaaa', 'i1', { created_at: iso(-2) });
    ins('ps_bbbbbbbbbbbb', 'i1', { meta: JSON.stringify({ vietqr_underpaid: 400000 }) });
    ins('ps_cccccccccccc', 'i1', { created_at: iso(-30) });
    let d = (await t.api.get('/api/billing/payments')).data;
    expect(d.waiting).toEqual([expect.objectContaining({ id: 'ps_bbbbbbbbbbbb', short_cents: 400_000_00, ref: 'HD-1', invoice_id: 'i1' })]);
    expect((await t.api.post('/api/pay/vietqr/sessions/ps_bbbbbbbbbbbb/confirm', {})).status).toBe(200);
    d = (await t.api.get('/api/billing/payments')).data;
    expect(d.waiting).toEqual([]);
    expect(d.paid).toEqual([expect.objectContaining({ invoice_id: 'i1', amount_cents: 450_000_00, auto: true })]);
    expect(d.last7).toBe(450_000_00);
  });

  it('quotes: from deals and plain estimates, by area', async () => {
    const c = (await t.api.post('/api/contacts', { first_name: 'Ngọc', email: 'ngoc@example.com' })).data;
    const pipe = (await t.api.get('/api/pipelines')).data[0];
    const deal = (await t.api.post('/api/opportunities', { name: 'Triệt lông', contact_id: c.id, pipeline_id: pipe.id, stage_id: pipe.stages[0].id })).data;
    const q = (await t.api.post('/api/quotes', { deal_id: deal.id, title: 'Triệt lông 6 buổi', items: [{ name: 'Buổi', qty: 6, price_cents: 100_000_00, tax_rate: 0 }] })).data;
    await t.api.post('/api/invoices', { kind: 'estimate', contact_id: c.id, items: [{ name: 'Soi da', qty: 1, price_cents: 100_000_00 }] });
    const d = (await t.api.get('/api/selling/quotes')).data;
    expect(d.rows.map((r: any) => r.kind).sort()).toEqual(['estimate', 'quote']);
    expect(d.rows.find((r: any) => r.id === q.id)).toMatchObject({ name: 'Ngọc', status: 'draft', total_cents: 600_000_00 });
    await t.api.post(`/api/quotes/${q.id}/send`, { deliver: false });
    expect((await t.api.get('/api/selling/quotes')).data.last30).toEqual({ sent: 1, viewed: 0, accepted: 0 });

    const login = async (email: string, permissions: string[]) => {
      const password = 'passwort-123';
      await t.api.post('/api/users', { email, password, name: 'B', role: 'member', locations: [t.api.location], permissions });
      const r = await t.api.raw('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-pghl': '1' }, body: JSON.stringify({ email, password }) });
      const cookie = r.headers.get('set-cookie')!.split(';')[0];
      return (path: string, method = 'GET') => t.api.raw(path, { method, headers: { 'x-pghl': '1', cookie, 'x-location-id': t.api.location, ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) }, ...(method === 'POST' ? { body: '{}' } : {}) });
    };
    const sales = await login('sale@example.com', ['opportunities']);
    expect(((await (await sales('/api/selling/quotes')).json()) as any).rows.map((r: any) => r.kind)).toEqual(['quote']);
    expect((await sales('/api/billing/payments')).status).toBe(403);
    const cash = await login('thu@example.com', ['payments']);
    expect((await cash('/api/selling/quotes')).status).toBe(403);
    // May confirm a transfer, may not see or change the bank account.
    expect((await cash('/api/pay/vietqr')).status).toBe(403);
    expect((await cash('/api/pay/vietqr/sessions/ps_xxxxxxxxxxxx/confirm', 'POST')).status).toBe(404);
  });

  it('agency: every business with plan and new customers', async () => {
    const d = (await t.api.get('/api/agency/home')).data;
    expect(d.businesses[0]).toMatchObject({ plan: '', contacts7: 1 });
  });
});

describe('Đơn hàng API', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
  });
  afterAll(async () => t.close());

  it('store orders carry the buyer as the CRM names them', async () => {
    const loc = t.api.location;
    const c = (await t.api.post('/api/contacts', { first_name: 'Mai', last_name: 'Nguyễn Thị', email: 'mai@example.com' })).data;
    const at = new Date().toISOString();
    t.app.db.insert('store_orders', { id: 'so1', location_id: loc, number: 'ML-1', token: 'tok-so1', contact_id: c.id, email: 'mai@example.com', name: 'mai', items: '[]', currency: 'VND', status: 'pending', created_at: at, updated_at: at });
    const name = contactName(c); // family name first in Vietnamese – not the 'mai' typed at the checkout
    expect(name).toContain('Nguyễn Thị');
    expect((await t.api.get('/api/store/orders')).data[0]).toMatchObject({ number: 'ML-1', contact_name: name });
    expect((await t.api.get('/api/store/orders/so1')).data.contact_name).toBe(name);
  });
});
