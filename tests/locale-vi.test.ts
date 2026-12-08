import { afterEach, describe, expect, it } from 'vitest';
import { defaultCurrency, defaultPhoneCc, defaultTimezone, isZeroDecimal, mapLocales } from '../server/i18n/locale.js';
import { normalizePhone } from '../server/core/util.js';
import { fromStripeAmounts, toStripeAmounts } from '../server/services/stripe.js';

/** AI Funnel (V4): regional defaults (server/i18n/locale.ts). The other tests run German (PGHL_SERVER_LANG=de). */
describe('regional defaults', () => {
  const before = process.env.PGHL_SERVER_LANG;
  afterEach(() => {
    process.env.PGHL_SERVER_LANG = before;
  });

  it('are German upstream and Vietnamese for a Vietnamese instance', () => {
    process.env.PGHL_SERVER_LANG = 'de';
    expect([defaultCurrency(), defaultTimezone(), defaultPhoneCc()]).toEqual(['EUR', process.env.PGHL_TIMEZONE || 'Europe/Berlin', '+49']);
    expect(mapLocales('de-DE', 'de-DE')).toBe('de-DE');
    process.env.PGHL_SERVER_LANG = 'vi';
    expect(defaultCurrency()).toBe('VND');
    expect(defaultPhoneCc()).toBe('+84');
    if (!process.env.PGHL_TIMEZONE) expect(defaultTimezone()).toBe('Asia/Ho_Chi_Minh');
    expect(mapLocales('de-DE', 'vi-VN')).toBe('vi-VN');
    expect(mapLocales(['de', 'en'], 'vi-VN')).toEqual(['vi-VN', 'en']);
    expect(mapLocales('en-GB', 'vi-VN')).toBe('en-GB');
  });

  it('writes Vietnamese phone numbers in the international form', () => {
    expect(normalizePhone('0912 345 678', '+84')).toBe('+84912345678');
    expect(normalizePhone('+84 0912 345 678', '+84')).toBe('+84912345678');
    expect(normalizePhone('0170 1234567', '+49')).toBe('+491701234567');
  });

  it('sends VND to Stripe in whole đồng and reads it back in cents; EUR stays in cents', () => {
    expect(isZeroDecimal('vnd')).toBe(true);
    expect(toStripeAmounts({ line_items: [{ price_data: { currency: 'vnd', unit_amount: 150_000_00 }, quantity: 1 }] })).toEqual({ line_items: [{ price_data: { currency: 'vnd', unit_amount: 150_000 }, quantity: 1 }] });
    expect(toStripeAmounts({ currency: 'eur', amount: 1999 })).toEqual({ currency: 'eur', amount: 1999 });
    expect(fromStripeAmounts({ data: { object: { currency: 'vnd', amount_total: 150_000, metadata: { x: '1' } } } })).toEqual({ data: { object: { currency: 'vnd', amount_total: 150_000_00, metadata: { x: '1' } } } });
  });
});
