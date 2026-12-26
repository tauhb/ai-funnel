/**
 * AI Funnel: PGHL_SINGLE_BUSINESS=1 – this instance runs one business of its own (installed on the customer's server), not an
 * agency with sub-accounts. A second business cannot be created (modules/core.ts createLocation), nobody can sign up for one, and
 * the app hides the agency (`user.single_business` in /api/me, web/src/single-business.ts). Default off.
 */
export const singleBusiness = (): boolean => /^(1|true|on)$/i.test(String(process.env.PGHL_SINGLE_BUSINESS ?? '').trim());
