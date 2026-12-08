import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { KEY, WHSEC, browser, createStripe } from './cloud-fakes.js';
import { AI_TRANSFER_TEXT, DP_TERMS_TEXT } from '../server/services/ai-transfer.js';

/**
 * AI Funnel: the cloud signup has ONE required box (all legal texts + the data-processing confirmation). The AI consent is not asked
 * there: the account works, foreign AI stays off and the owner is asked once inside the app (modules/ai-consent.ts). The operator can
 * never consent for a customer.
 */
const stripe = createStripe();
const mails: { to: string; subject: string; text: string }[] = [];
const prev = process.env.PGHL_VN_COMPLIANCE;
let t: Awaited<ReturnType<typeof startTestApp>>;

beforeAll(async () => {
  process.env.PGHL_VN_COMPLIANCE = '1';
  stripe.install();
  t = await startTestApp({ cloudMode: true });
  await t.setup();
  t.app.services.cloudMailer = async (_loc: unknown, mail: any) => {
    mails.push(mail);
    return { status: 'logged' };
  };
  t.app.services.cloudFormMinMs = 0;
  expect((await t.api.put('/api/saas/settings', { secret_key: KEY, webhook_secret: WHSEC })).status).toBe(200);
});
afterAll(async () => {
  stripe.uninstall();
  await t.close();
  if (prev === undefined) delete process.env.PGHL_VN_COMPLIANCE;
  else process.env.PGHL_VN_COMPLIANCE = prev;
});

async function signUp(email: string, extra: Record<string, string>) {
  const b = browser(t.base);
  const page = await b.get('/start?plan=team');
  const tok = /name="t" value="([^"]+)"/.exec(page.text)![1];
  const r = await b.form('/start', { plan: 'team', interval: 'month', company: `Cty ${email}`, name: 'Nguyễn Văn An', email, password: 'geheim1234', accept: '1', business: '1', t: tok, via: 'email', ...extra });
  expect(r.status, r.text.slice(0, 300)).toBe(200);
  const mail = [...mails].reverse().find((m) => m.to === email)!;
  const link = /(https?:\/\/\S+\/start\/verify\/\S+)/.exec(mail.text)![1].replace(/^https?:\/\/[^/]+/, '');
  const go = await b.form(link, {});
  expect(go.status, go.text.slice(0, 200)).toBe(303);
  const sid = go.location.split('/').pop()!;
  stripe.complete(sid);
  expect((await b.get(`/start/done?session_id=${sid}`)).location).toBe('/app');
  const me = (await b.api('GET', '/api/me')).data;
  const loc = me.locations[0].id as string;
  return { b, loc, h: { 'x-location-id': loc }, userId: me.user.id as string };
}

describe('AI consent at the cloud signup', () => {
  it('shows exactly one checkbox: required, covering the legal texts and the data-processing confirmation, no AI box', async () => {
    const page = (await browser(t.base).get('/start?plan=team')).text;
    const boxes = page.match(/<input type="checkbox"[^>]*>/g) ?? [];
    expect(boxes).toEqual(['<input type="checkbox" name="accept" value="1" required>']);
    expect(page).toContain(DP_TERMS_TEXT.short);
    for (const doc of ['agb', 'avv', 'datenschutz']) expect(page).toContain(`href="/cloud/legal/${doc}"`);
    expect(page).not.toContain('ai_consent');
  });

  it('the one box records all legal texts and the data-processing terms; without it the signup is refused', async () => {
    const c = await signUp('mot-o@example.test', {});
    const row = t.app.db.get<any>("SELECT * FROM ai_consent_log WHERE location_id = ? AND action = 'dp_terms'", c.loc);
    expect(row).toMatchObject({ user_id: c.userId, text_version: DP_TERMS_TEXT.version, source: 'signup' });
    expect(t.app.db.get<any>("SELECT COUNT(*) AS n FROM ai_consent_log WHERE location_id = ? AND action = 'grant'", c.loc).n).toBe(0);
    const b = browser(t.base);
    const tok = /name="t" value="([^"]+)"/.exec((await b.get('/start?plan=team')).text)![1];
    const r = await b.form('/start', { plan: 'team', interval: 'month', company: 'Cty thiếu ô', email: 'thieu-o@example.test', password: 'geheim1234', business: '1', t: tok, via: 'email' });
    expect(r.status).toBe(400);
  });

  it('not ticked: the account works, foreign AI stays off, the owner is asked once and may grant', async () => {
    const c = await signUp('khong-tick@example.test', {});
    expect(t.app.services.aiTransfer.allowed(c.loc)).toBe(false);
    expect(t.app.db.get<any>("SELECT COUNT(*) AS n FROM ai_consent_log WHERE location_id = ? AND action = 'grant'", c.loc).n).toBe(0);
    expect((await c.b.api('GET', '/api/contacts', undefined, c.h)).status).toBe(200);
    expect((await c.b.api('GET', '/api/ai-consent', undefined, c.h)).data).toMatchObject({ allowed: false, can_grant: true, prompt: 'first' });

    // The operator (support access or not) cannot give it for the customer.
    t.app.db.run('UPDATE cloud_tenants SET support_until = ? WHERE location_id = ?', new Date(Date.now() + 86400_000).toISOString(), c.loc);
    t.api.setLocation(c.loc);
    const op = await t.api.post('/api/ai-consent/grant', { confirm: true, text_version: AI_TRANSFER_TEXT.version });
    expect(op.status).toBe(403);
    expect(op.data.code).toBe('ai_consent_not_allowed');
    expect(t.app.services.aiTransfer.allowed(c.loc)).toBe(false);

    const g = await c.b.api('POST', '/api/ai-consent/grant', { confirm: true, text_version: AI_TRANSFER_TEXT.version }, c.h);
    expect(g.status).toBe(200);
    expect(g.data.granted).toMatchObject({ source: 'app', by: 'Nguyễn Văn An' });
  });

  it('another tenant cannot read, grant or withdraw by guessing the sub-account id', async () => {
    const a = await signUp('tenant-a@example.test', {});
    const b = await signUp('tenant-b@example.test', {});
    expect((await b.b.api('POST', '/api/ai-consent/grant', { confirm: true, text_version: AI_TRANSFER_TEXT.version }, b.h)).status).toBe(200);
    const hb = { 'x-location-id': b.loc };
    expect((await a.b.api('GET', '/api/ai-consent', undefined, hb)).status).toBe(403);
    expect((await a.b.api('POST', '/api/ai-consent/withdraw', {}, hb)).status).toBe(403);
    expect((await a.b.api('POST', '/api/ai-consent/grant', { confirm: true, text_version: AI_TRANSFER_TEXT.version }, { 'x-location-id': a.loc })).status).toBe(200);
    expect(t.app.services.aiTransfer.allowed(b.loc)).toBe(true);
    expect(t.app.db.get<any>("SELECT COUNT(*) AS n FROM ai_consent_log WHERE location_id = ? AND action = 'withdraw'", b.loc).n).toBe(0);
  });
});
