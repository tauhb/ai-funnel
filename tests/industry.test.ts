import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { APP_KEYS } from '../server/services/apps-model';
import { INDUSTRIES, INDUSTRY_KEYS } from '../server/services/industry-model';
import { INDUSTRY_PACKS, packLines, packOf } from '../server/services/industry-packs';
import { NAV2, activeKey, appEntries, navOf, visibleNav } from '../web/src/shell2/nav2';
import { withApps } from '../web/src/shell2/welcome-store';
import { startTestApp } from './helpers.js';

/** Chào mừng theo ngành of shell v2 (modules/industry.ts, services/industry-packs.ts). */
vi.setConfig({ hookTimeout: 60_000 });

describe('industry packs', () => {
  it('has one pack per industry, with known apps and three tasks', () => {
    expect(INDUSTRY_PACKS.map((p) => p.id)).toEqual(INDUSTRY_KEYS.map((k) => `nganh-${k}`));
    for (const i of INDUSTRIES) {
      expect(i.tasks).toHaveLength(3);
      for (const a of i.apps) expect(APP_KEYS).toContain(a);
      expect(packLines(packOf(i.key)).length).toBeLessThanOrEqual(4);
    }
  });
  it('switches on only what sends nothing to customers', () => {
    for (const p of INDUSTRY_PACKS)
      for (const w of p.snapshot.workflows) if (w.status === 'active') expect(w.steps.map((s: any) => s.type)).toEqual(['move_opportunity', 'create_task']);
  });
  it('brings no prices', () => expect(INDUSTRY_PACKS.every((p) => !p.snapshot.products.length)).toBe(true));
});

describe('menu by industry', () => {
  it('keeps nine entries and shows no route twice', () => {
    for (const k of [null, ...INDUSTRY_KEYS]) {
      const { nav, below } = navOf(k);
      expect(nav).toHaveLength(9);
      const routes = [...nav, ...below].flatMap((n) => [...new Set([n.route, ...(n.subs ?? []).map((s) => s.route), ...(n.also ?? [])])]);
      expect(routes.length, String(k)).toBe(new Set(routes).size);
    }
  });
  it('keeps the apps a person chose', () => {
    expect(withApps(['shop', 'reviews', 'pm'], ['courses'])).toEqual(['courses']);
    expect(withApps(['telephony', 'courses'], ['courses', 'community'])).toEqual(['telephony', 'courses', 'community']);
  });
  it('gives training and shops their own entry, Lịch hẹn under the line', () => {
    expect(navOf('spa').nav).toBe(NAV2);
    const edu = navOf('edu');
    expect(edu.nav[3].label).toBe('Khóa học');
    expect(edu.below.map((b) => b.route)).toEqual(['calendars']);
    expect(activeKey(edu.nav, 'webinars')).toBe('learn');
    expect(visibleNav(navOf('shop').nav, () => true).find((n) => n.key === 'sales')!.subs!.map((s) => s.route)).not.toContain('products');
    expect(appEntries(['courses', 'quizzes', 'community'], () => true, edu.nav)).toEqual([]);
  });
});

describe('API', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
  });
  afterAll(async () => t.close());

  it('asks in an empty business and sets it up once', async () => {
    expect((await t.api.get('/api/industry')).data).toMatchObject({ industry: null, ask: true });
    expect((await t.api.put('/api/settings/industry', { industry: 'bank' })).status).toBe(400);
    expect((await t.api.put('/api/settings/industry', { industry: 'spa' })).data).toEqual({ industry: 'spa', loaded: true });
    const pipes = (await t.api.get('/api/pipelines')).data;
    expect(pipes.map((p: any) => p.name)).toEqual(['Tư vấn dịch vụ']);
    expect((await t.api.get('/api/calendars')).data).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Lịch hẹn dịch vụ', duration: 60 })]));
    const flows = (await t.api.get('/api/workflows')).data;
    expect(flows.filter((w: any) => w.status === 'active')).toHaveLength(1);
    expect((await t.api.put('/api/settings/industry', { industry: 'spa' })).data).toEqual({ industry: 'spa', loaded: false });
    expect((await t.api.get('/api/industry')).data).toMatchObject({ industry: 'spa', ask: false });
  });

  it('turns an enquiry into a deal and a task', async () => {
    const form = (await t.api.get('/api/forms')).data[0];
    const answers = Object.fromEntries(form.fields.map((f: any) => [f.name, f.type === 'phone' ? '0901234567' : f.type === 'email' ? 'ngoc@example.vn' : f.options?.[0] ?? 'Ngọc']));
    const r = await t.api.post(`/api/public/forms/${form.id}/submit`, answers);
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    await vi.waitFor(async () => {
      const deals = (await t.api.get('/api/opportunities')).data;
      expect(deals).toHaveLength(1);
    });
    expect((await t.api.get('/api/tasks')).data.map((x: any) => x.title)).toContain('Gọi tư vấn Ngọc');
  });

  it('only changes the menu when left for later', async () => {
    expect((await t.api.put('/api/settings/industry', { later: true })).data.industry).toBe('spa');
  });
});
