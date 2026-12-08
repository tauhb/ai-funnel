import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { issueOf } from '../server/modules/agency-home';
import { startTestApp } from './helpers.js';

/** Tổng quan Agency of shell v2 (GET /api/agency/home): which business needs attention, and why. */
vi.setConfig({ hookTimeout: 60_000 });

const now = Date.parse('2026-12-02T10:00:00Z');
const ok = { status: null, trial_end: null, waiting: 0, waitingDays: 0, idleDays: 0 };
describe('issueOf', () => {
  it('names the most urgent thing first', () => {
    expect(issueOf(ok, now)).toBeNull();
    expect(issueOf({ ...ok, idleDays: 9 }, now)?.text).toBe('9 ngày chưa ai làm việc');
    expect(issueOf({ ...ok, idleDays: 9, waiting: 4, waitingDays: 2 }, now)?.kind).toBe('waiting');
    expect(issueOf({ ...ok, status: 'trialing', trial_end: '2026-12-06T09:00:00Z', waiting: 4 }, now)).toMatchObject({ kind: 'trial', text: 'Dùng thử còn 4 ngày' });
    expect(issueOf({ ...ok, status: 'trialing', trial_end: '2026-12-25T09:00:00Z' }, now)).toBeNull();
    expect(issueOf({ ...ok, status: 'past_due', waiting: 4 }, now)?.kind).toBe('unpaid');
  });
});

describe('GET /api/agency/home', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
  });
  afterAll(async () => t.close());

  it('sums the businesses, the recurring revenue and the new customers', async () => {
    const db = t.app.db;
    const iso = (days: number) => new Date(Date.now() + days * 864e5).toISOString();
    const bakery = (await t.api.post('/api/agency/clients', { name: 'Tiệm bánh Bình Minh' })).data.location.id as string;
    expect((await t.api.get('/api/agency/home')).data.mrr).toBeNull();

    db.insert('saas_plans', { id: 'p1', name: 'Pro', currency: 'VND', price_month_cents: 990_000_00, created_at: iso(0), updated_at: iso(0) });
    db.insert('saas_subscriptions', { location_id: bakery, plan_id: 'p1', status: 'active', created_at: iso(0), updated_at: iso(0) });
    const c = (await t.api.post('/api/contacts', { first_name: 'Lan', phone: '+84908000222' })).data;
    db.run('INSERT INTO conversations (id, location_id, contact_id, last_message, last_message_at, created_at, last_in_at) VALUES (?,?,?,?,?,?,?)', randomUUID(), t.api.location, c.id, 'Alo', iso(-3), iso(-3), iso(-3));

    const d = (await t.api.get('/api/agency/home')).data;
    expect(d.mrr).toEqual({ currency: 'VND', cents: 990_000_00 });
    expect(d.contacts).toEqual({ last7: 1, prev7: 0 });
    expect(d.total).toBe(d.businesses.length);
    expect(d.businesses.find((b: any) => b.id === t.api.location).issue).toMatchObject({ kind: 'waiting', text: '1 khách chờ trả lời, lâu nhất 3 ngày' });
    expect(d.businesses.find((b: any) => b.id === bakery).issue).toBeNull();
    expect(d.active).toBe(d.total);
  });
});
