import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { uiShell } from '../server/modules/ui-shell';
import { AGENCY_NAV2, NAV2, NAV2_FOOT, activeKey, agencyCurrent, baseRoute, visibleNav } from '../web/src/shell2/nav2';

/** AI Funnel shell v2 (research/revamp phase 1): the flag and the nine-entry business menu. */
describe('shell v2', () => {
  const before = process.env.PGHL_SHELL;
  afterEach(() => {
    if (before === undefined) delete process.env.PGHL_SHELL;
    else process.env.PGHL_SHELL = before;
  });

  it('is the default; PGHL_SHELL=v1 brings the classic frame back', () => {
    delete process.env.PGHL_SHELL;
    expect(uiShell()).toBe('v2');
    process.env.PGHL_SHELL = ' V1 ';
    expect(uiShell()).toBe('v1');
    process.env.PGHL_SHELL = 'yes';
    expect(uiShell()).toBe('v2');
  });

  it('has nine business entries plus Ứng dụng and Cài đặt', () => {
    expect(NAV2.map((n) => n.label)).toEqual(['Hôm nay', 'Tin nhắn', 'Khách hàng', 'Lịch hẹn', 'Bán hàng', 'Phễu & Website', 'Marketing', 'Tự động & AI', 'Báo cáo']);
    expect(NAV2_FOOT.map((n) => n.route)).toEqual(['apps', 'settings']);
  });

  it('points every entry at a route the app has', async () => {
    const { readFileSync } = await import('node:fs');
    const main = readFileSync('web/src/main.tsx', 'utf8');
    const routes = [...NAV2, ...NAV2_FOOT].flatMap((n) => [n.route, ...(n.subs ?? []).map((s) => s.route), ...(n.also ?? [])]);
    for (const r of new Set(routes)) expect(main, r).toContain(`case '${baseRoute(r)}':`);
    for (const n of AGENCY_NAV2) expect(main).toContain(`case '${n.route.split('/')[0]}':`);
  });

  it('never shows a route twice, so one entry lights up per page', () => {
    const routes = [...NAV2, ...NAV2_FOOT].flatMap((n) => [...new Set([n.route, ...(n.subs ?? []).map((s) => s.route), ...(n.also ?? [])])]);
    expect(routes.length).toBe(new Set(routes).size);
  });

  it('hides what the person may not open and starts an entry at its first visible sub-entry', () => {
    const may = (r: string) => !['attribution', 'opportunities', 'invoices', 'shop', 'products', 'gift-cards', 'contracts', 'payment-plans', 'sales'].includes(r);
    const nav = visibleNav(NAV2, may);
    expect(nav.find((n) => n.key === 'sales')).toBeUndefined();
    const marketing = nav.find((n) => n.key === 'marketing')!;
    expect(marketing.route).toBe('campaigns');
    expect(marketing.subs!.map((s) => s.route)).not.toContain('attribution');
  });

  it('finds the current entry from a route, a sub-entry or a detail page', () => {
    expect(activeKey(NAV2, 'dashboard')).toBe('home');
    expect(activeKey(NAV2, 'social')).toBe('marketing');
    expect(activeKey(NAV2, 'companies')).toBe('contacts');
    expect(activeKey(NAV2, 'wiki')).toBeUndefined();
    expect(agencyCurrent(['agency'])).toBe('agency/projects');
    expect(agencyCurrent(['agency', 'saas'])).toBe('agency/saas');
    expect(agencyCurrent(['agency', 'audit'])).toBe('agency/system');
    expect(agencyCurrent(['agency', 'nope'])).toBeUndefined();
  });

  it('keeps every agency tab reachable from the left menu (cloud: operators only)', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('web/src/pages/Agency.tsx', 'utf8');
    const list = src.slice(src.indexOf('<AgencyTabs', src.indexOf('export function Agency(')));
    const tabs = [...list.slice(0, list.indexOf('value={tab}')).matchAll(/\['([a-z-]+)', '/g)].map((m) => m[1]).filter((t) => t !== 'cloud');
    const menu = AGENCY_NAV2.flatMap((n) => [n.route, ...(n.subs ?? []).map((x) => x.route)]);
    expect(tabs.length).toBeGreaterThan(15);
    for (const t of tabs) expect(menu, t).toContain(`agency/${t}`);
  });

  it('mounts the guided tours, else "Bắt đầu" in the Học viện does nothing', () => {
    const main = readFileSync(join(__dirname, '../web/src/main.tsx'), 'utf8');
    const shell = main.slice(main.indexOf('<Shell2'), main.indexOf('</Shell2>'));
    expect(shell).toContain('<TourLayer />');
  });
});
