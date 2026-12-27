import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fakeGhn } from './fake-ghn.js';
import { startTestApp } from './helpers.js';
import { findArea, ghnDate, phaseOf } from '../server/services/ghn.js';

/** Shipments with GHN (docs/store.md#ghn) against a stand-in for its API: one parcel per order, the order follows it, the COD money. */

let t: Awaited<ReturnType<typeof startTestApp>>;
let ghn: ReturnType<typeof fakeGhn>;
let loc = '';
let shirt = '';
let article = '';
let hook = '';
const TOKEN = 'ghn-test-token-1';
const SHIP = 20_000_00;
const TOTAL = 199_000_00 + SHIP;
const row = (id: string) => t.app.db.get<any>('SELECT * FROM store_orders WHERE id = ?', id)!;
const parcel = (orderId: string) => t.app.db.get<any>('SELECT * FROM store_shipments WHERE order_id = ? ORDER BY active DESC, created_at DESC', orderId);
const stock = () => Number(t.app.db.get<{ n: number }>('SELECT COALESCE(SUM(qty), 0) AS n FROM inv_stock WHERE article_id = ?', article)!.n);
const list = async () => (await t.api.get('/api/store/shipments')).data;
const send = (id: string, extra: Record<string, unknown> = {}) => t.api.post('/api/store/shipments', { order_ids: [id], ...extra });
const sync = (id: string) => t.api.post(`/api/store/shipments/${parcel(id).id}/sync`);
const call = (body: unknown, path = hook) => t.api.raw(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
async function order(o: { confirm?: boolean; paid?: boolean } = {}): Promise<string> {
  t.app.db.run(`UPDATE store_orders SET phone = '+84900000001'`);
  const r = await t.api.raw('/api/public/store/shop-viet/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: [{ product_id: shirt, qty: 1 }], country: 'VN', name: 'Nguyễn Văn An', phone: '0912 345 678', province: '01', ward: 'Phường Yên Hòa', street: '12 Trung Kính', provider: 'cod' }) });
  const id = t.app.db.get<any>('SELECT id FROM store_orders WHERE number = ?', ((await r.json()) as any).order.number)!.id;
  if (o.confirm !== false) await t.api.patch(`/api/store/orders/${id}`, { confirm: true });
  if (o.paid) t.app.db.run(`UPDATE store_orders SET status = 'paid', provider = 'vietqr' WHERE id = ?`, id);
  return id;
}

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  loc = t.api.location;
  ghn = fakeGhn(TOKEN);
  t.app.services.ghnFetch = ghn.fetch;
  shirt = (await t.api.post('/api/products', { name: 'Áo thun', price_cents: 184_259_00, tax_rate: 8, currency: 'VND' })).data.id;
  article = (await t.api.post('/api/inventory/articles', { sku: 'AO-1', name: 'Áo thun', product_id: shirt, initial_qty: 100 })).data.id;
  await t.api.put('/api/store/settings', { enabled: true, slug: 'shop-viet', name: 'Shop Việt', currency: 'VND', countries: ['VN'], terms_required: false, cod_enabled: true, shipping: [{ id: 'std', name: 'Giao', type: 'flat', price_cents: SHIP }] });
  await t.api.put(`/api/store/products/${shirt}`, { published: true, kind: 'physical', weight_g: 300 });
});
afterAll(async () => t?.close());
beforeEach(() => void Object.assign(ghn.state, { down: false, loseAnswer: false, skipWard: '' }));

describe('connecting', () => {
  it('needs a token GHN accepts and a shop of that account; the token never comes back', async () => {
    expect((await t.api.get('/api/store/ghn')).data.connected).toBe(false);
    expect((await send(await order())).status).toBe(409);
    const wrong = await t.api.post('/api/store/ghn/shops', { mode: 'test', token: 'sai' });
    expect(wrong.status).toBe(409);
    expect(wrong.data.error).toContain('không nhận token');
    expect((await t.api.post('/api/store/ghn/shops', { mode: 'test', token: TOKEN })).data.shops).toEqual([{ id: 77, name: 'Kho Hà Nội', address: '1 Hàng Bài' }]);
    expect((await t.api.put('/api/store/ghn', { mode: 'test', token: TOKEN, shop_id: 78 })).status).toBe(400);
    const saved = await t.api.put('/api/store/ghn', { mode: 'test', token: TOKEN, shop_id: 77, insure: false });
    expect(saved.data).toMatchObject({ connected: true, mode: 'test', shop_name: 'Kho Hà Nội', insure: false });
    expect(JSON.stringify(saved.data) + JSON.stringify((await t.api.get('/api/store/ghn')).data)).not.toContain(TOKEN);
    expect(t.app.db.get<any>('SELECT token FROM store_ghn').token).toMatch(/^v[12]:/);
    expect(ghn.calls.every((c) => c.url.startsWith('https://dev-online-gateway.ghn.vn/'))).toBe(true);
    // Other settings keep the stored token; the other environment needs its own.
    expect((await t.api.put('/api/store/ghn', { mode: 'test', default_weight_g: 700 })).data).toMatchObject({ default_weight_g: 700, insure: false });
    expect((await t.api.put('/api/store/ghn', { mode: 'live' })).status).toBe(400);
    hook = new URL(saved.data.hook_url).pathname;
  });

  it('finds the communes of the address form in GHN’s list and names those it lacks', async () => {
    expect(findArea([{ _id: 1, name: 'Phường Hoà Hiệp' }], 'Phường Hòa Hiệp')?._id).toBe(1);
    expect(findArea([{ _id: 1, name: 'Xã Hoà' }], 'Xã Hoa')).toBeUndefined();
    expect(findArea([{ _id: 1, name: 'Xã A' }, { _id: 2, name: 'xã a' }], 'Xã A')).toBeUndefined();
    expect(findArea([{ _id: 1, name: 'Phường X', extension_names: ['P. Y'] }], 'p. y')?._id).toBe(1);
    expect((await t.api.get('/api/store/ghn/areas')).data).toEqual({ checked: 3321, missing: [] });
    expect(phaseOf('something_new')).toBe('moving');
    expect(ghnDate('0001-01-01T00:00:00Z')).toBeNull();
  });
});

describe('handing over', () => {
  it('sends the right parcel once, however often it is asked', async () => {
    const id = await order();
    const before = ghn.parcels.size;
    const both = await Promise.all([send(id, { weight_g: 450, required_note: 'CHOTHUHANG' }), send(id)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await send(id)).status).toBe(409);
    expect(ghn.parcels.size).toBe(before + 1);
    const p = [...ghn.parcels.values()].at(-1)!;
    expect(p.body).toMatchObject({ to_name: 'Nguyễn Văn An', to_phone: '0912345678', to_ward_name: 'Phường Yên Hoà', to_province_name: 'Hà Nội', is_new_to_address: true, cod_amount: TOTAL / 100, payment_type_id: 1, insurance_value: 0, service_type_id: 2 });
    expect(p.body.items).toEqual([expect.objectContaining({ name: 'Áo thun', quantity: 1, price: 199_000 })]);
    expect(row(id)).toMatchObject({ fulfilment: 'processing', carrier: 'ghn', tracking_number: p.order_code });
    // The parcel owns the order now.
    for (const body of [{ fulfilment: 'cancelled' }, { tracking_number: 'X' }]) expect((await t.api.patch(`/api/store/orders/${id}`, body)).status).toBe(409);
    expect((await t.api.get(`/api/store/orders/${id}`)).data.shipment.current).toMatchObject({ code: p.order_code, phase: 'waiting', test: true, tracking_url: '' });
  });

  it('collects nothing for a paid order and refuses what cannot go', async () => {
    const paid = await order({ paid: true });
    expect((await send(paid)).status).toBe(200);
    expect([...ghn.parcels.values()].at(-1)!.cod_amount).toBe(0);
    expect((await t.api.post(`/api/store/orders/${paid}/refund`, {})).status).toBe(409);
    expect((await send(await order({ confirm: false }))).data.error).toContain('xác nhận');
    const heavy = await order();
    expect((await send(heavy, { weight_g: 20_000 })).status).toBe(400);
    t.app.db.run(`UPDATE store_orders SET address = json_set(address, '$.ward', 'Phường Không Có') WHERE id = ?`, heavy);
    expect((await send(heavy)).data.error).toContain('Phường Không Có');
    expect(parcel(heavy)).toBeUndefined();
  });

  it('an answer that got lost: asking again finds the same parcel', async () => {
    const id = await order();
    ghn.state.loseAnswer = true;
    const before = ghn.parcels.size;
    expect((await send(id)).status).toBe(502);
    expect(parcel(id)).toMatchObject({ active: 1, code: '' });
    expect((await list()).orders.find((o: any) => o.id === id).error).toContain('Không liên lạc được');
    expect((await t.api.patch(`/api/store/orders/${id}`, { fulfilment: 'cancelled' })).status).toBe(409);
    ghn.state.loseAnswer = false;
    expect((await send(id)).status).toBe(200);
    expect(ghn.parcels.size).toBe(before + 1);
    // … and cancelling one of those takes it back at GHN too.
    const other = await order();
    ghn.state.loseAnswer = true;
    await send(other);
    ghn.state.loseAnswer = false;
    expect((await t.api.post(`/api/store/shipments/${parcel(other).id}/cancel`)).status).toBe(200);
    expect([...ghn.parcels.values()].at(-1)!.status).toBe('cancel');
  });

  it('several at once: each order gets its own answer; labels for all of them', async () => {
    const [a, b, c] = [await order(), await order(), await order({ confirm: false })];
    const r = (await t.api.post('/api/store/shipments', { order_ids: [a, c, b] })).data.results;
    expect(r.map((x: any) => x.ok)).toEqual([true, false, true]);
    const go = await t.api.get(`/api/store/shipments/label?ids=${parcel(a).id},${parcel(b).id}&size=print80x80`);
    expect(go.status).toBe(302);
    expect(go.headers.get('location')).toBe('https://dev-online-gateway.ghn.vn/a5/public-api/print80x80?token=in-1');
    expect(ghn.calls.at(-1)!.body.order_codes).toHaveLength(2);
  });

  it('a cancelled parcel frees the order, the next one gets a new number', async () => {
    const id = await order();
    await send(id);
    const first = parcel(id);
    expect((await t.api.post(`/api/store/shipments/${first.id}/cancel`)).status).toBe(200);
    expect(row(id)).toMatchObject({ fulfilment: 'unfulfilled', tracking_number: '', status: 'pending' });
    await send(id);
    expect(parcel(id).code).not.toBe(first.code);
    ghn.move(parcel(id).code, { status: 'picked' });
    const late = await t.api.post(`/api/store/shipments/${parcel(id).id}/cancel`);
    expect(late.status).toBe(409);
    expect(late.data.error).toContain('không cho hủy');
  });

  it('shows the fee before', async () => {
    expect((await t.api.post('/api/store/shipments/fee', { order_id: await order() })).data).toEqual({ fee_cents: 22_000_00, insurance_cents: 2_000_00, paid_cents: SHIP });
  });
});

describe('the order follows the parcel', () => {
  const start = async (o = {}) => {
    const id = await order(o);
    await send(id);
    return { id, code: parcel(id).code as string };
  };

  it('picked up → goods leave; delivered → money counted once, even with doubled, forged and late calls', async () => {
    const { id, code } = await start();
    const before = stock();
    const revenue = (await t.api.get('/api/store/settings')).data.stats.revenue_cents;
    // A call that claims more than GHN itself says.
    expect((await call({ OrderCode: code, Status: 'delivered', CODTransferDate: '2026-01-01' })).status).toBe(200);
    await sync(id);
    expect(row(id).fulfilment).toBe('processing');
    expect((await call({ OrderCode: code }, '/hooks/ghn/khong-phai')).status).toBe(404);
    ghn.move(code, { status: 'delivering' });
    await sync(id);
    expect(row(id)).toMatchObject({ fulfilment: 'shipped', status: 'pending' });
    expect(stock()).toBe(before - 1);
    ghn.move(code, { status: 'delivered' });
    await Promise.all([call({ OrderCode: code, Status: 'delivered' }), call({ OrderCode: code, Status: 'delivered' }), call({ OrderCode: code, Status: 'picked' })]);
    await sync(id);
    expect(row(id)).toMatchObject({ fulfilment: 'delivered', status: 'paid' });
    expect(stock()).toBe(before - 1);
    expect((await t.api.get('/api/store/settings')).data.stats.revenue_cents).toBe(revenue + TOTAL);
  });

  it('asks by itself when no call comes, and waits when GHN is down', async () => {
    const { id, code } = await start();
    ghn.move(code, { status: 'transporting' });
    await t.app.tick();
    expect(row(id).fulfilment).toBe('processing');
    const due = () => t.app.db.run(`UPDATE store_shipments SET next_check_at = CASE WHEN order_id = ? THEN '2020-01-01' END`, id);
    due();
    ghn.state.down = true;
    await t.app.tick();
    expect((await list()).last_error).toContain('Không liên lạc được');
    expect(Date.parse(parcel(id).next_check_at)).toBeGreaterThan(Date.now());
    ghn.state.down = false;
    due();
    await t.app.tick();
    expect(row(id).fulfilment).toBe('shipped');
    expect((await list()).last_error).toBe('');
  });

  it('returned: COD goods are back in stock; a paid order waits for a person', async () => {
    const cod = await start();
    const before = stock();
    ghn.move(cod.code, { status: 'returned', fee: 33_000 });
    await sync(cod.id);
    expect(row(cod.id)).toMatchObject({ fulfilment: 'returned', status: 'cancelled' });
    expect(stock()).toBe(before);
    expect(parcel(cod.id).fee_cents).toBe(33_000_00);
    const paid = await start({ paid: true });
    ghn.move(paid.code, { status: 'returned' });
    await sync(paid.id);
    expect(row(paid.id)).toMatchObject({ fulfilment: 'shipped', status: 'paid' });
    expect(parcel(paid.id).issue).toContain('hoàn tiền');
  });

  it('lost, partly taken or another amount: nothing is booked, the shop decides', async () => {
    for (const how of ['lost', 'partial', 'amount']) {
      const { id, code } = await start();
      ghn.move(code, how === 'lost' ? { status: 'lost' } : { status: 'delivered', ...(how === 'amount' ? { cod_amount: 100_000 } : {}) });
      if (how === 'partial') await call({ OrderCode: code, PartialReturnCode: `${code}_PR` });
      await sync(id);
      expect(row(id), how).toMatchObject({ fulfilment: 'shipped', status: 'pending' });
      const mine = (await list()).rows.find((r: any) => r.order_id === id);
      expect(mine.issue, how).not.toBe('');
      expect((await t.api.post(`/api/store/shipments/${mine.id}/resolve`)).data.issue).toBe('');
      expect((await sync(id)).data.issue).toBe('');
      expect((await t.api.patch(`/api/store/orders/${id}`, { fulfilment: how === 'lost' ? 'returned' : 'delivered' })).status).toBe(200);
    }
  });

  it('cancelled at GHN before pick-up: the order can be sent again', async () => {
    const { id, code } = await start();
    ghn.move(code, { status: 'cancel' });
    await sync(id);
    expect(row(id)).toMatchObject({ fulfilment: 'unfulfilled', tracking_number: '' });
    expect((await list()).orders.some((o: any) => o.id === id)).toBe(true);
  });
});

describe('COD money', () => {
  it('held → late → transferred, to the đồng, with the fees and as a file', async () => {
    t.app.db.run('DELETE FROM store_shipments');
    const ids = [await order(), await order(), await order(), await order({ paid: true })];
    for (const id of ids) await send(id);
    for (const id of ids) (ghn.move(parcel(id).code, { status: 'delivered' }), await sync(id));
    expect((await list()).cod).toMatchObject({ held: 3, held_cents: 3 * TOTAL, late: 0, transferred: 0, fee_cents: 4 * 22_000_00 });
    ghn.move(parcel(ids[0]).code, { cod_transfer_date: new Date().toISOString(), is_cod_transferred: true });
    await sync(ids[0]);
    t.app.db.run('UPDATE store_shipments SET ended_at = ? WHERE order_id = ?', new Date(Date.now() - 8 * 864e5).toISOString(), ids[1]);
    expect((await list()).cod).toMatchObject({ held: 1, held_cents: TOTAL, late: 1, late_cents: TOTAL, transferred: 1, transferred_cents: TOTAL });
    const file = await t.api.get('/api/store/shipments/export?days=30');
    const lines = String(file.data).trim().split('\r\n');
    expect(lines).toHaveLength(5);
    expect(lines.find((l) => l.includes(parcel(ids[0]).code))).toContain(`,${TOTAL / 100},${TOTAL / 100},Đã chuyển,`);
    expect(lines.filter((l) => l.includes('Quá 7 ngày chưa chuyển'))).toHaveLength(1);
  });

  it('another business sees and changes none of it', async () => {
    const sid = t.app.db.get<any>('SELECT id FROM store_shipments LIMIT 1').id;
    const other = (await t.api.post('/api/locations', { name: 'Khác' })).data.id;
    t.api.setLocation(other);
    expect((await list()).rows).toEqual([]);
    for (const what of ['sync', 'cancel', 'resolve']) expect((await t.api.post(`/api/store/shipments/${sid}/${what}`)).status, what).toBe(404);
    t.api.setLocation(loc);
  });
});
