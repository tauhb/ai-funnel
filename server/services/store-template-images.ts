import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { col, h, p, row, section, type B, type SiteTemplate } from './site-templates-kit.js';

/** Pictures of the shop templates (server/assets/shops; the build copies them next to the compiled server). */
const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'shops');
export const readShopImage = (name: string) => readFileSync(join(DIR, `${name.replace(/[^a-z0-9-]/g, '')}.jpg`));

export const shopImages = (t: SiteTemplate): string[] => (t.shop ? [...new Set([...[...JSON.stringify(t.pages).matchAll(/shop-img:([a-z0-9-]+)/g)].map((m) => m[1]), ...t.shop.samples.map((s) => s.image)])] : []);

/** The gallery's preview has no store: the sample products stand in for its blocks. */
export function previewShop(t: SiteTemplate, blocks: B[]): B[] {
  if (!t.shop) return blocks;
  const { samples, collections } = t.shop;
  return blocks.map((b) => {
    if (b.type === 'store_products') return section([row([col(12, [h(b.heading, 2)])]), row(samples.map((s) => col(3, [{ type: 'image', src: `shop-img:${s.image}`, alt: s.name }, p(`${s.name}\n**${s.price.toLocaleString('vi-VN')} ₫**`)], { r: { phone: { span: 6 } } })), { stack: 'never', gap: 16 })], { pad_y: b.padding });
    if (b.type === 'store_collections') return section([row([col(12, [h(b.heading, 2)])]), row(collections.map(([k, name]) => col(4, [{ type: 'image', src: `shop-img:${samples.find((s) => s.collection === k)?.image}`, alt: '' }, p(`**${name}**`)])), { gap: 16, stack: 'never' })], { pad_y: b.padding });
    return b;
  });
}
