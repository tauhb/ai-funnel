import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { ymdInTz } from '../server/core/time.js';
import { defaultTimezone } from '../server/i18n/locale.js';
import { addMonthsYmd, endOfDay } from '../server/modules/saas.js';

/**
 * AI Funnel: a self-hosted agency that sells sub-accounts by hand – the three gaps closed for it:
 *   · a customer's own admin manages the logins of their sub-account (modules/location-team.ts),
 *   · "Quên mật khẩu?" on the login page (modules/password-reset.ts),
 *   · "đã trả đến" and "Gia hạn" for plans paid by hand, and the plan running out by itself (modules/saas.ts).
 */

let t: Awaited<ReturnType<typeof startTestApp>>;
let A = '';
let B = '';
const mails: any[] = [];

async function login(email: string, password: string): Promise<{ status: number; cookie: string }> {
  const r = await t.api.raw('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-pghl': '1' }, body: JSON.stringify({ email, password }) });
  return { status: r.status, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] };
}
/** A call as somebody else, without touching the admin's cookie in t.api. */
async function as(cookie: string, loc: string, method: string, path: string, body?: unknown) {
  const r = await t.api.raw(path, { method, headers: { 'content-type': 'application/json', 'x-pghl': '1', cookie, 'x-location-id': loc }, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get('content-type') ?? '';
  return { status: r.status, data: (type.includes('json') ? await r.json() : await r.text()) as any };
}

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  t.app.services.authMailer = async (_loc: unknown, mail: any) => (mails.push(mail), { status: 'sent' });
  A = (await t.api.post('/api/agency/clients', { name: 'Spa Hoa Sen', user: { email: 'chu@hoasen.vn', password: 'matkhau-123', name: 'Chủ spa' } })).data.location.id;
  B = (await t.api.post('/api/agency/clients', { name: 'Nha khoa Minh', user: { email: 'chu@minh.vn', password: 'matkhau-123' } })).data.location.id;
});
afterAll(async () => {
  await t.close();
});

describe('a customer manages the logins of their own sub-account', () => {
  let owner = '';
  let staffId = '';

  it('lists only their own logins – never the agency or a login that also reaches another client', async () => {
    owner = (await login('chu@hoasen.vn', 'matkhau-123')).cookie;
    expect(owner).toBeTruthy();
    // agency staff with access to two clients: not the customer's to see or change
    const both = (await t.api.post('/api/users', { email: 'nv-agency@example.com', password: 'geheim1234', locations: [A, B] })).data;
    const list = await as(owner, A, 'GET', '/api/location-team');
    expect(list.status).toBe(200);
    expect(list.data.map((u: any) => u.email)).toEqual(['chu@hoasen.vn']);
    expect((await as(owner, A, 'PATCH', `/api/location-team/${both.id}`, { name: 'x' })).status).toBe(404);
    const chef = (await t.api.get('/api/me')).data.user.id;
    expect((await as(owner, A, 'PATCH', `/api/location-team/${chef}`, { password: 'kapern12345' })).status).toBe(404);
    expect((await as(owner, A, 'DELETE', `/api/location-team/${chef}`)).status).toBe(404);
    // another client's sub-account is not theirs at all
    expect((await as(owner, B, 'GET', '/api/location-team')).status).toBe(403);
  });

  it('adds staff for this sub-account only, with no more areas than they have, and signs them out on a new password', async () => {
    const r = await as(owner, A, 'POST', '/api/location-team', { email: 'Lan@HoaSen.vn', name: 'Lan', password: 'lan-12345', permissions: ['contacts', 'calendars'], role: 'admin', locations: [A, B] });
    expect(r.status).toBe(200);
    staffId = r.data.id;
    const row = t.app.db.get('SELECT role, locations, permissions FROM users WHERE id = ?', staffId);
    expect(row.role).toBe('member');
    expect(JSON.parse(row.locations)).toEqual([A]);
    expect(JSON.parse(row.permissions)).toEqual(expect.arrayContaining(['contacts', 'calendars']));
    const lan = (await login('lan@hoasen.vn', 'lan-12345')).cookie;
    expect(lan).toBeTruthy();
    // staff without the settings area does not manage the team
    expect((await as(lan, A, 'GET', '/api/location-team')).status).toBe(403);
    expect((await as(owner, A, 'PATCH', `/api/location-team/${staffId}`, { password: 'lan-neu-12345' })).status).toBe(200);
    expect((await as(lan, A, 'GET', '/api/me')).status).toBe(401);
    expect((await login('lan@hoasen.vn', 'lan-neu-12345')).status).toBe(200);
    expect(t.app.db.get(`SELECT COUNT(*) n FROM audit_log WHERE action = 'team.user.create'`).n).toBeGreaterThanOrEqual(1);
  });

  it('a narrowed admin hands out only their own areas', async () => {
    await t.api.post('/api/users', { email: 'ql@hoasen.vn', password: 'quanly-1234', locations: [A], permissions: ['settings', 'contacts'] });
    const ql = (await login('ql@hoasen.vn', 'quanly-1234')).cookie;
    expect((await as(ql, A, 'POST', '/api/location-team', { email: 'a@hoasen.vn', password: 'aaaa-1234', permissions: ['payments'] })).status).toBe(400);
    expect((await as(ql, A, 'POST', '/api/location-team', { email: 'a@hoasen.vn', password: 'aaaa-1234', permissions: null })).status).toBe(400);
    expect((await as(ql, A, 'POST', '/api/location-team', { email: 'a@hoasen.vn', password: 'aaaa-1234', permissions: ['contacts'] })).status).toBe(200);
  });

  it('counts the plan’s user limit, cannot delete itself, deletes staff', async () => {
    const plan = (await t.api.post('/api/saas/plans', { name: 'Cơ bản', price_month: 20, features: ['dashboard', 'contacts'], limits: { users: 4 } })).data;
    expect((await t.api.put(`/api/saas/locations/${A}`, { plan_id: plan.id, status: 'active' })).status).toBe(200);
    // owner, Lan, the narrowed admin and a@ = 4 members
    const full = await as(owner, A, 'POST', '/api/location-team', { email: 'b@hoasen.vn', password: 'bbbb-1234', permissions: ['contacts'] });
    expect(full.status).toBe(403);
    const me = (await as(owner, A, 'GET', '/api/me')).data.user.id;
    expect((await as(owner, A, 'DELETE', `/api/location-team/${me}`)).status).toBe(400);
    expect((await as(owner, A, 'DELETE', `/api/location-team/${staffId}`)).status).toBe(200);
    expect(t.app.db.get('SELECT id FROM users WHERE id = ?', staffId)).toBeUndefined();
    await t.api.del(`/api/saas/locations/${A}`).catch(() => undefined);
  });
});

describe('Quên mật khẩu', () => {
  const linkOf = (m: any) => /\/reset\/([A-Za-z0-9_-]+)/.exec(m.text)![1];

  it('sends a single-use link and never tells whether the address has an account', async () => {
    mails.length = 0;
    const unknown = await t.api.post('/api/auth/password-reset', { email: 'nobody@example.com' });
    const known = await t.api.post('/api/auth/password-reset', { email: 'chu@minh.vn' });
    expect(unknown.status).toBe(200);
    expect(known.data).toEqual(unknown.data);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe('chu@minh.vn');
  });

  it('sets a new password, ends every session, and the link works once', async () => {
    const before = (await login('chu@minh.vn', 'matkhau-123')).cookie;
    const tok = linkOf(mails[0]);
    expect((await t.api.raw(`/reset/${tok}`)).status).toBe(200);
    const post = (fields: Record<string, string>) => t.api.raw(`/reset/${tok}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString(), redirect: 'manual' });
    expect((await post({ password: 'moi-12345', password2: 'khac-12345' })).status).toBe(400);
    const ok = await post({ password: 'moi-12345', password2: 'moi-12345' });
    expect(ok.status).toBe(303);
    expect(ok.headers.get('location')).toBe('/app/?reset=1');
    expect((await as(before, B, 'GET', '/api/me')).status).toBe(401);
    expect((await login('chu@minh.vn', 'matkhau-123')).status).not.toBe(200);
    expect((await login('chu@minh.vn', 'moi-12345')).status).toBe(200);
    expect((await post({ password: 'lan-nua-123', password2: 'lan-nua-123' })).status).toBe(410);
  });

  it('sends at most three links per address in 15 minutes', async () => {
    mails.length = 0;
    for (let i = 0; i < 4; i++) await t.api.post('/api/auth/password-reset', { email: 'chu@hoasen.vn' });
    expect(mails).toHaveLength(3);
  });
});

describe('plans paid by hand: đã trả đến, gia hạn, running out', () => {
  it('adds months on the calendar: the 31st becomes the last day of a shorter month', () => {
    expect(addMonthsYmd('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonthsYmd('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonthsYmd('2026-11-30', 12)).toBe('2027-11-30');
  });

  it('runs out after the paid day: payment open with a grace period, then renewed and active again', async () => {
    const plan = (await t.api.post('/api/saas/plans', { name: 'Nâng cao', price_month: 50, features: ['dashboard', 'contacts'] })).data;
    const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    expect((await t.api.put(`/api/saas/locations/${B}`, { plan_id: plan.id, status: 'active', paid_until: 'gestern' })).status).toBe(400);
    const set = await t.api.put(`/api/saas/locations/${B}`, { plan_id: plan.id, status: 'active', paid_until: yesterday });
    expect(set.status).toBe(200);
    expect(ymdInTz(new Date(set.data.subscription.current_period_end), defaultTimezone())).toBe(yesterday);
    await t.app.tick();
    let sub = t.app.db.get('SELECT * FROM saas_subscriptions WHERE location_id = ?', B);
    expect(sub.status).toBe('past_due');
    expect(sub.grace_until).toBeTruthy();
    // the customer sees why, in Vietnamese, without payment-method wording
    const owner = (await login('chu@minh.vn', 'moi-12345')).cookie;
    const acct = await as(owner, B, 'GET', '/api/saas/account');
    expect(acct.data.banner.text).toContain('đã hết hạn ngày');
    const renewed = await t.api.post(`/api/saas/locations/${B}/renew`, {});
    expect(renewed.status).toBe(200);
    sub = t.app.db.get('SELECT * FROM saas_subscriptions WHERE location_id = ?', B);
    expect(sub.status).toBe('active');
    expect(sub.grace_until).toBeNull();
    expect(sub.current_period_end > new Date(Date.now() + 25 * 864e5).toISOString()).toBe(true);
    // renewing again adds to the end, it does not restart from today
    const end = sub.current_period_end;
    await t.api.post(`/api/saas/locations/${B}/renew`, { months: 2 });
    expect(t.app.db.get('SELECT current_period_end FROM saas_subscriptions WHERE location_id = ?', B).current_period_end).toBe(endOfDay(addMonthsYmd(ymdInTz(new Date(end), defaultTimezone()), 2)));
    // an empty date takes the end away again
    await t.api.put(`/api/saas/locations/${B}`, { plan_id: plan.id, paid_until: '' });
    expect(t.app.db.get('SELECT current_period_end FROM saas_subscriptions WHERE location_id = ?', B).current_period_end).toBeNull();
  });
});

describe('disk space of a sold sub-account, course videos as links', () => {
  /** A PNG of about `kb` kilobytes (real signature, padding after it). */
  const png = (kb: number) => {
    const buf = Buffer.alloc(kb * 1024);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf);
    return `data:image/png;base64,${buf.toString('base64')}`;
  };
  const upload = (loc: string, kb: number) => t.api.post('/api/uploads', { name: 'anh.png', data: png(kb) }, { 'x-location-id': loc });

  it('caps a sold sub-account at its plan’s storage (1024 MB when empty) and leaves the agency’s own alone', async () => {
    const plain = (await t.api.post('/api/saas/plans', { name: 'Gói thường', price_month: 20, features: ['dashboard', 'contacts'] })).data;
    expect((await t.api.put(`/api/saas/locations/${A}`, { plan_id: plain.id, status: 'active' })).status).toBe(200);
    const owner = (await login('chu@hoasen.vn', 'matkhau-123')).cookie;
    const acct = (await as(owner, A, 'GET', '/api/saas/account')).data;
    expect(acct.plan.limits.storage_mb).toBe(1024);
    expect(acct.counts.storage_mb).toBe(0);

    const tiny = (await t.api.post('/api/saas/plans', { name: 'Gói 1 MB', price_month: 20, features: ['dashboard', 'contacts'], limits: { storage_mb: 1 } })).data;
    expect((await t.api.put(`/api/saas/locations/${A}`, { plan_id: tiny.id, status: 'active' })).status).toBe(200);
    expect((await upload(A, 700)).status).toBe(200);
    const full = await upload(A, 700);
    expect(full.status).toBe(413);
    expect(JSON.stringify(full.data)).toContain('Đã hết dung lượng');
    expect(t.app.db.get('SELECT level FROM storage_quota_alerts WHERE location_id = ? AND level = 100', A)).toBeTruthy();
    // the agency's own sub-account has no plan: no cap
    const own = (await t.api.post('/api/agency/clients', { name: 'Agency nội bộ' })).data.location.id;
    expect((await upload(own, 700)).status).toBe(200);
    expect((await upload(own, 700)).status).toBe(200);
    await t.api.del(`/api/saas/locations/${A}`).catch(() => undefined);
  });

  it('refuses course video uploads (lessons link Bunny, Vimeo or YouTube) and embeds Bunny', async () => {
    const r = await t.api.post('/api/courses/videos', { name: 'bai1.mp4', size: 1000 });
    expect(r.status).toBe(403);
    expect(JSON.stringify(r.data)).toContain('YouTube, Vimeo hoặc Bunny');
    expect((await t.api.get('/api/courses/media/info')).data.upload).toBe(false);
    const { videoEmbed } = await import('../server/services/markdown.js');
    expect(videoEmbed('https://iframe.mediadelivery.net/play/12345/0a1b2c3d-1111-2222-3333-444455556666')).toEqual({ kind: 'iframe', src: 'https://iframe.mediadelivery.net/embed/12345/0a1b2c3d-1111-2222-3333-444455556666?responsive=true' });
    expect(videoEmbed('https://evil.example/iframe.mediadelivery.net/embed/1/0a1b2c3d-1111-2222-3333-444455556666')).toBeNull();
  });
});
