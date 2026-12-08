import type { ReactNode } from 'react';
import { calcLaw } from '../../server/services/calc-law';

/**
 * AI Funnel: features that follow German law are hidden unless the instance switches them on (PGHL_GERMAN_LAW=1, `user.german_law`
 * in /api/me – server/services/german-law.ts). They stay in the code; the tests run with them.
 */
let on = !!(globalThis as { process?: { env?: Record<string, unknown> } }).process?.env?.VITEST;
export const setGermanLaw = (v: boolean) => {
  on = calcLaw.german = v;
};
export const germanLaw = () => on;

/** Whole areas: the direct debit page. The bookkeeping has a Vietnamese side of its own (pages/AccountingVn.tsx). */
const ROUTES = new Set(['sepa']);
export const routeHidden = (route?: string) => !on && !!route && ROUTES.has(route.split(/[/?]/)[0]);

/** Children only while the German features are on; `else` is shown otherwise. */
export const DeLaw = ({ children, else: other = null }: { children: ReactNode; else?: ReactNode }) => <>{on ? children : other}</>;
