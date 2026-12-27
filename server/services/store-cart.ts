import type { App } from '../core/app.js';
import { parseJson } from '../core/db.js';
import type { Ctx } from '../core/http.js';
import { now, token } from '../core/util.js';
import type { CatalogProduct } from './store-catalog.js';

/**
 * The buyer's cart (docs/store.md#cart-checkout-order-page): a row in store_carts, known by a cookie of the shop's domain. Website pages
 * are sandboxed and have no storage of their own – a cookie the server sets works there, needs no script, and is only the cart's token.
 */
export type CartItem = { product_id: string; article_id: string | null; qty: number };
export interface Cart {
  id: string;
  items: CartItem[];
  email: string;
}

const COOKIE_DAYS = 30;
const cookieOf = (locationId: string) => `gio_${locationId}`;
const TOKEN = /^[A-Za-z0-9_-]{16,40}$/;

/** Cart lines from a request: known, published products of this store only, merged, at most 50 lines. */
export function cleanItems(products: CatalogProduct[], raw: unknown): { items: CartItem[]; removed: number } {
  const out: CartItem[] = [];
  let removed = 0;
  for (const it of (Array.isArray(raw) ? raw : []).slice(0, 100) as any[]) {
    const p = products.find((x) => x.id === String(it?.product_id ?? ''));
    const art = it?.article_id ? String(it.article_id) : null;
    if (!p || (p.variants.length && !p.variants.some((v) => v.article_id === art))) {
      removed++;
      continue;
    }
    const qty = Math.max(1, Math.min(99, Math.round(Number(it?.qty) || 1)));
    const article = p.variants.length ? art : null;
    const same = out.find((x) => x.product_id === p.id && x.article_id === article);
    if (same) same.qty = Math.min(99, same.qty + qty);
    else if (out.length < 50) out.push({ product_id: p.id, article_id: article, qty });
  }
  return { items: out, removed };
}

export function openCart(app: App, locationId: string, tok: unknown): Cart | undefined {
  if (typeof tok !== 'string' || !TOKEN.test(tok)) return undefined;
  return parseJson(app.db.get<any>(`SELECT id, items, email FROM store_carts WHERE id = ? AND location_id = ? AND status = 'open'`, tok, locationId), ['items']) as Cart | undefined;
}
export const cartOf = (app: App, ctx: Pick<Ctx, 'cookies'>, locationId: string) => openCart(app, locationId, ctx.cookies[cookieOf(locationId)]);

export const rememberCart = (ctx: Ctx, locationId: string, cartId: string) => ctx.setCookie(cookieOf(locationId), cartId, { maxAge: COOKIE_DAYS * 86400 });
/** The order is placed: this browser starts with an empty cart again (another cart it began meanwhile stays). */
export function forgetCart(ctx: Ctx, locationId: string, cartId: string | null) {
  if (cartId && ctx.cookies[cookieOf(locationId)] === cartId) ctx.setCookie(cookieOf(locationId), '', { maxAge: 0 });
}

/** Saves the lines (a new cart only when there is something in it) and starts the abandoned-cart clock again. */
export function saveCart(app: App, locationId: string, cart: Cart | undefined, items: CartItem[], email = cart?.email ?? ''): Cart | undefined {
  if (cart) {
    app.db.run('UPDATE store_carts SET items = ?, email = ?, updated_at = ?, reminded_at = NULL WHERE id = ? AND location_id = ?', JSON.stringify(items), email, now(), cart.id, locationId);
    return { ...cart, items, email };
  }
  if (!items.length) return undefined;
  const row = { id: token(18), location_id: locationId, items, email, country: '', status: 'open', created_at: now(), updated_at: now() };
  app.db.insert('store_carts', row);
  return { id: row.id, items, email };
}
