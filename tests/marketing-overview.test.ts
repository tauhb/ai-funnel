import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { sourceLabel } from '../server/services/source-label';
import { startTestApp } from './helpers.js';

/** Marketing of shell v2 (GET /api/marketing/overview): new customers by source, bookings, ad spend, what is running. */

vi.setConfig({ hookTimeout: 60_000 });

let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
});
afterAll(async () => t.close());

describe('source names', () => {
  it('reads upstream markers in Vietnamese on a Vietnamese instance, unchanged elsewhere', () => {
    const before = process.env.PGHL_SERVER_LANG;
    try {
      process.env.PGHL_SERVER_LANG = 'vi';
      expect(sourceLabel('Formular: Kontaktformular')).toBe('Form liên hệ');
      expect(sourceLabel('manuell')).toBe('Nhập tay');
      expect(sourceLabel('Live-Chat')).toBe('Chat trên web');
      expect(sourceLabel('Zalo OA')).toBe('Zalo OA');
      expect(sourceLabel('')).toBe('');
      process.env.PGHL_SERVER_LANG = 'de';
      expect(sourceLabel('manuell')).toBe('manuell');
    } finally {
      if (before === undefined) delete process.env.PGHL_SERVER_LANG;
      else process.env.PGHL_SERVER_LANG = before;
    }
  });
});

describe('GET /api/marketing/overview', () => {
  it('counts new customers by source, bookings and ad spend; lists scheduled campaigns', async () => {
    const loc = t.api.location;
    const db = t.app.db;
    const now = Date.now();
    const iso = (ms: number) => new Date(ms).toISOString();
    const a = (await t.api.post('/api/contacts', { first_name: 'Lan', source: 'Zalo OA', phone: '+84908000001' })).data;
    await t.api.post('/api/contacts', { first_name: 'Minh', source: 'Zalo OA', phone: '+84908000002' });
    await t.api.post('/api/contacts', { first_name: 'Hà', source: 'Facebook Ads', phone: '+84908000003' });
    const cal = (await t.api.post('/api/calendars', { name: 'Tư vấn' })).data;
    db.run(
      `INSERT INTO appointments (id, location_id, calendar_id, contact_id, title, start_at, end_at, status, manage_token, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      randomUUID(), loc, cal.id, a.id, 'Soi da', iso(now + 864e5), iso(now + 864e5 + 18e5), 'confirmed', randomUUID(), iso(now),
    );
    const cur = (await t.api.get('/api/marketing/overview')).data.ads.currency;
    db.run(`INSERT INTO ads_daily (location_id, platform, campaign_id, campaign_name, date, spend_cents, clicks, leads, currency, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      loc, 'facebook', 'c1', 'Ưu đãi 12.12', iso(now - 864e5).slice(0, 10), 3_200_000_00, 380, 8, cur, iso(now));
    db.run(`INSERT INTO campaigns (id, location_id, name, status, scheduled_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`, randomUUID(), loc, 'ZNS 12.12', 'scheduled', iso(now + 3 * 36e5), iso(now), iso(now));

    const d = (await t.api.get('/api/marketing/overview')).data;
    expect(d.contacts).toEqual({ last7: 3, prev7: 0 });
    expect(d.bookings.last7).toBe(1);
    expect(d.ads).toMatchObject({ connected: true, spend7: 3_200_000_00, leads7: 8 });
    expect(d.sources[0]).toEqual({ source: 'Zalo OA', contacts: 2, booked: 1, bought: 0 });
    expect(d.sources.map((s: any) => s.source)).toContain('Facebook Ads');
    expect(d.running.map((r: any) => r.title)).toEqual(['ZNS 12.12', 'Ưu đãi 12.12']);
    expect(d.running[0].detail).toMatch(/^Gửi lúc \d{2}:\d{2} \d{2}\/\d{2}$/);
  });
});
