import { viActive } from './vi.js';

/**
 * AI Funnel (V4): the regional defaults of an instance – currency, time zone, phone country code and the format of dates
 * and numbers. Upstream is German (EUR, Europe/Berlin, +49, de-DE); a Vietnamese instance (server/i18n/vi.ts) uses VND,
 * Asia/Ho_Chi_Minh, +84 and vi-VN. Each can be set on its own: PGHL_CURRENCY, PGHL_TIMEZONE, PGHL_PHONE_CC.
 */
export const defaultCurrency = (): string => {
  const c = String(process.env.PGHL_CURRENCY ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : viActive() ? 'VND' : 'EUR';
};
export const defaultTimezone = (): string => String(process.env.PGHL_TIMEZONE ?? '').trim() || (viActive() ? 'Asia/Ho_Chi_Minh' : 'Europe/Berlin');
export const defaultPhoneCc = (): string => {
  const cc = String(process.env.PGHL_PHONE_CC ?? '').trim();
  return /^\+\d{1,4}$/.test(cc) ? cc : viActive() ? '+84' : '+49';
};
/** Standard VAT rate when a sub-account has not set one: 10 % in Vietnam, 19 % upstream (PGHL_TAX_RATE). */
export const defaultTaxRate = (): number => {
  const r = Number(process.env.PGHL_TAX_RATE);
  return Number.isFinite(r) && r >= 0 && r <= 100 && String(process.env.PGHL_TAX_RATE ?? '').trim() !== '' ? r : viActive() ? 10 : 19;
};
/** The Intl locale of the server's own texts (e-mails, pages): de-DE upstream, vi-VN for a Vietnamese instance. */
/** The language people are written and spoken to in: Vietnamese, German only for an upstream instance (its tests). */
export const mainLang = (): string => (viActive() ? 'vi' : 'de');
/** Its name in the (German) prompts. */
export const mainLangName = (): string => (viActive() ? 'Vietnamesisch' : 'Deutsch');
export const intlLocale = (): string => (viActive() ? 'vi-VN' : 'de-DE');

/** Currencies without minor units at Stripe (amount = whole units, not cents). The app keeps every amount in cents. */
export const ZERO_DECIMAL = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);
/**
 * Upper limits of amounts were written for euros ("1.000.000 €"); in đồng the same cents are 25.000× less money, so a
 * Vietnamese instance (default currency without minor units) multiplies them by 1000.
 */
export const moneyScale = (): number => (isZeroDecimal(defaultCurrency()) ? 1000 : 1);
/** The smallest amount of a currency in stored cents: a whole đồng is 100. Sums on documents are rounded to it. */
export const moneyUnit = (currency: unknown = defaultCurrency()): number => (isZeroDecimal(currency) ? 100 : 1);
/** Rounds stored cents half up to what the currency can pay. */
export const roundMoney = (cents: number, currency?: string): number => Math.round(cents / moneyUnit(currency)) * moneyUnit(currency);
export const isZeroDecimal = (currency: unknown) => typeof currency === 'string' && ZERO_DECIMAL.has(currency.toUpperCase());

// --- dates and numbers -------------------------------------------------------------------------------------------
/**
 * Upstream formats with a fixed 'de-DE' in about 170 places. Instead of changing them all, the Intl entry points map a German
 * locale to vi-VN while the instance speaks Vietnamese. Installed once at start (server/index.ts → bootstrap); a no-op otherwise.
 */
const isGerman = (l: unknown) => typeof l === 'string' && /^de(-DE)?$/i.test(l);
export const mapLocales = (locales: unknown, to = intlLocale()): any => {
  if (to === 'de-DE') return locales;
  if (locales === undefined) return to;
  if (isGerman(locales)) return to;
  if (Array.isArray(locales)) return locales.map((l) => (isGerman(l) ? to : l));
  return locales;
};

let installed = false;
export function installIntlShim(target = intlLocale) {
  if (installed) return;
  installed = true;
  const wrap = <T extends abstract new (...a: any[]) => any>(C: T): T => {
    const W = function (this: unknown, locales?: unknown, opts?: unknown) {
      return new (C as any)(mapLocales(locales, target()), opts);
    } as unknown as T;
    Object.setPrototypeOf(W, C);
    (W as any).prototype = C.prototype;
    return W;
  };
  const I = Intl as any;
  for (const k of ['NumberFormat', 'DateTimeFormat', 'PluralRules', 'RelativeTimeFormat', 'ListFormat']) if (I[k]) I[k] = wrap(I[k]);
  const d = Date.prototype;
  const { toLocaleString: ds, toLocaleDateString: dds, toLocaleTimeString: dts } = d;
  d.toLocaleString = function (l?: any, o?: any) { return ds.call(this, mapLocales(l, target()), o); };
  d.toLocaleDateString = function (l?: any, o?: any) { return dds.call(this, mapLocales(l, target()), o); };
  d.toLocaleTimeString = function (l?: any, o?: any) { return dts.call(this, mapLocales(l, target()), o); };
  const ns = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (l?: any, o?: any) { return ns.call(this, mapLocales(l, target()), o); };
}
