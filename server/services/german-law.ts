import { viActive } from '../i18n/vi.js';

/**
 * AI Funnel: the features that follow German law (SEPA direct debit, DATEV, EÜR and USt-Voranmeldung, XRechnung/ZUGFeRD, the
 * German income tax model, holidays per Bundesland, § 288 BGB …) are hidden by default, not removed. PGHL_GERMAN_LAW=1 brings
 * them back; `user.german_law` in /api/me tells the app (web/src/german-law.tsx). German mode (the tests) always has them.
 */
export const germanLaw = (): boolean => !viActive() || /^(1|true|on)$/i.test(String(process.env.PGHL_GERMAN_LAW ?? '').trim());

/** A bank account as people enter it: an IBAN (checked by `iban`), outside German law also a plain account number. */
export const accountOk = (v: string, iban: (v: string) => boolean): boolean => iban(v) || (!germanLaw() && /^[A-Z0-9]{6,20}$/i.test(v));

/**
 * SEPA direct debit is offered only under German law: a Vietnamese instance neither lists it among the payment methods
 * (Stripe, Mollie) nor lets anyone start new mandates or debit runs. Existing data and the code stay (tests run in German).
 */
export const sepaOffered = (): boolean => germanLaw();
/** A payment method's label as customers see it; Mollie's "SEPA-Überweisung" is a plain bank transfer outside German law. */
export const payMethodLabel = (label: string): string => (sepaOffered() ? label : label.replace(/^SEPA-Überweisung$/, 'Überweisung'));

