import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { agentBody, agentDefaults, channelLine, isStep, STEPS, stepProblem, switchState } from '../web/src/shell2/agents-model';
import { startTestApp } from './helpers.js';

/** Nhân viên AI of shell v2: the steps, the switch of a row, what is saved, and the "7 ngày" figure of the list. */
describe('Nhân viên AI (shell v2) – model', () => {
  it('has the four steps of the set-up in order', () => {
    expect(STEPS.map(([k]) => k)).toEqual(['role', 'knowledge', 'channels', 'test']);
    expect(isStep('channels')).toBe(true);
    expect(isStep('safety')).toBe(false);
  });

  it('the switch is the auto-reply: on/off with channels, "set up" without, locked for someone else\'s agent', () => {
    const r = (enabled: boolean, channels: string[]) => ({ enabled, channels, mode: 'draft' as const, outside_hours: false });
    expect(switchState({ responder: r(true, ['chat']) })).toBe('on');
    expect(switchState({ responder: r(false, ['chat']) })).toBe('off');
    expect(switchState({ responder: r(false, []) })).toBe('setup');
    expect(switchState({ responder: r(true, ['chat']), can_edit: false })).toBe('locked');
    expect(channelLine(r(true, ['messenger', 'chat']))).toBe('Messenger, Chat website');
    expect(channelLine(r(false, []))).toBe('Chỉ trò chuyện nội bộ');
  });

  it('needs only a name, and channels once the auto-reply is on', () => {
    const a = agentDefaults({ name: '' });
    expect(stepProblem(a, 'role')).toMatch(/tên/);
    const b = agentDefaults({ name: 'Lễ tân', responder: { enabled: true, channels: [], mode: 'draft', outside_hours: false } });
    expect(stepProblem(b, 'role')).toBeNull();
    expect(stepProblem(b, 'channels')).toMatch(/kênh/);
  });

  it('saves what the classic editor saves: no read-only fields, no empty starters, "always confirm" only from an admin', () => {
    const a = agentDefaults({ id: 'x', name: 'A', starters: ['Hỏi giá', ' '], can_edit: true, runs_7d: 4, owner: 'Ngọc' });
    const admin = agentBody(a, true);
    expect(admin).not.toHaveProperty('id');
    expect(admin).not.toHaveProperty('runs_7d');
    expect(admin).not.toHaveProperty('can_edit');
    expect(admin.starters).toEqual(['Hỏi giá']);
    expect(admin.confirm_sensitive).toBe(true);
    expect(agentBody(a, false)).not.toHaveProperty('confirm_sensitive');
  });
});

let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
}, 60_000);
afterAll(async () => {
  await t?.close();
});

describe('Nhân viên AI (shell v2) – list figures', () => {
  it('counts each agent\'s runs of the last 7 days', async () => {
    const a = (await t.api.post('/api/agents', { name: 'Lễ tân đặt lịch' })).data;
    const b = (await t.api.post('/api/agents', { name: 'Tư vấn khóa học' })).data;
    const now = Date.now();
    const add = (agentId: string, daysAgo: number, n: string) =>
      t.app.db.run(`INSERT INTO agent_runs (id, location_id, agent_id, source, status, started_at) VALUES (?, ?, ?, 'chat', 'done', ?)`, n, a.location_id, agentId, new Date(now - daysAgo * 864e5).toISOString());
    add(a.id, 1, 'r1');
    add(a.id, 3, 'r2');
    add(a.id, 9, 'r3');
    const list = (await t.api.get('/api/agents')).data as any[];
    expect(list.find((x) => x.id === a.id).runs_7d).toBe(2);
    expect(list.find((x) => x.id === b.id).runs_7d).toBe(0);
  });
});
