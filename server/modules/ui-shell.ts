import { calcLaw } from '../services/calc-law.js';
import { singleBusiness } from '../core/single-business.js';
import { germanLaw } from '../services/german-law.js';
import type { Module } from '../core/app.js';

/**
 * AI Funnel shell v2 (research/revamp, phase 1): which app frame the instance shows.
 *
 *   unset / v2      the new frame – one top bar, the 9-entry business menu, a separate agency frame (web/src/shell2); the default
 *   PGHL_SHELL=v3   the classic frame with every feature, in the Ngọc look and the Einfach-Modus (web/src/ngoc)
 *   PGHL_SHELL=v1   the classic frame
 *
 * GET /api/me carries `user.ui_shell` (app.services.meFields) so the app picks the frame without another request.
 * A person can still switch for their own browser (localStorage `pghl.shell`, web/src/shell2/flag.ts).
 */
export const uiShell = (): 'v1' | 'v2' | 'v3' => {
  const v = String(process.env.PGHL_SHELL ?? '').trim().toLowerCase();
  return v === 'v1' || v === 'v3' ? v : 'v2';
};

export const uiShellModule: Module = {
  name: 'ui-shell',
  register(app) {
    calcLaw.german = germanLaw();
    app.services.meFields = [...(app.services.meFields ?? []), () => ({ ui_shell: uiShell(), german_law: germanLaw(), single_business: singleBusiness() })];
  },
};
