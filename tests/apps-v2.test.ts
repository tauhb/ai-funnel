import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { APP_GROUPS, APPS, APP_KEYS, DEFAULT_APPS, appAllows, appOfRoute } from '../server/services/apps-model';
import { PREF_DEFAULTS, cleanPrefs, LOCK_OF } from '../server/services/appearance-model';
import { NAV2, appEntries, visibleNav } from '../web/src/shell2/nav2';

/** Ứng dụng of shell v2: switches that put a feature into the menu or take it out. */
describe('Ứng dụng (shell v2)', () => {
  it('has three groups of apps whose routes all exist, none listed twice', () => {
    expect(APP_GROUPS).toHaveLength(3);
    const main = readFileSync('web/src/main.tsx', 'utf8');
    const routes = APPS.flatMap((a) => a.routes);
    for (const r of routes) expect(main, r).toContain(`case '${r}':`);
    expect(new Set(routes).size).toBe(routes.length);
    expect(new Set(APP_KEYS).size).toBe(APP_KEYS.length);
    // German-only features are not offered
    for (const r of ['sepa', 'dunning']) expect(appOfRoute(r)).toBeUndefined();
    expect(appOfRoute('accounting')?.key ?? appOfRoute('accounting')).toBe('accounting');
  });

  it('starts with shop, reviews and projects; keeps only known apps; locked with the menu', () => {
    expect(PREF_DEFAULTS.apps).toEqual(DEFAULT_APPS);
    expect(cleanPrefs({ apps: ['wiki', 'nope', 'wiki', 'shop'] }).apps).toEqual(['wiki', 'shop']);
    expect(() => cleanPrefs({ apps: 'wiki' })).toThrow();
    expect(LOCK_OF.apps).toBe('modules');
  });

  it('shows an app’s routes only while it is on – in its place among the nine, or as an entry of its own', () => {
    expect(appAllows('contacts', [])).toBe(true);
    expect(appAllows('shop', [])).toBe(false);
    expect(appAllows('tasks', ['pm'])).toBe(true);
    const may = (on: string[]) => (r: string) => appAllows(r, on);
    const sales = (on: string[]) => visibleNav(NAV2, may(on)).find((n) => n.key === 'sales')!.subs!.map((s) => s.route);
    expect(sales([])).not.toContain('shop');
    expect(sales(['shop'])).toContain('shop');
    // Shop has a place in Bán hàng: no entry of its own. Wiki has none: it gets one.
    expect(appEntries(['shop', 'wiki'], may(['shop', 'wiki'])).map((e) => e.route)).toEqual(['wiki']);
    expect(appEntries(['pm'], may(['pm']))[0]).toMatchObject({ label: 'Dự án & công việc', route: 'pm', also: ['tasks', 'time'] });
    // an app the person may not open is not in the menu
    expect(appEntries(['wiki'], () => false)).toEqual([]);
  });
});
