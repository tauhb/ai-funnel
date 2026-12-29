import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { retry } from '../server/services/anthropic.js';
import { AI_TRANSFER_TEXT, defaultAllowed, isLocalAddress, processingOf, subprocessors } from '../server/services/ai-transfer.js';
import { DISCLOSURE_VARIANTS, aiSendKind, ensureVoiceDisclosure, hasDisclosure, withAiDisclosure } from '../server/services/ai-disclosure.js';
import { pushMode, relayUrl } from '../server/modules/app-push.js';
import { sellableProblems } from '../server/services/sellable-check.js';

/**
 * AI Funnel compliance: consent before personal data goes to an AI provider abroad (only a person of the business may give it, asked
 * once at first login), the AI notice on messages an AI sends on its own (once per conversation), the /license page (AGPL) and no
 * default push relay. Runs with PGHL_VN_COMPLIANCE=1 (the Vietnamese default: consent off) while the server texts stay German.
 * The cloud signup (box ticked or not) is in ai-consent-signup.test.ts.
 */
const calls: { url: string; body: any }[] = [];
const fake = (async (url: string, init: any = {}) => {
  calls.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null });
  return new Response(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'Gerne, Dienstag passt.' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200, headers: { 'content-type': 'application/json' } });
}) as unknown as typeof fetch;

const KEY = 'sk-ant-api03-testkey-abcdefghijklmnopqrstuvwxyz0123';
const prevEnv = { vn: process.env.PGHL_VN_COMPLIANCE, src: process.env.PGHL_SOURCE_URL };
let t: Awaited<ReturnType<typeof startTestApp>>;
let A = '';
let B = '';
let contactId = '';
let convId = '';
const suggest = () => t.api.post('/api/ai/suggest', { conversation_id: convId, instruction: 'Termin anbieten' });

/** A second browser: logs a team user in and calls the API with its own cookie (the shared t.api stays the admin = the operator). */
type As = (method: string, path: string, body?: unknown, loc?: string) => Promise<{ status: number; data: any }>;
async function login(email: string, password: string): Promise<As> {
  const r = await fetch(`${t.base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pghl': '1' }, body: JSON.stringify({ email, password }) });
  expect(r.status).toBe(200);
  const cookie = r.headers.get('set-cookie')!.split(';')[0];
  return async (method, path, body, loc = A) => {
    const res = await fetch(t.base + path, { method, headers: { 'content-type': 'application/json', 'x-pghl': '1', cookie, 'x-location-id': loc }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
}
let owner: As;
let staff: As;

beforeAll(async () => {
  process.env.PGHL_VN_COMPLIANCE = '1';
  process.env.PGHL_SOURCE_URL = 'https://git.example.com/firma/ai-funnel';
  retry.ms = 1;
  t = await startTestApp();
  t.app.services.aiFetch = fake;
  await t.setup();
  A = t.api.location;
  B = (await t.api.post('/api/locations', { name: 'Zweite Firma' })).data.id;
  expect((await t.api.put('/api/ai/settings', { api_key: KEY, enabled: true })).status).toBe(200);
  contactId = (await t.api.post('/api/contacts', { first_name: 'Anna', last_name: 'Beispiel', email: 'anna@kunde.example' })).data.id;
  const u = new URL((await t.api.get('/api/settings/inbound')).data.email);
  await t.api.raw(u.pathname + u.search, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: 'Anna <anna@kunde.example>', subject: 'Website', text: 'Was kostet eine Website?' }) });
  await t.app.events.flush();
  convId = (await t.api.get('/api/conversations?q=anna@kunde.example')).data[0].id;
  // A person of the business with the area "settings", and one without it.
  expect((await t.api.post('/api/users', { email: 'chu@firma.example', name: 'Chủ Doanh Nghiệp', password: 'geheim12345', role: 'member', locations: [A] })).status).toBe(200);
  expect((await t.api.post('/api/users', { email: 'nv@firma.example', name: 'Nhân Viên', password: 'geheim12345', role: 'member', locations: [A], permissions: ['dashboard', 'contacts', 'conversations'] })).status).toBe(200);
  owner = await login('chu@firma.example', 'geheim12345');
  staff = await login('nv@firma.example', 'geheim12345');
});
afterAll(async () => {
  await t.close();
  for (const [k, v] of [['PGHL_VN_COMPLIANCE', prevEnv.vn], ['PGHL_SOURCE_URL', prevEnv.src]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
beforeEach(() => {
  calls.length = 0;
  t.api.setLocation(A);
});

describe('processing location and default (pure)', () => {
  it('classes providers and decides the default per mode', () => {
    expect(processingOf({ provider: 'anthropic' }).where).toBe('foreign');
    expect(processingOf({ provider: 'ollama', baseUrl: 'http://127.0.0.1:11434' }).where).toBe('self_hosted');
    expect(processingOf({ provider: 'ollama', baseUrl: 'https://llm.example.com' }).where).toBe('foreign');
    expect(processingOf({ provider: 'custom', options: { processing: 'domestic' } }).where).toBe('domestic');
    expect(isLocalAddress('http://192.168.1.20:8080')).toBe(true);
    expect(isLocalAddress('https://api.openai.com')).toBe(false);
    expect(defaultAllowed({})).toBe(true); // self-hosted upstream: unchanged
    expect(defaultAllowed({ PGHL_CLOUD_MODE: '1' })).toBe(false);
    expect(defaultAllowed({ PGHL_VN_COMPLIANCE: '1' })).toBe(false);
    expect(defaultAllowed({ PGHL_CLOUD_MODE: '1', PGHL_AI_CONSENT_DEFAULT: 'on' })).toBe(true);
  });

  it('derives the sub-processor list from the catalogue, main providers first', async () => {
    const list = subprocessors();
    expect(list.slice(0, 4).map((s) => `${s.name} (${s.country})`)).toEqual(['Anthropic (Hoa Kỳ)', 'OpenAI (Hoa Kỳ)', 'Google (Hoa Kỳ)', 'Composio (Hoa Kỳ)']);
    expect(list.map((s) => s.name)).toContain('DeepSeek');
    expect(list.some((s) => s.providers.includes('ollama') || s.providers.includes('custom'))).toBe(false);
    const page = await t.api.raw('/legal/subprocessors');
    expect(page.status).toBe(200);
    const html = await page.text();
    for (const n of ['Anthropic', 'OpenAI', 'Google', 'Composio', 'MCP', 'Gửi email', 'Resend', 'Postmark', 'Amazon SES', 'Brevo', 'Mailgun', 'SMTP']) expect(html).toContain(n);
    expect((await (await t.api.raw('/api/public/subprocessors')).json()).subprocessors.length).toBe(list.length);
  });
});

describe('consent: who may give it', () => {
  it('blocks the AI call without consent, with a link and nothing sent out', async () => {
    const s = (await t.api.get('/api/ai-consent')).data;
    expect(s).toMatchObject({ allowed: false, decided: false, default_allowed: false, granted: null });
    expect(s.text.version).toBe(AI_TRANSFER_TEXT.version);
    expect(s.providers.map((p: any) => p.provider)).toContain('anthropic');

    const r = await suggest();
    expect(r.status).toBe(451);
    expect(r.data).toMatchObject({ code: 'ai_consent_required', consent_url: '/app/settings/ai-consent' });
    expect(calls).toHaveLength(0);
    expect((await t.api.get('/api/ai/settings')).data.consent_required).toBe(true);
  });

  it('lets local engines through without consent', () => {
    const svc = t.app.services.aiTransfer;
    expect(svc.check(A, { provider: 'ollama', baseUrl: 'http://localhost:11434' })).toBeNull();
    expect(svc.check(A, { provider: 'lmstudio', baseUrl: 'http://10.0.0.5:1234' })).toBeNull();
    expect(svc.check(A, { provider: 'openai' })?.message).toBeTruthy();
  });

  it('never lets the operator / agency admin consent for a client, also not on support access', async () => {
    const s = (await t.api.get('/api/ai-consent')).data;
    expect(s).toMatchObject({ can_grant: false, cannot: 'operator', prompt: null });
    const g = await t.api.post('/api/ai-consent/grant', { confirm: true, text_version: AI_TRANSFER_TEXT.version });
    expect(g.status).toBe(403);
    expect(g.data.code).toBe('ai_consent_not_allowed');
    expect((await t.api.post('/api/ai-consent/later', {})).status).toBe(403);
    expect(t.app.services.aiTransfer.allowed(A)).toBe(false);
  });

  it('asks a member without "settings" nothing and tells them to ask the admin', async () => {
    const s = (await staff('GET', '/api/ai-consent')).data;
    expect(s).toMatchObject({ can_grant: false, cannot: 'no_settings', prompt: null, reask_due: false });
    expect(s.cannot_message).toContain('Quản trị viên chưa bật AI cho doanh nghiệp');
    expect((await staff('POST', '/api/ai-consent/grant', { confirm: true, text_version: AI_TRANSFER_TEXT.version })).status).toBe(403);
  });

  it('asks the business once at first login; "Để sau" keeps AI off and re-asks only on AI use, at most weekly', async () => {
    expect((await owner('GET', '/api/ai-consent')).data).toMatchObject({ can_grant: true, prompt: 'first', reask_due: false });
    const later = await owner('POST', '/api/ai-consent/later', {});
    expect(later.status).toBe(200);
    expect(later.data).toMatchObject({ allowed: false, prompt: null, reask_due: false });
    expect((await owner('GET', '/api/ai-consent')).data.prompt).toBeNull(); // not again at the next login
    t.app.db.run('UPDATE ai_consent_prompts SET shown_at = ? WHERE location_id = ?', new Date(Date.now() - 8 * 86400_000).toISOString(), A);
    expect((await owner('GET', '/api/ai-consent')).data).toMatchObject({ prompt: null, reask_due: true });
    await owner('POST', '/api/ai-consent/later', {});
    expect((await owner('GET', '/api/ai-consent')).data.reask_due).toBe(false);
    expect(t.app.services.aiTransfer.allowed(A)).toBe(false);
  });

  it('needs the unticked confirmation and the current text, then allows and logs who, when, where from', async () => {
    expect((await owner('POST', '/api/ai-consent/grant', { text_version: AI_TRANSFER_TEXT.version })).status).toBe(400);
    expect((await owner('POST', '/api/ai-consent/grant', { confirm: true, text_version: 'alt-v0' })).status).toBe(409);
    const g = await owner('POST', '/api/ai-consent/grant', { confirm: true, text_version: AI_TRANSFER_TEXT.version });
    expect(g.status).toBe(200);
    expect(g.data).toMatchObject({ allowed: true, decided: true, granted: { by: 'Chủ Doanh Nghiệp', source: 'app' }, prompt: null });

    const r = await suggest();
    expect(r.status).toBe(200);
    expect(calls).toHaveLength(1);

    // the refused call is in the AI usage log, not in the consent log
    expect(t.app.db.get<any>("SELECT COUNT(*) AS n FROM ai_calls WHERE location_id = ? AND status = 'blocked'", A).n).toBeGreaterThan(0);
    const row = t.app.db.get<any>("SELECT * FROM ai_consent_log WHERE location_id = ? AND action = 'grant'", A);
    expect(row).toMatchObject({ text_version: AI_TRANSFER_TEXT.version, user_id: expect.any(String), source: 'app' });
    expect(JSON.parse(row.providers).length).toBeGreaterThan(0);
    expect(row.ip).toBeTruthy();
    // the log is append-only
    expect(() => t.app.db.run("UPDATE ai_consent_log SET action = 'grant' WHERE id = ?", row.id)).toThrow();
  });

  it('keeps sub-accounts apart: B is not allowed by A’s consent and nobody of A can change B', async () => {
    t.api.setLocation(B);
    expect((await t.api.get('/api/ai-consent')).data.allowed).toBe(false);
    expect(t.app.services.aiTransfer.allowed(B)).toBe(false);
    // a body naming another sub-account changes nothing: every route works on the sub-account of the request
    await owner('POST', '/api/ai-consent/withdraw', { location_id: B }, A).then((r) => expect(r.status).toBe(200));
    await owner('POST', '/api/ai-consent/grant', { confirm: true, text_version: AI_TRANSFER_TEXT.version }, A);
    // A's owner is no member of B: the request for B is refused before the route
    expect((await owner('POST', '/api/ai-consent/grant', { confirm: true, text_version: AI_TRANSFER_TEXT.version }, B)).status).toBe(403);
    expect((await owner('GET', '/api/ai-consent', undefined, B)).status).toBe(403);
    expect(t.app.services.aiTransfer.allowed(B)).toBe(false);
    expect(t.app.db.get<any>('SELECT COUNT(*) AS n FROM ai_consent_log WHERE location_id = ?', B).n).toBe(0);
  });

  it('asks once more after a new text version; the earlier consent stays valid meanwhile', async () => {
    // as if the consent and the answers were given to the previous text
    t.app.db.run("UPDATE ai_transfer_settings SET text_version = 'vn-ai-transfer-old' WHERE location_id = ?", A);
    t.app.db.run("UPDATE ai_consent_prompts SET text_version = 'vn-ai-transfer-old' WHERE location_id = ?", A);
    const s = (await owner('GET', '/api/ai-consent')).data;
    expect(s).toMatchObject({ allowed: true, outdated: true, prompt: 'version' });
    expect((await staff('GET', '/api/ai-consent')).data.prompt).toBeNull();
    await owner('POST', '/api/ai-consent/later', {});
    expect((await owner('GET', '/api/ai-consent')).data).toMatchObject({ allowed: true, prompt: null });
    expect((await suggest()).status).toBe(200);
    const g = await owner('POST', '/api/ai-consent/grant', { confirm: true, text_version: AI_TRANSFER_TEXT.version });
    expect(g.data).toMatchObject({ outdated: false, accepted_version: AI_TRANSFER_TEXT.version });
  });

  it('withdrawal: only the business, and it blocks the very next call', async () => {
    expect((await t.api.post('/api/ai-consent/withdraw', {})).status).toBe(403);
    expect((await staff('POST', '/api/ai-consent/withdraw', {})).status).toBe(403);
    expect((await owner('POST', '/api/ai-consent/withdraw', {})).status).toBe(200);
    const r = await suggest();
    expect(r.status).toBe(451);
    expect(calls).toHaveLength(0);
    const s = (await owner('GET', '/api/ai-consent')).data;
    expect(s.log[0]).toMatchObject({ action: 'withdraw', source: 'app' });
    expect(s.prompt).toBeNull(); // answered before: no new login question, only the re-ask on AI use
  });
});

describe('AI notice: once per conversation, only on automatic AI messages', () => {
  const send = (body: Record<string, unknown>) => t.api.post('/api/messages', { contact_id: contactId, channel: 'email', subject: 'Angebot', ...body });
  const stored = (id: string) => t.app.db.get<any>('SELECT * FROM messages WHERE id = ?', id);

  it('classifies who sent: AI on its own, an approved AI draft, a person', () => {
    expect(aiSendKind({ via: 'agent' })).toBe('auto');
    expect(aiSendKind({ via: 'agent', aiReviewed: true })).toBe('assisted');
    expect(aiSendKind({ via: 'api_key', body: { ai_generated: true } })).toBe('auto');
    expect(aiSendKind({ via: 'session', body: { ai_assisted: true } })).toBe('assisted');
    expect(aiSendKind({ via: 'session', body: {} })).toBeNull();
  });

  it('first AI message has the sentence, the second not; a person’s message never', async () => {
    const one = stored((await send({ body: 'Chào chị, đây là báo giá.', ai_generated: true })).data.id);
    expect(one.ai_generated).toBe(1);
    expect(one.body.startsWith('Đây là trợ lý AI của')).toBe(true);
    expect(one.body).toContain('Chào chị, đây là báo giá.');
    const two = stored((await send({ body: 'Chị cần thêm gì không?', ai_generated: true })).data.id);
    expect(two.ai_generated).toBe(1);
    expect(hasDisclosure(two.body)).toBe(false);
    expect(two.body).toBe('Chị cần thêm gì không?');
  });

  it('comes back after a person handled the thread and the AI takes over again', async () => {
    const human = stored((await send({ body: 'Tôi là Lan, tôi gọi lại chị nhé.' })).data.id);
    expect(human).toMatchObject({ ai_generated: 0, ai_assisted: 0, body: 'Tôi là Lan, tôi gọi lại chị nhé.' });
    const back = stored((await send({ body: 'Lịch hẹn đã được xác nhận.', ai_generated: true })).data.id);
    expect(hasDisclosure(back.body)).toBe(true);
    expect(hasDisclosure(stored((await send({ body: 'Hẹn gặp chị.', ai_generated: true })).data.id).body)).toBe(false);
  });

  it('comes back after 30 days without an AI message', async () => {
    t.app.db.run('UPDATE ai_disclosure_threads SET last_ai_at = ? WHERE conversation_id = ?', new Date(Date.now() - 31 * 86400_000).toISOString(), convId);
    expect(hasDisclosure(stored((await send({ body: 'Chào chị, lâu rồi không gặp.', ai_generated: true })).data.id).body)).toBe(true);
  });

  it('records an AI draft a person sent, without a notice', async () => {
    const d = stored((await send({ body: 'Bản nháp đã duyệt.', ai_assisted: true })).data.id);
    expect(d).toMatchObject({ ai_generated: 0, ai_assisted: 1, body: 'Bản nháp đã duyệt.' });
  });

  it('keeps threads apart per channel and names the AI as e-mail sender', async () => {
    // the approved draft counts as a person's message in the thread
    expect(t.app.services.aiDisclosure.due(A, { conversationId: convId, channel: 'email' })).toBe(true);
    expect(hasDisclosure(stored((await send({ body: 'Cảm ơn chị.', ai_generated: true })).data.id).body)).toBe(true);
    expect(t.app.services.aiDisclosure.due(A, { conversationId: convId, channel: 'email' })).toBe(false);
    expect(t.app.services.aiDisclosure.due(A, { conversationId: convId, channel: 'sms' })).toBe(true);
    expect(t.app.services.aiDisclosure.senderName(A)).toMatch(/\(Trợ lý AI\)$/);
  });

  it('only offers the safe wordings and never doubles the notice', async () => {
    expect((await t.api.put('/api/ai-consent/disclosure', { variant: 2 })).status).toBe(200);
    expect((await t.api.put('/api/ai-consent/disclosure', { variant: 99 })).status).toBe(400);
    const once = withAiDisclosure('Hallo', { channel: 'sms', text: DISCLOSURE_VARIANTS.vi[0].replace('{brand}', 'X') });
    expect(withAiDisclosure(once, { channel: 'sms', text: DISCLOSURE_VARIANTS.vi[0].replace('{brand}', 'X') })).toBe(once);
    const chat = withAiDisclosure('🤖 Chào bạn', { channel: 'chat', text: 'Đây là trợ lý AI của X.' });
    expect(chat).toBe('🤖 Đây là trợ lý AI của X.\nChào bạn');
  });

  it('takes an own sentence that names the AI, sends it once and refuses one that hides it', async () => {
    const own = 'Chào bạn, mình là Mộc & AI của tiệm.';
    for (const text of ['', 'Chào bạn, mình là Mộc.', 'Ai cần hỏi gì cứ nhắn nhé.', 'Mình là người thật, không phải AI.', `AI ${'a'.repeat(200)}`]) expect((await t.api.put('/api/ai-consent/disclosure', { text })).status).toBe(400);
    const r = await t.api.put('/api/ai-consent/disclosure', { text: `  ${own} ` });
    expect(r.data.disclosure).toMatchObject({ variant: -1, own });
    t.app.db.run('DELETE FROM ai_disclosure_threads WHERE conversation_id = ?', convId);
    expect(stored((await send({ body: 'Áo còn size M ạ.', ai_generated: true })).data.id).body.startsWith(own)).toBe(true);
    expect(stored((await send({ body: 'Mình giữ hàng nhé.', ai_generated: true })).data.id).body).toBe('Mình giữ hàng nhé.');
    const mail = withAiDisclosure('<p>Hi</p>', { channel: 'email', isHtml: true, text: own });
    expect(withAiDisclosure(mail, { channel: 'email', isHtml: true, text: own })).toBe(mail);
    // back to a given sentence keeps the own one for later; the other business is untouched
    expect((await t.api.put('/api/ai-consent/disclosure', { variant: 0 })).data.disclosure).toMatchObject({ variant: 0, own });
    expect(t.app.services.aiDisclosure.text(B)).toMatch(/^Đây là trợ lý AI/);
  });

  it('voice greetings always say they are an AI', () => {
    expect(ensureVoiceDisclosure('Hallo, wie kann ich helfen?')).not.toBe('Hallo, wie kann ich helfen?');
    const own = 'Hallo, hier ist der KI-Assistent der Firma.';
    expect(ensureVoiceDisclosure(own)).toBe(own);
  });
});

describe('open-source licence', () => {
  it('serves /license with licence, attribution and the source link', async () => {
    const r = await t.api.raw('/license');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('text/html');
    const html = await r.text();
    expect(html).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
    expect(html).toContain('HyperLevel');
    expect(html).toContain('https://git.example.com/firma/ai-funnel');
    expect(html).toContain('Công ty TNHH Rainmaker Genius');
    const v = (await t.api.get('/api/version')).data;
    expect(v.license).toMatchObject({ license: 'AGPL-3.0-only', source_url: 'https://git.example.com/firma/ai-funnel' });
  });

  it('is linked from the menu, settings, the home pages and the Android app', () => {
    for (const f of ['web/src/shell2/Shell2.tsx', 'server/services/landing-page.ts', 'web/src/shell2/LicenseCard.tsx', 'server/services/cloud-pages.ts', 'android/app/src/main/java/org/gohigh/android/ui/settings/SettingsScreen.kt']) {
      expect(readFileSync(f, 'utf8'), f).toContain('/license');
    }
    expect(readFileSync('web/src/shell2/settings-model.ts', 'utf8')).toContain("'license'");
  });
});

describe('push relay and start-up check', () => {
  it('has no default relay: native push is off until one is set', () => {
    expect(relayUrl({})).toBe('');
    expect(pushMode({})).toBe('off');
    expect(pushMode({ PGHL_PUSH_RELAY_URL: 'https://push.example.com' })).toBe('relay');
    expect(pushMode({ PGHL_PUSH_MODE: 'off', PGHL_PUSH_RELAY_URL: 'https://push.example.com' })).toBe('off');
  });

  it('lists what a sold instance still lacks', () => {
    expect(sellableProblems({})).toEqual([]);
    const p = sellableProblems({ PGHL_CLOUD_MODE: '1', PGHL_PUSH_RELAY_URL: 'https://gohyperlevel.com' }).join('\n');
    expect(p).not.toContain('PGHL_SOURCE_URL'); // the public repository ships as default
    expect(p).not.toContain('PGHL_COMPANY_NAME'); // the company name ships as default
    expect(p).toContain('gohyperlevel');
  });
});
