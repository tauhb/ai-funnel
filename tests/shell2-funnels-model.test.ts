import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { huesOf, kindCounts, rateText, shownFunnels, type FunnelRow } from '../web/src/shell2/funnels-model';

const row = (id: string, name: string, kind: 'funnel' | 'website', updated_at: string, extra: Partial<FunnelRow> = {}): FunnelRow => ({ id, name, kind, url: `http://x/p/${id}`, pages: 2, views: 0, updated_at, created_at: updated_at, ...extra });
const ROWS = [
  row('a', 'Webinar bán hàng', 'funnel', '2026-12-01'),
  row('b', 'Công ty Minh Phát', 'website', '2026-12-05', { domain: 'minhphat.vn' }),
  row('c', 'Ebook content', 'funnel', '2026-12-03'),
];
const STATS = new Map([
  ['a', { visitors: 600, conversions: 200, conv_rate: 1 / 3 }],
  ['c', { visitors: 900, conversions: 45, conv_rate: 0.05 }],
]);

describe('Phễu & website list helpers (shell v2)', () => {
  it('filters by kind and searches without diacritics, also the domain', () => {
    expect(shownFunnels(ROWS, { q: '', kind: 'website', sort: 'recent', stats: STATS }).map((r) => r.id)).toEqual(['b']);
    expect(shownFunnels(ROWS, { q: 'cong ty', kind: 'all', sort: 'recent', stats: STATS }).map((r) => r.id)).toEqual(['b']);
    expect(shownFunnels(ROWS, { q: 'minhphat', kind: 'all', sort: 'recent', stats: STATS }).map((r) => r.id)).toEqual(['b']);
  });
  it('orders by last change, name or visitors', () => {
    expect(shownFunnels(ROWS, { q: '', kind: 'all', sort: 'recent', stats: STATS }).map((r) => r.id)).toEqual(['b', 'c', 'a']);
    expect(shownFunnels(ROWS, { q: '', kind: 'all', sort: 'name', stats: STATS }).map((r) => r.id)).toEqual(['b', 'c', 'a']);
    expect(shownFunnels(ROWS, { q: '', kind: 'all', sort: 'visitors', stats: STATS }).map((r) => r.id)).toEqual(['c', 'a', 'b']);
  });
  it('counts kinds, writes the rate, gives neighbours different shades', () => {
    expect(kindCounts(ROWS)).toEqual({ all: 3, funnel: 2, website: 1 });
    expect(rateText(STATS.get('a'))).toBe('33%');
    expect(rateText(STATS.get('c'))).toBe('5%');
    expect(rateText({ visitors: 100, conversions: 4, conv_rate: 0.042 })).toBe('4,2%');
    expect(rateText(undefined)).toBe('—');
    const h = huesOf(ROWS);
    expect(new Set(h.values()).size).toBe(3);
    expect(huesOf(ROWS).get('b')).toBe(h.get('b'));
  });
});

describe('GET /api/funnels: the start page in small for the cards', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
  });
  afterAll(() => t.close());

  it('carries the first heading, line, button and picture of the start page', async () => {
    const f = (await t.api.post('/api/funnels', { name: 'Webinar', template: 'blank' })).data;
    await t.api.patch(`/api/funnel-pages/${f.pages[0].id}`, { blocks: [{ type: 'hero', heading: 'Bí quyết bán hàng', subheading: 'Miễn phí 90 phút', button_text: 'Giữ chỗ', image: '/media/a.jpg' }] });
    const row = (await t.api.get('/api/funnels')).data.find((x: any) => x.id === f.id);
    expect(row.cover).toEqual({ title: 'Bí quyết bán hàng', sub: 'Miễn phí 90 phút', button: 'Giữ chỗ', image: '/media/a.jpg' });
    await t.api.patch(`/api/funnel-pages/${f.pages[0].id}`, { blocks: [{ type: 'image', src: 'javascript:alert(1)' }] });
    expect((await t.api.get('/api/funnels')).data.find((x: any) => x.id === f.id).cover).toEqual({});
  });
});
