import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { singleBusiness } from '../server/core/single-business';
import { adminHome } from '../web/src/onboarding/home';
import { shellVersion } from '../web/src/shell2/flag';
import { AGENCY_NAV2 } from '../web/src/shell2/nav2';
import { settingsKeysFor, settingsMenu, systemMenu } from '../web/src/shell2/settings-model';
import { SYSTEM_GROUP, agencyGone, ownWords, setSingleBusiness, systemEntry } from '../web/src/single-business';
import { composeSteps, visibleTours } from '../web/src/tour/catalog';
import { startTestApp } from './helpers.js';

/** AI Funnel: PGHL_SINGLE_BUSINESS=1 – one business per instance, no agency. */
vi.setConfig({ hookTimeout: 60_000 });

describe('PGHL_SINGLE_BUSINESS on the server', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  const count = () => t.app.db.get<{ n: number }>('SELECT COUNT(*) n FROM locations')!.n;
  beforeAll(async () => {
    vi.stubEnv('PGHL_SINGLE_BUSINESS', '1');
    t = await startTestApp();
    await t.setup(); // the first business is created as always
  });
  beforeEach(() => void vi.stubEnv('PGHL_SINGLE_BUSINESS', '1'));
  afterEach(() => void vi.unstubAllEnvs());
  afterAll(async () => t.close());

  it('is off unless switched on', () => {
    for (const [v, on] of [['1', true], ['true', true], ['0', false], ['', false], ['no', false]] as const) {
      vi.stubEnv('PGHL_SINGLE_BUSINESS', v);
      expect(singleBusiness(), v).toBe(on);
    }
  });

  it('tells the app', async () => {
    expect((await t.api.get('/api/me')).data.user.single_business).toBe(true);
    vi.stubEnv('PGHL_SINGLE_BUSINESS', '');
    expect((await t.api.get('/api/me')).data.user.single_business).toBe(false);
  });

  it('refuses a second business on every way to one', async () => {
    expect(count()).toBe(1);
    const user = { email: 'zwei@example.com', password: 'geheim1234' };
    for (const [path, body] of [
      ['/api/locations', { name: 'Zwei' }],
      ['/api/agency/clients', { name: 'Zwei', user }],
      ['/api/academy/sandbox', { demo: false }],
    ] as const) {
      const r = await t.api.post(path, body);
      expect(r.status, path).toBe(403);
      expect(r.data.error).toContain('một doanh nghiệp');
    }
    expect(count()).toBe(1);
    expect(t.app.db.get('SELECT 1 FROM users WHERE email = ?', user.email)).toBeUndefined();
  });

  it('keeps the sign-up page closed, even with a public plan', async () => {
    const at = new Date().toISOString();
    t.app.db.insert('saas_plans', { id: 'p1', name: 'Pro', currency: 'VND', price_month_cents: 0, active: 1, public: 1, created_at: at, updated_at: at });
    t.app.db.run(`INSERT INTO agency_settings (key, value) VALUES ('saas', '{"signup_enabled":true}') ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
    expect((await t.api.raw('/signup')).status).toBe(404);
    vi.stubEnv('PGHL_SINGLE_BUSINESS', '');
    expect((await t.api.raw('/signup')).status).toBe(200);
  });

  it('sends feedback to the business itself and leaves software errors out', async () => {
    const s = (await t.api.post('/api/feedback/settings/setup')).data;
    expect(s.support_location_id).toBe(t.api.location);
    expect(s).toMatchObject({ capture_server: false, capture_client: false });
    expect(count()).toBe(1);
    // switched on by hand it stays on
    expect((await t.api.put('/api/feedback/settings', { capture_server: true })).data.capture_server).toBe(true);
  });

  it('without the switch more businesses are fine', async () => {
    vi.stubEnv('PGHL_SINGLE_BUSINESS', '');
    expect((await t.api.post('/api/locations', { name: 'Zwei' })).status).toBe(200);
    expect(count()).toBe(2);
  });
});

describe('the app with one business', () => {
  beforeEach(() => setSingleBusiness(true));
  afterEach(() => setSingleBusiness(false));
  const me = { admin: true, can: () => true };

  it('opens on Hôm nay in the new frame, however many sub-accounts exist', () => {
    expect(adminHome([{ name: 'A' }, { name: 'B' }])).toBe('dashboard');
    expect(shellVersion({ ui_shell: 'v1' })).toBe('v2');
    setSingleBusiness(false);
    expect(adminHome([{ name: 'A' }, { name: 'B' }])).toBe('agency');
    expect(shellVersion({ ui_shell: 'v1' })).toBe('v1');
  });

  it('puts every agency tab either under Cài đặt → Hệ thống or away', () => {
    const tabs = AGENCY_NAV2.flatMap((n) => [n.route, ...(n.subs ?? []).map((s) => s.route)]);
    const gone = [...new Set(tabs.filter((r) => agencyGone(r)))].sort();
    expect(gone).toEqual(['clients', 'contacts', 'deals', 'docs', 'partner-links', 'projects', 'saas', 'snapshots', 'tasks', 'team', 'umzug'].map((x) => `agency/${x}`));
    const items = SYSTEM_GROUP.items;
    for (const r of new Set(tabs)) if (!gone.includes(r)) expect(items.map((i) => i.key), r).toContain(systemEntry(r.split('/')[1]));
    for (const i of items) if (i.route) expect(systemEntry(i.route.split('/')[1])).toBe(i.key);
    expect(agencyGone('agency')).toBe(true);
    expect(agencyGone('agency/integrations/setup')).toBe(false);
    expect(agencyGone('agency/saas?view=full')).toBe(true);
    expect(agencyGone('contacts')).toBe(false);
    setSingleBusiness(false);
    expect(agencyGone('agency/saas')).toBe(false);
  });

  it('shows Hệ thống to admins, with the backups and without the list of businesses', () => {
    const routes = SYSTEM_GROUP.items.flatMap((i) => i.route ?? []);
    const admin = settingsMenu(settingsKeysFor(true, false), routes, systemMenu());
    expect(admin.at(-1)!.items.map((i) => i.label)).toEqual(['Sao lưu', 'Thương hiệu và tên miền', 'Dịch vụ và khóa kết nối', 'Máy chủ và nhật ký']);
    expect(admin.flatMap((g) => g.items).filter((i) => i.key === 'locations')).toHaveLength(1);
    expect(settingsMenu(settingsKeysFor(false, false), [], systemMenu()).some((g) => g.key === 'system')).toBe(false);
  });

  it('drops the tours and steps about pages that are gone', () => {
    const ids = visibleTours(me).map((x) => x.id);
    for (const id of ['agency-overview', 'clients-snapshots', 'saas', 'partner-links']) expect(ids).not.toContain(id);
    for (const id of ['white-label', 'integrations', 'operations']) expect(ids).toContain(id);
    for (const tour of visibleTours(me)) for (const s of composeSteps(tour, me)) expect(agencyGone(s.route), `${tour.id}: ${s.title}`).toBe(false);
  });

  it('words its own texts without the agency', () => {
    expect(ownWords('Agency → Tích hợp → Thiết lập')).toBe('Cài đặt → Hệ thống → Tích hợp → Thiết lập');
    expect(ownWords('Khóa agency')).toBe('Khóa hệ thống');
    expect(ownWords('Agency chưa thiết lập Nango.')).toBe('Quản trị viên chưa thiết lập Nango.');
    expect(ownWords('Vui lòng hỏi Agency.')).toBe('Vui lòng hỏi quản trị viên.');
    expect(ownWords('chỉ admin agency tắt được')).toBe('chỉ admin tắt được');
    expect(ownWords('White-label trong gói Cloud Agency')).toBe('White-label trong gói Cloud Agency');
    setSingleBusiness(false);
    expect(ownWords('Khóa agency')).toBe('Khóa agency');
  });
});
