import { afterEach, describe, expect, it } from 'vitest';
import { germanLaw, payMethodLabel, sepaOffered } from '../server/services/german-law.js';
import { stripeProvider } from '../server/services/pay-stripe.js';
import { routeHidden, setGermanLaw } from '../web/src/german-law';

/** AI Funnel: SEPA direct debit is a German-law feature – a Vietnamese instance does not offer it (docs/shell2-screens.md). */
const lang = process.env.PGHL_SERVER_LANG;
afterEach(() => {
  process.env.PGHL_SERVER_LANG = lang;
  setGermanLaw(true);
});

describe('SEPA outside German law', () => {
  it('German mode (upstream, the tests) keeps SEPA among the Stripe methods', () => {
    process.env.PGHL_SERVER_LANG = 'de';
    expect(germanLaw()).toBe(true);
    expect(sepaOffered()).toBe(true);
    expect(stripeProvider.methods({} as never, 'loc')).toContain('SEPA-Lastschrift');
    expect(payMethodLabel('SEPA-Überweisung')).toBe('SEPA-Überweisung');
  });

  it('a Vietnamese instance lists no SEPA method and names Mollie’s bank transfer plainly', () => {
    process.env.PGHL_SERVER_LANG = 'vi';
    delete process.env.PGHL_GERMAN_LAW;
    expect(sepaOffered()).toBe(false);
    const methods = stripeProvider.methods({} as never, 'loc');
    expect(methods.some((m) => /sepa|lastschrift/i.test(m))).toBe(false);
    expect(methods).toContain('Karte');
    expect(payMethodLabel('SEPA-Überweisung')).toBe('Überweisung');
  });

  it('the app hides the SEPA area when German law is off', () => {
    setGermanLaw(false);
    expect(routeHidden('sepa')).toBe(true);
    expect(routeHidden('sepa/runs')).toBe(true);
    expect(routeHidden('invoices')).toBe(false);
  });
});
