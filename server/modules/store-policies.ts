import type { App, Module } from '../core/app.js';
import { bad, type Ctx } from '../core/http.js';
import { id, now } from '../core/util.js';
import { catalog, settingsOf } from '../services/store-catalog.js';
import { readyProviders } from '../services/pay-registry.js';
import { cleanBlocks } from '../services/site-layout.js';
import { shopLinks } from '../services/store-links.js';
import { cleanSettings } from '../services/store-model.js';
import { POLICY_PAGES, cleanPolicy, missing, policyBlocks, type PolicyInput } from '../services/store-policy-texts.js';
import { pageUrl } from '../services/site-url.js';

/**
 * Policy pages of the shop (docs/store.md#policies): company data and a few answers in, seven pages on the shop's website out – linked in
 * the footer – and the list of what is still open before the shop may sell. A page the shop changed by hand stays as it is unless asked.
 */

/** Company data this screen edits (stored with the legal texts, modules/legal-pages.ts). */
const COMPANY = ['company', 'owner', 'street', 'city', 'email', 'phone', 'register_no', 'register_court', 'vat_id'] as const;
const TRACKER_NAMES: Record<string, string> = { ga: 'Google Analytics', google_ads: 'Google Ads', meta_pixel: 'Meta Pixel', tiktok: 'TikTok Pixel', linkedin: 'LinkedIn Insight', hotjar: 'Hotjar/Clarity' };

export const storePoliciesModule: Module = {
  name: 'store-policies',
  register(app: App) {
    const { db, router } = app;
    const inputOf = (loc: string): PolicyInput => {
      const store = settingsOf(app, loc);
      const prof = (app.services.legalTexts?.profile?.(loc) ?? {}) as Record<string, string>;
      const l = shopLinks(app, loc);
      const ready = readyProviders(app, loc).map((p) => (p.id === 'stripe' ? 'Thẻ ngân hàng (Stripe)' : p.label));
      const trackers = ((app.services.legalTexts?.facts?.(loc)?.trackers ?? []) as string[]).map((t) => TRACKER_NAMES[t] ?? t);
      return {
        company: Object.fromEntries(COMPANY.map((k) => [k, String(prof[k] ?? '').trim()])) as PolicyInput['company'],
        store,
        policy: store.policy,
        payments: [...ready, ...(store.cod_enabled ? ['Tiền mặt khi nhận hàng (COD)'] : [])],
        trackers,
        site: l?.home.replace(/^https?:\/\//, '').replace(/\/$/, '') ?? '',
        date: new Date().toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
      };
    };
    const savePolicy = (loc: string, patch: Record<string, unknown>) => {
      const cur = settingsOf(app, loc);
      app.services.storeSettingsSave(loc, cleanSettings({ policy: { ...cur.policy, ...patch } }, cur));
    };
    const pageOf = (loc: string, site: string, slug: string) => db.get<{ id: string; updated_at: string; slug: string }>('SELECT id, slug, updated_at FROM funnel_pages WHERE location_id = ? AND funnel_id = ? AND slug = ?', loc, site, slug);

    const view = (loc: string) => {
      const i = inputOf(loc);
      const l = shopLinks(app, loc);
      const pages = POLICY_PAGES.map(([slug, name]) => {
        const p = l ? pageOf(loc, l.site.id, slug) : undefined;
        return { slug, name, exists: !!p, edited: !!p && i.policy.written[slug] !== p.updated_at, url: p && l ? pageUrl(app, l.site, p) : '' };
      });
      const open = missing(i);
      const products = catalog(app, loc, { publishedOnly: true });
      const goods = products.filter((p) => p.kind === 'physical');
      const bare = goods.filter((p) => !p.label.length).length;
      const samples = products.filter((p) => p.label.some((x) => x.name === 'Hàng mẫu')).length;
      // What has to be true before the shop sells. `to`: the tab where it is done.
      const checks = [
        { key: 'site', ok: !!l, label: 'Website của cửa hàng', to: 'site' },
        { key: 'products', ok: products.length > samples, label: products.length > samples ? `${products.length - samples} sản phẩm đang bày bán` : 'Bày bán ít nhất một sản phẩm của shop', to: 'products' },
        ...(samples ? [{ key: 'samples', ok: false, label: `Gỡ ${samples} sản phẩm mẫu`, to: 'products' }] : []),
        { key: 'label', ok: goods.length > 0 && !bare, label: bare ? `${bare} sản phẩm chưa có thông tin nhãn hàng (xuất xứ, thành phần…)` : 'Thông tin nhãn hàng', to: 'products' },
        { key: 'company', ok: !open.length, label: open.length ? `Còn thiếu: ${open.map((m) => m.label.toLowerCase()).join(', ')}` : 'Thông tin người bán', to: 'site' },
        { key: 'pages', ok: pages.every((p) => p.exists), label: 'Bảy trang chính sách', to: 'site' },
        { key: 'review', ok: !!i.policy.reviewed_at, label: 'Đã đọc lại chính sách', to: 'site' },
        { key: 'badge', ok: !!i.store.badge_image, label: 'Thông báo website với UBND cấp tỉnh và gắn biểu tượng xác nhận', to: 'site' },
      ];
      return { company: i.company, policy: i.policy, missing: open, pages, checks, badge_image: i.store.badge_image, badge_url: i.store.badge_url };
    };

    router.get('/api/store/policies', 'location', (ctx) => view(ctx.locationId));

    router.put('/api/store/policies', 'location', (ctx) => {
      const b = ctx.body ?? {};
      if (b.company && typeof b.company === 'object') app.services.legalTexts.saveProfile(ctx.locationId, Object.fromEntries(COMPANY.filter((k) => b.company[k] !== undefined).map((k) => [k, String(b.company[k]).slice(0, 300)])));
      if (b.policy && typeof b.policy === 'object') savePolicy(ctx.locationId, { ...cleanPolicy({ ...settingsOf(app, ctx.locationId).policy, ...b.policy }), written: settingsOf(app, ctx.locationId).policy.written });
      return view(ctx.locationId);
    });

    /** Writes the seven pages into the shop's website; `overwrite: [slug]` also replaces pages changed by hand. */
    const write = (loc: string, overwrite: string[] = []) => {
      const l = shopLinks(app, loc);
      if (!l) throw bad('Hãy chọn website của cửa hàng trước');
      const i = inputOf(loc);
      const written = { ...i.policy.written };
      const kept: string[] = [];
      let position = db.get<{ n: number }>('SELECT COALESCE(MAX(position), -1) + 1 AS n FROM funnel_pages WHERE location_id = ? AND funnel_id = ?', loc, l.site.id)!.n;
      db.tx(() => {
        for (const [slug, name] of POLICY_PAGES) {
          const cur = pageOf(loc, l.site.id, slug);
          if (cur && written[slug] !== cur.updated_at && !overwrite.includes(slug)) {
            kept.push(slug);
            continue;
          }
          const at = now();
          const blocks = cleanBlocks(policyBlocks(slug, name, i));
          const seo = { title: `${name} – ${i.store.name || i.company.company}` };
          if (cur) db.update('funnel_pages', cur.id, { blocks, seo, updated_at: at }, loc);
          else db.insert('funnel_pages', { id: id(), location_id: loc, funnel_id: l.site.id, name, slug, position: position++, blocks, seo, layout: {}, created_at: at, updated_at: at });
          written[slug] = at;
        }
      });
      savePolicy(loc, { written, reviewed_at: '' });
      return kept;
    };
    app.services.storePolicies = { write };
    router.post('/api/store/policies/apply', 'location', (ctx: Ctx) => {
      const kept = write(ctx.locationId, Array.isArray(ctx.body?.overwrite) ? ctx.body.overwrite.map(String) : []);
      return { ...view(ctx.locationId), kept };
    });
  },
};
