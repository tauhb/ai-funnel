import type { App, Module } from '../core/app.js';
import { html, type Ctx, type RawResult } from '../core/http.js';
import { escapeHtml } from '../core/template.js';
import { centsToMoney } from '../core/util.js';
import { viActive } from '../i18n/vi.js';
import { excerptOf, stripMarkdown } from '../services/markdown.js';
import type { TaxMode } from '../services/invoice-model.js';
import { imgTag, miniMarkdown, siteBlocks, wrap, type BlockEnv } from '../services/site-blocks.js';
import { renderPage } from '../services/site-render.js';
import { schemaScript } from '../services/site-seo.js';
import { pageUrl, resolveHref } from '../services/site-url.js';
import { cartOf, cleanItems } from '../services/store-cart.js';
import { catalog, settingsOf, storeKey, type CatalogProduct } from '../services/store-catalog.js';
import { SHOP_PATHS, shopLinks, type ShopLinks } from '../services/store-links.js';
import { SORTS, facets, isFiltered, listProducts, readQuery, soldOut, writeQuery, type ListItem, type ListQuery } from '../services/store-listing.js';
import { grossUnit, type StoreSettings } from '../services/store-model.js';
import { invoiceSettings } from './payments.js';

/**
 * The shop on its website (docs/store.md#website): the blocks "Produktliste" and "Produktdetail", and – on the one website chosen in the
 * store settings – a page per product (/san-pham/<slug>), per collection (/danh-muc/<slug>), all products and the cart, each with
 * title, description, canonical address, product data for search engines, sitemap and site search. No page needs a script to work.
 */

export interface ReviewStats {
  n: number;
  avg: number;
}
/** What modules/store-reviews.ts offers. */
export interface StoreReviews {
  stats(locationId: string): Map<string, ReviewStats>;
  html(env: BlockEnv, p: CatalogProduct): string;
  schema(locationId: string, productId: string): Record<string, unknown>[];
}

const PER_PAGE = 24;

const VH = '.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}';
const PRICE = `.sprice{font-weight:700;margin:0;display:flex;gap:.2em .6em;flex-wrap:wrap;align-items:baseline}.sprice s{font-weight:400;color:var(--muted);font-size:.85em}.soff{font-size:.8em;font-weight:700;color:var(--c-brand)}.stax{font-size:.85em;color:var(--muted);margin:0}.sout{color:var(--muted);margin:0}.sstar{margin:0;font-size:.9em;color:var(--muted)}.sstar b{color:var(--text)}`;
const LIST_CSS = `${VH}${PRICE}
.sgrid{display:grid;gap:2.2em 1.2em;grid-template-columns:repeat(var(--cols,3),minmax(0,1fr))}@media (max-width:760px){.sgrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:1.6em .8em}}
.scard{display:flex;flex-direction:column;min-width:0}.scard .simg{aspect-ratio:4/5;background:var(--c-surface);border-radius:var(--r-md);overflow:hidden}.scard .simg a{display:block;height:100%}.scard .simg img{width:100%;height:100%;object-fit:cover;display:block}
.scard .sbody{padding:.8em 0 0;display:flex;flex-direction:column;gap:.35em;flex:1}.scard h2,.scard h3{margin:0;font-size:1rem;line-height:1.35;letter-spacing:0}.scard h2 a,.scard h3 a{color:inherit;text-decoration:none}.scard h2 a:hover,.scard h3 a:hover{text-decoration:underline}
.scard form,.scard .spick{margin-top:auto;padding-top:.5em;display:flex;flex-direction:column;gap:.5em}.scard .btn{width:100%;padding:.55em .8em}
.scats{display:flex;gap:.5em;flex-wrap:wrap;margin:0 0 1.4em;padding:0;list-style:none}.scats a{display:inline-flex;align-items:center;min-height:44px;padding:0 1em;background:var(--c-surface);color:var(--text);text-decoration:none;border-radius:var(--r-md)}.scats a[aria-current]{background:var(--text);color:var(--c-bg)}
.sbar{margin:0 0 1.6em}.sbar .stop{display:flex;gap:.6em;flex-wrap:wrap}.sbar .stop input[type=search]{flex:1 1 220px;width:auto}.sbar .stop select{flex:0 1 200px;width:auto}
.sbar details{margin-top:.8em;background:var(--c-surface);border-radius:var(--r-md)}.sbar summary{cursor:pointer;padding:.7em 1em;font-weight:600;min-height:44px}.sbar .sopts{padding:0 1em 1em;display:grid;gap:1.2em;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
.sbar fieldset{border:0;margin:0;padding:0;min-width:0}.sbar legend{font-weight:600;padding:0 0 .4em}.srange{display:flex;gap:.5em;align-items:center}.srange input{min-width:0}
.schk{display:flex;flex-wrap:wrap;gap:.4em}.schk label,.sbar .scon{display:inline-flex;align-items:center;gap:.45em;min-height:44px;margin:0;padding:0 .8em;font-weight:400;font-size:1rem;background:var(--c-bg);border-radius:var(--r-sm);cursor:pointer}.schk input,.scon input{width:auto;min-height:0;margin:0}
.sinfo{color:var(--muted);margin:0 0 1.2em}.spager{display:flex;justify-content:center;align-items:center;gap:1em;margin-top:2.4em;flex-wrap:wrap}`;
const DETAIL_CSS = `${VH}${PRICE}
.scrumb{font-size:.9em;color:var(--muted);margin:0 0 1.4em}.scrumb a{color:inherit}.sdetail{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:clamp(1.5em,5vw,4em);align-items:start}@media (max-width:760px){.sdetail{grid-template-columns:minmax(0,1fr)}}
.sstrip{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;border-radius:var(--r-md);background:var(--c-surface)}.sstrip::-webkit-scrollbar{display:none}.sstrip img{flex:0 0 100%;width:100%;aspect-ratio:4/5;object-fit:cover;scroll-snap-align:start;display:block}
.sthumbs{display:flex;gap:.5em;margin-top:.6em;overflow-x:auto}.sthumbs a{flex:0 0 64px}.sthumbs img{width:64px;height:80px;object-fit:cover;border-radius:var(--r-sm);display:block}
.sdetail h1,.sdetail h2.sname{font-size:var(--fs-4);margin:0 0 .35em}.sdetail .sprice{font-size:1.5em;margin:.2em 0}.sbrand{margin:0 0 .3em;color:var(--muted)}
.sbuy{margin:1.4em 0 0;display:grid;gap:1em}.svars{border:0;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.5em}.svars legend{font-weight:600;padding:0 0 .5em}.svars label{margin:0;font-weight:400;font-size:1rem;cursor:pointer}.svars input{position:absolute;opacity:0;width:1px;height:1px;min-height:0}
.svars span{display:inline-flex;align-items:center;gap:.5em;min-height:46px;padding:0 1.1em;background:var(--c-surface);border-radius:var(--r-sm)}.svars input:checked+span{background:var(--text);color:var(--c-bg)}.svars input:focus-visible+span{outline:3px solid var(--c-brand-dark);outline-offset:2px}.svars input:disabled+span{opacity:.5;text-decoration:line-through;cursor:not-allowed}
.sqty{display:flex;gap:.7em;align-items:center}.sqty label{margin:0}.sqty input{width:5.5em}.sbtns{display:grid;gap:.6em;grid-template-columns:1fr 1fr}@media (max-width:420px){.sbtns{grid-template-columns:1fr}}
.sfacts{list-style:none;margin:1.6em 0 0;padding:1em 1.2em;background:var(--c-surface);border-radius:var(--r-md);display:grid;gap:.5em}.smore{max-width:68ch;margin-top:3em}.smore h2{font-size:var(--fs-2)}.slabel{display:grid;grid-template-columns:minmax(120px,auto) 1fr;gap:.6em 1.6em;margin:0}.slabel dt{color:var(--muted)}.slabel dd{margin:0;white-space:pre-line}`;
const CART_CSS = `.sline{display:grid;grid-template-columns:84px minmax(0,1fr) auto;gap:.2em 1.1em;margin:0 0 1.8em;align-items:start}.sline .simg{grid-row:1/3;width:84px;aspect-ratio:4/5;background:var(--c-surface);border-radius:var(--r-sm);overflow:hidden}.sline .simg img{width:100%;height:100%;object-fit:cover}.sline p{margin:0}.sline .snm a{color:inherit}.sline .stot{font-weight:700;text-align:right}
.sline form{grid-column:2/4;display:flex;gap:.5em;align-items:center;flex-wrap:wrap}.sline input[type=number]{width:5em}.sline .swarn{color:#b91c1c;flex-basis:100%}
.ssum{background:var(--c-surface);border-radius:var(--r-md);padding:1.4em;margin-top:2em}.ssum p{margin:0 0 .4em}.ssum .sbig{font-size:var(--fs-2);font-weight:700;display:flex;justify-content:space-between;gap:1em;flex-wrap:wrap}.ssum .btn{width:100%;margin-top:.8em}@media (max-width:700px){.sline form{gap:6px}.sline form input[type=number]{width:3.6em}.sline form .btn{padding-left:.7em;padding-right:.7em}}`;
const CHROME_CSS = `.gcart{display:inline-flex;align-items:center;gap:.45em;min-height:44px;padding:0 .4em;color:var(--text);text-decoration:none;font-weight:600;white-space:nowrap}.gcart b{background:var(--c-brand);color:var(--c-on-brand);border-radius:99px;min-width:1.6em;padding:.05em .4em;text-align:center;font-size:.85em}
.gnote{background:var(--text);color:var(--c-bg);padding:.9em 20px;display:flex;justify-content:center;align-items:center;gap:.4em 1.4em;flex-wrap:wrap;text-align:center}.gnote a{color:inherit;font-weight:700}.gbadge{margin:0 0 1em}.gbadge img{max-height:60px;width:auto}`;
const THUMBS_JS = `<script>(function(){var s=document.querySelector('.sstrip');document.querySelectorAll('.sthumbs a').forEach(function(a,i){a.addEventListener('click',function(e){e.preventDefault();s.scrollTo({left:s.clientWidth*i,behavior:'smooth'})})})})()</script>`;

export const storeSiteModule: Module = {
  name: 'store-site',
  register(app: App) {
    const { db } = app;
    const reviews = () => app.services.storeReviews as StoreReviews | undefined;
    const smallBusiness = (loc: string) => invoiceSettings(app, loc).tax_mode === 'small_business';
    const taxMode = (loc: string): TaxMode => (smallBusiness(loc) ? 'small_business' : 'standard');
    const gross = (p: CatalogProduct, net: number, mode: TaxMode) => grossUnit({ net_cents: net, tax_rate: p.tax_rate, kind: p.kind }, mode, p.currency);
    const pricesOf = (p: CatalogProduct, mode: TaxMode) => (p.variants.length ? p.variants.map((v) => v.net_cents) : [p.net_cents]).map((n) => gross(p, n, mode));
    const itemsOf = (loc: string): ListItem[] => {
      const mode = taxMode(loc);
      return catalog(app, loc, { publishedOnly: true }).map((p) => ({ p, price: Math.min(...pricesOf(p, mode)) }));
    };

    const store = (env: BlockEnv) => {
      const settings = settingsOf(app, env.locationId);
      if (!settings.enabled) return undefined;
      return { settings, links: shopLinks(app, env.locationId), base: `/store/${encodeURIComponent(storeKey(app, env.locationId))}` };
    };
    type Shop = NonNullable<ReturnType<typeof store>>;
    /** This page as a path of the shop's website (where "add to cart" comes back to); '' on every other site. */
    const herePath = (env: BlockEnv, s: Shop): string => {
      if (!env.ctx || !s.links || s.links.site.id !== env.funnel.id) return '';
      const q = new URLSearchParams(env.ctx.url.search);
      q.delete('them');
      const path = env.ctx.url.pathname.replace(new RegExp(`^/p/${String(env.funnel.slug).replace(/[^\w-]/g, '')}(?=/|$)`), '') || '/';
      return `${path}${q.size ? `?${q}` : ''}`;
    };
    /** Buttons lead to the shop's pages from its own website, straight to the checkout from any other one. */
    const action = (env: BlockEnv, s: Shop) => (herePath(env, s) ? `${s.base}/add` : `${app.baseUrl()}${s.base}/checkout`);

    const money = (c: number, cur: string) => escapeHtml(centsToMoney(c, cur));
    const priceHtml = (p: CatalogProduct, mode: TaxMode) => {
      const all = pricesOf(p, mode);
      const min = Math.min(...all);
      const was = p.compare_cents > min ? p.compare_cents : 0;
      const from = all.some((x) => x !== min) ? (viActive() ? 'Từ ' : 'ab ') : '';
      return `<p class="sprice"><span>${from}${money(min, p.currency)}</span>${was ? `<s><span class="vh">Giá gốc </span>${money(was, p.currency)}</s><span class="soff">−${Math.max(1, Math.floor(((was - min) * 100) / was))}%</span>` : ''}</p>`;
    };
    const taxNote = (loc: string, p: CatalogProduct) => {
      const ship = p.kind === 'physical';
      if (viActive()) return `${p.kind === 'gift_card' ? 'Thẻ quà tặng' : smallBusiness(loc) || !p.tax_rate ? 'Giá đã gồm thuế (nếu có)' : `Giá đã gồm VAT ${String(p.tax_rate).replace('.', ',')}%`}${ship ? ', chưa gồm phí giao hàng' : ''}`;
      const vat = p.kind === 'gift_card' ? 'Gutschein, umsatzsteuerfrei bei Kauf' : smallBusiness(loc) ? 'Gemäß § 19 UStG ohne Umsatzsteuer' : p.tax_rate ? `inkl. ${String(p.tax_rate).replace('.', ',')} % USt.` : 'ohne Umsatzsteuer';
      return `${vat}${ship ? ', zzgl. Versand' : ''}`;
    };
    const starLine = (st: ReviewStats | undefined, href = '') => (st?.n ? `<p class="sstar">${href ? `<a href="${href}">` : ''}<b>${String(st.avg).replace('.', ',')}</b>/5 · ${st.n} đánh giá${href ? '</a>' : ''}</p>` : '');
    const gone = (p: CatalogProduct, stock: number | null) => !p.allow_backorder && p.kind !== 'gift_card' && stock !== null && stock <= 0;
    const variantSelect = (p: CatalogProduct, idp: string) =>
      p.variants.length
        ? `<label class="vh" for="${idp}">Variante</label><select id="${idp}" name="add_variant" required>${p.variants.map((v) => `<option value="${escapeHtml(v.article_id)}"${gone(p, v.stock) ? ' disabled' : ''}>${escapeHtml(v.label)}${gone(p, v.stock) ? (viActive() ? ' – hết hàng' : ' – ausverkauft') : ''}</option>`).join('')}</select>`
        : '';
    const form = (env: BlockEnv, s: Shop, p: CatalogProduct, inner: string, o: { cls?: string } = {}) =>
      soldOut(p)
        ? '<p class="sout">Ausverkauft</p>'
        : `<form method="get" action="${escapeHtml(action(env, s))}" target="_top"${o.cls ? ` class="${o.cls}"` : ''}><input type="hidden" name="add_product" value="${escapeHtml(p.id)}">${herePath(env, s) ? `<input type="hidden" name="back" value="${escapeHtml(herePath(env, s))}">` : ''}${inner}</form>`;
    const hint = (env: BlockEnv, b: any, o: { bare: boolean }, text: string) => (env.preview ? wrap(env, b, o.bare, `<p class="muted" style="text-align:center">${escapeHtml(text)}</p>`) : '');
    const buttonText = (b: any) => String(b.button_text || (viActive() ? 'Thêm vào giỏ' : 'In den Warenkorb'));
    const productLink = (env: BlockEnv, s: Shop, p: CatalogProduct, detail = '') => {
      if (s.links) return s.links.product(p.slug);
      if (!detail) return '';
      const to = resolveHref(env, detail);
      return `${to}${to.includes('?') ? '&' : '?'}product=${encodeURIComponent(p.slug)}`;
    };

    const collections = (loc: string) => db.all<{ id: string; name: string; slug: string; description: string; image: string; updated_at: string }>('SELECT id, name, slug, description, image, updated_at FROM store_collections WHERE location_id = ? ORDER BY position, name', loc);

    function filterBar(s: ListQuery, all: ListItem[], currency: string): string {
      const val = (c: number) => (c ? escapeHtml(currency === 'VND' ? String(Math.round(c / 100)) : String(c / 100)) : '');
      const groups = facets(all)
        .map((g) => `<fieldset><legend>${escapeHtml(g.name)}</legend><div class="schk">${g.values.map((v) => `<label><input type="checkbox" name="o${g.part}" value="${escapeHtml(v)}"${s.opts[g.part].includes(v) ? ' checked' : ''}>${escapeHtml(v)}</label>`).join('')}</div></fieldset>`)
        .join('');
      const open = !!(s.min || s.max || s.stock || s.opts.some((o) => o.length));
      return `<form class="sbar" method="get" role="search"><div class="stop"><input type="search" name="q" value="${escapeHtml(s.q)}" maxlength="80" placeholder="Tìm sản phẩm" aria-label="Tìm sản phẩm"><select name="sort" aria-label="Sắp xếp">${SORTS.map(([k, l]) => `<option value="${k}"${s.sort === k ? ' selected' : ''}>${l}</option>`).join('')}</select><button type="submit">Xem</button></div>
<details${open ? ' open' : ''}><summary>Lọc theo giá, loại hàng</summary><div class="sopts"><fieldset><legend>Khoảng giá</legend><div class="srange"><input name="min" inputmode="numeric" value="${val(s.min)}" placeholder="Từ" aria-label="Giá từ"><span aria-hidden="true">–</span><input name="max" inputmode="numeric" value="${val(s.max)}" placeholder="Đến" aria-label="Giá đến"></div></fieldset>${groups}<fieldset><legend>Tình trạng</legend><label class="scon"><input type="checkbox" name="con" value="1"${s.stock ? ' checked' : ''}>Còn hàng</label></fieldset><button type="submit">Áp dụng</button></div></details></form>`;
    }

    siteBlocks(app).set('store_products', {
      type: 'store_products',
      css: LIST_CSS,
      render: (env, b, o) => {
        const s = store(env);
        if (!s) return hint(env, b, o, 'Der Online-Shop ist noch nicht aktiviert (Umsatz → Online-Shop → Einstellungen).');
        const loc = env.locationId;
        const everything = itemsOf(loc);
        const colls = collections(loc);
        const col = String(b.collection ?? '').trim();
        const here = col ? colls.find((c) => c.slug === col.toLowerCase() || c.id === col) : undefined;
        const base = col ? (here ? everything.filter((x) => x.p.collection_ids.includes(here.id)) : []) : everything;
        const filters = !!b.show_filters;
        if (!base.length && !filters) return hint(env, b, o, 'Noch keine veröffentlichten Produkte (Online-Shop → Produkte).');
        const cur = s.settings.currency;
        const query = readQuery(filters ? (env.ctx?.query ?? new URLSearchParams()) : new URLSearchParams(), cur);
        if (!filters && b.paginate) query.page = readQuery(env.ctx?.query ?? new URLSearchParams(), cur).page;
        const per = Math.max(1, Math.min(48, Math.round(Number(b.limit) || (filters ? PER_PAGE : 12))));
        const res = listProducts(base, query, per);
        const mode = taxMode(loc);
        const stats = reviews()?.stats(loc) ?? new Map<string, ReviewStats>();
        const level = b.heading_level === 1 || b.heading_level === '1' ? 1 : 2;
        const cardLevel = b.heading && level === 2 ? 3 : 2;
        const cards = res.rows
          .map(({ p }, i) => {
            const link = productLink(env, s, p, String(b.detail_url ?? '').trim());
            const image = p.images[0] ? imgTag(env, { src: p.images[0], alt: link ? '' : p.name, sizes: '(max-width:760px) 50vw, 360px' }) : '';
            const buy =
              s.links && p.variants.length && !soldOut(p)
                ? `<div class="spick"><a class="btn secondary" href="${escapeHtml(link)}" aria-label="${escapeHtml(`Chọn loại: ${p.name}`)}">Chọn loại</a></div>`
                : form(env, s, p, `${variantSelect(p, `v-${b.id}-${i}`)}<button type="submit" class="btn${s.links ? ' secondary' : ''}" aria-label="${escapeHtml(`${buttonText(b)}: ${p.name}`)}">${escapeHtml(buttonText(b))}</button>`);
            return `<article class="scard"><div class="simg">${link ? `<a href="${escapeHtml(link)}" tabindex="-1" aria-hidden="true">${image}</a>` : image}</div><div class="sbody"><h${cardLevel}>${link ? `<a href="${escapeHtml(link)}">${escapeHtml(p.name)}</a>` : escapeHtml(p.name)}</h${cardLevel}>${starLine(stats.get(p.id))}${priceHtml(p, mode)}${viActive() ? '' : `<p class="stax">${escapeHtml(taxNote(loc, p))}</p>`}${buy}</div></article>`;
          })
          .join('');
        const href = (page: number) => `?${escapeHtml(writeQuery({ ...query, page }, cur))}`;
        const cats =
          filters && s.links
            ? colls
                .filter((c) => everything.some((x) => x.p.collection_ids.includes(c.id)))
                .map((c) => `<li><a href="${escapeHtml(s.links!.collection(c.slug))}"${c.id === here?.id ? ' aria-current="page"' : ''}>${escapeHtml(c.name)}</a></li>`)
                .join('')
            : '';
        const bar = filters
          ? `${cats ? `<nav aria-label="Danh mục"><ul class="scats"><li><a href="${escapeHtml(s.links!.all)}"${here ? '' : ' aria-current="page"'}>Tất cả</a></li>${cats}</ul></nav>` : ''}${filterBar(query, base, cur)}<p class="sinfo" role="status">${res.total} sản phẩm${isFiltered(query) ? ` phù hợp. <a href="?">Bỏ lọc</a>` : ''}</p>`
          : '';
        const pager =
          (filters || b.paginate) && res.pages > 1
            ? `<nav class="spager" aria-label="Trang">${res.page > 1 ? `<a class="btn secondary" rel="prev" href="${href(res.page - 1)}">Trang trước</a>` : ''}<span>Trang ${res.page}/${res.pages}</span>${res.page < res.pages ? `<a class="btn secondary" rel="next" href="${href(res.page + 1)}">Trang sau</a>` : ''}</nav>`
            : '';
        const cols = Math.max(1, Math.min(4, Math.round(Number(b.columns) || 3)));
        return wrap(
          env, b, o.bare,
          `${b.heading ? `<h${level}>${escapeHtml(String(b.heading))}</h${level}>` : ''}${b.intro ? `<div class="sintro">${miniMarkdown(String(b.intro))}</div>` : ''}${bar}${cards ? `<div class="sgrid" style="--cols:${cols}">${cards}</div>` : `<p class="muted">${isFiltered(query) ? 'Không có sản phẩm phù hợp. Thử bỏ bớt điều kiện lọc.' : 'Danh mục này chưa có sản phẩm.'}</p>`}${pager}`,
          { wide: true },
        );
      },
    });

    /** What a buyer asks before ordering, from the store's own settings: delivery, cash on delivery, returns. */
    const facts = (env: BlockEnv, st: StoreSettings, p: CatalogProduct) => {
      if (!viActive() || p.kind !== 'physical') return '';
      const rows: string[] = [];
      const flat = st.shipping.filter((r) => !r.countries.length || r.countries.includes('VN'));
      const fees = flat.filter((r) => r.type === 'flat').map((r) => r.price_cents);
      const times = [...new Set(flat.map((r) => r.delivery).filter(Boolean))];
      if (fees.length) rows.push(`Phí giao ${Math.min(...fees) === Math.max(...fees) ? (fees[0] ? money(fees[0], st.currency) : 'miễn phí') : `từ ${money(Math.min(...fees), st.currency)}`}${times.length === 1 ? `, nhận hàng sau ${escapeHtml(times[0])}` : ''}`);
      const free = flat.map((r) => r.free_over_cents).filter((x) => x > 0);
      if (free.length) rows.push(`Miễn phí giao cho đơn từ ${money(Math.min(...free), st.currency)}`);
      if (st.cod_enabled) rows.push(`Trả tiền khi nhận hàng${st.cod_max_cents ? ` với đơn đến ${money(st.cod_max_cents, st.currency)}` : ''}`);
      const ret = env.pages().find((x) => x.slug === 'doi-tra');
      if (ret) rows.push(`<a href="${escapeHtml(pageUrl(app, env.funnel, ret))}">Điều kiện đổi trả và hoàn tiền</a>`);
      return rows.length ? `<ul class="sfacts">${rows.map((r) => `<li>${r}</li>`).join('')}</ul>` : '';
    };

    siteBlocks(app).set('store_product', {
      type: 'store_product',
      css: DETAIL_CSS,
      render: (env, b, o) => {
        const s = store(env);
        if (!s) return hint(env, b, o, 'Der Online-Shop ist noch nicht aktiviert (Umsatz → Online-Shop → Einstellungen).');
        const loc = env.locationId;
        const list = catalog(app, loc, { publishedOnly: true });
        // A fixed product, or the one the product list links to (?product=<slug>) – one detail page for the whole store.
        const want = String(b.product_id || env.ctx?.query.get('product') || '').slice(0, 80);
        const p = list.find((x) => x.id === want || x.slug === want) ?? (env.preview ? list[0] : undefined);
        if (!p) return hint(env, b, o, 'Produkt wählen – oder die Seite aus der Produktliste mit ?product=… öffnen.');
        const mode = taxMode(loc);
        const name = String(b.heading || p.name);
        const imgs = p.images.map((src, i) => imgTag(env, { src, alt: i ? `${p.name}, ảnh ${i + 1}` : p.name, eager: i === 0, sizes: '(max-width:760px) 100vw, 580px' }));
        const gallery = imgs.length
          ? `<div class="sstrip" tabindex="0" role="group" aria-label="Ảnh sản phẩm">${imgs.join('')}</div>${imgs.length > 1 ? `<div class="sthumbs">${p.images.map((src, i) => `<a href="${escapeHtml(src)}" target="_blank" rel="noopener" aria-label="Xem ảnh ${i + 1}">${imgTag(env, { src, alt: '', count: false, sizes: '64px' })}</a>`).join('')}</div>${THUMBS_JS}` : ''}`
          : '<div class="sstrip" style="aspect-ratio:4/5"></div>';
        const all = pricesOf(p, mode);
        const differ = all.some((x) => x !== all[0]);
        const firstFree = p.variants.findIndex((v) => !gone(p, v.stock));
        const choice =
          p.variants.length > 1 && p.variants.length <= 16
            ? `<fieldset class="svars"><legend>Chọn loại</legend>${p.variants.map((v, i) => `<label><input type="radio" name="add_variant" value="${escapeHtml(v.article_id)}" required${gone(p, v.stock) ? ' disabled' : i === firstFree ? ' checked' : ''}><span>${escapeHtml(v.label)}${differ ? ` · ${money(all[i], p.currency)}` : ''}</span></label>`).join('')}</fieldset>`
            : variantSelect(p, `v-${b.id}`);
        const few = !p.variants.length && p.stock !== null && p.stock > 0 && p.stock <= 5 && !p.allow_backorder ? `<p class="stax">${viActive() ? `Chỉ còn ${p.stock} sản phẩm` : `Nur noch ${p.stock} verfügbar`}</p>` : '';
        const buttons = `<div class="sbtns"><button type="submit" class="btn secondary">${escapeHtml(buttonText(b))}</button><button type="submit" class="btn" name="go" value="checkout">${viActive() ? 'Mua ngay' : 'Zur Kasse'}</button></div>`;
        const one = `<div class="sbtns" style="grid-template-columns:1fr"><button type="submit" class="btn">${escapeHtml(buttonText(b))}</button></div>`;
        const coll = s.links ? collections(loc).find((c) => p.collection_ids.includes(c.id)) : undefined;
        const crumbs = b.crumbs && s.links ? `<nav class="scrumb" aria-label="Đường dẫn"><a href="${escapeHtml(s.links.home)}">Trang chủ</a> / ${coll ? `<a href="${escapeHtml(s.links.collection(coll.slug))}">${escapeHtml(coll.name)}</a>` : `<a href="${escapeHtml(s.links.all)}">Sản phẩm</a>`}</nav>` : '';
        const tag = b.heading_level === '2' ? 'h2 class="sname"' : 'h1';
        const more = [
          b.show_description === false || !p.description ? '' : `<section class="smore"><h2>${viActive() ? 'Mô tả' : 'Beschreibung'}</h2>${miniMarkdown(p.description)}</section>`,
          p.label.length ? `<section class="smore"><h2>Thông tin sản phẩm</h2><dl class="slabel">${p.label.map((l) => `<dt>${escapeHtml(l.name)}</dt><dd>${escapeHtml(l.value)}</dd>`).join('')}</dl></section>` : '',
          reviews()?.html(env, p) ?? '',
        ].join('');
        const body = `${crumbs}<div class="sdetail"><div class="sgal">${gallery}</div><div>${p.brand ? `<p class="sbrand">${escapeHtml(p.brand)}</p>` : ''}<${tag}>${escapeHtml(name)}</${tag.split(' ')[0]}>${starLine(reviews()?.stats(loc).get(p.id), '#danh-gia')}${priceHtml(p, mode)}<p class="stax">${escapeHtml(taxNote(loc, p))}</p>${few}
${form(env, s, p, `${choice}<div class="sqty"><label for="q-${b.id}">Menge</label><input id="q-${b.id}" type="number" name="qty" min="1" max="99" value="1"></div>${herePath(env, s) ? buttons : one}`, { cls: 'sbuy' })}${facts(env, s.settings, p)}</div></div>${more}`;
        return wrap(env, b, o.bare, body, { wide: true });
      },
    });

    /** Collections as tiles with their picture (or the picture of their first product). */
    siteBlocks(app).set('store_collections', {
      type: 'store_collections',
      css: `.scolls{display:grid;gap:1.2em;grid-template-columns:repeat(var(--cols,3),minmax(0,1fr))}@media (max-width:760px){.scolls{grid-template-columns:repeat(2,minmax(0,1fr));gap:1.4em .8em}}.scolls a{color:inherit;text-decoration:none;font-weight:600;display:block}.scolls a:hover span{text-decoration:underline}.scolls .simg{aspect-ratio:1/1;background:var(--c-surface);border-radius:var(--r-md);overflow:hidden;margin-bottom:.6em}.scolls img{width:100%;height:100%;object-fit:cover;display:block}`,
      render: (env, b, o) => {
        const s = store(env);
        const list = catalog(app, env.locationId, { publishedOnly: true });
        const colls = s?.links ? collections(env.locationId).filter((c) => list.some((p) => p.collection_ids.includes(c.id))) : [];
        if (!colls.length) return hint(env, b, o, 'Chưa có danh mục nào có hàng bày bán, hoặc cửa hàng chưa chọn website.');
        const tiles = colls
          .slice(0, 12)
          .map((c) => {
            const src = c.image || list.find((p) => p.collection_ids.includes(c.id) && p.images[0])?.images[0];
            return `<a href="${escapeHtml(s!.links!.collection(c.slug))}"><div class="simg">${src ? imgTag(env, { src, alt: '', sizes: '(max-width:760px) 50vw, 360px' }) : ''}</div><span>${escapeHtml(c.name)}</span></a>`;
          })
          .join('');
        return wrap(env, b, o.bare, `${b.heading ? `<h2>${escapeHtml(String(b.heading))}</h2>` : ''}<div class="scolls" style="--cols:${Math.max(2, Math.min(4, Math.round(Number(b.columns) || Math.min(4, colls.length))))}">${tiles}</div>`, { wide: true });
      },
    });

    // --- the cart ---------------------------------------------------------------------------------------------------------------
    function cartLines(ctx: Ctx, loc: string) {
      const products = catalog(app, loc, { publishedOnly: true, held: { cart: cartOf(app, ctx, loc)?.id ?? null } });
      const mode = taxMode(loc);
      return cleanItems(products, cartOf(app, ctx, loc)?.items).items.map((it) => {
        const p = products.find((x) => x.id === it.product_id)!;
        const v = p.variants.find((x) => x.article_id === it.article_id);
        const unit = gross(p, v?.net_cents ?? p.net_cents, mode);
        const stock = p.allow_backorder || p.kind === 'gift_card' ? null : v ? v.stock : p.stock;
        return { p, v, qty: it.qty, unit, stock };
      });
    }
    siteBlocks(app).set('store_cart', {
      type: 'store_cart',
      css: CART_CSS + VH,
      render: (env, b, o) => {
        const s = store(env);
        if (!s?.links || !env.ctx) return hint(env, b, o, 'Giỏ hàng của khách hiện ở đây.');
        const lines = cartLines(env.ctx, env.locationId);
        const cur = s.settings.currency;
        if (!lines.length) return wrap(env, b, o.bare, `<h1>Giỏ hàng</h1><p>Giỏ hàng đang trống.</p><p><a class="btn" href="${escapeHtml(s.links.all)}">Xem sản phẩm</a></p>`);
        const rows = lines
          .map(({ p, v, qty, unit, stock }, i) => {
            const url = escapeHtml(s.links!.product(p.slug));
            const ref = `<input type="hidden" name="product" value="${escapeHtml(p.id)}">${v ? `<input type="hidden" name="variant" value="${escapeHtml(v.article_id)}">` : ''}`;
            const warn = stock !== null && stock < qty ? `<p class="swarn">${stock > 0 ? `Chỉ còn ${stock} sản phẩm. Hãy giảm số lượng.` : 'Đã hết hàng. Hãy bỏ món này khỏi giỏ.'}</p>` : '';
            return `<div class="sline"><div class="simg">${p.images[0] ? imgTag(env, { src: p.images[0], alt: '', sizes: '84px' }) : ''}</div><p class="snm"><a href="${url}">${escapeHtml(p.name)}</a>${v ? `<br><span class="muted">${escapeHtml(v.label)}</span>` : ''}<br><span class="muted">${money(unit, cur)}</span></p><p class="stot">${money(unit * qty, cur)}</p>
<form method="get" action="${escapeHtml(`${s.base}/set`)}" target="_top">${ref}<label class="vh" for="n-${i}">Số lượng ${escapeHtml(p.name)}</label><input id="n-${i}" type="number" name="qty" min="0" max="99" value="${qty}"><button type="submit" class="btn secondary">Cập nhật</button><button type="submit" class="btn secondary" name="qty" value="0" formnovalidate aria-label="Bỏ ${escapeHtml(p.name)} khỏi giỏ">Bỏ</button>${warn}</form></div>`;
          })
          .join('');
        const total = lines.reduce((n, l) => n + l.unit * l.qty, 0);
        return wrap(env, b, o.bare, `<h1>Giỏ hàng</h1>${rows}<div class="ssum"><p class="sbig"><span>Tạm tính</span><span>${money(total, cur)}</span></p><p class="muted">Phí giao hàng và mã giảm giá tính ở bước thanh toán.</p><a class="btn" href="${escapeHtml(`${s.base}/checkout`)}" target="_top">Thanh toán</a></div><p><a href="${escapeHtml(s.links.all)}">Tiếp tục mua sắm</a></p>`);
      },
    });

    /** Header, notice and footer parts of the shop's website (services/site-render.ts asks). */
    app.services.siteShop = (env: BlockEnv): { css: string; cart: string; notice: string; footer: string } | undefined => {
      const s = env.funnel.id ? store(env) : undefined;
      if (!s?.links || s.links.site.id !== env.funnel.id) return undefined;
      const lines = env.ctx ? cartLines(env.ctx, env.locationId) : [];
      const n = lines.reduce((x, l) => x + l.qty, 0);
      const them = env.ctx?.query.get('them');
      const added = them && them !== '0' ? lines.find((l) => l.p.id === them)?.p : undefined;
      const notice = added
        ? `<div class="gnote" role="status"><span>Đã thêm ${escapeHtml(added.name)} vào giỏ.</span><a href="${escapeHtml(s.links.cart)}">Xem giỏ hàng</a><a href="${escapeHtml(`${s.base}/checkout`)}" target="_top">Thanh toán</a></div>`
        : them === '0'
          ? '<div class="gnote" role="alert"><span>Chưa thêm được vào giỏ. Hãy chọn loại hàng rồi thử lại.</span></div>'
          : '';
      const { badge_image: img, badge_url: url } = s.settings;
      const badge = img ? imgTag(env, { src: img, alt: 'Website đã được xác nhận thông báo', count: false }) : '';
      return {
        css: CHROME_CSS,
        cart: `<a class="gcart" href="${escapeHtml(s.links.cart)}">Giỏ hàng <b>${n}</b></a>`,
        notice,
        footer: badge ? `<p class="gbadge">${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${badge}</a>` : badge}</p>` : '',
      };
    };

    // --- pages with an address of their own ------------------------------------------------------------------------------------------
    /** Product data for search engines (schema.org): the price is the one the checkout charges. */
    function productSchema(loc: string, l: ShopLinks, p: CatalogProduct): Record<string, unknown> {
      const mode = taxMode(loc);
      const all = pricesOf(p, mode);
      const [min, max] = [Math.min(...all), Math.max(...all)];
      const abs = (u: string) => new URL(u, l.home).href;
      const url = l.product(p.slug);
      const amount = (c: number) => (p.currency === 'VND' ? String(Math.round(c / 100)) : (c / 100).toFixed(2));
      const availability = `https://schema.org/${soldOut(p) ? 'OutOfStock' : p.allow_backorder && !p.variants.length && p.stock !== null && p.stock <= 0 ? 'BackOrder' : 'InStock'}`;
      const offer = min === max ? { '@type': 'Offer', price: amount(min) } : { '@type': 'AggregateOffer', lowPrice: amount(min), highPrice: amount(max), offerCount: p.variants.length };
      const st = reviews()?.stats(loc).get(p.id);
      return {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: p.name,
        url,
        ...(p.images.length ? { image: p.images.map(abs) } : {}),
        ...(p.description ? { description: excerptOf(stripMarkdown(p.description), 5000) } : {}),
        ...(p.sku ? { sku: p.sku } : {}),
        ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand } } : {}),
        offers: { ...offer, priceCurrency: p.currency, availability, url, seller: { '@type': 'Organization', name: settingsOf(app, loc).name } },
        ...(st?.n ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: st.avg, reviewCount: st.n }, review: reviews()!.schema(loc, p.id) } : {}),
      };
    }
    const crumbSchema = (items: [string, string][]) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) });

    const serve = (ctx: Ctx, f: any, page: any, url: string, o: { head?: string; noindex?: boolean } = {}): RawResult => {
      const r = html(renderPage(app, f, { layout: {}, ...page }, false, { ctx, url, ...o }));
      r.headers['content-security-policy'] = (app.services.siteServe as { sandbox: string }).sandbox;
      // The header shows this visitor's cart.
      r.headers['cache-control'] = 'private, no-cache';
      return r;
    };
    const paged = (ctx: Ctx, url: string) => {
      const n = Math.round(Number(ctx.query.get('page')) || 1);
      return n > 1 ? `${url}?page=${n}` : url;
    };
    const absImage = (l: ShopLinks, u?: string) => (u ? new URL(u, l.home).href : undefined);

    app.services.siteResolve = [
      ...(app.services.siteResolve ?? []),
      (ctx: Ctx, f: any, seg: string[]): RawResult | undefined => {
        if (![SHOP_PATHS.all, SHOP_PATHS.collection, SHOP_PATHS.cart].includes(seg[0] as any) || seg.length > 2) return undefined;
        const loc = f.location_id as string;
        const l = shopLinks(app, loc);
        if (!l || l.site.id !== f.id) return undefined;
        const shopName = String(f.settings?.site_name || settingsOf(app, loc).name || f.name);
        const filtered = isFiltered(readQuery(ctx.query, 'VND')) || !!ctx.query.get('sort');
        if (seg[0] === SHOP_PATHS.cart) return seg.length === 1 ? serve(ctx, f, { id: 'store:cart', name: 'Giỏ hàng', slug: SHOP_PATHS.cart, seo: { title: `Giỏ hàng – ${shopName}` }, blocks: [{ id: 'sc1', type: 'store_cart', padding: 56 }] }, l.cart, { noindex: true }) : undefined;
        if (seg[0] === SHOP_PATHS.all && seg.length === 1)
          return serve(ctx, f, { id: 'store:all', name: 'Sản phẩm', slug: SHOP_PATHS.all, seo: { title: `Sản phẩm – ${shopName}`, description: String(f.settings?.description ?? '') || `Tất cả sản phẩm đang bán tại ${shopName}.` }, blocks: [{ id: 'sp1', type: 'store_products', heading: 'Sản phẩm', heading_level: 1, show_filters: true, columns: 4, limit: PER_PAGE, padding: 56 }] }, paged(ctx, l.all), { noindex: filtered });
        if (seg[0] === SHOP_PATHS.collection) {
          const c = seg[1] ? collections(loc).find((x) => x.slug === seg[1]) : undefined;
          if (!c) return undefined;
          const url = l.collection(c.slug);
          return serve(
            ctx, f,
            { id: `store:c:${c.id}`, name: c.name, slug: `${SHOP_PATHS.collection}/${c.slug}`, seo: { title: `${c.name} – ${shopName}`, description: excerptOf(stripMarkdown(c.description), 160) || `${c.name} đang bán tại ${shopName}.`, og_image: absImage(l, c.image) }, blocks: [{ id: 'sp1', type: 'store_products', collection: c.id, heading: c.name, heading_level: 1, intro: c.description, show_filters: true, columns: 4, limit: PER_PAGE, padding: 56 }] },
            paged(ctx, url),
            { noindex: filtered, head: schemaScript(crumbSchema([[shopName, l.home], [c.name, url]])) },
          );
        }
        const p = catalog(app, loc, { publishedOnly: true }).find((x) => x.slug === seg[1]);
        if (!p) return undefined;
        const url = l.product(p.slug);
        const c = collections(loc).find((x) => p.collection_ids.includes(x.id));
        return serve(
          ctx, f,
          { id: `store:p:${p.id}`, name: p.name, slug: `${SHOP_PATHS.all}/${p.slug}`, seo: { title: p.seo_title || `${p.name} – ${shopName}`, description: p.seo_description || excerptOf(stripMarkdown(p.description), 160) || `${p.name} tại ${shopName}.`, og_image: absImage(l, p.images[0]) }, blocks: [{ id: 'sd1', type: 'store_product', product_id: p.id, crumbs: true, padding: 40 }] },
          url,
          { head: schemaScript(productSchema(loc, l, p)) + schemaScript(crumbSchema([[shopName, l.home], c ? [c.name, l.collection(c.slug)] : ['Sản phẩm', l.all], [p.name, url]])) },
        );
      },
    ];

    const shopOf = (f: any) => {
      if (f.settings?.noindex) return undefined;
      const l = shopLinks(app, f.location_id);
      return l && l.site.id === f.id ? l : undefined;
    };
    app.services.siteSitemap = [
      ...(app.services.siteSitemap ?? []),
      (f: any) => {
        const l = shopOf(f);
        if (!l) return [];
        const list = catalog(app, f.location_id, { publishedOnly: true });
        const colls = collections(f.location_id).filter((c) => list.some((p) => p.collection_ids.includes(c.id)));
        return [...(list.length ? [{ loc: l.all }] : []), ...colls.map((c) => ({ loc: l.collection(c.slug), lastmod: c.updated_at })), ...list.map((p) => ({ loc: l.product(p.slug), lastmod: p.updated_at }))];
      },
    ];
    app.services.siteSearchDocs = [
      ...(app.services.siteSearchDocs ?? []),
      (f: any) => {
        const l = shopOf(f);
        return l ? catalog(app, f.location_id, { publishedOnly: true }).map((p) => ({ kind: 'product', title: p.name, url: l.product(p.slug), text: [p.brand, stripMarkdown(p.description), ...p.variants.map((v) => v.label)].filter(Boolean).join(' '), label: 'Sản phẩm' })) : [];
      },
    ];
  },
};
