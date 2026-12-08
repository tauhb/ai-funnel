import { getLocale } from './index';

/**
 * AI Funnel (V4): regional defaults of the app – VND, Asia/Ho_Chi_Minh and vi-VN formats in Vietnamese, upstream's EUR,
 * Europe/Berlin and de-DE otherwise. The server has the same rules (server/i18n/locale.ts).
 */
export const defaultCurrency = (): string => (getLocale() === 'de' ? 'EUR' : 'VND');
/** Smallest amount of a currency in stored cents: a whole đồng is 100 (server/i18n/locale.ts moneyUnit). */
export const moneyUnit = (currency: string = defaultCurrency()): number => (new Intl.NumberFormat('en', { style: 'currency', currency: currency.toUpperCase() }).resolvedOptions().maximumFractionDigits === 0 ? 100 : 1);
export const roundMoney = (cents: number, currency?: string): number => Math.round(cents / moneyUnit(currency)) * moneyUnit(currency);
/** Standard VAT rate shown before a sub-account sets one: 10 % in Vietnam, 19 % upstream. */
export const defaultTaxRate = (): number => (getLocale() === 'vi' ? 10 : 19);
export const defaultTimezone = (): string => (getLocale() !== 'de' ? 'Asia/Ho_Chi_Minh' : 'Europe/Berlin');

/**
 * Upstream formats with a fixed 'de-DE' in many places. The Intl entry points read a German
 * locale as vi-VN (en-GB in English) – no page has to change. Installed once at start (main.tsx).
 */
const isGerman = (l: unknown) => typeof l === 'string' && /^de(-DE)?$/i.test(l);
const mapLocales = (locales: unknown): any => {
  const l0 = getLocale();
  if (l0 === 'de') return locales;
  const to = l0 === 'vi' ? 'vi-VN' : 'en-GB';
  if (isGerman(locales)) return to;
  if (Array.isArray(locales)) return locales.map((l) => (isGerman(l) ? to : l));
  return locales;
};
let installed = false;
export function installIntlShim() {
  if (installed || typeof Intl === 'undefined') return;
  installed = true;
  const I = Intl as any;
  for (const k of ['NumberFormat', 'DateTimeFormat', 'PluralRules', 'RelativeTimeFormat', 'ListFormat']) {
    const C = I[k];
    if (!C) continue;
    const W = function (locales?: unknown, opts?: unknown) {
      return new C(mapLocales(locales), opts);
    };
    Object.setPrototypeOf(W, C);
    W.prototype = C.prototype;
    I[k] = W;
  }
  const d = Date.prototype;
  const { toLocaleString: ds, toLocaleDateString: dds, toLocaleTimeString: dts } = d;
  d.toLocaleString = function (l?: any, o?: any) { return ds.call(this, mapLocales(l), o); };
  d.toLocaleDateString = function (l?: any, o?: any) { return dds.call(this, mapLocales(l), o); };
  d.toLocaleTimeString = function (l?: any, o?: any) { return dts.call(this, mapLocales(l), o); };
  const ns = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (l?: any, o?: any) { return ns.call(this, mapLocales(l), o); };
}
