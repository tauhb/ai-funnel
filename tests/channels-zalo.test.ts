import { EventEmitter } from 'node:events';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { parseZaloMessage, type ZaloFactory } from '../server/modules/zalo-personal.js';
import { parseZaloOaEvent, pkceChallenge, zaloOaSignatureOk } from '../server/modules/zalo-oa.js';
import { sha256hex } from '../server/services/channel-kit.js';

// --- fakes -----------------------------------------------------------------------------------------------------------------

class FakeListener extends EventEmitter {
  started = 0;
  stopped = 0;
  start() {
    this.started++;
  }
  stop() {
    this.stopped++;
  }
}
const sent: { msg: any; thread: string }[] = [];
let zmsg = 9000;
const makeApi = () => ({
  listener: new FakeListener(),
  getOwnId: () => '7001',
  sendMessage: async (msg: any, thread: string) => {
    sent.push({ msg, thread });
    return { message: { msgId: ++zmsg }, attachment: [] };
  },
  getUserInfo: async (id: string) => ({ changed_profiles: { [id]: { displayName: 'Lan Nguyễn', zaloName: 'lan', avatar: '', phoneNumber: '0912345678' } } }),
});
let api = makeApi();
const factory: ZaloFactory = {
  async loginQR(on) {
    on({ type: 'qr', image: 'iVBORw0KGgo=' });
    await new Promise((r) => setTimeout(r, 20));
    on({ type: 'scanned', name: 'Shop Hoa Mai', avatar: '' });
    on({ type: 'credentials', cookie: [{ key: 'zpw_sek', value: 'secret-cookie-value' }], imei: 'imei-123', userAgent: 'UA' });
    return api as any;
  },
  async login() {
    api = makeApi();
    return api as any;
  },
};

const APP_ID = '1234567890';
const OA_SECRET = 'oa-secret-xyz';
const oaCalls: { url: string; body: any; headers: any }[] = [];
let oaErr = 0;
const json = (d: any, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
const fakeFetch = async (input: string, init: RequestInit = {}) => {
  const url = String(input);
  const body = typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : init.body;
  oaCalls.push({ url, body, headers: init.headers });
  if (url === 'https://oauth.zaloapp.com/v4/oa/access_token') {
    const f = new URLSearchParams(String(init.body));
    if ((init.headers as any).secret_key !== 'app-secret') return json({ error: -14014, error_description: 'invalid secret' });
    return json({ access_token: `AT-${f.get('grant_type')}`, refresh_token: `RT-${Date.now()}`, expires_in: '90000' });
  }
  if (url.startsWith('https://openapi.zalo.me/v2.0/oa/getoa')) return json({ error: 0, data: { oa_id: '555', name: 'Hoa Mai OA' } });
  if (url.startsWith('https://openapi.zalo.me/v3.0/oa/user/detail')) return json({ error: 0, data: { display_name: 'Minh Trần', shared_info: { phone: '0987654321' } } });
  if (url === 'https://openapi.zalo.me/v3.0/oa/message/cs') {
    if (oaErr) return json({ error: oaErr, message: 'nope' });
    return json({ error: 0, message: 'Success', data: { message_id: `oam-${oaCalls.length}`, user_id: body.recipient.user_id } });
  }
  return json({ error: -1, message: 'unknown' }, 404);
};

let t: Awaited<ReturnType<typeof startTestApp>>;
let loc = '';
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  t = await startTestApp();
  Object.assign(t.app.services, { zaloPersonalFactory: factory, zaloSendGapMs: 0, zaloEchoDelayMs: 0, channelFetch: fakeFetch });
  await t.setup();
  loc = t.api.location;
});
afterAll(() => t.close());

describe('Zalo: pure helpers', () => {
  it('parses personal messages; groups stay out', () => {
    const base = { type: 0, threadId: '42', isSelf: false, data: { msgId: '1', uidFrom: '42', dName: 'Lan', ts: '1700000000000', msgType: 'webchat', content: 'Chào shop' } };
    expect(parseZaloMessage(base)).toMatchObject({ threadId: '42', body: 'Chào shop', media: null, at: '2023-11-14T22:13:20.000Z' });
    expect(parseZaloMessage({ ...base, type: 1 })).toBeNull();
    expect(parseZaloMessage({ ...base, data: { ...base.data, msgType: 'chat.photo', content: { href: 'https://f1.zdn.vn/a.jpg', title: '' } } })).toMatchObject({ body: '📷 Ảnh', media: { kind: 'image', url: 'https://f1.zdn.vn/a.jpg' } });
    expect(parseZaloMessage({ ...base, data: { ...base.data, msgType: 'chat.photo', content: { href: 'http://evil/a.jpg' } } })?.media).toBeNull();
    expect(parseZaloMessage({ ...base, data: { ...base.data, msgType: 'share.file', content: { href: 'https://f1.zdn.vn/b.pdf', title: 'Báo giá.pdf' } } })).toMatchObject({ body: '📎 Báo giá.pdf', media: { kind: 'file' } });
  });

  it('checks OA signatures, PKCE and parses OA events', () => {
    const raw = '{"a":1}';
    const mac = sha256hex(`${APP_ID}${raw}123${OA_SECRET}`);
    expect(zaloOaSignatureOk(`mac=${mac}`, APP_ID, raw, '123', OA_SECRET)).toBe(true);
    expect(zaloOaSignatureOk(mac, APP_ID, raw, '124', OA_SECRET)).toBe(false);
    expect(zaloOaSignatureOk('', APP_ID, raw, '123', OA_SECRET)).toBe(false);
    expect(pkceChallenge('dBjftJeZ4CVPmB92K27uhbUJU1p1rwW1gFWFOEjXk')).toMatch(/^[A-Za-z0-9+/]{43}$/);
    expect(parseZaloOaEvent({ event_name: 'user_send_text', sender: { id: 'u1' }, message: { msg_id: 'm1', text: 'Hi' }, timestamp: '1700000000000' })).toMatchObject({ userId: 'u1', fromOa: false, body: 'Hi' });
    expect(parseZaloOaEvent({ event_name: 'oa_send_text', recipient: { id: 'u1' }, message: { msg_id: 'm2', text: 'Dạ' } })).toMatchObject({ userId: 'u1', fromOa: true });
    expect(parseZaloOaEvent({ event_name: 'user_send_image', sender: { id: 'u1' }, message: { msg_id: 'm3', attachments: [{ type: 'image', payload: { url: 'https://zdn.vn/x.jpg' } }] } })).toMatchObject({ body: '📷 Ảnh', media: { kind: 'image' } });
    expect(parseZaloOaEvent({ event_name: 'follow', follower: { id: 'u1' } })).toBeNull();
  });
});

describe('Zalo cá nhân', () => {
  it('needs the risk accepted, then logs in by QR and seals the session', async () => {
    expect((await t.api.post('/api/settings/channels/zalo/login', {})).status).toBe(400);
    const r = await t.api.post('/api/settings/channels/zalo/login', { accept_risk: true });
    expect(r.status).toBe(200);
    let p = await t.api.get('/api/settings/channels/zalo/login');
    expect(p.data).toMatchObject({ status: 'waiting', qr: 'data:image/png;base64,iVBORw0KGgo=' });
    await wait(60);
    p = await t.api.get('/api/settings/channels/zalo/login');
    expect(p.data).toMatchObject({ status: 'done', configured: true, online: true, account: { id: '7001', name: 'Shop Hoa Mai' } });
    const row = t.app.db.get(`SELECT secrets FROM channel_accounts WHERE location_id = ? AND channel = 'zalo'`, loc);
    expect(row.secrets).not.toContain('secret-cookie-value');
    expect(JSON.stringify((await t.api.get('/api/settings/channels/zalo')).data)).not.toContain('secret-cookie-value');
    expect(api.listener.started).toBe(1);
  });

  it('restores saved sessions on the first scheduler tick – a server closed right after it started touches no database later', async () => {
    const errors: unknown[] = [];
    const onError = (e: unknown) => errors.push(e);
    process.on('uncaughtException', onError);
    try {
      // a second server on the same database: the saved session comes back on its first tick
      const again = await startTestApp({ dataDir: t.app.config.dataDir, dbFile: t.app.config.dbFile });
      let restored = 0;
      const own = makeApi();
      again.app.services.zaloPersonalFactory = { loginQR: factory.loginQR, login: async () => (restored++, own as any) };
      await again.app.tick();
      await wait();
      expect(restored).toBe(1);
      expect(own.listener.started).toBe(1);
      await again.close();
      // started and closed before any tick: nothing runs against the closed database afterwards
      const quick = await startTestApp();
      await quick.close();
      await wait(3300);
      expect(errors).toEqual([]);
    } finally {
      process.off('uncaughtException', onError);
    }
  }, 15_000);

  it('takes direct messages into the inbox, with name and phone from the profile', async () => {
    api.listener.emit('message', { type: 0, threadId: '8801', isSelf: false, data: { msgId: '501', uidFrom: '8801', dName: 'lan', ts: String(Date.now()), msgType: 'webchat', content: 'Shop còn hoa hồng không?' } });
    api.listener.emit('message', { type: 1, threadId: 'g1', isSelf: false, data: { msgId: '502', uidFrom: '8801', ts: String(Date.now()), msgType: 'webchat', content: 'nhóm' } });
    await wait();
    const m = t.app.db.get(`SELECT * FROM messages WHERE location_id = ? AND channel = 'zalo' AND direction = 'in'`, loc);
    expect(m.body).toBe('Shop còn hoa hồng không?');
    const c = t.app.db.get('SELECT * FROM contacts WHERE id = ?', m.contact_id);
    expect(c.first_name).toBe('Lan');
    expect(c.phone).toContain('912345678');
    expect(t.app.db.get(`SELECT COUNT(*) AS n FROM messages WHERE location_id = ? AND body = 'nhóm'`, loc).n).toBe(0);
  });

  it('sends replies and keeps the phone’s own messages without doubling our echo', async () => {
    const c = t.app.db.get(`SELECT contact_id FROM messages WHERE location_id = ? AND channel = 'zalo'`, loc);
    const st = await t.api.get(`/api/contacts/${c.contact_id}/channels`);
    if (st.status === 200) expect(JSON.stringify(st.data)).toContain('zalo');
    const r = await t.api.post('/api/messages', { contact_id: c.contact_id, channel: 'zalo', body: 'Dạ còn ạ' });
    expect(r.status).toBe(200);
    expect(sent.at(-1)).toMatchObject({ thread: '8801', msg: { msg: 'Dạ còn ạ' } });
    const out = t.app.db.get(`SELECT * FROM messages WHERE location_id = ? AND channel = 'zalo' AND direction = 'out'`, loc);
    expect(out).toMatchObject({ status: 'sent', provider_id: String(zmsg) });
    api.listener.emit('message', { type: 0, threadId: '8801', isSelf: true, data: { msgId: String(zmsg), ts: String(Date.now()), msgType: 'webchat', content: 'Dạ còn ạ' } });
    api.listener.emit('message', { type: 0, threadId: '8801', isSelf: true, data: { msgId: '777', ts: String(Date.now()), msgType: 'webchat', content: 'Gửi từ điện thoại' } });
    await wait();
    const outs = t.app.db.all(`SELECT body FROM messages WHERE location_id = ? AND channel = 'zalo' AND direction = 'out' ORDER BY created_at`, loc).map((x: any) => x.body);
    expect(outs).toEqual(['Dạ còn ạ', 'Gửi từ điện thoại']);
  });

  it('reports a session taken by Zalo Web and fails sends instead of fighting for it', async () => {
    api.listener.emit('closed', 3000, 'duplicate');
    const s = await t.api.get('/api/settings/channels/zalo');
    expect(s.data.online).toBe(false);
    expect(s.data.last_error).toContain('Zalo Web');
    const c = t.app.db.get(`SELECT contact_id FROM messages WHERE location_id = ? AND channel = 'zalo'`, loc);
    const r = await t.api.post('/api/messages', { contact_id: c.contact_id, channel: 'zalo', body: 'Alo' });
    expect(r.data.status).toBe('failed');
    const re = await t.api.post('/api/settings/channels/zalo/reconnect');
    expect(re.data.online).toBe(true);
  });

  it('logs out and forgets the session', async () => {
    const old = api;
    expect((await t.api.del('/api/settings/channels/zalo')).status).toBe(200);
    expect(old.listener.stopped).toBeGreaterThan(0);
    expect((await t.api.get('/api/settings/channels/zalo')).data.configured).toBe(false);
  });
});

describe('Zalo OA', () => {
  const event = (b: any, sig?: string) => {
    const raw = JSON.stringify(b);
    return t.api.raw(`/hooks/zalo-oa/${loc}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-zevent-signature': sig ?? `mac=${sha256hex(`${APP_ID}${raw}${b.timestamp}${OA_SECRET}`)}` }, body: raw });
  };

  it('saves the app keys sealed and builds a PKCE permission link', async () => {
    expect((await t.api.put('/api/settings/channels/zalo-oa', { app_id: 'abc' })).status).toBe(400);
    const r = await t.api.put('/api/settings/channels/zalo-oa', { app_id: APP_ID, secret_key: 'app-secret', oa_secret_key: OA_SECRET });
    expect(r.data).toMatchObject({ configured: false, app_id: APP_ID, secret_key: '••••••', webhook_url: expect.stringContaining(`/hooks/zalo-oa/${loc}`) });
    expect(JSON.stringify(r.data)).not.toContain('app-secret');
    const a = await t.api.post('/api/settings/channels/zalo-oa/authorize');
    const u = new URL(a.data.url);
    expect(u.origin + u.pathname).toBe('https://oauth.zaloapp.com/v4/oa/permission');
    expect(u.searchParams.get('app_id')).toBe(APP_ID);
    expect(u.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9+/]{43}$/);
    const state = u.searchParams.get('state')!;
    expect(state.startsWith(`${loc}.`)).toBe(true);

    const bad = await t.api.raw(`/oauth/zalo-oa/return?code=x&state=${loc}.wrong`, { redirect: 'manual' });
    expect(bad.headers.get('location')).toContain('kh%C3%B4ng%20h%E1%BB%A3p%20l%E1%BB%87');
    const cb = await t.api.raw(`/oauth/zalo-oa/return?code=CODE&oa_id=555&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
    expect(cb.headers.get('location')).toContain('zalo_oa=ok');
    const tok = oaCalls.find((c) => c.url.endsWith('/access_token'))!;
    expect(new URLSearchParams(String(tok.body)).get('code_verifier')).toHaveLength(43);
    const s = await t.api.get('/api/settings/channels/zalo-oa');
    expect(s.data).toMatchObject({ configured: true, oa: { id: '555', name: 'Hoa Mai OA' } });
    // The state works once.
    const again = await t.api.raw(`/oauth/zalo-oa/return?code=CODE&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
    expect(again.headers.get('location')).not.toContain('zalo_oa=ok');
  });

  it('rejects unsigned events and takes signed ones into the inbox once', async () => {
    const b = { app_id: APP_ID, event_name: 'user_send_text', sender: { id: 'zu1' }, recipient: { id: '555' }, message: { msg_id: 'oa1', text: 'Cho em hỏi giá' }, timestamp: String(Date.now()) };
    expect((await event(b, 'mac=deadbeef')).status).toBe(401);
    expect((await event(b)).status).toBe(200);
    expect((await event(b)).status).toBe(200);
    const rows = t.app.db.all(`SELECT * FROM messages WHERE location_id = ? AND channel = 'zalo_oa' AND direction = 'in'`, loc);
    expect(rows).toHaveLength(1);
    const c = t.app.db.get('SELECT * FROM contacts WHERE id = ?', rows[0].contact_id);
    expect(c.first_name).toBe('Minh');
  });

  it('sends consultation messages and explains the 7-day rule', async () => {
    const c = t.app.db.get(`SELECT contact_id FROM messages WHERE location_id = ? AND channel = 'zalo_oa'`, loc);
    let r = await t.api.post('/api/messages', { contact_id: c.contact_id, channel: 'zalo_oa', body: 'Dạ giá 200k ạ' });
    expect(r.data.status).toBe('sent');
    const call = oaCalls.filter((x) => x.url.endsWith('/message/cs')).at(-1)!;
    expect(call.body).toEqual({ recipient: { user_id: 'zu1' }, message: { text: 'Dạ giá 200k ạ' } });
    expect(call.headers.access_token).toBe('AT-authorization_code');
    oaErr = -230;
    r = await t.api.post('/api/messages', { contact_id: c.contact_id, channel: 'zalo_oa', body: 'Alo' });
    expect(r.data.status).toBe('failed');
    expect(r.data.error).toContain('7 ngày');
    oaErr = 0;
  });

  it('refreshes an expired token once and retries the send', async () => {
    const c = t.app.db.get(`SELECT contact_id FROM messages WHERE location_id = ? AND channel = 'zalo_oa'`, loc);
    oaErr = -216;
    const real = fakeFetch;
    t.app.services.channelFetch = async (u: string, i?: RequestInit) => {
      if (u.endsWith('/access_token')) oaErr = 0;
      return real(u, i);
    };
    const r = await t.api.post('/api/messages', { contact_id: c.contact_id, channel: 'zalo_oa', body: 'Thử lại' });
    expect(r.data.status).toBe('sent');
    expect(oaCalls.filter((x) => x.url.endsWith('/message/cs')).at(-1)!.headers.access_token).toBe('AT-refresh_token');
    t.app.services.channelFetch = fakeFetch;
  });

  it('shows replies typed in the OA manager as sent', async () => {
    const b = { app_id: APP_ID, event_name: 'oa_send_text', sender: { id: '555' }, recipient: { id: 'zu1' }, message: { msg_id: 'oa9', text: 'Trả lời từ OA' }, timestamp: String(Date.now()) };
    expect((await event(b)).status).toBe(200);
    expect(t.app.db.get(`SELECT status FROM messages WHERE location_id = ? AND channel = 'zalo_oa' AND body = 'Trả lời từ OA'`, loc).status).toBe('sent');
  });
});
