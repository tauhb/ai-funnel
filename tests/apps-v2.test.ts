import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { APP_GROUPS, APPS, APP_KEYS, DEFAULT_APPS, appAllows, appOfRoute } from '../server/services/apps-model';
import { PREF_DEFAULTS, cleanPrefs, LOCK_OF } from '../server/services/appearance-model';
import { NAV2, NAV2_FOOT, activeKey, appEntries, currentSub, navOf, visibleNav } from '../web/src/shell2/nav2';

/** Ứng dụng of shell v2: switches that put a feature into the menu or take it out. */
describe('Ứng dụng (shell v2)', () => {
  it('has five groups of apps whose routes all exist, none listed twice', () => {
    expect(APP_GROUPS).toHaveLength(5);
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

  it('keeps courses, quizzes and community together under Đào tạo', () => {
    const entries = (on: string[]) => appEntries(on, (r) => appAllows(r, on));
    const all = entries(['community', 'pm', 'quizzes', 'courses']);
    expect(all.map((e) => e.label)).toEqual(['Đào tạo', 'Dự án & công việc']);
    expect(all[0].subs!.map((s) => s.route)).toEqual(['courses', 'quizzes', 'community']);
    for (const r of ['courses', 'quizzes', 'community']) expect(activeKey([...NAV2, ...all], r)).toBe('learn');
    expect(entries(['quizzes', 'community'])[0]).toMatchObject({ label: 'Đào tạo', route: 'quizzes' });
    // one alone needs no group: it stands under its own name
    expect(entries(['community'])).toMatchObject([{ label: 'Cộng đồng', route: 'community' }]);
    expect(entries(['pm']).map((e) => e.route)).toEqual(['pm']);
  });

  it('with every app on, has three groups under the line and a place for each app', () => {
    for (const ind of [null, 'edu', 'shop']) {
      const { nav, below } = navOf(ind);
      const extra = appEntries(APP_KEYS, () => true, nav);
      expect(extra.map((e) => e.label), String(ind)).toEqual([...(ind === 'edu' ? [] : ['Đào tạo']), 'Làm việc nhóm', 'Vận hành']);
      const all = [...nav, ...below, ...extra, ...NAV2_FOOT];
      // the entry that lights up for a route is one that lists it: the app is found where the menu says it is
      for (const a of APPS) {
        const entry = all.find((e) => e.key === activeKey(all, a.routes[0]))!;
        expect([entry.route, ...(entry.subs ?? []).map((s) => s.route)], `${ind} ${a.key}`).toContain(a.routes[0]);
      }
    }
    const team = appEntries(APP_KEYS, () => true).find((e) => e.key === 'team')!;
    expect(team.subs!.map((s) => s.label)).toEqual(['Dự án & công việc', 'Chat nhóm', 'Tài liệu & bảng tính', 'Wiki nội bộ', 'Bảng ý tưởng']);
    // a page of an app without a menu line of its own lights up its app
    expect(activeKey([team], 'tasks')).toBe('team');
    expect(currentSub(team.subs!, 'tasks')).toBe('pm');
    expect(currentSub(NAV2_FOOT[0].subs!, 'plugin/7')).toBe('werkstatt');
    // tools are listed under Ứng dụng only while they are on
    const foot = (on: string[]) => visibleNav(NAV2_FOOT, (r) => appAllows(r, on))[0].subs!.map((s) => s.route);
    expect(foot([])).toEqual(['apps']);
    expect(foot(['umzug'])).toEqual(['apps', 'umzug']);
  });
});
