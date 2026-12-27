import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { App, Module } from '../core/app.js';
import { notFound, type Ctx } from '../core/http.js';
import { id, now } from '../core/util.js';
import { callRoute } from '../services/route-call.js';
import type { SiteTemplate } from '../services/site-templates-kit.js';
import { SHOP_TEMPLATES } from '../services/site-templates-shops.js';
import { catalog, settingsOf } from '../services/store-catalog.js';
import { cleanSettings } from '../services/store-model.js';
import { readShopImage, shopImages } from '../services/store-template-images.js';

/**
 * A shop website from a template (docs/store.md#templates): the new site becomes the shop's website, the store opens on it, the seven
 * policy pages are written, and a shop that sells nothing yet gets sample products – marked "Hàng mẫu", taken off sale in one click.
 */

const SAMPLE = 'Hàng mẫu';

export const storeTemplatesModule: Module = {
  name: 'store-templates',
  register(app: App) {
    const { db, router } = app;

    /** Puts the template's pictures into the media library of the sub-account: name → address. */
    const images = (loc: string, t: SiteTemplate): Map<string, string> => {
      const dir = join(app.config.dataDir, 'uploads');
      mkdirSync(dir, { recursive: true });
      return new Map(
        shopImages(t).map((name) => {
          const had = db.get<{ file: string }>('SELECT file FROM uploads WHERE location_id = ? AND name = ?', loc, `${name}.jpg`);
          if (had) return [name, `/uploads/${had.file}`];
          const buf = readShopImage(name);
          const file = `${id(20)}.jpg`;
          writeFileSync(join(dir, file), buf);
          db.insert('uploads', { id: id(), location_id: loc, name: `${name}.jpg`, file, mime: 'image/jpeg', size: buf.length, created_at: now() });
          return [name, `/uploads/${file}`];
        }),
      );
    };

    const setUp = async (ctx: Ctx, t: SiteTemplate, siteId: string, name: string, pics: Map<string, string>): Promise<string[]> => {
      const loc = ctx.locationId;
      const notes: string[] = [];
      const cur = settingsOf(app, loc);
      // A shop that already sells on a website keeps it until told otherwise.
      if (cur.site_id && ctx.body?.use_shop !== true && db.get('SELECT 1 AS x FROM funnels WHERE id = ? AND location_id = ?', cur.site_id, loc)) return ['Cửa hàng vẫn dùng website cũ. Đổi sang website này ở Cửa hàng → Website.'];
      const fresh = !catalog(app, loc, { publishedOnly: true }).length;
      app.services.storeSettingsSave(loc, cleanSettings({ enabled: true, site_id: siteId, name: cur.name || name }, cur));
      if (fresh) {
        const colls = new Map<string, string>();
        for (const [n, [slug, label]] of t.shop!.collections.entries()) {
          const had = db.get<{ id: string }>('SELECT id FROM store_collections WHERE location_id = ? AND slug = ?', loc, slug);
          colls.set(slug, had?.id ?? (await callRoute(app, ctx, 'POST', '/api/store/collections', { name: label, slug, position: n })).id);
        }
        for (const [n, s] of t.shop!.samples.entries()) {
          const p = await callRoute(app, ctx, 'POST', '/api/products', { name: s.name, description: s.description, price_cents: s.price * 100, tax_rate: 0, currency: cur.currency });
          await callRoute(app, ctx, 'PUT', `/api/store/products/${p.id}`, { published: true, kind: 'physical', slug: db.get('SELECT 1 AS x FROM store_products WHERE location_id = ? AND slug = ?', loc, s.slug) ? undefined : s.slug, images: [pics.get(s.image)], collection_ids: [colls.get(s.collection)], compare_cents: (s.compare ?? 0) * 100, position: n, label: [{ name: SAMPLE, value: 'Sản phẩm minh họa, chưa bán' }] });
          if (s.sizes) {
            const sku = `MAU-${p.id.slice(0, 6)}`;
            const parent = await callRoute(app, ctx, 'POST', '/api/inventory/articles', { sku, name: s.name, product_id: p.id });
            for (const size of s.sizes) await callRoute(app, ctx, 'POST', '/api/inventory/articles', { sku: `${sku}-${size}`, name: s.name, variant: size, parent_id: parent.id, initial_qty: 10 });
          }
        }
        notes.push('Website đang có sản phẩm mẫu. Thêm hàng của shop rồi gỡ hàng mẫu ở Cửa hàng → Website.');
      }
      app.services.storePolicies.write(loc);
      notes.push('Bảy trang chính sách là bản nháp. Điền thông tin người bán, đọc lại và nhờ luật sư xem trước khi mở bán.');
      return notes;
    };
    app.services.storeTemplates = { images, setUp };

    /** The pictures of the shop templates, for the gallery's preview (a site that was made has its own copies under /uploads). */
    router.get('/shop-img/:file', 'public', (ctx) => {
      const name = String(ctx.params.file).replace(/\.jpg$/, '');
      if (!SHOP_TEMPLATES.some((t) => shopImages(t).includes(name))) throw notFound();
      return { __raw: true, status: 200, headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=86400' }, body: readShopImage(name) };
    });

    /** Takes the sample products off sale (they stay in the product list, inactive). */
    router.post('/api/store/samples/remove', 'location', (ctx) => {
      const rows = catalog(app, ctx.locationId).filter((p) => p.label.some((l) => l.name === SAMPLE));
      db.tx(() => {
        for (const p of rows) {
          db.run('UPDATE store_products SET published = 0, updated_at = ? WHERE product_id = ? AND location_id = ?', now(), p.id, ctx.locationId);
          db.run('UPDATE products SET active = 0 WHERE id = ? AND location_id = ?', p.id, ctx.locationId);
        }
      });
      return { removed: rows.filter((p) => p.published).length };
    });
  },
};
