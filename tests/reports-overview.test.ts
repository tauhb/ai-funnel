import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { weekIndex } from '../server/modules/reports-overview';
import { dayLabel, shortNum, standing, ticks } from '../web/src/shell2/reports-model';
import { startTestApp } from './helpers.js';

/** Báo cáo of shell v2 (GET /api/reports/overview): ten weeks, sources, outcomes, staff. */
vi.setConfig({ hookTimeout: 60_000 });

describe('helpers', () => {
  it('sorts moments into rolling weeks', () => {
    const now = Date.parse('2026-12-02T10:00:00Z');
    expect(weekIndex(now, now)).toBe(9);
    expect(weekIndex(now - 7 * 864e5, now)).toBe(8);
    expect(weekIndex(now - 70 * 864e5, now)).toBe(-1);
    expect(weekIndex(now + 1, now)).toBe(-1);
  });
  it('says where the last week stands', () => {
    expect(standing([1, 2, 3])).toBe('cao nhất 3 tuần');
    expect(standing([3, 2, 1])).toBe('thấp nhất 3 tuần');
    expect(standing([5, 2, 3])).toBe('nhiều hơn tuần trước');
    expect(standing([5, 2, 5])).toBe('nhiều hơn tuần trước');
    expect(standing([1, 3, 2])).toBe('ít hơn tuần trước');
    expect(standing([0, 0, 4])).toBe('');
    expect(standing([4, 4, 0])).toBe('');
  });
  it('draws a round axis', () => {
    expect(ticks(0)).toEqual([0, 1]);
    expect(ticks(2)).toEqual([0, 1, 2]);
    expect(ticks(42)).toEqual([0, 20, 40, 60]);
    for (const m of [1, 3, 7, 11, 25, 99, 1234, 8e7]) {
      const t = ticks(m);
      expect(t[t.length - 1]).toBeGreaterThanOrEqual(m);
      expect(t.length).toBeLessThanOrEqual(4);
      expect(t.every(Number.isInteger)).toBe(true);
    }
    expect([shortNum(850), shortNum(25e6), shortNum(1.25e9)]).toEqual(['850', '25 Tr', '1,3 Tỷ']);
    expect(dayLabel('2026-12-02T12:00:00')).toBe('02/12');
  });
});

describe('GET /api/reports/overview', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
  });
  afterAll(async () => t.close());

  it('counts the weeks, the payers, the outcomes and the staff', async () => {
    const db = t.app.db;
    const loc = t.api.location;
    const iso = (days: number) => new Date(Date.now() + days * 864e5).toISOString();
    const c = (await t.api.post('/api/contacts', { first_name: 'Lan', phone: '+84908000333' })).data;
    const old = (await t.api.post('/api/contacts', { first_name: 'Minh', phone: '+84908000334' })).data;
    db.run('UPDATE contacts SET created_at = ? WHERE id = ?', iso(-10), old.id);
    const admin = db.get<{ id: string }>('SELECT id FROM users LIMIT 1')!.id;
    const cal = (await t.api.post('/api/calendars', { name: 'Khám' })).data;
    for (const [id, status, day] of [['a1', 'showed', -2], ['a2', 'noshow', -3], ['a3', 'cancelled', -3], ['a4', 'confirmed', 3]] as const)
      db.insert('appointments', { id, location_id: loc, calendar_id: cal.id, contact_id: c.id, title: 'Khám', start_at: iso(day), end_at: iso(day), status, assignee_id: admin, manage_token: id, created_at: iso(-5) });
    db.insert('invoices', { id: 'i1', location_id: loc, contact_id: c.id, kind: 'invoice', number: 'HD-1', status: 'paid', currency: 'VND', total_cents: 500_000_00, paid_at: iso(-1), public_token: 'i1', issued_at: iso(-1), created_at: iso(-1), updated_at: iso(-1) });
    db.insert('conversations', { id: 'v1', location_id: loc, contact_id: c.id, last_message: '', last_message_at: iso(-1), created_at: iso(-1) });
    for (const [id, status] of [['m1', 'sent'], ['m2', 'sent'], ['m3', 'draft']] as const)
      db.insert('messages', { id, location_id: loc, conversation_id: 'v1', contact_id: c.id, channel: 'sms', direction: 'out', body: 'Chào', status, user_id: admin, created_at: iso(-1) });

    const d = (await t.api.get('/api/reports/overview')).data;
    expect(d.weeks).toHaveLength(10);
    expect(d.contacts.weeks.slice(8)).toEqual([1, 1]);
    expect(d.revenue).toMatchObject({ currency: 'VND', list: [{ label: 'Lan', n: 500_000_00 }] });
    expect(d.revenue.weeks[9]).toBe(500_000_00);
    expect(d.appointments.weeks[9]).toBe(2);
    expect(Object.fromEntries(d.appointments.list.map((r: any) => [r.key, r.n]))).toEqual({ showed: 1, noshow: 1, cancelled: 1 });
    expect(d.staff).toEqual([expect.objectContaining({ id: admin, appointments: 2, replied: 1, won: 0 })]);
  });

  it('leaves out the areas a login lacks', async () => {
    const password = 'passwort-123';
    const email = 'bericht@example.com';
    await t.api.post('/api/users', { email, password, name: 'B', role: 'member', locations: [t.api.location], permissions: ['dashboard', 'calendars'] });
    const r = await t.api.raw('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-pghl': '1' }, body: JSON.stringify({ email, password }) });
    const cookie = r.headers.get('set-cookie')!.split(';')[0];
    const d = (await (await t.api.raw('/api/reports/overview', { headers: { 'x-pghl': '1', cookie, 'x-location-id': t.api.location } })).json()) as any;
    expect([d.contacts, d.revenue]).toEqual([null, null]);
    expect(d.appointments.weeks[9]).toBe(2);
    expect(d.staff.every((s: any) => s.replied === null && s.won === null && s.won_value === null)).toBe(true);
  });
});
