import type { App } from '../core/app.js';
import { parseJson } from '../core/db.js';
import { pageUrl } from './site-url.js';
import { settingsOf, storeKey } from './store-catalog.js';

/**
 * Addresses of a shop (docs/store.md#website). One website of the sub-account is the shop's: its products live there under
 * /san-pham/<slug>, its collections under /danh-muc/<slug>, the cart under /gio-hang – and checkout, order and payment pages are
 * linked on the same domain, so a buyer never leaves it.
 */
export const SHOP_PATHS = { all: 'san-pham', collection: 'danh-muc', cart: 'gio-hang' } as const;

export interface ShopLinks {
  site: any;
  home: string;
  all: string;
  cart: string;
  product(slug: string): string;
  collection(slug: string): string;
}

export function shopLinks(app: App, locationId: string): ShopLinks | undefined {
  const s = settingsOf(app, locationId);
  if (!s.enabled || !s.site_id) return undefined;
  const site = parseJson(app.db.get('SELECT * FROM funnels WHERE id = ? AND location_id = ?', s.site_id, locationId), ['settings']);
  if (!site) return undefined;
  const at = (slug: string) => pageUrl(app, site, { slug });
  return {
    site,
    home: pageUrl(app, site),
    all: at(SHOP_PATHS.all),
    cart: at(SHOP_PATHS.cart),
    product: (slug) => at(`${SHOP_PATHS.all}/${encodeURIComponent(slug)}`),
    collection: (slug) => at(`${SHOP_PATHS.collection}/${encodeURIComponent(slug)}`),
  };
}

/** Where the shop's own pages (checkout, order) are served: its website's domain, else the app's address. */
export function shopOrigin(app: App, locationId: string): string {
  const l = shopLinks(app, locationId);
  if (!l || l.home.startsWith(`${app.baseUrl()}/`)) return app.baseUrl();
  return new URL(l.home).origin;
}
export const storeBase = (app: App, locationId: string) => `${shopOrigin(app, locationId)}/store/${encodeURIComponent(storeKey(app, locationId))}`;
