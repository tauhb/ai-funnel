import { randomBytes } from 'node:crypto';
import type { App, Module } from '../core/app.js';
import { parseJson } from '../core/db.js';
import { HttpError, bad, html, notFound, redirect, str, type Ctx } from '../core/http.js';
import { sepaOffered } from '../services/german-law.js';
import { jsonForScript, publicPage } from '../core/page.js';
import { escapeHtml } from '../core/template.js';
import { centsToMoney, id, normalizeEmail, normalizePhone, now, token } from '../core/util.js';
import { upsertContact } from '../services/contacts.js';
import { checkVatId, type TaxMode } from '../services/invoice-model.js';
import { COD_PROVIDER, MIN_CENTS, checkoutSession, getSession, lapseSession, providerLabel, readyProviders, refreshSession, startSession } from '../services/pay-registry.js';
import { cartOf, cleanItems, forgetCart, openCart, rememberCart, saveCart, type CartItem } from '../services/store-cart.js';
import { catalog, quoteProduct, storeByKey, storeKey, type CatalogProduct } from '../services/store-catalog.js';
import { pageUrl } from '../services/site-url.js';
import { shopLinks, shopOrigin, storeBase } from '../services/store-links.js';
import { COUNTRY_NAMES, EU, buildQuote, grossUnit, taxModeFor, type Quote, type StoreSettings } from '../services/store-model.js';
import { VN_PROVINCES, provinceName, wardsOf } from '../services/vn-divisions.js';
import { viActive } from '../i18n/vi.js';
import { checkCoupon, hasCoupons } from './store-coupons.js';
import { invoiceSettings } from './payments.js';
import { cleanLaw } from './checkout-law.js';

/**
 * The public side of the online store (docs/store.md): the cart (services/store-cart.ts) with its links for script-free website pages
 * (`/store/<key>/add`, `/store/<key>/set`), the quote (shipping, tax, gift card), the checkout page `/store/<key>/checkout` – an
 * on-page order form that pays through the payment registry – and the order status page. The shop's website pages and blocks are in
 * store-site.ts.
 */

const nonce = () => randomBytes(16).toString('base64url');
const hits = new Map<string, number[]>();
export function throttled(key: string, max: number, windowMs = 60 * 60_000): boolean {
  const t = Date.now();
  const list = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
  list.push(t);
  hits.set(key, list);
  if (hits.size > 20_000) hits.clear();
  return list.length > max;
}
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const storePublicModule: Module = {
  name: 'store-public',
  register(app: App) {
    const { db, router } = app;
    const money = (c: number, cur: string) => centsToMoney(c, cur);
    const open = (key: string) => {
      const s = storeByKey(app, key);
      if (!s) throw notFound('Diesen Shop gibt es nicht (mehr)');
      return s;
    };
    const smallBusiness = (loc: string) => invoiceSettings(app, loc).tax_mode === 'small_business';
    const law = (loc: string) => {
      const l = cleanLaw(app.location(loc)?.settings.checkout_law);
      const profile = app.services.legalTexts?.profile?.(loc) as { company?: string; email?: string; street?: string } | undefined;
      const hosted = !!profile?.company && (!!profile.email || !!profile.street);
      // The policy pages of the shop's website, once it has them (modules/store-policies.ts).
      const page = (slug: string) => {
        const shop = viActive() ? shopLinks(app, loc) : undefined;
        return shop && db.get('SELECT 1 AS x FROM funnel_pages p JOIN funnels f ON f.id = p.funnel_id WHERE f.location_id = ? AND p.funnel_id = ? AND p.slug = ?', loc, shop.site.id, slug) ? pageUrl(app, shop.site, { slug }) : '';
      };
      return { terms_url: l.terms_url || page('dieu-khoan'), privacy_url: page('bao-mat'), withdrawal_url: l.withdrawal_url || page('doi-tra') || (hosted ? String(app.services.legalTexts.hostedUrl(loc, 'widerruf')) : ''), button_text: l.button_text };
    };

    /** The quote of a cart for a country (and the tax treatment that country, the cart and a VAT ID mean). */
    function quoteOf(loc: string, settings: StoreSettings, products: CatalogProduct[], items: CartItem[], o: { country?: string; province?: unknown; shipping_id?: string; vat_id?: string; coupon_code?: unknown }) {
      const lines = items.map((it) => ({ p: quoteProduct(products.find((x) => x.id === it.product_id)!, it.article_id), qty: it.qty }));
      const country = String(o.country ?? '').toUpperCase().slice(0, 2) || settings.countries[0] || 'DE';
      const inv = invoiceSettings(app, loc);
      const vat = o.vat_id ? checkVatId(o.vat_id) : null;
      const seller = app.location(loc)?.settings.invoices ?? {};
      const mode: TaxMode = taxModeFor({
        smallBusiness: inv.tax_mode === 'small_business',
        country,
        sellerCountry: String(seller.country || (viActive() || settings.currency === 'VND' ? 'VN' : 'DE')).toUpperCase().slice(0, 2),
        physical: lines.some((l) => l.p.kind === 'physical'),
        buyerVat: !!vat?.valid && vat.country === country,
        sellerVat: !!checkVatId(seller.vat_id).valid,
      });
      const goods = lines.reduce((n, l) => n + (l.p.kind === 'gift_card' ? 0 : grossUnit(l.p, mode, settings.currency) * l.qty), 0);
      const coupon = checkCoupon(app, loc, o.coupon_code, goods, settings.currency);
      const quote = buildQuote({ items: lines, settings, mode, country, province: country === 'VN' && provinceName(o.province) ? String(o.province) : '', shipping_id: o.shipping_id, discount: coupon.coupon ? { code: coupon.coupon.code, cents: coupon.cents } : undefined });
      return { quote, country, vat: vat?.valid ? vat.normalized : '', coupon };
    }
    /** Cash on delivery: for goods to deliver only (nothing digital, no gift card sold or redeemed), up to the store's limit. */
    const codOk = (settings: StoreSettings, quote: Quote, gift: boolean) => settings.cod_enabled && !gift && quote.total_cents > 0 && quote.lines.every((l) => l.kind === 'physical') && (!settings.cod_max_cents || quote.total_cents <= settings.cod_max_cents);
    /** What a gift card would pay of a total (preview; the checkout holds it for real). */
    function giftPreview(loc: string, code: string, total: number, currency: string): { gift_cents: number; gift_error: string } {
      if (!code) return { gift_cents: 0, gift_error: '' };
      const c = app.services.giftCards?.check(loc, code, currency);
      if (!c || c.available_cents <= 0) return { gift_cents: 0, gift_error: 'Dieser Gutschein ist ungültig, abgelaufen oder aufgebraucht' };
      let gift = Math.min(c.available_cents, total);
      const rest = total - gift;
      if (rest > 0 && rest < MIN_CENTS) gift = Math.max(0, total - MIN_CENTS);
      return { gift_cents: gift, gift_error: gift > 0 ? '' : 'Der Gutschein lässt sich für diesen kleinen Betrag nicht einlösen' };
    }
    const providersOf = (loc: string) => readyProviders(app, loc).map((p) => ({ id: p.id, label: p.id === 'stripe' ? (sepaOffered() ? 'Karte, SEPA, Apple Pay' : 'Karte, Apple Pay') : p.label, methods: p.methods(app, loc) }));

    // --- cart -------------------------------------------------------------------------------------------------------------------
    /** Puts one product into this browser's cart; false when it cannot be bought (gone, no variant chosen). */
    function addToCart(ctx: Ctx, loc: string): boolean {
      if (throttled(`cart:${ctx.ip}`, 600)) throw new HttpError(429, 'Zu viele Anfragen – bitte kurz warten');
      const products = catalog(app, loc, { publishedOnly: true });
      const q = ctx.query;
      const one = cleanItems(products, [{ product_id: q.get('add_product'), article_id: q.get('add_variant'), qty: q.get('qty') }]).items;
      if (!one.length) return false;
      const cart = cartOf(app, ctx, loc);
      const saved = saveCart(app, loc, cart, cleanItems(products, [...(cart?.items ?? []), ...one]).items);
      rememberCart(ctx, loc, saved!.id);
      return true;
    }
    const seeOther = (to: string) => {
      const r = redirect(to, 303);
      r.headers['cache-control'] = 'no-store';
      r.headers['x-robots-tag'] = 'noindex';
      return r;
    };
    /** Back to the page of the shop's website the buyer came from – never to another site – else its cart, else the checkout. */
    function backTo(ctx: Ctx, loc: string, note: Record<string, string> = {}): string {
      const l = shopLinks(app, loc);
      if (!l) return `${storeBase(app, loc)}/checkout`;
      const root = l.home.replace(/\/$/, '');
      const want = String(ctx.query.get('back') ?? '');
      const path = /^\/(?!\/)[^\\\u0000-\u0020]{0,500}$/.test(want) ? want : `/${l.cart.slice(root.length + 1)}`;
      const u = new URL(`${root}${path}`);
      if (u.origin !== new URL(root).origin || !u.pathname.startsWith(new URL(`${root}/`).pathname)) return l.cart;
      for (const [k, v] of Object.entries(note)) u.searchParams.set(k, v);
      return u.href;
    }
    // Plain GET forms and links: the website's pages are sandboxed (no origin of their own), only a page view carries the cart's cookie.
    router.get('/store/:key/add', 'public', (ctx) => {
      const { locationId: loc } = open(ctx.params.key);
      const ok = addToCart(ctx, loc);
      if (ok && ctx.query.get('go') === 'checkout') return seeOther(`${storeBase(app, loc)}/checkout`);
      return seeOther(backTo(ctx, loc, { them: ok ? String(ctx.query.get('add_product')) : '0' }));
    });
    /** A new quantity for one line of the cart (0 takes it out). */
    router.get('/store/:key/set', 'public', (ctx) => {
      const { locationId: loc } = open(ctx.params.key);
      const cart = cartOf(app, ctx, loc);
      const qty = Math.max(0, Math.min(99, Math.round(Number(ctx.query.get('qty')) || 0)));
      const art = ctx.query.get('variant') || null;
      if (cart) saveCart(app, loc, cart, cart.items.map((x) => (x.product_id === ctx.query.get('product') && x.article_id === art ? { ...x, qty } : x)).filter((x) => x.qty > 0));
      return seeOther(backTo(ctx, loc));
    });

    router.post('/api/public/store/:key/cart', 'public', (ctx) => {
      const { locationId: loc, settings } = open(ctx.params.key);
      if (throttled(`cart:${ctx.ip}`, 600)) throw new HttpError(429, 'Zu viele Anfragen – bitte kurz warten');
      const b = ctx.body ?? {};
      const products = catalog(app, loc, { publishedOnly: true });
      const cart = openCart(app, loc, b.token);
      // Without lines in the request the saved cart answers (a recovery link on another device).
      const { items, removed } = cleanItems(products, Array.isArray(b.items) ? b.items : (cart?.items ?? []));
      const email = b.email !== undefined ? normalizeEmail(b.email) : (cart?.email ?? '');
      if (email && !EMAIL.test(email)) throw bad('Bitte eine gültige E-Mail-Adresse eingeben');
      const saved = saveCart(app, loc, cart, items, email);
      const q = items.length ? quoteOf(loc, settings, products, items, { country: b.country }).quote : null;
      return { token: saved?.id ?? '', items, removed, lines: q?.lines ?? [], goods_cents: q?.goods_cents ?? 0, currency: settings.currency };
    });

    router.post('/api/public/store/:key/quote', 'public', (ctx) => {
      const { locationId: loc, settings } = open(ctx.params.key);
      const b = ctx.body ?? {};
      const products = catalog(app, loc, { publishedOnly: true });
      const { items } = cleanItems(products, b.items);
      if (!items.length) throw bad('Der Warenkorb ist leer');
      const { quote, vat, coupon } = quoteOf(loc, settings, products, items, { country: b.country, province: b.province, shipping_id: b.shipping_id, vat_id: b.company ? b.vat_id : '', coupon_code: b.coupon_code });
      const gift = giftPreview(loc, String(b.gift_code ?? '').slice(0, 40), quote.total_cents, settings.currency);
      return { ...quote, items: undefined, ...gift, due_cents: quote.total_cents - gift.gift_cents, vat_id: vat, coupon_error: coupon.error, providers: [...providersOf(loc), ...(codOk(settings, quote, !!b.gift_code) ? [{ id: COD_PROVIDER, label: providerLabel(app, COD_PROVIDER), methods: ['Trả tiền mặt cho người giao hàng'] }] : [])], currency: settings.currency };
    });

    /** The communes of a Vietnamese province for the address form. */
    router.get('/api/public/store/:key/wards', 'public', (ctx) => {
      open(ctx.params.key);
      return { wards: wardsOf(ctx.query.get('province')) };
    });

    // --- checkout: the order, then the payment ------------------------------------------------------------------------------------
    router.post('/api/public/store/:key/checkout', 'public', async (ctx) => {
      const { locationId: loc, settings } = open(ctx.params.key);
      if (throttled(`checkout:${ctx.ip}`, 30)) throw new HttpError(429, 'Zu viele Bestellversuche – bitte in einer Stunde noch einmal');
      const b = ctx.body ?? {};
      const cartId = typeof b.token === 'string' && db.get('SELECT 1 AS x FROM store_carts WHERE id = ? AND location_id = ?', b.token, loc) ? b.token : null;
      // What open orders hold is not for sale – except the goods of an earlier try with this very cart.
      const products = catalog(app, loc, { publishedOnly: true, held: { cart: cartId } });
      const { items } = cleanItems(products, b.items);
      if (!items.length) throw bad('Der Warenkorb ist leer');
      const country = String(b.country ?? '').toUpperCase().slice(0, 2);
      // In Vietnam people order with a name and a phone number; the e-mail address is only needed for what is sent by e-mail.
      const vn = country === 'VN';
      const byMail = items.some((i) => products.find((p) => p.id === i.product_id)!.kind !== 'physical');
      const email = normalizeEmail(b.email);
      if ((email || !vn || byMail) && !EMAIL.test(email)) throw bad('Bitte eine gültige E-Mail-Adresse eingeben');
      const full = vn ? str(b.name, 'Họ và tên', { required: true, max: 120 }) : '';
      const first = vn ? '' : str(b.first_name, 'Vorname', { required: true, max: 80 });
      const last = vn ? '' : str(b.last_name, 'Nachname', { required: true, max: 80 });
      const phone = vn ? normalizePhone(String(b.phone ?? ''), '+84') : str(b.phone, 'Telefon', { max: 40 });
      if (vn && !/^\+84\d{9,10}$/.test(phone)) throw bad('Số điện thoại không đúng. Ví dụ: 0912 345 678');
      if (!settings.countries.includes(country)) throw bad('In dieses Land liefern wir leider nicht');
      const company = str(b.company, 'Firma', { max: 120 });
      const { quote, vat, coupon } = quoteOf(loc, settings, products, items, { country, province: b.province, shipping_id: b.shipping_id, vat_id: company ? b.vat_id : '', coupon_code: b.coupon_code });
      const province = vn && quote.needs_shipping ? provinceName(b.province) : '';
      if (vn && quote.needs_shipping && (!province || !wardsOf(b.province).includes(String(b.ward ?? '')))) throw bad('Vui lòng chọn tỉnh/thành phố và phường/xã');
      if (coupon.error) throw bad(coupon.error);
      if (quote.problems.length) throw bad(quote.problems[0]);
      const street = str(b.street, vn ? 'Địa chỉ' : 'Straße', { required: quote.needs_shipping, max: 150 });
      const address = vn ? { company, street, ward: province ? String(b.ward) : '', postal_code: '', city: province, province: province ? String(b.province) : '', country } : { company, street, postal_code: str(b.postal_code, 'PLZ', { required: quote.needs_shipping, max: 12 }), city: str(b.city, 'Ort', { required: quote.needs_shipping, max: 80 }), country };
      const l = law(loc);
      if (l.terms_url && settings.terms_required && b.accept_terms !== true) throw bad('Bitte die AGB akzeptieren');
      const giftCode = String(b.gift_code ?? '').slice(0, 40);
      const gift = giftPreview(loc, giftCode, quote.total_cents, settings.currency);
      if (giftCode && gift.gift_error) throw bad(gift.gift_error);
      const due = quote.total_cents - gift.gift_cents;
      const providerId = String(b.provider ?? '');
      const cod = providerId === COD_PROVIDER;
      if (cod && !codOk(settings, quote, !!giftCode)) throw bad('Đơn này không thanh toán khi nhận hàng được');
      if (cod && db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM store_orders WHERE location_id = ? AND provider = 'cod' AND status = 'pending' AND confirmed_at IS NULL AND phone = ? AND phone != ''`, loc, phone)!.n >= 3) throw new HttpError(429, 'Số điện thoại này đang có 3 đơn chờ shop xác nhận. Vui lòng chờ shop gọi lại.');
      if (due > 0 && !cod && !readyProviders(app, loc).some((p) => p.id === providerId)) throw bad('Bitte eine Zahlungsart wählen');
      if (due > 0 && due < MIN_CENTS) throw bad('Der Betrag ist zu klein für eine Online-Zahlung');
      const recipientEmail = normalizeEmail(b.gift_recipient_email);
      if (recipientEmail && !EMAIL.test(recipientEmail)) throw bad('Die E-Mail für den Gutschein ist ungültig');
      const name = vn ? full : `${first} ${last}`;
      const contact = upsertContact(app, loc, { email, ...(vn ? { name: full } : { first_name: first, last_name: last }), phone: phone || undefined, company: company || undefined, address: [address.street, address.ward].filter(Boolean).join(', ') || undefined, postal_code: address.postal_code || undefined, city: address.city || undefined, country }, { source: 'Online-Shop', publicInput: true }).contact;
      if (cartId) db.run('UPDATE store_carts SET email = ?, contact_id = ?, updated_at = ? WHERE id = ?', email, contact.id, now(), cartId);
      const orderId = id();
      const orderToken = token(18);
      let number = '';
      const shippingCents = quote.shipping?.price_cents ?? 0;
      const session = db.tx(() => {
        const seq = db.get<{ seq: number }>('UPDATE store_settings SET seq = seq + 1 WHERE location_id = ? RETURNING seq', loc)!.seq;
        number = `${settings.order_prefix}${seq}`;
        db.insert('store_orders', {
          id: orderId,
          location_id: loc,
          number,
          token: orderToken,
          contact_id: contact.id,
          email,
          name,
          phone,
          address,
          items: quote.lines,
          invoice_items: quote.items,
          tax_mode: quote.mode,
          shipping: quote.shipping ?? {},
          goods_cents: quote.goods_cents,
          shipping_cents: shippingCents,
          tax_cents: quote.tax_cents,
          discount_cents: quote.discount_cents,
          coupon_id: coupon.coupon?.id ?? null,
          provider: cod ? COD_PROVIDER : '',
          total_cents: quote.total_cents,
          gift_cents: gift.gift_cents,
          currency: settings.currency,
          status: 'pending',
          fulfilment: 'unfulfilled',
          cart_id: cartId,
          note: str(b.note, 'Anmerkung', { max: 1000 }),
          meta: {
            ...(vat ? { vat_id: vat } : {}),
            ...(recipientEmail || b.gift_message ? { gift_recipient: { name: str(b.gift_recipient_name, 'Empfänger', { max: 120 }), email: recipientEmail, message: str(b.gift_message, 'Nachricht', { max: 500 }) } } : {}),
            ...(l.terms_url && b.accept_terms === true ? { terms_url: l.terms_url, terms_accepted_at: now() } : {}),
            button_text: l.button_text,
          },
          created_at: now(),
          updated_at: now(),
        });
        if (cod) {
          if (cartId) db.run(`UPDATE store_carts SET status = 'ordered', order_id = ?, updated_at = ? WHERE id = ? AND location_id = ?`, orderId, now(), cartId, loc);
          return null;
        }
        const base = storeBase(app, loc);
        const s = startSession(app, {
          locationId: loc,
          purpose: 'store_order',
          refId: orderId,
          amountCents: quote.total_cents,
          currency: settings.currency,
          description: `Bestellung ${number} – ${app.location(loc)?.name ?? ''}`.slice(0, 120),
          email,
          name,
          address: { name, street: [address.street, address.ward].filter(Boolean).join(', '), postal_code: address.postal_code, city: address.city, country },
          lines: [...quote.lines.map((x) => ({ name: x.variant ? `${x.name} (${x.variant})` : x.name, qty: x.qty, unit_cents: x.unit_cents, tax_rate: quote.mode === 'standard' && x.kind !== 'gift_card' ? (products.find((p) => p.id === x.product_id)?.tax_rate ?? 0) : 0, sku: x.sku })), ...(shippingCents ? [{ name: `Versand: ${quote.shipping!.name}`, qty: 1, unit_cents: shippingCents, tax_rate: quote.mode === 'standard' ? (quote.items.find((i) => i.name.startsWith('Versand'))?.tax_rate ?? 0) : 0 }] : [])],
          returnUrl: `${base}/order/${orderToken}`,
          cancelUrl: `${base}/checkout`,
          giftCode: giftCode || undefined,
        });
        db.run('UPDATE store_orders SET pay_session_id = ?, gift_cents = ? WHERE id = ?', s.id, s.gift_cents, orderId);
        return s;
      });
      app.events.emit(loc, 'store.order_placed', { contactId: contact.id, orderId, productIds: [...new Set(items.map((i) => i.product_id))], order: { id: orderId, number, total_cents: quote.total_cents, currency: settings.currency, items: quote.lines, status_url: `${storeBase(app, loc)}/order/${orderToken}` } });
      const statusPage = `/store/${encodeURIComponent(storeKey(app, loc))}/order/${orderToken}`;
      if (!session) {
        void app.services.store.codPlaced(app.services.store.loadOrder(loc, orderId)).catch((e: Error) => console.error('[store] cod mail', e.message));
        return { order: { number, token: orderToken }, redirect: statusPage };
      }
      let r: { url: string; settled?: boolean };
      try {
        r = await checkoutSession(app, session, session.amount_cents === 0 ? 'giftcard' : providerId);
      } catch (e) {
        // The provider did not make a page (down, refused): the order is cancelled and a held gift card is free again.
        lapseSession(app, getSession(app, session.id) ?? session, 'cancelled');
        throw e;
      }
      // The pay page is one of ours: on the shop's domain, like the checkout the buyer comes from.
      const url = r.url.startsWith(`${app.baseUrl()}/pay/`) ? `${shopOrigin(app, loc)}${r.url.slice(app.baseUrl().length)}` : r.url;
      return { order: { number, token: orderToken }, redirect: r.settled ? statusPage : url };
    });

    // --- pages -------------------------------------------------------------------------------------------------------------------------
    const CSS = `<style>
.ck{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:20px;align-items:start}@media (max-width:820px){.ck{grid-template-columns:minmax(0,1fr)}}
.ck h2{font-size:18px;margin:18px 0 8px}.ck h2:first-child{margin-top:0}.ck form div>h2:first-child{margin-top:18px}.ck-line{display:flex;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}
.ck-line img{width:56px;height:56px;object-fit:cover;border-radius:8px;background:#f3f4f6}.ck-line .nm{flex:1;min-width:0}.ck-line .nm small{display:block;color:var(--muted)}
.ck-line input{width:64px;padding:6px}.ck-line button{background:none;color:var(--muted);padding:4px 8px;font-weight:400}.ck-sum td{border:0;padding:4px 0}.ck-sum td:last-child{text-align:right}
.ck-sum tr.tot td{font-weight:700;font-size:18px;border-top:1px solid var(--line);padding-top:10px}.ck-opt{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:6px 0;font-weight:400;cursor:pointer}
.ck-opt input{width:auto;margin-top:4px}.ck-opt span{flex:1}.ck-opt b{float:right}.ck-head{display:flex;align-items:center;gap:12px;margin-bottom:16px}.ck-head img{max-height:44px}
.ck .grid2{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}@media (max-width:560px){.ck .grid2{grid-template-columns:1fr}.ck-line{flex-wrap:wrap}.ck-line .nm{flex:1 0 calc(100% - 68px)}.ck-line input{margin-left:68px}.ck-line input+span{margin-left:auto}}#go{width:100%;margin-top:14px;font-size:17px}
.pill{display:inline-block;padding:2px 10px;border-radius:99px;background:#eef2ff;font-size:13px}
</style>`;

    router.get('/store/:key/checkout', 'public', (ctx) => {
      const found = storeByKey(app, ctx.params.key);
      if (!found) return html(publicPage({ title: 'Nicht gefunden', body: '<div class="wrap"><div class="card"><h1>Nicht gefunden</h1><p class="muted">Diesen Shop gibt es nicht (mehr).</p></div></div>' }), 404);
      const { locationId: loc, settings } = found;
      // Buttons of websites without shop pages (and older links) come here directly.
      if (ctx.query.get('add_product')) {
        addToCart(ctx, loc);
        return seeOther(`/store/${encodeURIComponent(ctx.params.key)}/checkout`);
      }
      // A recovery link (?cart=…) brings the cart back on another device.
      const cart = openCart(app, loc, ctx.query.get('cart')) ?? cartOf(app, ctx, loc);
      if (cart && ctx.query.get('cart') === cart.id) rememberCart(ctx, loc, cart.id);
      const location = app.location(loc)!;
      const l = law(loc);
      const n = nonce();
      const data = {
        key: storeKey(app, loc),
        cart: { token: cart?.id ?? '', items: cart?.items ?? [] },
        shop: shopLinks(app, loc)?.all ?? '',
        currency: settings.currency,
        countries: settings.countries.map((c) => [c, COUNTRY_NAMES[c] ?? c]),
        terms_url: settings.terms_required ? l.terms_url : '',
        withdrawal_url: l.withdrawal_url,
        privacy_url: l.privacy_url,
        button: l.button_text.charAt(0).toUpperCase() + l.button_text.slice(1),
        note: settings.checkout_note,
        small_business: smallBusiness(loc),
        gift: !!app.services.giftCards,
        eu: EU,
        vat: viActive() ? 'Đã gồm VAT' : 'enthaltene USt.',
        coupons: hasCoupons(app, loc),
        vn: settings.countries.includes('VN') ? VN_PROVINCES : null,
      };
      const country = `<div id="country-row"${settings.countries.length === 1 ? ' hidden' : ''}><label for="country">Land *</label><select id="country" autocomplete="country"></select></div>`;
      const body = `<div class="wrap" style="max-width:1000px">
<div class="ck-head">${location.logo_url ? `<img src="${escapeHtml(location.logo_url)}" alt="">` : ''}<h1 style="margin:0">${escapeHtml(settings.name || location.name)} · ${viActive() ? 'Thanh toán' : 'Kasse'}</h1></div>
<div class="ck">
<section class="card" aria-labelledby="h-cart"><h2 id="h-cart">Warenkorb</h2><div id="lines" aria-live="polite"></div><p id="empty" class="muted" hidden>Dein Warenkorb ist leer.</p><p><a id="back" href="#" class="muted">← Weiter einkaufen</a></p>
<table class="ck-sum" id="sum" aria-live="polite"></table></section>
<form class="card" id="f" novalidate>
<h2>Deine Angaben</h2>
${data.vn ? `${country}<div id="vn"${settings.countries[0] === 'VN' ? '' : ' hidden'}>
<label for="vn_name">Họ và tên *</label><input id="vn_name" autocomplete="name">
<label for="vn_phone">Số điện thoại *</label><input id="vn_phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="0912 345 678">
<div id="vn-addr"><div class="grid2"><div><label for="vn_province">Tỉnh/Thành phố *</label><select id="vn_province"><option value="">Chọn tỉnh/thành phố</option></select></div><div><label for="vn_ward">Phường/Xã *</label><select id="vn_ward" disabled><option value="">Chọn phường/xã</option></select></div></div>
<label for="vn_street">Số nhà, tên đường, thôn/ấp *</label><input id="vn_street" autocomplete="street-address"></div>
<label for="vn_email" id="vn_email_l">Email (không bắt buộc)</label><input id="vn_email" type="email" autocomplete="email">
</div>` : ''}
<div id="intl"${data.vn && settings.countries[0] === 'VN' ? ' hidden' : ''}>
<label for="email">E-Mail *</label><input id="email" name="email" type="email" autocomplete="email" required>
<div class="grid2"><div><label for="first_name">Vorname *</label><input id="first_name" autocomplete="given-name" required></div><div><label for="last_name">Nachname *</label><input id="last_name" autocomplete="family-name" required></div></div>
<label for="company">Firma (optional)</label><input id="company" autocomplete="organization">
<div id="vat-row" hidden><label for="vat_id">USt-IdNr. (Unternehmen in einem anderen EU-Land)</label><input id="vat_id" autocomplete="off" placeholder="z. B. ATU12345678"></div>
<div id="addr"><label for="street">Straße und Hausnummer *</label><input id="street" autocomplete="street-address">
<div class="grid2"><div><label for="postal_code">PLZ *</label><input id="postal_code" autocomplete="postal-code"></div><div><label for="city">Ort *</label><input id="city" autocomplete="address-level2"></div></div></div>
${data.vn ? '' : country}
<label for="phone">Telefon (optional)</label><input id="phone" type="tel" autocomplete="tel">
</div>
<div id="giftfor" hidden><h2>Gutschein verschenken (optional)</h2><p class="muted" style="margin:0">Ohne Angabe schicken wir den Gutschein an dich.</p>
<div class="grid2"><div><label for="gr_name">Name</label><input id="gr_name"></div><div><label for="gr_email">E-Mail</label><input id="gr_email" type="email"></div></div><label for="gr_msg">Nachricht</label><input id="gr_msg" maxlength="300"></div>
<div id="ship-box"><h2>Versand</h2><div id="ship" role="radiogroup" aria-label="Versandart"></div></div>
<div id="coupon-box"${data.coupons ? '' : ' hidden'}><h2>Mã giảm giá</h2><div class="row"><input id="coupon" autocomplete="off" autocapitalize="characters" aria-label="Mã giảm giá"><button type="button" class="btn secondary" id="coupon-btn" style="flex:0 0 auto">Áp dụng</button></div><p id="coupon-msg" class="muted" role="status" style="margin:6px 0 0"></p></div>
<div id="gift-box"><h2>Gutschein</h2><div class="row"><input id="gift" placeholder="${viActive() ? 'Mã thẻ quà tặng' : 'Gutscheincode'}" autocomplete="off" aria-label="${viActive() ? 'Mã thẻ quà tặng' : 'Gutscheincode'}"><button type="button" class="btn secondary" id="gift-btn" style="flex:0 0 auto">Einlösen</button></div><p id="gift-msg" class="muted" style="margin:6px 0 0"></p></div>
<div id="pay-box"><h2>Zahlung</h2><div id="pay" role="radiogroup" aria-label="Zahlungsart"></div></div>
<label for="note">Anmerkung zur Bestellung (optional)</label><input id="note" maxlength="500">
<p class="muted" id="ck-note" style="font-size:14px"></p>
<div id="terms-row" hidden><label class="check"><input type="checkbox" id="terms"> <span>Ich habe die <a id="terms-link" target="_blank" rel="noopener">Allgemeinen Geschäftsbedingungen</a> gelesen und akzeptiere sie.</span></label></div>
<p class="muted" id="wd" style="font-size:13px" hidden>Informationen zum <a id="wd-link" target="_blank" rel="noopener">Widerrufsrecht</a>.</p>
<p class="muted" id="pv" style="font-size:13px" hidden>Thông tin bạn điền chỉ dùng để xử lý và giao đơn này. Xem <a id="pv-link" target="_blank" rel="noopener">chính sách bảo mật</a>.</p>
<button type="submit" id="go"></button><p class="error" id="err" role="alert"></p>
</form></div></div>
<script type="application/json" id="store-data">${jsonForScript(data)}</script>
<script nonce="${n}">${CHECKOUT_JS}</script>`;
      const r = html(publicPage({ title: `${viActive() ? 'Thanh toán' : 'Kasse'} – ${settings.name || location.name}`, body, head: CSS, color: location.settings?.branding?.color || undefined }));
      r.headers['content-security-policy'] = `default-src 'none'; script-src 'nonce-${n}'; style-src 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'`;
      r.headers['cache-control'] = 'no-store';
      return r;
    });

    /** Where a cash-on-delivery order stands, for the buyer. */
    const codState = (o: any): string => {
      if (o.status === 'paid') return '<p class="ok">Đơn hàng đã giao và đã thanh toán. Cảm ơn bạn!</p>';
      if (o.status === 'cancelled') return `<p class="muted">${o.fulfilment === 'returned' ? 'Đơn hàng giao không thành và đã được đóng.' : 'Đơn hàng đã hủy.'}</p>`;
      const where = o.fulfilment === 'shipped' ? 'Đơn hàng đang trên đường giao tới bạn.' : o.confirmed_at ? 'Shop đã xác nhận đơn và đang chuẩn bị hàng.' : 'Đã nhận đơn hàng! Shop sẽ gọi cho bạn để xác nhận.';
      return `<p class="ok">${where}</p><p>Bạn thanh toán <strong>${escapeHtml(money(o.total_cents, o.currency))}</strong> khi nhận hàng.</p>`;
    };
    /** The buyer's page of an order: status, what was bought, tracking – and "Jetzt bezahlen" while the payment is open. */
    router.get('/store/:key/order/:token', 'public', async (ctx) => {
      const found = storeByKey(app, ctx.params.key);
      let o = found ? parseJson(db.get<any>('SELECT * FROM store_orders WHERE token = ? AND location_id = ?', ctx.params.token, found.locationId), ['items', 'address', 'shipping', 'meta']) : undefined;
      if (!found || !o) return html(publicPage({ title: 'Nicht gefunden', body: '<div class="wrap"><div class="card"><h1>Nicht gefunden</h1><p class="muted">Diese Bestellung gibt es nicht.</p></div></div>' }), 404);
      // Back from the provider before its webhook: ask once in a while.
      if (o.status === 'pending' && o.pay_session_id && !throttled(`ord:${ctx.ip}`, 120)) {
        const s = getSession(app, o.pay_session_id);
        if (s && s.provider_ref) await refreshSession(app, s).catch((e) => console.error('[store] refresh', (e as Error).message));
        o = parseJson(db.get<any>('SELECT * FROM store_orders WHERE id = ?', o.id), ['items', 'address', 'shipping', 'meta']);
      }
      const location = app.location(o.location_id)!;
      if (o.status !== 'cancelled') forgetCart(ctx, o.location_id, o.cart_id);
      const shop = shopLinks(app, o.location_id);
      const s = o.pay_session_id ? getSession(app, o.pay_session_id) : undefined;
      const inv = o.invoice_id ? db.get<{ public_token: string; number: string; finalised_at: string | null }>('SELECT public_token, number, finalised_at FROM invoices WHERE id = ?', o.invoice_id) : undefined;
      const state =
        o.provider === COD_PROVIDER && o.status !== 'refunded'
          ? codState(o)
          : o.status === 'paid'
          ? `<p class="ok">Danke! Die Zahlung ist eingegangen.${o.fulfilment === 'shipped' ? ' Deine Bestellung ist unterwegs.' : o.fulfilment === 'delivered' ? ' Deine Bestellung wurde zugestellt.' : ''}</p>`
          : o.status === 'pending'
            ? s?.status === 'pending'
              ? '<p>Deine Zahlung wird bearbeitet (z. B. eine Überweisung oder Lastschrift). Sobald sie bestätigt ist, bekommst du eine E-Mail.</p>'
              : `<p>Die Zahlung steht noch aus.</p>${s && s.status === 'open' ? `<p><a class="btn" href="/pay/${escapeHtml(s.id)}">Jetzt bezahlen</a></p>` : ''}`
            : `<p class="muted">Diese Bestellung ist ${o.status === 'refunded' ? 'erstattet' : 'abgebrochen'}.</p>`;
      const to = [o.address?.street, o.address?.ward, o.address?.city].filter(Boolean).join(', ');
      const rows = o.items.map((x: any) => `<tr><td>${x.qty} × ${escapeHtml(x.name)}${x.variant ? ` <span class="muted">(${escapeHtml(x.variant)})</span>` : ''}</td><td style="text-align:right">${escapeHtml(money(x.total_cents, o.currency))}</td></tr>`).join('');
      const tracking = o.tracking_number ? `<p>Sendungsnummer: <strong>${escapeHtml(o.tracking_number)}</strong>${o.tracking_url ? ` – <a href="${escapeHtml(o.tracking_url)}" target="_blank" rel="noopener">Sendung verfolgen</a>` : ''}</p>` : '';
      const body = `<div class="wrap" style="max-width:640px"><div class="card">
${location.logo_url ? `<img src="${escapeHtml(location.logo_url)}" alt="" style="max-height:44px;margin-bottom:10px">` : `<p class="muted" style="margin:0 0 6px">${escapeHtml(location.name)}</p>`}
<h1>Bestellung ${escapeHtml(o.number)}</h1>${state}${tracking}
${o.address?.ward ? `<p>Giao tới: ${escapeHtml(o.name)}, ${escapeHtml(to)}</p>` : ''}
<table>${rows}${o.discount_cents ? `<tr><td>Giảm giá</td><td style="text-align:right">−${escapeHtml(money(o.discount_cents, o.currency))}</td></tr>` : ''}${o.shipping?.name ? `<tr><td>Versand: ${escapeHtml(o.shipping.name)}</td><td style="text-align:right">${escapeHtml(money(o.shipping_cents, o.currency))}</td></tr>` : ''}
<tr><td><strong>Gesamt</strong></td><td style="text-align:right"><strong>${escapeHtml(money(o.total_cents, o.currency))}</strong></td></tr>
${o.gift_cents ? `<tr><td class="muted">davon mit Gutschein</td><td style="text-align:right" class="muted">${escapeHtml(money(o.gift_cents, o.currency))}</td></tr>` : ''}</table>
${inv?.finalised_at ? `<p><a class="btn secondary" href="/i/${escapeHtml(inv.public_token)}">Rechnung ${escapeHtml(inv.number)} ansehen</a></p>` : ''}
${shop ? `<p><a href="${escapeHtml(shop.all)}">Tiếp tục mua sắm</a></p>` : ''}
</div>${app.services.storeReviewForms?.(o) ?? ''}</div>`;
      const r = html(publicPage({ title: `Bestellung ${o.number}`, body, color: location.settings?.branding?.color || undefined }));
      r.headers['cache-control'] = 'no-store';
      return r;
    });

  },
};

/** The checkout page's script: the server's cart, live quote (shipping, tax, gift card), the order. */
const CHECKOUT_JS = `(function(){
var D=JSON.parse(document.getElementById('store-data').textContent);var KEY='ghl-cart-'+D.key;var $=function(i){return document.getElementById(i)};
var fmt=function(c){return new Intl.NumberFormat('de-DE',{style:'currency',currency:D.currency}).format((c||0)/100)};
var st=D.cart;
if(location.search)history.replaceState(null,'',location.pathname);
try{if(document.referrer&&document.referrer.indexOf('/store/')<0)sessionStorage.setItem(KEY+'-back',document.referrer)}catch(e){}
var back=null;try{back=sessionStorage.getItem(KEY+'-back')}catch(e){}$('back').onclick=function(e){e.preventDefault();if(D.shop)location.href=D.shop;else if(back)location.href=back;else history.back()};
function post(p,b){return fetch('/api/public/store/'+encodeURIComponent(D.key)+p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error||'Fehler');return j})})}
function el(t,a,txt){var e=document.createElement(t);if(a)for(var k in a)e.setAttribute(k,a[k]);if(txt!==undefined)e.textContent=txt;return e}
D.countries.forEach(function(c){$('country').appendChild(el('option',{value:c[0]},c[1]))});
function vn(){return !!D.vn&&$('country').value==='VN'}
if(D.vn){D.vn.forEach(function(p){$('vn_province').appendChild(el('option',{value:p[0]},p[1]))});
$('vn_province').onchange=function(){var w=$('vn_ward');w.textContent='';w.appendChild(el('option',{value:''},'Chọn phường/xã'));w.disabled=true;requote();var pv=$('vn_province').value;if(!pv)return;
fetch('/api/public/store/'+encodeURIComponent(D.key)+'/wards?province='+pv).then(function(r){return r.json()}).then(function(j){if($('vn_province').value!==pv)return;(j.wards||[]).forEach(function(n){w.appendChild(el('option',{value:n},n))});w.disabled=false}).catch(function(){$('err').textContent='Không tải được danh sách phường/xã. Vui lòng chọn lại tỉnh/thành phố.'})}}
$('go').textContent=D.button;if(D.note)$('ck-note').textContent=D.note;
if(D.terms_url){$('terms-row').hidden=false;$('terms-link').href=D.terms_url}if(D.withdrawal_url){$('wd').hidden=false;$('wd-link').href=D.withdrawal_url}if(D.privacy_url){$('pv').hidden=false;$('pv-link').href=D.privacy_url}
if(!D.gift)$('gift-box').hidden=true;
var quote=null,gift='',coupon='',lines=[];
function setItems(j){st.token=j.token||st.token;st.items=j.items||[];lines=j.lines||[];renderCart()}
function renderCart(){var box=$('lines');box.textContent='';$('empty').hidden=st.items.length>0;$('f').hidden=!st.items.length;
lines.forEach(function(l,i){var row=el('div',{'class':'ck-line'});if(l.image)row.appendChild(el('img',{src:l.image,alt:''}));else row.appendChild(el('img',{alt:'',src:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'}));
var nm=el('div',{'class':'nm'});nm.appendChild(el('strong',null,l.name));if(l.variant)nm.appendChild(el('small',null,l.variant));nm.appendChild(el('small',null,fmt(l.unit_cents)+' / Stück'));row.appendChild(nm);
var inp=el('input',{type:'number',min:'1',max:'99',value:String(l.qty),'aria-label':'Menge '+l.name});inp.onchange=function(){st.items[i].qty=Math.max(1,Math.min(99,parseInt(inp.value,10)||1));sync()};row.appendChild(inp);
row.appendChild(el('span',{style:'min-width:80px;text-align:right'},fmt(l.total_cents)));var rm=el('button',{type:'button','aria-label':l.name+' entfernen'},'✕');rm.onclick=function(){st.items.splice(i,1);sync()};row.appendChild(rm);box.appendChild(row)});
$('giftfor').hidden=!lines.some(function(l){return l.kind==='gift_card'});if(D.vn)$('vn_email_l').textContent=lines.some(function(l){return l.kind!=='physical'})?'Email *':'Email (không bắt buộc)'}
function sel(name){var c=document.querySelector('input[name='+name+']:checked');return c?c.value:''}
function renderSum(){var t=$('sum');t.textContent='';if(!quote){$('ship-box').hidden=true;$('pay-box').hidden=true;return}
var tr=function(a,b,cls){var r=el('tr',cls?{'class':cls}:null);r.appendChild(el('td',null,a));r.appendChild(el('td',null,b));t.appendChild(r)};
tr('Zwischensumme',fmt(quote.goods_cents));if(quote.discount_cents)tr('Giảm giá','−'+fmt(quote.discount_cents));if(quote.shipping)tr('Versand ('+quote.shipping.name+')',quote.shipping.price_cents?fmt(quote.shipping.price_cents):'kostenlos');
tr('Gesamt',fmt(quote.total_cents),'tot');(quote.tax_groups||[]).forEach(function(g){tr(D.vat+' '+String(g.rate).replace('.',',')+' %',fmt(g.tax_cents))});
if(quote.mode==='small_business')tr('Gemäß § 19 UStG ohne Umsatzsteuer','');if(quote.mode==='export')tr('Steuerfreie Ausfuhr','');if(quote.mode==='ig_supply')tr('Steuerfreie innergemeinschaftliche Lieferung','');
if(quote.gift_cents){tr('Gutschein','−'+fmt(quote.gift_cents));tr('Noch zu zahlen',fmt(quote.due_cents),'tot')}
$('gift-msg').textContent=gift?(quote.gift_error||('Gutschein: '+fmt(quote.gift_cents)+' werden angerechnet')):'';
$('coupon-msg').textContent=coupon?(quote.coupon_error||('Đã giảm '+fmt(quote.discount_cents))):'';if(D.vn)$('vn-addr').hidden=!quote.needs_shipping;$('addr').hidden=!quote.needs_shipping;$('ship-box').hidden=!quote.needs_shipping;var s=$('ship');var cur=sel('ship');s.textContent='';
(quote.shipping_options||[]).forEach(function(o){var lab=el('label',{'class':'ck-opt'});var r=el('input',{type:'radio',name:'ship',value:o.id});if(quote.shipping&&quote.shipping.id===o.id)r.checked=true;r.onchange=requote;lab.appendChild(r);var sp=el('span',null,o.name+(o.delivery?' · '+o.delivery:''));sp.appendChild(el('b',null,o.price_cents?fmt(o.price_cents):'kostenlos'));lab.appendChild(sp);s.appendChild(lab)});
var p=$('pay');var pc=sel('pay');p.textContent='';$('pay-box').hidden=quote.due_cents<=0;(quote.providers||[]).forEach(function(o,i){var lab=el('label',{'class':'ck-opt'});var r=el('input',{type:'radio',name:'pay',value:o.id});if(pc?pc===o.id:i===0)r.checked=true;lab.appendChild(r);var sp=el('span');sp.appendChild(el('strong',null,o.label));sp.appendChild(el('br'));sp.appendChild(el('small',{'class':'muted'},o.methods.join(' · ')));lab.appendChild(sp);p.appendChild(lab)});
if(!(quote.providers||[]).length&&quote.due_cents>0)p.appendChild(el('p',{'class':'error'},'Gerade ist keine Online-Zahlung eingerichtet.'));
$('err').textContent=(quote.problems||[])[0]||''}
function requote(){if(!st.items.length){quote=null;renderSum();return Promise.resolve()}
return post('/quote',{items:st.items,country:$('country').value,province:vn()?$('vn_province').value:'',coupon_code:coupon,shipping_id:sel('ship'),gift_code:gift,vat_id:$('vat_id').value,company:$('company').value}).then(function(j){quote=j;renderSum()}).catch(function(e){$('err').textContent=e.message})}
function sync(extra){var b={token:st.token,items:st.items};if(extra)for(var k in extra)b[k]=extra[k];return post('/cart',b).then(setItems).then(requote).catch(function(e){$('err').textContent=e.message})}
$('country').onchange=function(){if(D.vn){$('vn').hidden=!vn();$('intl').hidden=vn()}$('vat-row').hidden=!($('company').value&&D.eu.indexOf($('country').value)>=0);requote()};
$('company').oninput=function(){$('vat-row').hidden=!($('company').value&&D.eu.indexOf($('country').value)>=0)};$('vat_id').onchange=requote;
$('coupon-btn').onclick=function(){coupon=$('coupon').value.trim();requote()};
$('gift-btn').onclick=function(){gift=$('gift').value.trim();requote()};
var mail=function(ev){var v=ev.target.value.trim();if(st.token&&/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(v))post('/cart',{token:st.token,items:st.items,email:v}).catch(function(){})};$('email').onchange=mail;if(D.vn)$('vn_email').onchange=mail;
$('f').onsubmit=function(e){e.preventDefault();var btn=$('go');btn.disabled=true;$('err').textContent='';
var v=function(i){return $(i).value.trim()};
var who=vn()?{name:v('vn_name'),phone:v('vn_phone'),email:v('vn_email'),province:v('vn_province'),ward:v('vn_ward'),street:v('vn_street')}:{email:v('email'),first_name:v('first_name'),last_name:v('last_name'),company:v('company'),vat_id:v('vat_id'),street:v('street'),postal_code:v('postal_code'),city:v('city'),phone:v('phone')};
post('/checkout',Object.assign(who,{token:st.token,items:st.items,country:$('country').value,coupon_code:coupon,shipping_id:sel('ship'),gift_code:gift,provider:sel('pay'),accept_terms:$('terms').checked,note:v('note'),gift_recipient_name:v('gr_name'),gift_recipient_email:v('gr_email'),gift_message:v('gr_msg')}))
.then(function(j){location.href=j.redirect}).catch(function(x){$('err').textContent=x.message;btn.disabled=false})};
renderCart();sync();})();`;
