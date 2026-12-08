import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { splitNav } from '../server/services/areas-model';
import { NGOC_DEFAULTS, cleanPrefs } from '../server/services/appearance-model';
import { uiShell } from '../server/modules/ui-shell';
import { dashboardLayout } from '../web/src/areas/easy-core';
import { AGENCY_NAV2 } from '../web/src/shell2/nav2';
import { agencyPages, searchAgency } from '../web/src/ngoc/agency-model';
import { localizeString } from '../server/services/demo-seed-vi';
import { NAME, dailyOf, rename } from '../web/src/ngoc/nav';

/** Shell v3 "Ngọc": the classic frame with every feature, calmer. */
describe('shell v3', () => {
  const was = process.env.PGHL_SHELL;
  afterEach(() => void (was === undefined ? delete process.env.PGHL_SHELL : (process.env.PGHL_SHELL = was)));

  it('is chosen by the instance and starts from valid preferences', () => {
    process.env.PGHL_SHELL = 'v3';
    expect(uiShell()).toBe('v3');
    expect(cleanPrefs(NGOC_DEFAULTS)).toEqual(NGOC_DEFAULTS);
  });

  it('the agency menu holds every tab of the classic page and finds them without accents', () => {
    const src = readFileSync('web/src/pages/Agency.tsx', 'utf8');
    const tabs = [...src.slice(src.indexOf('export function Agency(')).matchAll(/\['([a-z-]+)', '[^']+'\],/g)].map((m) => m[1]);
    expect(tabs.length).toBeGreaterThan(18);
    const routes = agencyPages().map((p) => p.route);
    expect(new Set(routes).size).toBe(routes.length);
    expect(tabs.filter((t) => !routes.includes(`agency/${t}`))).toEqual([]);
    expect(AGENCY_NAV2).toHaveLength(7);
    expect(searchAgency('ten mien').map((p) => p.route)).toContain('agency/domains');
  });

  it('demo data: names stay names, phones are Vietnamese', () => {
    expect(localizeString('Mai')).toBe('Mai');
    expect(localizeString('+49 30 1234 910')).toBe('+84 28 3812 0910');
  });

  it('menus: at most ten daily areas per industry, all of them real, the rest stays under "Mehr"', () => {
    const main = readFileSync('web/src/main.tsx', 'utf8');
    const order = [...main.matchAll(/^ {2}\['([a-z-]+)', '[a-zA-Z]+', '/gm)].map((m) => m[1]);
    for (const ind of [null, 'spa', 'edu', 'realty', 'shop', 'b2b', 'agency']) {
      const base = dailyOf(ind);
      expect(base.length, String(ind)).toBeLessThanOrEqual(10);
      for (const r of base) expect(order, `${ind}: ${r}`).toContain(r);
      const { core, more } = splitNav({ order, goals: ['leads'], pinned: ['wiki'], unpinned: ['reports'], promoted: [], base });
      expect(core).toEqual([...base.filter((r) => r !== 'reports'), 'wiki']);
      expect([...core, ...more].sort()).toEqual([...order].sort());
    }
    for (const r of Object.keys(NAME)) expect(order).toContain(r);
    expect(rename([['group', 'X'], ['contacts', 'contacts', 'Liên hệ', 'contacts']])).toEqual([['group', 'X'], ['contacts', 'contacts', 'Khách hàng', 'contacts']]);
  });

  it('keeps every tile and card of the dashboard, four in view', () => {
    const full = dashboardLayout(false, () => true);
    const l = dashboardLayout(true, () => true, true);
    expect(l.stats).toHaveLength(4);
    expect([...l.stats, ...l.moreStats].sort()).toEqual([...full.stats].sort());
  });
});
