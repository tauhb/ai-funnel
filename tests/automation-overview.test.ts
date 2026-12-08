import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { TRIGGERS } from '../server/services/workflow-engine';
import { TRIGGER_WORDS, whenText } from '../server/modules/automation-overview';
import { flowDetail } from '../web/src/shell2/automation-model';
import { startTestApp } from './helpers.js';

/** Tự động & AI of shell v2 (GET /api/automation/overview): workflows in plain words, active first, with how often they ran. */

vi.setConfig({ hookTimeout: 60_000 });

let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
});
afterAll(async () => t.close());

describe('plain words', () => {
  it('has a sentence for every built-in trigger', () => {
    for (const k of TRIGGERS) expect(TRIGGER_WORDS[k], k).toBeTruthy();
    expect(whenText('appointment.booked')).toBe('Khi khách đặt lịch');
    expect(whenText('something.new')).toBe('Khi có sự kiện');
  });
  it('describes a workflow in one line', () => {
    expect(flowDetail({ status: 'active', when: 'Khi khách đặt lịch', runs30: 34, waiting: 2, failed30: 0 })).toBe('Khi khách đặt lịch · đã chạy 34 lần trong 30 ngày · 2 đang chờ');
    expect(flowDetail({ status: 'paused', when: 'Khi khách gửi form', runs30: 0, waiting: 0, failed30: 1 })).toBe('Khi khách gửi form · chưa chạy lần nào trong 30 ngày · 1 lần lỗi');
    expect(flowDetail({ status: 'draft', when: 'Khi khách gửi form', runs30: 0, waiting: 0, failed30: 0 })).toBe('Bản nháp · khi khách gửi form');
  });
});

describe('GET /api/automation/overview', () => {
  it('lists active workflows first with their runs; the switch is PATCH status', async () => {
    const loc = t.api.location;
    const draft = (await t.api.post('/api/workflows', { name: 'Nháp', trigger: { type: 'form.submitted', config: {} } })).data;
    const live = (await t.api.post('/api/workflows', { name: 'Nhắc lịch trước 1 ngày', trigger: { type: 'appointment.booked', config: {} } })).data;
    await t.api.patch(`/api/workflows/${live.id}`, { status: 'active' });
    const contact = (await t.api.post('/api/contacts', { first_name: 'Lan', phone: '+84908000009' })).data;
    const now = new Date().toISOString();
    for (const status of ['completed', 'waiting', 'failed'])
      t.app.db.run(`INSERT INTO workflow_runs (id, workflow_id, location_id, contact_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`, randomUUID(), live.id, loc, contact.id, status, now, now);

    const d = (await t.api.get('/api/automation/overview')).data;
    expect(d.workflows.map((w: any) => w.id)).toEqual([live.id, draft.id]);
    expect(d.workflows[0]).toMatchObject({ name: 'Nhắc lịch trước 1 ngày', status: 'active', when: 'Khi khách đặt lịch', runs30: 3, waiting: 1, failed30: 1 });
    expect(d.totals).toEqual({ active: 1, runs7: 3 });
    expect(d.agents).toEqual([]);

    await t.api.patch(`/api/workflows/${live.id}`, { status: 'paused' });
    expect((await t.api.get('/api/automation/overview')).data.totals.active).toBe(0);
  });
});
