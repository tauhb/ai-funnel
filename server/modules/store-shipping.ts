import type { App, Module } from '../core/app.js';
import { toCsv } from '../core/csv.js';
import { HttpError, bad, notFound, str, text } from '../core/http.js';
import { openSecret, sealSecret } from '../core/secrets.js';
import { centsToMoney, id, now, token } from '../core/util.js';
import { GhnError, LABEL_SIZES, REQUIRED_NOTES, findArea, findProvince, ghnCall, ghnDate, labelUrl, missingAreas, phaseOf, statusLabel, type GhnArea, type GhnFetch, type GhnMode } from '../services/ghn.js';
import { notifyTeam } from '../services/messaging.js';
import { settingsOf } from '../services/store-catalog.js';
import { trackingUrl } from '../services/store-model.js';
import { codOpen, loadOrder } from './store.js';

/**
 * Shipments with Giao Hàng Nhanh (docs/store.md#ghn): connecting the shop's own account, handing over orders, labels, cancelling, the
 * parcel's status moving the order along, and the COD money until GHN has transferred it. GHN is asked for the current state of a
 * parcel every time; its web hook only says when to ask, so a forged, doubled or late call changes nothing.
 */

interface Account {
  location_id: string;
  mode: GhnMode;
  token: string;
  shop_id: number;
  shop_name: string;
  required_note: string;
  default_weight_g: number;
  length: number;
  width: number;
  height: number;
  insure: number;
  hook_token: string;
  last_error: string;
}
interface Shipment {
  id: string;
  location_id: string;
  order_id: string;
  mode: GhnMode;
  client_code: string;
  /** GHN's number; '' = nobody knows whether GHN has the order (the call broke off). */
  code: string;
  status: string;
  active: number;
  cod_cents: number;
  /** What GHN says it collects. */
  cod_remote_cents: number;
  fee_cents: number;
  weight_g: number;
  reason: string;
  partial: number;
  issue: string;
  issue_done: string;
  expected_at: string | null;
  ended_at: string | null;
  transferred_at: string | null;
  next_check_at: string | null;
  error: string;
  created_at: string;
  updated_at: string;
}

/** GHN has not said when it transfers; after this many days the shop should ask. */
const LATE_DAYS = 7;
const MAX_G = 20_000;
const HOUR = 3600_000;
const dong = (cents: number) => Math.round(cents / 100);
const vnd = (cents: number) => centsToMoney(cents, 'VND');
const whole = (v: unknown, label: string, min: number, max: number) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < min || n > max) throw bad(`${label}: từ ${min} đến ${max}`);
  return n;
};

export const storeShippingModule: Module = {
  name: 'store-shipping',
  migrations: [
    [
      '001-init',
      `CREATE TABLE store_ghn (
        location_id TEXT PRIMARY KEY REFERENCES locations(id) ON DELETE CASCADE, mode TEXT NOT NULL, token TEXT NOT NULL, shop_id INTEGER NOT NULL, shop_name TEXT NOT NULL DEFAULT '',
        required_note TEXT NOT NULL DEFAULT 'CHOXEMHANGKHONGTHU', default_weight_g INTEGER NOT NULL DEFAULT 500, length INTEGER NOT NULL DEFAULT 25, width INTEGER NOT NULL DEFAULT 20, height INTEGER NOT NULL DEFAULT 10,
        insure INTEGER NOT NULL DEFAULT 1, hook_token TEXT NOT NULL UNIQUE, last_error TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL
      );
      CREATE TABLE store_shipments (
        id TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE, order_id TEXT NOT NULL REFERENCES store_orders(id) ON DELETE CASCADE,
        mode TEXT NOT NULL, client_code TEXT NOT NULL, code TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1,
        cod_cents INTEGER NOT NULL DEFAULT 0, cod_remote_cents INTEGER NOT NULL DEFAULT 0, fee_cents INTEGER NOT NULL DEFAULT 0, weight_g INTEGER NOT NULL DEFAULT 0,
        reason TEXT NOT NULL DEFAULT '', partial INTEGER NOT NULL DEFAULT 0, issue TEXT NOT NULL DEFAULT '', issue_done TEXT NOT NULL DEFAULT '',
        expected_at TEXT, ended_at TEXT, transferred_at TEXT, next_check_at TEXT, error TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX store_shipments_open ON store_shipments(order_id) WHERE active = 1;
      CREATE INDEX store_shipments_loc ON store_shipments(location_id, created_at);
      CREATE INDEX store_shipments_code ON store_shipments(location_id, code);
      CREATE INDEX store_shipments_due ON store_shipments(next_check_at) WHERE next_check_at IS NOT NULL;`,
    ],
  ],
  register(app: App) {
    const { db, router } = app;
    const fetchImpl: GhnFetch = (url, init) => ((app.services.ghnFetch as GhnFetch | undefined) ?? (fetch as unknown as GhnFetch))(url, init);
    const account = (loc: string) => db.get<Account>('SELECT * FROM store_ghn WHERE location_id = ?', loc);
    const need = (loc: string) => {
      const a = account(loc);
      if (!a) throw new HttpError(409, 'Chưa kết nối GHN: vào Cửa hàng → Thiết lập');
      return a;
    };
    const call = (a: Account, method: 'GET' | 'POST', path: string, body?: unknown) => ghnCall(fetchImpl, { mode: a.mode, token: openSecret(app, a.token), shop_id: a.shop_id }, method, path, body);
    const load = (loc: string, sid: string) => db.get<Shipment>('SELECT * FROM store_shipments WHERE id = ? AND location_id = ?', sid, loc);
    const activeOf = (o: { id: string; location_id: string }) => db.get<Shipment>('SELECT * FROM store_shipments WHERE order_id = ? AND location_id = ? AND active = 1', o.id, o.location_id);
    const save = (s: Shipment, patch: Partial<Shipment>) => void db.update('store_shipments', s.id, { ...patch, updated_at: now() }, s.location_id);

    // --- the account --------------------------------------------------------------------------------------------------------------
    const accountOut = (loc: string) => {
      const a = account(loc);
      const base = { notes: REQUIRED_NOTES, sizes: LABEL_SIZES };
      if (!a) return { connected: false, ...base };
      const { token: _t, hook_token, location_id: _l, insure, ...rest } = a as Account & { updated_at: string };
      return { connected: true, ...rest, insure: !!insure, hook_url: `${app.baseUrl()}/hooks/ghn/${hook_token}`, hook_public: app.baseUrl().startsWith('https://'), ...base };
    };
    /** The token of the form, or the stored one of the same environment. */
    const access = (loc: string, b: any): { mode: GhnMode; token: string } => {
      const mode: GhnMode = b.mode === 'test' ? 'test' : 'live';
      const typed = str(b.token, 'Token', { max: 200 }).trim();
      const cur = account(loc);
      if (!typed && cur?.mode !== mode) throw bad('Dán token API của GHN (môi trường thử và thật có token khác nhau)');
      return { mode, token: typed || openSecret(app, cur!.token) };
    };
    const shopsOf = async (a: { mode: GhnMode; token: string }): Promise<{ id: number; name: string; address: string }[]> => {
      const d = await ghnCall(fetchImpl, a, 'GET', 'v2/shop/all?offset=0&limit=200');
      return (d?.shops ?? []).filter((s: any) => (s.status ?? 1) === 1).map((s: any) => ({ id: Number(s._id), name: String(s.name ?? ''), address: String(s.address ?? '') }));
    };
    router.get('/api/store/ghn', 'location', (ctx) => accountOut(ctx.locationId));
    router.post('/api/store/ghn/shops', 'location', async (ctx) => ({ shops: await shopsOf(access(ctx.locationId, ctx.body ?? {})) }));
    router.put('/api/store/ghn', 'location', async (ctx) => {
      const loc = ctx.locationId;
      const b = ctx.body ?? {};
      const cur = account(loc);
      const a = access(loc, b);
      const shopId = Number(b.shop_id ?? cur?.shop_id);
      const note = String(b.required_note ?? cur?.required_note ?? 'CHOXEMHANGKHONGTHU');
      if (!Object.hasOwn(REQUIRED_NOTES, note)) throw bad('Chọn quyền xem hàng của khách');
      const row = {
        required_note: note,
        default_weight_g: whole(b.default_weight_g ?? cur?.default_weight_g ?? 500, 'Cân nặng (gram)', 1, MAX_G - 1),
        length: whole(b.length ?? cur?.length ?? 25, 'Dài (cm)', 1, 200),
        width: whole(b.width ?? cur?.width ?? 20, 'Rộng (cm)', 1, 200),
        height: whole(b.height ?? cur?.height ?? 10, 'Cao (cm)', 1, 200),
        insure: (b.insure ?? !!(cur?.insure ?? 1)) ? 1 : 0,
        updated_at: now(),
      };
      const shop = (await shopsOf(a)).find((s) => s.id === shopId);
      if (!shop) throw bad('Tài khoản GHN này không có cửa hàng đã chọn');
      const all = { ...row, mode: a.mode, token: sealSecret(app, a.token), shop_id: shop.id, shop_name: shop.name, last_error: '' };
      if (cur) db.run(`UPDATE store_ghn SET ${Object.keys(all).map((k) => `${k} = ?`).join(', ')} WHERE location_id = ?`, ...Object.values(all), loc);
      else db.insert('store_ghn', { location_id: loc, hook_token: token(24), ...all });
      return accountOut(loc);
    });
    router.delete('/api/store/ghn', 'location', (ctx) => {
      db.run('DELETE FROM store_ghn WHERE location_id = ?', ctx.locationId);
      return { ok: true };
    });

    // --- GHN's list of provinces and communes ------------------------------------------------------------------------------------------
    const areas = new Map<string, { at: number; list: GhnArea[] }>();
    async function areaList(a: Account, path: string): Promise<GhnArea[]> {
      const k = `${a.mode} ${path}`;
      const hit = areas.get(k);
      if (hit && Date.now() - hit.at < 24 * HOUR) return hit.list;
      const list = ((await call(a, 'GET', `v3/master-data/${path}`)) ?? []) as GhnArea[];
      if (list.length) areas.set(k, { at: Date.now(), list });
      return list;
    }
    const provincesOf = (a: Account) => areaList(a, 'province/all?offset=0&limit=200');
    const wardsIn = (a: Account) => (pid: number) => areaList(a, `ward/all-by-province-id?province_id=${pid}&offset=0&limit=200`);
    router.get('/api/store/ghn/areas', 'location', async (ctx) => {
      const a = need(ctx.locationId);
      return missingAreas(await provincesOf(a), wardsIn(a));
    });
    async function place(a: Account, o: any): Promise<{ province: string; ward: string; ward_id: number; address: string }> {
      const p = findProvince(await provincesOf(a), String(o.address?.province ?? ''));
      const w = p && findArea(await wardsIn(a)(p._id), String(o.address?.ward ?? ''));
      if (!w) throw new HttpError(409, `GHN không có địa chỉ “${[o.address?.ward, o.address?.city].filter(Boolean).join(', ')}”. Tạo vận đơn trên trang GHN rồi nhập mã.`);
      return { province: p!.name, ward: w.name, ward_id: w._id, address: [o.address.street, w.name, p!.name].join(', ') };
    }

    // --- handing an order over -----------------------------------------------------------------------------------------------------------
    /** What a parcel weighs by the products' weights; products without one count with the shop's usual weight. */
    function weightOf(a: Account | undefined, o: any): { weight_g: number; guessed: boolean } {
      let weight = 0;
      let guessed = false;
      for (const l of o.items as { product_id: string; qty: number; kind: string }[]) {
        if (l.kind !== 'physical') continue;
        const w = db.get<{ w: number }>('SELECT weight_g AS w FROM store_products WHERE product_id = ? AND location_id = ?', l.product_id, o.location_id)?.w ?? 0;
        if (!w) guessed = true;
        weight += (w || a?.default_weight_g || 500) * l.qty;
      }
      return { weight_g: weight, guessed };
    }
    /** Why an order cannot go to GHN ('' = it can). */
    function blocked(o: any): string {
      if (o.currency !== 'VND' || o.address?.country !== 'VN' || !o.address?.ward) return 'Đơn không có địa chỉ giao trong Việt Nam';
      if (!['unfulfilled', 'processing'].includes(o.fulfilment)) return 'Đơn đã gửi hoặc đã đóng';
      if (codOpen(o)) return o.confirmed_at ? '' : 'Gọi khách xác nhận đơn COD trước';
      return o.status === 'paid' ? '' : 'Khách chưa trả tiền';
    }
    interface Parcel {
      weight_g?: unknown;
      required_note?: unknown;
      insure?: unknown;
      note?: unknown;
    }
    function parcel(a: Account, o: any, b: Parcel) {
      const weight = whole(b.weight_g ?? weightOf(a, o).weight_g, 'Cân nặng (gram)', 1, 1_000_000);
      if (weight >= MAX_G) throw bad('Kiện từ 20 kg: tạo vận đơn trên trang GHN rồi nhập mã ở đây');
      const goods = Math.max(0, o.goods_cents - (o.discount_cents ?? 0));
      return { weight, length: a.length, width: a.width, height: a.height, service_type_id: 2, insurance_value: (b.insure ?? !!a.insure) ? Math.min(dong(goods), 5_000_000) : 0, cod: codOpen(o) ? o.total_cents : 0 };
    }
    const busy = new Set<string>();
    async function once<T>(key: string, fn: () => Promise<T>): Promise<T> {
      if (busy.has(key)) throw new HttpError(409, 'Đơn này đang được xử lý, chờ vài giây');
      busy.add(key);
      try {
        return await fn();
      } finally {
        busy.delete(key);
      }
    }
    const create = (loc: string, orderId: string, b: Parcel) =>
      once(orderId, async () => {
        const a = need(loc);
        const o = loadOrder(app, loc, orderId);
        if (!o) throw notFound('Không tìm thấy đơn hàng');
        let s = activeOf(o);
        if (s?.code) throw new HttpError(409, `Đơn ${o.number} đã có vận đơn ${s.code}`);
        const no = blocked(o);
        if (no) throw new HttpError(409, `${o.number}: ${no}`);
        const p = parcel(a, o, b);
        const required = String(b.required_note ?? a.required_note);
        if (!Object.hasOwn(REQUIRED_NOTES, required)) throw bad('Chọn quyền xem hàng của khách');
        const to = await place(a, o);
        // The number the shop gives GHN: asking twice with the same one returns the same parcel, a new parcel after a cancelled one gets the next.
        const again = !!s;
        if (!s) {
          const n = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM store_shipments WHERE order_id = ? AND location_id = ?', orderId, loc)!.n;
          const row = { id: id(), location_id: loc, order_id: orderId, mode: a.mode, client_code: `${o.number}-${o.id.slice(0, 8)}${n ? `-${n + 1}` : ''}`, cod_cents: p.cod, cod_remote_cents: p.cod, weight_g: p.weight, created_at: now(), updated_at: now() };
          db.insert('store_shipments', row);
          s = load(loc, row.id)!;
        }
        let d: any;
        try {
          d = await call(a, 'POST', 'v2/shipping-order/create', {
            to_name: o.name,
            to_phone: String(o.phone).replace(/^\+84/, '0'),
            to_address: to.address,
            to_ward_name: to.ward,
            to_province_name: to.province,
            is_new_to_address: true,
            client_order_code: s.client_code,
            payment_type_id: 1,
            required_note: required,
            note: str(b.note, 'Ghi chú', { max: 500 }),
            cod_amount: dong(p.cod),
            insurance_value: p.insurance_value,
            service_type_id: p.service_type_id,
            weight: p.weight,
            length: p.length,
            width: p.width,
            height: p.height,
            items: o.items.filter((l: any) => l.kind === 'physical').map((l: any) => ({ name: [l.name, l.variant].filter(Boolean).join(' – ').slice(0, 500), code: l.sku || undefined, quantity: l.qty, price: dong(l.unit_cents) })),
          });
          if (!d?.order_code) throw new GhnError('GHN trả lời không có mã vận đơn. Bấm tạo lại.', false);
        } catch (e) {
          if (e instanceof GhnError && e.refused) db.run('DELETE FROM store_shipments WHERE id = ? AND location_id = ?', s.id, loc);
          else save(s, { error: (e as Error).message });
          throw e;
        }
        const code = String(d.order_code);
        save(s, { code, status: 'ready_to_pick', fee_cents: Math.round(Number(d.total_fee) || 0) * 100, expected_at: ghnDate(d.expected_delivery_time), error: '', next_check_at: new Date(Date.now() + (again ? 0 : HOUR / 2)).toISOString() });
        await app.services.store.update(o, { fulfilment: 'processing', carrier: 'ghn', tracking_number: code }, true);
        return load(loc, s.id)!;
      });
    router.post('/api/store/shipments', 'location', async (ctx) => {
      const ids = Array.isArray(ctx.body?.order_ids) ? [...new Set(ctx.body.order_ids.map(String))].slice(0, 50) as string[] : [];
      if (!ids.length) throw bad('Chọn ít nhất một đơn');
      const own = ids.length === 1 ? (ctx.body as Parcel) : {};
      const results: { order_id: string; ok: boolean; code?: string; error?: string }[] = [];
      for (const oid of ids) {
        try {
          results.push({ order_id: oid, ok: true, code: (await create(ctx.locationId, oid, own)).code });
        } catch (e) {
          if (!(e instanceof HttpError)) throw e;
          if (ids.length === 1) throw e;
          results.push({ order_id: oid, ok: false, error: e.message });
        }
      }
      return { results };
    });
    router.post('/api/store/shipments/fee', 'location', async (ctx) => {
      const a = need(ctx.locationId);
      const o = loadOrder(app, ctx.locationId, String(ctx.body?.order_id ?? ''));
      if (!o) throw notFound('Không tìm thấy đơn hàng');
      const { cod, ...p } = parcel(a, o, ctx.body);
      const to = await place(a, o);
      const d = await call(a, 'POST', 'v2/shipping-order/fee', { ...p, cod_value: dong(cod), is_new_to_address: true, to_ward_id_v2: to.ward_id, to_address_v2: to.address });
      return { fee_cents: Math.round(Number(d?.total) || 0) * 100, insurance_cents: Math.round(Number(d?.insurance_fee) || 0) * 100, paid_cents: o.shipping_cents };
    });

    const mine = (loc: string, sid: string) => {
      const s = load(loc, sid);
      if (!s) throw notFound('Không tìm thấy vận đơn');
      return s;
    };
    router.post('/api/store/shipments/:id/cancel', 'location', async (ctx) => {
      const s0 = mine(ctx.locationId, ctx.params.id);
      return once(s0.order_id, async () => {
        const a = need(ctx.locationId);
        const s = mine(ctx.locationId, s0.id);
        if (!s.active) throw new HttpError(409, 'Vận đơn này đã hủy');
        let code = s.code;
        if (!code) {
          // The call that made it broke off: ask GHN whether it exists.
          try {
            code = String((await call(a, 'GET', `v2/shipping-order/detail-by-client-code?client_order_code=${encodeURIComponent(s.client_code)}`))?.order_code ?? '');
          } catch (e) {
            if (!(e instanceof GhnError && e.refused)) throw e;
          }
        }
        if (code) {
          const r = (await call(a, 'POST', 'v2/switch-status/cancel', { order_codes: [code], reason_code: 'GHN-CANCEL-OTHER', reason: 'Shop hủy vận đơn' }))?.[0];
          if (!r?.result) throw new HttpError(409, `GHN không cho hủy: ${String(r?.message ?? 'không rõ lý do').slice(0, 200)}`);
        }
        await closed(s);
        return { ok: true };
      });
    });
    /** The parcel is off: the order waits to be sent again. */
    async function closed(s: Shipment) {
      save(s, { status: 'cancel', active: 0, issue: '', next_check_at: null, ended_at: now() });
      const o = loadOrder(app, s.location_id, s.order_id);
      if (o && !blocked(o)) await app.services.store.update(o, { fulfilment: 'unfulfilled', carrier: '', tracking_number: '' }, true);
    }
    router.get('/api/store/shipments/label', 'location', async (ctx) => {
      const a = need(ctx.locationId);
      const ids = String(ctx.query.get('ids') ?? '').split(',').filter(Boolean).slice(0, 200);
      const codes = ids.map((x) => mine(ctx.locationId, x)).filter((s) => s.active && s.code && s.mode === a.mode).map((s) => s.code);
      if (!codes.length) throw bad('Chọn ít nhất một vận đơn đang mở');
      const d = await call(a, 'POST', 'v2/a5/gen-token', { order_codes: codes });
      return { __raw: true as const, status: 302, headers: { location: labelUrl(a.mode, String(d?.token ?? ''), String(ctx.query.get('size') ?? '')), 'referrer-policy': 'no-referrer' }, body: '' };
    });

    // --- the parcel's state ----------------------------------------------------------------------------------------------------------------
    const mismatch = (s: Shipment) => !!s.active && s.cod_remote_cents !== s.cod_cents;
    /** What a person has to decide; '' = nothing. */
    function issueOf(s: Shipment, o: any): string {
      const phase = phaseOf(s.status);
      if (phase === 'cancelled') return s.active || o.fulfilment !== 'shipped' ? '' : 'GHN đã hủy vận đơn sau khi lấy hàng. Hỏi GHN rồi tự đóng đơn.';
      if (phase === 'delivered' && o.status === 'cancelled') return 'GHN báo đã giao nhưng đơn đã đóng. Hỏi GHN về tiền thu hộ.';
      if (mismatch(s)) return `GHN ghi thu hộ ${vnd(s.cod_remote_cents)}, đơn cần thu ${vnd(s.cod_cents)}. Hỏi GHN rồi tự đóng đơn.`;
      if (s.partial) return 'Khách chỉ nhận một phần. Kiểm hàng trả về rồi tự đóng đơn.';
      if (phase === 'trouble') return `${statusLabel(s.status)}. Làm việc với GHN, rồi tự đóng đơn hoặc hoàn tiền cho khách.`;
      if (phase === 'returned' && o.status === 'paid') return 'Hàng đã trả về, khách đã trả tiền: hoàn tiền cho khách hoặc giao lại.';
      if (['cancelled', 'refunded'].includes(o.status) && (phase === 'waiting' || phase === 'moving')) return 'Đơn đã đóng nhưng GHN vẫn đang giao.';
      if (s.status === 'delivery_fail') return 'Giao chưa được. Gọi khách để hẹn lại.';
      return '';
    }
    async function follow(s: Shipment) {
      const step = (o: any, fulfilment: string) => app.services.store.update(o, { fulfilment }, true);
      const order = () => loadOrder(app, s.location_id, s.order_id);
      const phase = phaseOf(s.status);
      let o = order();
      if (!o) return;
      if (phase === 'cancelled') {
        if (!blocked(o)) return closed(s);
        save(s, { active: 0 });
        return;
      }
      if (phase === 'waiting') return;
      const live = () => codOpen(o) || o.status === 'paid';
      if (live() && ['unfulfilled', 'processing'].includes(o.fulfilment)) (await step(o, 'shipped'), (o = order()));
      if (!live() || mismatch(s) || s.partial || o.fulfilment !== 'shipped') return;
      if (phase === 'delivered') await step(o, 'delivered');
      if (phase === 'returned' && codOpen(o)) await step(o, 'returned');
    }
    const nextCheck = (s: Shipment): string | null => {
      const at = (ms: number) => new Date(Date.now() + ms).toISOString();
      const phase = phaseOf(s.status);
      const days = s.ended_at ? (Date.now() - Date.parse(s.ended_at)) / (24 * HOUR) : 0;
      if (phase === 'cancelled') return null;
      if (!s.ended_at) return at(HOUR / 2);
      if (phase === 'delivered' && s.cod_remote_cents > 0 && !s.transferred_at) return at(days > 30 ? 24 * HOUR : 6 * HOUR);
      return days < 3 ? at(24 * HOUR) : null;
    };
    const again = new Set<string>();
    const syncing = new Map<string, Promise<void>>();
    /** Reads the parcel at GHN and lets the order follow. One at a time per parcel; a call meanwhile reads once more afterwards. */
    function sync(loc: string, sid: string): Promise<void> {
      const cur = syncing.get(sid);
      if (cur) return again.add(sid), cur;
      const run = (async () => {
        do {
          again.delete(sid);
          await read(loc, sid);
        } while (again.has(sid));
      })().finally(() => syncing.delete(sid));
      syncing.set(sid, run);
      return run;
    }
    async function read(loc: string, sid: string) {
      const s = load(loc, sid);
      const a = s && account(s.location_id);
      if (!s?.code || !a) return;
      let d: any;
      let fee = s.fee_cents;
      try {
        if (a.mode !== s.mode) throw new GhnError(`Vận đơn này thuộc môi trường ${s.mode === 'test' ? 'thử' : 'thật'} của GHN`, true);
        d = await call(a, 'GET', `v2/shipping-order/detail?order_code=${encodeURIComponent(s.code)}`);
        if (!d?.status || String(d.order_code) !== s.code) throw new GhnError('GHN trả lời không đúng vận đơn', false);
      } catch (e) {
        save(s, { error: (e as Error).message, next_check_at: new Date(Date.now() + (e instanceof GhnError && e.refused ? 6 : 1) * HOUR).toISOString() });
        throw e;
      }
      const status = String(d.status);
      const ended = ['delivered', 'returned', 'cancelled', 'trouble'].includes(phaseOf(status));
      if (status !== s.status || ended) {
        // The fee changes with a return or a new address; the last known one stays when GHN does not answer.
        const f = await call(a, 'GET', `v2/shipping-order/soc?order_code=${encodeURIComponent(s.code)}`).catch(() => null);
        if (f?.detail) fee = Math.round(Number(f.detail.total) || 0) * 100 || fee;
      }
      const cod = Math.round(Number(d.cod_amount));
      save(s, {
        status,
        fee_cents: fee,
        cod_remote_cents: Number.isFinite(cod) ? cod * 100 : s.cod_remote_cents,
        expected_at: ghnDate(d.leadtime) ?? s.expected_at,
        ended_at: ended ? (s.ended_at ?? ghnDate(d.updated_date) ?? now()) : null,
        transferred_at: ghnDate(d.cod_transfer_date) ?? (d.is_cod_transferred === true ? (s.transferred_at ?? now()) : null),
        error: '',
      });
      await follow(load(loc, sid)!);
      const next = load(loc, sid)!;
      const issue = issueOf(next, loadOrder(app, s.location_id, s.order_id) ?? {});
      save(next, { issue, next_check_at: next.active ? nextCheck(next) : null });
      if (issue && issue !== s.issue && issue !== s.issue_done) {
        const to = settingsOf(app, s.location_id).notify_email;
        const number = db.get<{ number: string }>('SELECT number FROM store_orders WHERE id = ? AND location_id = ?', s.order_id, s.location_id)?.number;
        if (to) void notifyTeam(app, s.location_id, `Đơn ${number}: ${statusLabel(status)}`, `Vận đơn GHN ${s.code}\n${issue}\n\n${app.baseUrl()}/app/shop/shipping`, to).catch(() => undefined);
      }
    }
    router.post('/hooks/ghn/:token', 'public', (ctx) => {
      const a = db.get<{ location_id: string }>('SELECT location_id FROM store_ghn WHERE hook_token = ?', ctx.params.token);
      if (!a) throw notFound('Not found');
      const b = ctx.body ?? {};
      const s = db.get<Shipment>(`SELECT * FROM store_shipments WHERE location_id = ? AND code = ? AND code != ''`, a.location_id, String(b.OrderCode ?? ''));
      if (!s) return { ok: true };
      // Only these two are not in GHN's order detail; everything that moves money or goods is read there.
      save(s, { reason: String(b.Reason ?? '').slice(0, 300) || s.reason, partial: s.partial || b.PartialReturnCode ? 1 : 0, next_check_at: now() });
      void sync(s.location_id, s.id).catch(() => undefined);
      return { ok: true };
    });
    router.post('/api/store/shipments/:id/sync', 'location', async (ctx) => {
      const s = mine(ctx.locationId, ctx.params.id);
      need(ctx.locationId);
      if (!s.code) throw new HttpError(409, 'Chưa có mã vận đơn: bấm tạo lại');
      await sync(ctx.locationId, s.id);
      return out(load(ctx.locationId, s.id)!);
    });
    router.post('/api/store/shipments/:id/resolve', 'location', (ctx) => {
      const s = mine(ctx.locationId, ctx.params.id);
      save(s, { issue_done: s.issue });
      return out(load(ctx.locationId, s.id)!);
    });
    app.onTick(async () => {
      const due = db.all<Shipment>(`SELECT s.* FROM store_shipments s JOIN store_ghn g ON g.location_id = s.location_id AND g.mode = s.mode WHERE s.next_check_at <= ? AND s.code != '' ORDER BY s.next_check_at LIMIT 20`, now());
      const down = new Set<string>();
      for (const s of due) {
        if (down.has(s.location_id)) continue;
        try {
          await sync(s.location_id, s.id);
          db.run(`UPDATE store_ghn SET last_error = '' WHERE location_id = ? AND last_error != ''`, s.location_id);
        } catch (e) {
          down.add(s.location_id);
          db.run('UPDATE store_ghn SET last_error = ? WHERE location_id = ?', (e as Error).message, s.location_id);
        }
      }
    });

    // --- lists and the COD money --------------------------------------------------------------------------------------------------------------
    type CodState = '' | 'held' | 'late' | 'transferred';
    const codState = (s: Shipment): CodState =>
      phaseOf(s.status) !== 'delivered' || s.cod_remote_cents <= 0 ? '' : s.transferred_at ? 'transferred' : Date.now() - Date.parse(s.ended_at ?? s.updated_at) > LATE_DAYS * 24 * HOUR ? 'late' : 'held';
    const out = (s: Shipment) => ({
      id: s.id, order_id: s.order_id, code: s.code, status: s.status, status_label: s.code ? statusLabel(s.status) : 'Chưa rõ GHN đã nhận chưa', phase: s.code ? phaseOf(s.status) : 'unknown', active: !!s.active, test: s.mode === 'test',
      cod_cents: s.cod_cents, cod_remote_cents: s.cod_remote_cents, cod_state: codState(s), fee_cents: s.fee_cents, weight_g: s.weight_g, reason: s.reason, issue: s.issue === s.issue_done ? '' : s.issue,
      expected_at: s.expected_at, ended_at: s.ended_at, transferred_at: s.transferred_at, error: s.error, created_at: s.created_at, tracking_url: s.code && s.mode === 'live' ? trackingUrl('ghn', s.code) : '',
    });
    type Row = Shipment & { number: string; name: string; phone: string };
    const rowsOf = (loc: string, since: string) =>
      db
        .all<Row>(`SELECT s.*, o.number, o.name, o.phone FROM store_shipments s JOIN store_orders o ON o.id = s.order_id WHERE s.location_id = ? AND (s.active = 1 AND (s.ended_at IS NULL OR s.issue != '' OR (s.cod_remote_cents > 0 AND s.transferred_at IS NULL AND s.status = 'delivered')) OR COALESCE(s.transferred_at, s.ended_at, s.created_at) >= ?) ORDER BY s.created_at DESC LIMIT 2000`, loc, since)
        .map((s) => ({ ...out(s), number: s.number, name: s.name, phone: s.phone }));
    const sinceOf = (v: string | null) => new Date(Date.now() - Math.min(366, Math.max(1, Number(v) || 30)) * 24 * HOUR).toISOString();
    router.get('/api/store/shipments', 'location', (ctx) => {
      const loc = ctx.locationId;
      const since = sinceOf(ctx.query.get('days'));
      const a = account(loc);
      const rows = rowsOf(loc, since);
      const real = rows.filter((r) => !r.test || a?.mode === 'test');
      const sum = (list: typeof rows, k: 'cod_remote_cents' | 'fee_cents') => list.reduce((n, r) => n + r[k], 0);
      const at = (st: CodState) => real.filter((r) => r.cod_state === st);
      const paid = at('transferred').filter((r) => r.transferred_at! >= since);
      // The fees of the period: parcels that ended in it, returned ones too.
      const ended = real.filter((r) => r.ended_at && r.ended_at >= since && r.phase !== 'cancelled');
      const orders = db
        .all<{ id: string }>(`SELECT o.id FROM store_orders o LEFT JOIN store_shipments s ON s.order_id = o.id AND s.active = 1 WHERE o.location_id = ? AND o.fulfilment IN ('unfulfilled', 'processing') AND (o.status = 'paid' OR (o.status = 'pending' AND o.provider = 'cod' AND o.confirmed_at IS NOT NULL)) AND (s.id IS NULL OR s.code = '') ORDER BY o.created_at LIMIT 200`, loc)
        .map((x) => loadOrder(app, loc, x.id))
        .filter((o) => !blocked(o))
        .map((o) => ({ id: o.id, number: o.number, name: o.name, address: [o.address.street, o.address.ward, o.address.city].filter(Boolean).join(', '), cod_cents: codOpen(o) ? o.total_cents : 0, ...weightOf(a, o), error: activeOf(o)?.error ?? '' }));
      return {
        connected: !!a, test: a?.mode === 'test', last_error: a?.last_error ?? '', late_days: LATE_DAYS, sizes: LABEL_SIZES, orders, rows,
        cod: { held_cents: sum(at('held'), 'cod_remote_cents'), late_cents: sum(at('late'), 'cod_remote_cents'), transferred_cents: sum(paid, 'cod_remote_cents'), fee_cents: sum(ended, 'fee_cents'), held: at('held').length, late: at('late').length, transferred: paid.length },
      };
    });
    const COD_LABEL: Record<CodState, string> = { '': '', held: 'GHN đang giữ', late: `Quá ${LATE_DAYS} ngày chưa chuyển`, transferred: 'Đã chuyển' };
    router.get('/api/store/shipments/export', 'location', (ctx) => {
      const day = (v: string | null) => (v ? new Date(v).toLocaleDateString('sv-SE', { timeZone: app.location(ctx.locationId)?.timezone || 'Asia/Ho_Chi_Minh' }) : '');
      const rows = rowsOf(ctx.locationId, sinceOf(ctx.query.get('days')));
      const csv = toCsv([
        ['Mã đơn', 'Mã vận đơn', 'Khách hàng', 'Trạng thái', 'Môi trường', 'Tạo ngày', 'Kết thúc ngày', 'Đơn cần thu (₫)', 'GHN thu hộ (₫)', 'Tiền COD', 'GHN chuyển ngày', 'Phí GHN (₫)', 'Cần xử lý'],
        ...rows.map((r) => [r.number, r.code, r.name, r.status_label, r.test ? 'Thử' : 'Thật', day(r.created_at), day(r.ended_at), dong(r.cod_cents), dong(r.cod_remote_cents), COD_LABEL[r.cod_state], day(r.transferred_at), dong(r.fee_cents), r.issue]),
      ]);
      const res = text(`\ufeff${csv}`, 'text/csv; charset=utf-8');
      res.headers['content-disposition'] = 'attachment; filename="doi-soat-ghn.csv"';
      return res;
    });

    app.services.storeShipping = {
      /** The order has a parcel that GHN may still pick up or carries. */
      open: (o: { id: string; location_id: string }) => {
        const s = activeOf(o);
        return !!s && !!account(s.location_id) && (!s.code || ['waiting', 'moving', 'back'].includes(phaseOf(s.status)));
      },
      waiting: (o: { id: string; location_id: string }) => {
        const s = activeOf(o);
        return !!s && !!account(s.location_id) && (!s.code || phaseOf(s.status) === 'waiting');
      },
      ofOrder: (o: any) => {
        const s = activeOf(o);
        const a = account(o.location_id);
        if (!s && (!a || blocked(o))) return null;
        return { current: s ? out(s) : null, can_create: !!a && !s?.code && !blocked(o), ...weightOf(a, o), required_note: a?.required_note ?? '', insure: !!a?.insure, notes: REQUIRED_NOTES, sizes: LABEL_SIZES };
      },
    };
  },
};
