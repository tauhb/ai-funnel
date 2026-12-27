import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { facets, listProducts, readQuery, writeQuery, type ListItem } from '../server/services/store-listing.js';
import { search } from '../server/services/site-search.js';

/**
 * The shop on its website (docs/store.md#website): an address per product and collection, product data for search engines, filters,
 * and a cart that stays on the shop's own domain and needs no script.
 */

let t: Awaited<ReturnType<typeof startTestApp>>;
let site: any;
const ids: Record<string, string> = {};
const DOMAIN = 'shoplua.example';
const text = async (path: string, init: RequestInit = {}) => {
  const r = await fetch(t.base + path, { redirect: 'manual', ...init });
  return { status: r.status, body: await r.text(), location: r.headers.get('location') ?? '', cookie: (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; '), csp: r.headers.get('content-security-policy') ?? '' };
};
const page = (path: string, cookie = '') => text(`/p/${site.slug}${path}`, cookie ? { headers: { cookie } } : {});
const add = (query: string, cookie = '') => text(`/store/shop-lua/add?${query}`, cookie ? { headers: { cookie } } : {});
const product = async (key: string, name: string, price: number, fields: Record<string, unknown> = {}) => {
  ids[key] = (await t.api.post('/api/products', { name, price_cents: price, tax_rate: 0, currency: 'VND' })).data.id;
  const r = await t.api.put(`/api/store/products/${ids[key]}`, { published: true, kind: 'physical', ...fields });
  expect(r.status).toBe(200);
  return r.data;
};

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  site = (await t.api.post('/api/funnels', { name: 'Lụa', kind: 'website', settings: { header: { enabled: true }, footer: { enabled: true }, search: { enabled: true } } })).data;
  const s = await t.api.put('/api/store/settings', { enabled: true, slug: 'shop-lua', name: 'Shop Lụa', currency: 'VND', countries: ['VN'], terms_required: false, cod_enabled: true, site_id: site.id, shipping: [{ id: 's', name: 'Giao thường', type: 'flat', price_cents: 30_000_00 }] });
  expect(s.data.shop_url).toMatch(/\/san-pham$/);
  ids.coll = (await t.api.post('/api/store/collections', { name: 'Áo dài', description: 'Áo dài may sẵn' })).data.id;
  const shirt = await product('aodai', 'Áo dài đỏ', 800_000_00, { slug: 'ao-dai-do', collection_ids: [ids.coll], compare_cents: 1_000_000_00, brand: 'Lụa Hà Đông', label: [{ name: 'Xuất xứ', value: 'Việt Nam' }, { name: '', value: 'bỏ' }], images: ['https://img.example/a.jpg'] });
  expect(shirt).toMatchObject({ compare_cents: 1_000_000_00, brand: 'Lụa Hà Đông', label: [{ name: 'Xuất xứ', value: 'Việt Nam' }] });
  await product('khan', 'Khăn lụa', 250_000_00, { slug: 'khan-lua' });
  const parent = (await t.api.post('/api/inventory/articles', { sku: 'AD', name: 'Áo dài', product_id: ids.aodai })).data.id;
  for (const [k, sku, variant, qty] of [['m', 'AD-M', 'M / Đỏ', 3], ['l', 'AD-L', 'L / Đỏ', 0]] as const) ids[k] = (await t.api.post('/api/inventory/articles', { sku, name: 'Áo dài', variant, parent_id: parent, initial_qty: qty })).data.id;
  await t.api.post('/api/products', { name: 'Chưa bán', price_cents: 100 });
});
afterAll(async () => t?.close());

describe('listing (pure)', () => {
  const mk = (name: string, price: number, labels: [string, number | null][] = [], created = '2026-01-01'): ListItem => ({ price, p: { name, brand: '', sku: '', description: '', kind: 'physical', allow_backorder: false, stock: null, created_at: created, variants: labels.map(([label, stock]) => ({ label, stock, sku: '', article_id: label, net_cents: price })) } as any });
  const items = [mk('Áo thun', 100, [['M / Đỏ', 0], ['L / Xanh', 2]]), mk('Đầm đỏ', 300, [['M / Đỏ', 1]], '2026-02-01'), mk('Nón', 200)];
  const run = (q: string) => listProducts(items, readQuery(new URLSearchParams(q), 'EUR'), 2);
  const names = (q: string) => run(q).rows.map((r) => r.p.name);

  it('needs one variant that fits every choice, and that one in stock', () => {
    expect(names('o0=M')).toEqual(['Áo thun', 'Đầm đỏ']);
    expect(names('o0=M&o1=Xanh')).toEqual([]);
    expect(names('o0=M&con=1')).toEqual(['Đầm đỏ']);
  });
  it('finds without accents, sorts, pages and stays on the last page', () => {
    expect(names('q=dam do')).toEqual(['Đầm đỏ']);
    expect(names('sort=gia-giam')).toEqual(['Đầm đỏ', 'Nón']);
    expect(names('sort=moi')[0]).toBe('Đầm đỏ');
    expect(run('page=9')).toMatchObject({ page: 2, pages: 2, total: 3 });
    expect(names('min=1.5&max=2.5')).toEqual(['Nón']);
  });
  it('names the groups and keeps the state in the address', () => {
    expect(facets(items).map((g) => [g.name, g.values])).toEqual([['Kích cỡ', ['M', 'L']], ['Màu', ['Đỏ', 'Xanh']]]);
    const q = 'q=a&min=200000&o0=M&o0=L&con=1&sort=ten&page=3';
    expect(writeQuery(readQuery(new URLSearchParams(q), 'VND'), 'VND')).toBe(q);
    expect(readQuery(new URLSearchParams('min=200.000đ'), 'VND').min).toBe(200_000_00);
  });
  it('the site search folds đ', () => {
    expect(search([{ kind: 'p', title: 'Đồ da', url: '/', text: '' }], 'do da')).toHaveLength(1);
  });
});

describe('addresses', () => {
  it('a product has its own page with title, canonical, label data and the price the checkout charges', async () => {
    const r = await page('/san-pham/ao-dai-do');
    expect(r.status).toBe(200);
    expect(r.csp).toContain('sandbox');
    expect(r.body).toContain('<title>Áo dài đỏ – Shop Lụa</title>');
    expect(r.body).toContain(`rel="canonical" href="http://localhost/p/${site.slug}/san-pham/ao-dai-do"`);
    expect(r.body).toContain('Xuất xứ');
    expect(r.body).toContain('−20%');
    const ld = [...r.body.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));
    const p = ld.find((x) => x['@type'] === 'Product');
    expect(p).toMatchObject({ brand: { name: 'Lụa Hà Đông' }, offers: { '@type': 'Offer', price: '800000', priceCurrency: 'VND', availability: 'https://schema.org/InStock' } });
    const q = await t.api.post('/api/public/store/shop-lua/quote', { items: [{ product_id: ids.aodai, article_id: ids.m, qty: 1 }], country: 'VN' });
    expect(q.data.goods_cents).toBe(Number(p.offers.price) * 100);
    expect(ld.find((x) => x['@type'] === 'BreadcrumbList').itemListElement).toHaveLength(3);
  });
  it('collections and all products are pages; what is not on sale or another site is not', async () => {
    const c = await page('/danh-muc/ao-dai');
    expect(c.body).toContain('Áo dài may sẵn');
    expect(c.body).toContain('Áo dài đỏ');
    expect(c.body).not.toContain('Khăn lụa');
    const all = await page('/san-pham?q=khan');
    expect(all.body).toContain('1 sản phẩm phù hợp');
    expect(all.body).toContain('noindex');
    expect((await page('/san-pham')).body).not.toContain('noindex');
    expect((await page('/san-pham/chua-ban')).status).toBe(404);
    expect((await page('/danh-muc/khong-co')).status).toBe(404);
    const other = (await t.api.post('/api/funnels', { name: 'Khác', kind: 'website' })).data;
    expect((await text(`/p/${other.slug}/san-pham/ao-dai-do`)).status).toBe(404);
  });
  it('sitemap and site search know them', async () => {
    const map = (await page('/sitemap.xml')).body;
    for (const p of ['/san-pham<', '/san-pham/ao-dai-do<', '/danh-muc/ao-dai<']) expect(map).toContain(p);
    expect((await page('/search?q=ao+dai+do')).body).toContain('/san-pham/ao-dai-do');
  });
  it('only a website of this business can be the shop', async () => {
    expect((await t.api.put('/api/store/settings', { site_id: 'fremd' })).status).toBe(400);
  });
});

describe('cart', () => {
  it('collects goods from several pages, changes them and orders – by cookie, without a script', async () => {
    const back = encodeURIComponent('/san-pham/khan-lua');
    const a = await add(`add_product=${ids.khan}&qty=2&back=${back}`);
    expect(a.status).toBe(303);
    expect(a.location).toBe(`http://localhost/p/${site.slug}/san-pham/khan-lua?them=${ids.khan}`);
    const b = await add(`add_product=${ids.aodai}&add_variant=${ids.m}&go=checkout`, a.cookie);
    expect(b.location).toBe('http://localhost/store/shop-lua/checkout');
    expect(b.cookie).toBe(a.cookie);
    const shown = await page(`/san-pham/khan-lua?them=${ids.khan}`, a.cookie);
    expect(shown.body).toContain('Đã thêm Khăn lụa vào giỏ.');
    expect(shown.body).toContain('Giỏ hàng <b>3</b>');
    await text(`/store/shop-lua/set?product=${ids.khan}&qty=1`, { headers: { cookie: a.cookie } });
    const cart = await page('/gio-hang', a.cookie);
    expect(cart.body).toMatch(/1\.050\.000/);
    expect(cart.body).toContain('M / Đỏ');
    const co = await text('/store/shop-lua/checkout', { headers: { cookie: a.cookie } });
    const data = JSON.parse(co.body.match(/id="store-data">(.*?)<\/script>/s)![1]);
    expect(data.cart.items).toHaveLength(2);
    const order = await t.api.post('/api/public/store/shop-lua/checkout', { token: data.cart.token, items: data.cart.items, country: 'VN', name: 'Lê An', phone: '0912345678', province: '01', ward: 'Phường Hoàn Kiếm', street: '1 Hàng Bài', provider: 'cod' });
    expect(order.status).toBe(200);
    expect((await page('/gio-hang', a.cookie)).body).toContain('Giỏ hàng đang trống');
  });
  it('a missing choice is said, nothing is put in; the way back never leaves the shop', async () => {
    const r = await add(`add_product=${ids.aodai}&back=%2Fsan-pham%2Fao-dai-do`);
    expect(r.location).toContain('them=0');
    expect(r.cookie).toBe('');
    for (const evil of ['https://boese.example/', '//boese.example', '/\\boese.example', '/../../../store/x', 'javascript:alert(1)'])
      expect((await add(`add_product=${ids.khan}&back=${encodeURIComponent(evil)}`)).location).toMatch(new RegExp(`^http://localhost/p/${site.slug}/gio-hang`));
  });
  it('another browser does not see the cart, a recovery link brings it back', async () => {
    const a = await add(`add_product=${ids.khan}`);
    const tok = a.cookie.split('=')[1];
    expect((await page('/gio-hang')).body).toContain('Giỏ hàng đang trống');
    const r = await text(`/store/shop-lua/checkout?cart=${tok}`);
    expect(r.cookie).toBe(a.cookie);
  });
});

describe('reviews', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const order = async (name: string) => (await t.api.post('/api/public/store/shop-lua/checkout', { items: [{ product_id: ids.khan, qty: 1 }], country: 'VN', name, phone: '0912345678', province: '01', ward: 'Phường Hoàn Kiếm', street: '1 Hàng Bài', provider: 'cod' })).data.order;
  const review = (token: string, b: Record<string, unknown>) => t.api.post(`/api/public/store/shop-lua/order/${token}/review`, { product_id: ids.khan, name: 'An', ...b });
  const deliver = async (number: string) => {
    const list = (await t.api.get('/api/store/orders')).data;
    const o = (list.orders ?? list.items ?? list).find((x: any) => x.number === number);
    await t.api.patch(`/api/store/orders/${o.id}`, { confirm: true, notify: false });
    for (const fulfilment of ['shipped', 'delivered']) expect((await t.api.patch(`/api/store/orders/${o.id}`, { fulfilment, notify: false })).status).toBe(200);
  };

  it('only after delivery, only for goods of the order, once per product', async () => {
    const a = await order('Lê An');
    expect((await review(a.token, { rating: 5 })).status).toBe(403);
    expect((await text(`/store/shop-lua/order/${a.token}`)).body).not.toContain('class="rvf"');
    await deliver(a.number);
    expect((await text(`/store/shop-lua/order/${a.token}`)).body).toContain('class="rvf"');
    expect((await review('falsch', { rating: 5 })).status).toBe(404);
    expect((await review(a.token, { rating: 5, product_id: ids.aodai })).status).toBe(400);
    expect((await review(a.token, { rating: 6 })).status).toBe(400);
    expect((await review(a.token, { rating: 5, images: ['data:image/png;base64,PHNjcmlwdD4='] })).status).toBe(400);
    expect((await review(a.token, { rating: 5, body: 'Tốt <script>x</script>' })).status).toBe(200);
    expect((await review(a.token, { rating: 4, body: 'Mềm, đúng màu <script>x</script>', images: [PNG] })).status).toBe(200);
    const b = await order('Trần Bình');
    await deliver(b.number);
    await review(b.token, { rating: 1, name: 'Bình', body: 'Giao chậm' });
    const p = (await page('/san-pham/khan-lua')).body;
    expect(p).toContain('2,5/5');
    expect(p).toContain('2 đánh giá từ đơn đã giao');
    expect(p).not.toContain('<script>x');
    const ld = [...p.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1])).find((x) => x['@type'] === 'Product');
    expect(ld.aggregateRating).toMatchObject({ ratingValue: 2.5, reviewCount: 2 });
  });

  it('the shop answers; hiding needs a listed reason, is said on the page and takes the photo away', async () => {
    const { reviews } = (await t.api.get('/api/store/reviews')).data;
    const bad1 = reviews.find((r: any) => r.rating === 1);
    const pic = reviews.find((r: any) => r.images.length);
    const file = pic.images[0].split('/').pop().split('?')[0];
    expect((await text(`/store/shop-lua/review/${file}`)).status).toBe(200);
    expect((await t.api.patch(`/api/store/reviews/${bad1.id}`, { hidden_reason: 'điểm thấp' })).status).toBe(400);
    await t.api.patch(`/api/store/reviews/${bad1.id}`, { reply: 'Xin lỗi bạn, shop đã đổi đơn vị giao.' });
    expect((await page('/san-pham/khan-lua')).body).toContain('shop đã đổi đơn vị giao');
    await t.api.patch(`/api/store/reviews/${pic.id}`, { hidden_reason: 'ca-nhan' });
    const p = (await page('/san-pham/khan-lua')).body;
    expect(p).toContain('1 đánh giá bị ẩn: lộ thông tin cá nhân (1)');
    expect(p).toContain('1/5');
    expect((await text(`/store/shop-lua/review/${file}`)).status).toBe(404);
  });
});

describe('policies', () => {
  const p = async (loc?: string) => (await t.api.get('/api/store/policies', loc ? { 'x-location-id': loc } : undefined)).data;
  it('lists what is missing, writes seven linked pages, and leaves a page changed by hand alone', async () => {
    const before = await p();
    expect(before.missing.map((m: any) => m.key)).toEqual(expect.arrayContaining(['register_no', 'vat_id', 'handling', 'carriers']));
    await t.api.put('/api/store/policies', { company: { company: 'Hộ kinh doanh Lụa', owner: 'Lê Lụa', street: '1 Hàng Đào', city: 'Hà Nội', phone: '0912345678', email: 'shop@lua.example', register_no: '01A8001234', register_court: 'UBND phường Hoàn Kiếm', vat_id: '0101234567' }, policy: { reg_date: '02/01/2026', handling: '1 ngày làm việc', carriers: 'GHN', return_days: 10 } });
    const done = (await t.api.post('/api/store/policies/apply', {})).data;
    expect(done.missing).toEqual([]);
    expect(done.pages.every((x: any) => x.exists && !x.edited)).toBe(true);
    const home = await page('/san-pham');
    for (const slug of ['giao-hang', 'thanh-toan', 'khieu-nai']) expect(home.body).toContain(`/${slug}"`);
    const ret = (await page('/doi-tra')).body;
    expect(ret).toContain('trong 10 ngày kể từ ngày nhận');
    expect(ret).toContain('không quá 30 ngày');
    expect((await page('/giao-hang')).body).toContain('30.000');
    expect((await page('/thong-tin-phap-ly')).body).toContain('0101234567');
    const all = (await Promise.all(done.pages.map((x: any) => page(`/${x.slug}`)))).map((x) => x.body).join('');
    expect(all).not.toContain('Cần điền');
    const own = (await t.api.get(`/api/funnels/${site.id}`)).data.pages.find((x: any) => x.slug === 'doi-tra');
    await new Promise((r) => setTimeout(r, 5));
    expect((await t.api.patch(`/api/funnel-pages/${own.id}`, { blocks: [{ type: 'text', text: 'Bản luật sư sửa' }] })).status).toBe(200);
    const again = (await t.api.post('/api/store/policies/apply', {})).data;
    expect(again.kept).toEqual(['doi-tra']);
    expect((await page('/doi-tra')).body).toContain('Bản luật sư sửa');
    expect((await t.api.post('/api/store/policies/apply', { overwrite: ['doi-tra'] })).data.kept).toEqual([]);
  });
});

describe('templates', () => {
  it.each(['shop-thoi-trang', 'shop-my-pham', 'shop-thuc-pham'])('%s: one call gives a shop that works, without German', async (tpl) => {
    const loc = (await t.api.post('/api/locations', { name: `Shop ${tpl}` })).data.id;
    const h = { 'x-location-id': loc };
    await t.api.put('/api/store/settings', { currency: 'VND', countries: ['VN'] }, h);
    const r = await t.api.post(`/api/site-templates/${tpl}/apply`, { name: 'Tiệm Mộc' }, h);
    expect(r.status, JSON.stringify(r.data).slice(0, 300)).toBe(200);
    const base = `/p/${r.data.slug}`;
    const home = await text(base);
    expect(home.body).toContain('/san-pham/');
    expect(home.body).toContain('/uploads/');
    expect(home.body).not.toContain('shop-img');
    const slug = home.body.match(/\/san-pham\/([a-z0-9-]+)"/)![1];
    for (const u of ['/san-pham', `/san-pham/${slug}`, '/gio-hang', '/lien-he', '/doi-tra', '/bao-mat']) expect((await text(base + u)).status, u).toBe(200);
    const checks = (await t.api.get('/api/store/policies', h)).data.checks;
    expect(checks.find((c: any) => c.key === 'samples').label).toContain('4');
    expect((await t.api.post('/api/store/samples/remove', {}, h)).data.removed).toBe(4);
    expect((await text(base + '/san-pham')).body).toContain('0 sản phẩm');
  });
});

describe('own domain', () => {
  it('checkout, order and links stay on the domain of the shop', async () => {
    expect((await t.api.patch(`/api/funnels/${site.id}`, { domain: DOMAIN })).status).toBe(200);
    const { request } = await import('node:http');
    const get = (path: string, cookie = '') =>
      new Promise<{ status: number; body: string; location: string; cookie: string }>((ok, no) => {
        const r = request(t.base + path, { headers: { host: DOMAIN, ...(cookie ? { cookie } : {}) } }, (res) => {
          let body = '';
          res.on('data', (d) => (body += d));
          res.on('end', () => ok({ status: res.statusCode!, body, location: String(res.headers.location ?? ''), cookie: String(res.headers['set-cookie']?.[0] ?? '').split(';')[0] }));
        });
        r.on('error', no);
        r.end();
      });
    const p = await get('/san-pham/khan-lua');
    expect(p.body).toContain('action="/store/shop-lua/add"');
    expect(p.body).toContain('name="back" value="/san-pham/khan-lua"');
    expect(p.body).not.toMatch(/href="http:\/\/localhost/);
    const a = await get(`/store/shop-lua/add?add_product=${ids.khan}&back=%2Fsan-pham%2Fkhan-lua`);
    expect(a.location).toBe(`https://${DOMAIN}/san-pham/khan-lua?them=${ids.khan}`);
    const co = await get('/store/shop-lua/checkout', a.cookie);
    expect(co.status).toBe(200);
    expect(co.body).toContain(`"shop":"https://${DOMAIN}/san-pham"`);
    expect((await t.api.get('/api/store/settings')).data.checkout_url).toBe(`https://${DOMAIN}/store/shop-lua/checkout`);
  });
});
