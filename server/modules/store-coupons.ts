import type { App, Module } from '../core/app.js';
import { bad, notFound, num, str } from '../core/http.js';
import { centsToMoney, id, now } from '../core/util.js';

/**
 * Discount codes of the store's cart (docs/store.md#discount-codes): percent or a fixed amount off the goods (not off shipping or
 * gift cards), with a minimum order, an end date and a number of uses. The uses are the orders that carry the code – a cancelled
 * order gives its use back. The codes of buy links (modules/coupon-codes.ts) belong to one product and stay separate.
 */

export interface StoreCoupon {
  id: string;
  location_id: string;
  code: string;
  kind: 'percent' | 'amount';
  /** Percent (1–100) or gross cents. */
  value: number;
  min_order_cents: number;
  max_uses: number | null;
  expires_at: string | null;
  active: number;
  created_at: string;
}

const CODE = /^[A-Z0-9_-]{3,30}$/;
const usesOf = (app: App, c: Pick<StoreCoupon, 'id' | 'location_id'>) => app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM store_orders WHERE location_id = ? AND coupon_id = ? AND status != 'cancelled'`, c.location_id, c.id)?.n ?? 0;

export const hasCoupons = (app: App, loc: string) => !!app.db.get('SELECT 1 AS x FROM store_coupons WHERE location_id = ? AND active = 1 LIMIT 1', loc);

/** What a code takes off goods worth `goods` (gross, without gift cards) – or why it does not. */
export function checkCoupon(app: App, loc: string, raw: unknown, goods: number, currency: string): { coupon?: StoreCoupon; cents: number; error: string } {
  const code = String(raw ?? '').trim().toUpperCase();
  if (!code) return { cents: 0, error: '' };
  const c = CODE.test(code) ? app.db.get<StoreCoupon>('SELECT * FROM store_coupons WHERE location_id = ? AND code = ?', loc, code) : undefined;
  const no = (error: string) => ({ cents: 0, error });
  if (!c || !c.active) return no('Mã giảm giá không đúng');
  if (c.expires_at && Date.parse(c.expires_at) < Date.now()) return no('Mã giảm giá đã hết hạn');
  if (c.max_uses !== null && usesOf(app, c) >= c.max_uses) return no('Mã giảm giá đã hết lượt dùng');
  if (goods < c.min_order_cents) return no(`Mã này áp dụng cho đơn từ ${centsToMoney(c.min_order_cents, currency)}`);
  const unit = currency === 'VND' ? 100 : 1;
  const cents = Math.min(goods, c.kind === 'percent' ? Math.round((goods * c.value) / 100 / unit) * unit : c.value);
  return cents > 0 ? { coupon: c, cents, error: '' } : no('Mã này không áp dụng cho giỏ hàng này');
}

export const storeCouponsModule: Module = {
  name: 'store-coupons',
  migrations: [
    [
      '001-init',
      `CREATE TABLE store_coupons (
        id TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE, code TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'percent',
        value INTEGER NOT NULL, min_order_cents INTEGER NOT NULL DEFAULT 0, max_uses INTEGER, expires_at TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL,
        UNIQUE(location_id, code)
      );`,
    ],
  ],
  register(app) {
    const { db, router } = app;
    const out = (c: StoreCoupon) => ({ ...c, active: !!c.active, uses: usesOf(app, c) });
    const mine = (loc: string, cid: string) => {
      const c = db.get<StoreCoupon>('SELECT * FROM store_coupons WHERE id = ? AND location_id = ?', cid, loc);
      if (!c) throw notFound('Không tìm thấy mã giảm giá');
      return c;
    };
    const clean = (loc: string, b: any, curId = '') => {
      const code = str(b.code, 'Mã', { required: true, max: 30 }).toUpperCase();
      if (!CODE.test(code)) throw bad('Mã gồm 3–30 chữ cái không dấu, số, gạch ngang hoặc gạch dưới');
      if (db.get('SELECT 1 AS x FROM store_coupons WHERE location_id = ? AND code = ? AND id != ?', loc, code, curId)) throw bad('Mã này đã có');
      const kind = b.kind === 'amount' ? 'amount' : 'percent';
      const value = Math.round(num(b.value));
      if (value < 1 || (kind === 'percent' && value > 100)) throw bad(kind === 'percent' ? 'Phần trăm giảm từ 1 đến 100' : 'Số tiền giảm phải lớn hơn 0');
      const uses = b.max_uses === null || b.max_uses === undefined || b.max_uses === '' ? null : Math.round(num(b.max_uses));
      if (uses !== null && uses < 1) throw bad('Số lượt dùng phải từ 1');
      const exp = b.expires_at ? new Date(b.expires_at) : null;
      if (exp && Number.isNaN(exp.getTime())) throw bad('Ngày hết hạn không hợp lệ');
      return { code, kind, value, min_order_cents: Math.max(0, Math.round(num(b.min_order_cents))), max_uses: uses, expires_at: exp ? exp.toISOString() : null, active: b.active === false || b.active === 0 ? 0 : 1 };
    };
    router.get('/api/store/coupons', 'location', (ctx) => db.all<StoreCoupon>('SELECT * FROM store_coupons WHERE location_id = ? ORDER BY created_at DESC', ctx.locationId).map(out));
    router.post('/api/store/coupons', 'location', (ctx) => {
      const row = { id: id(), location_id: ctx.locationId, ...clean(ctx.locationId, ctx.body ?? {}), created_at: now() };
      db.insert('store_coupons', row);
      return out(row as StoreCoupon);
    });
    router.patch('/api/store/coupons/:id', 'location', (ctx) => {
      const cur = mine(ctx.locationId, ctx.params.id);
      db.update('store_coupons', cur.id, clean(ctx.locationId, { ...cur, ...(ctx.body ?? {}) }, cur.id), ctx.locationId);
      return out(mine(ctx.locationId, cur.id));
    });
    router.delete('/api/store/coupons/:id', 'location', (ctx) => {
      db.run('DELETE FROM store_coupons WHERE id = ? AND location_id = ?', mine(ctx.locationId, ctx.params.id).id, ctx.locationId);
      return { ok: true };
    });
  },
};
