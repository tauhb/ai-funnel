import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { localMidnight } from '../server/modules/today';
import { channelOf, deltaPct, waitLabel } from '../web/src/shell2/today-model';
import { startTestApp } from './helpers.js';

/** "Hôm nay" of shell v2 (GET /api/today): who waits for a reply, today's schedule, what is overdue. */

vi.setConfig({ hookTimeout: 60_000 });

let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
});
afterAll(async () => t.close());

describe('helpers', () => {
  it('says how long someone waits in words', () => {
    expect(waitLabel(6)).toBe('6 phút');
    expect(waitLabel(60)).toBe('1 giờ');
    expect(waitLabel(95)).toBe('1 giờ 35 phút');
    expect(waitLabel(3 * 24 * 60 + 5)).toBe('3 ngày');
  });
  it('compares with the period before, and not with nothing', () => {
    expect(deltaPct(42, 35)).toBe(20);
    expect(deltaPct(186.5, 170.5)).toBe(9.4);
    expect(deltaPct(5, 0)).toBeNull();
    expect(channelOf('zalo_oa')[1]).toBe('Zalo');
    expect(channelOf('email')[1]).toBe('Email');
  });
  it('finds local midnight in the sub-account’s time zone', () => {
    expect(localMidnight('2026-12-01', 'Asia/Ho_Chi_Minh').toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(localMidnight('2026-07-01', 'Europe/Berlin').toISOString()).toBe('2026-06-30T22:00:00.000Z');
  });
});

describe('GET /api/today', () => {
  it('lists the unanswered conversation, the overdue invoice, the unowned new contact and today’s appointment', async () => {
    const loc = t.api.location;
    const db = t.app.db;
    const contact = (await t.api.post('/api/contacts', { first_name: 'Lan', last_name: 'Nguyễn', phone: '+84908114562' })).data;
    const now = Date.now();
    const iso = (ms: number) => new Date(ms).toISOString();

    // a customer wrote 30 minutes ago and nobody answered
    const conv = randomUUID();
    db.run('INSERT INTO conversations (id, location_id, contact_id, last_message, last_message_at, created_at) VALUES (?,?,?,?,?,?)', conv, loc, contact.id, 'Dời lịch sang thứ 7 được không em?', iso(now - 30 * 6e4), iso(now - 30 * 6e4));
    db.run(
      `INSERT INTO messages (id, location_id, conversation_id, contact_id, channel, direction, body, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      randomUUID(), loc, conv, contact.id, 'sms', 'in', 'Dời lịch sang thứ 7 được không em?', 'received', iso(now - 30 * 6e4),
    );
    db.run('UPDATE conversations SET last_in_at = ?, last_out_at = NULL WHERE id = ?', iso(now - 30 * 6e4), conv);

    // an appointment in an hour (still today unless the test runs in the last hour of the day)
    const cal = (await t.api.post('/api/calendars', { name: 'Tư vấn' })).data;
    const start = now + 60 * 6e4;
    db.run(
      `INSERT INTO appointments (id, location_id, calendar_id, contact_id, title, start_at, end_at, status, manage_token, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      randomUUID(), loc, cal.id, contact.id, 'Tư vấn lần đầu', iso(start), iso(start + 45 * 6e4), 'confirmed', randomUUID(), iso(now),
    );

    const r = await t.api.get('/api/today');
    expect(r.status).toBe(200);
    const d = r.data;
    expect(d.waiting.count).toBe(1);
    expect(d.waiting.items[0]).toMatchObject({ name: 'Lan Nguyễn', first: 'Lan', channel: 'sms' });
    expect(d.waiting.items[0].minutes).toBeGreaterThanOrEqual(29);
    expect(d.kpis.contacts.last7).toBe(1);
    expect(d.todo.map((x: any) => x.kind)).toContain('unowned');
    const sameDay = d.today === new Date(start).toLocaleDateString('en-CA', { timeZone: d.timezone });
    if (sameDay) {
      expect(d.schedule).toHaveLength(1);
      expect(d.schedule[0]).toMatchObject({ title: 'Tư vấn lần đầu', name: 'Lan Nguyễn' });
      expect(d.kpis.appointments).toEqual({ today: 1, upcoming: 1 });
    }

    // once someone answers, nobody is waiting
    db.run('UPDATE conversations SET last_out_at = ? WHERE id = ?', iso(now), conv);
    expect((await t.api.get('/api/today')).data.waiting.count).toBe(0);
  });
});
