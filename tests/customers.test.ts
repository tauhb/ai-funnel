import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { agoLabel, initial, splitVietName } from '../web/src/shell2/customers-model';
import { followLabel } from '../web/src/shell2/customer-table-model';
import { personName } from '../server/services/person-name';
import { startTestApp } from './helpers.js';

/** Khách hàng of shell v2 (GET /api/customers): one stage per customer, the furthest wins; the 360° panel. */

vi.setConfig({ hookTimeout: 60_000 });

let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
});
afterAll(async () => t.close());

describe('helpers', () => {
  it('splits a Vietnamese name into family and given name', () => {
    expect(splitVietName('Nguyễn Thị Lan')).toEqual({ first_name: 'Lan', last_name: 'Nguyễn Thị' });
    expect(splitVietName('  Lan ')).toEqual({ first_name: 'Lan', last_name: '' });
    expect(initial('Lan', 'Lan Nguyễn')).toBe('L');
  });
  it('says when in words', () => {
    const now = Date.parse('2026-12-02T10:00:00Z');
    expect(agoLabel('2026-12-02T09:55:00Z', now)).toBe('5 phút trước');
    expect(agoLabel('2026-12-02T07:00:00Z', now)).toBe('3 giờ trước');
    expect(agoLabel('2026-12-01T08:00:00Z', now)).toBe('Hôm qua');
    expect(agoLabel('2026-11-28T10:00:00Z', now)).toBe('4 ngày trước');
  });
});

describe('GET /api/customers', () => {
  it('puts each customer in one stage and opens the panel', async () => {
    const add = async (first_name: string, last_name: string, phone: string) => (await t.api.post('/api/contacts', { first_name, last_name, phone })).data.id as string;
    const fresh = await add('An', 'Lê', '+84901000001');
    const caring = await add('Bình', 'Trần', '+84901000002');
    const bought = await add('Chi', 'Phạm', '+84901000003');
    const pipe = (await t.api.post('/api/pipelines', { name: 'Bán hàng', stages: ['Mới', 'Báo giá'] })).data;
    await t.api.post('/api/opportunities', { pipeline_id: pipe.id, contact_id: caring, name: 'Liệu trình', value: 4_500_000 });
    // bought: an open deal too, but the won one wins
    await t.api.post('/api/opportunities', { pipeline_id: pipe.id, contact_id: bought, name: 'Thêm', value: 100 });
    const won = (await t.api.post('/api/opportunities', { pipeline_id: pipe.id, contact_id: bought, name: 'Combo', value: 2_000_000 })).data;
    await t.api.patch(`/api/opportunities/${won.id}`, { status: 'won' });

    const list = (await t.api.get('/api/customers')).data;
    expect(list.counts).toMatchObject({ all: 3, new: 1, care: 1, bought: 1 });
    expect(list.new_7d).toBe(3);
    const stageOf = Object.fromEntries(list.customers.map((c: any) => [c.id, c.stage]));
    expect(stageOf).toEqual({ [fresh]: 'new', [caring]: 'care', [bought]: 'bought' });

    const only = (await t.api.get('/api/customers?stage=care')).data;
    expect(only.customers.map((c: any) => c.id)).toEqual([caring]);
    // the classic list by stage (shell v3)
    expect((await t.api.get('/api/contacts?stage=bought')).data.contacts.map((c: any) => c.id)).toEqual([bought]);
    expect((await t.api.get('/api/customers?q=0002')).data.customers.map((c: any) => c.id)).toEqual([caring]);
    expect((await t.api.get(`/api/customers?q=${encodeURIComponent('Phạm Chi')}`)).data.customers.map((c: any) => c.id)).toEqual([bought]);

    const panel = (await t.api.get(`/api/customers/${caring}`)).data;
    expect(panel).toMatchObject({ name: 'Bình Trần', stage: 'care', open_deals: { count: 1, value: 4_500_000 }, next_appointment: null });
    expect(panel.spent.cents).toBe(0);
    expect((await t.api.get('/api/customers/nope')).status).toBe(404);
  });
});

describe('GET /api/customers/table', () => {
  it('lists each customer with its open deal and follow-up, by view and sort', async () => {
    const add = async (first_name: string, last_name: string) => (await t.api.post('/api/contacts', { first_name, last_name })).data.id as string;
    const mai = await add('Mai', 'Phạm Ngọc');
    const tuan = await add('Tuấn', 'Lê Anh');
    const pipe = (await t.api.post('/api/pipelines', { name: 'Liệu trình', stages: ['Đã liên hệ', 'Đã tư vấn', 'Chờ chốt'] })).data;
    const old = (await t.api.post('/api/opportunities', { pipeline_id: pipe.id, contact_id: mai, name: 'Cũ', value: 1_000_000 })).data;
    await new Promise((r) => setTimeout(r, 5));
    const deal = (await t.api.post('/api/opportunities', { pipeline_id: pipe.id, contact_id: mai, name: 'Liệu trình 10 buổi', value: 4_500_000 })).data;
    await t.api.patch(`/api/opportunities/${deal.id}`, { stage_id: pipe.stages[1].id });
    // Tuấn is due (yesterday); the follow-up of Mai is in a week
    const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    expect((await t.api.put(`/api/contacts/${tuan}/follow-up`, { at: day(-1) })).status).toBe(200);
    await t.api.put(`/api/contacts/${mai}/follow-up`, { at: day(7) });

    const all = (await t.api.get('/api/customers/table?sort=-value')).data;
    expect(all.deals).toBe(true);
    expect(all.pipelines.find((p: any) => p.id === pipe.id).stages.map((s: any) => s.name)).toEqual(['Đã liên hệ', 'Đã tư vấn', 'Chờ chốt']);
    const row = all.rows.find((r: any) => r.id === mai);
    // the most recently touched open deal, not the old one
    expect(row.deal).toMatchObject({ id: deal.id, stage_id: pipe.stages[1].id, value: 4_500_000 });
    expect(row.deal.id).not.toBe(old.id);
    expect(row.follow_at).toBeTruthy();
    expect(all.rows[0].id).toBe(mai);
    expect(all.rows.find((r: any) => r.id === tuan).deal).toBeNull();
    expect(all.sum).toBeGreaterThanOrEqual(4_500_000);

    const due = (await t.api.get('/api/customers/table?view=due')).data;
    expect(due.rows.map((r: any) => r.id)).toEqual([tuan]);
    expect(due.counts.due).toBe(1);
    expect(due.total).toBe(1);

    // mine: assigned to the caller
    const me = (await t.api.get('/api/customers/table')).data.me;
    await t.api.patch(`/api/contacts/${tuan}`, { assigned_to: me });
    const mine = (await t.api.get('/api/customers/table?view=mine')).data;
    expect(mine.rows.map((r: any) => r.id)).toEqual([tuan]);
    expect(mine.users.some((u: any) => u.id === me)).toBe(true);
    expect((await t.api.get(`/api/customers/table?q=${encodeURIComponent('Lê Anh')}`)).data.rows.map((r: any) => r.id)).toEqual([tuan]);
    // the stage filter keeps the three computed stages
    const ids = async (q: string) => (await t.api.get(`/api/customers/table?${q}`)).data.rows.map((r: any) => r.id);
    expect(await ids('stage=care')).toContain(mai);
    expect(await ids('stage=care')).not.toContain(tuan);
    expect(await ids('stage=new')).toContain(tuan);
    // in Vietnamese (AI Funnel) names read family name first; the other tests run in German, given name first
    expect(all.rows.find((r: any) => r.id === tuan).name).toBe('Tuấn Lê Anh');
    process.env.PGHL_SERVER_LANG = 'vi';
    try {
      expect((await t.api.get('/api/customers/table')).data.rows.find((r: any) => r.id === tuan).name).toBe('Lê Anh Tuấn');
      expect(personName({ first_name: '', last_name: '' })).toBe('Chưa có tên');
    } finally {
      process.env.PGHL_SERVER_LANG = 'de';
    }
  });

  it('labels the follow-up day', () => {
    const local = (d: Date) => d.toISOString().slice(0, 10);
    expect(followLabel(null, '2026-12-05')).toEqual({ text: '—', tone: 'none' });
    expect(followLabel('2026-12-04T10:00:00Z', '2026-12-05', local)).toEqual({ text: 'Quá hạn · 04/12', tone: 'late' });
    expect(followLabel('2026-12-05T10:00:00Z', '2026-12-05', local).tone).toBe('today');
    expect(followLabel('2027-01-02T10:00:00Z', '2026-12-05', local).text).toBe('02/01/2027');
  });
});
