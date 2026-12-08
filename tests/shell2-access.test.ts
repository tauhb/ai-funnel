import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { startTestApp } from './helpers.js';

/** The pages of shell v2 bring areas together: nobody reads an area there that their login does not have. */
vi.setConfig({ hookTimeout: 60_000 });

let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
});
afterAll(async () => t.close());

const member = async (email: string, permissions: string[]) => {
  const password = 'passwort-123';
  await t.api.post('/api/users', { email, password, name: email, role: 'member', locations: [t.api.location], permissions });
  const r = await t.api.raw('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-pghl': '1' }, body: JSON.stringify({ email, password }) });
  const cookie = r.headers.get('set-cookie')!.split(';')[0];
  return async (path: string) => {
    const x = await t.api.raw(path, { headers: { 'x-pghl': '1', cookie, 'x-location-id': t.api.location } });
    return { status: x.status, data: (await x.json().catch(() => null)) as any };
  };
};

it('refuses the pages of areas the login lacks', async () => {
  const get = await member('nur-kontakte@example.com', ['contacts']);
  expect((await get('/api/customers')).status).toBe(200);
  for (const p of ['/api/billing/overview', '/api/marketing/overview', '/api/automation/overview', '/api/today']) expect((await get(p)).status, p).toBe(403);
});

it('leaves money, deals and appointments out of the 360° panel', async () => {
  const get = await member('nur-kontakte2@example.com', ['contacts']);
  const c = (await t.api.post('/api/contacts', { first_name: 'Lan', phone: '+84908000111' })).data;
  const d = (await get(`/api/customers/${c.id}`)).data;
  expect(d).toMatchObject({ name: 'Lan', spent: null, open_deals: null, next_appointment: null });
  expect((await t.api.get(`/api/customers/${c.id}`)).data.spent).not.toBeNull();
});

it('shows only the own areas on Hôm nay', async () => {
  const get = await member('dashboard@example.com', ['dashboard']);
  const d = (await get('/api/today')).data;
  expect(d.can).toEqual({ conversations: false, contacts: false, calendars: false, payments: false, tasks: false });
  expect(d.kpis).toEqual({ appointments: null, contacts: null, revenue: null });
  expect([d.waiting.items, d.todo, d.schedule]).toEqual([[], [], []]);
});
