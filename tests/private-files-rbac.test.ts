import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { capabilityFor, cleanPermissions, hasCapability, tenantRole } from '../server/core/permissions.js';
import { checkFileToken, fileToken } from '../server/core/private-files.js';
import { startTestApp } from './helpers.js';
import { client } from './security-fixtures.js';

/** VN compliance, wave 2 (docs/tuan-thu-dot2-file-rbac.md): private files of the media library (#8) and OWNER/ADMIN/MEMBER with export/bulk_send (#11). */

const PDF = `data:application/pdf;base64,${Buffer.from('%PDF-1.4\n%secret contract\n').toString('base64')}`;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('roles and capabilities (pure)', () => {
  it('maps the internal model to OWNER / ADMIN / MEMBER', () => {
    expect(tenantRole({ role: 'admin', permissions: null })).toBe('OWNER');
    expect(tenantRole({ role: 'member', permissions: null }, 'owner')).toBe('OWNER');
    expect(tenantRole({ role: 'member', permissions: null })).toBe('ADMIN');
    expect(tenantRole({ role: 'member', permissions: ['contacts', 'settings'] })).toBe('ADMIN');
    expect(tenantRole({ role: 'member', permissions: ['contacts'] })).toBe('MEMBER');
  });
  it('gives export and bulk_send to OWNER/ADMIN, to a MEMBER only when granted', () => {
    expect(hasCapability({ role: 'admin' }, 'export')).toBe(true);
    expect(hasCapability({ role: 'member', permissions: null }, 'bulk_send')).toBe(true);
    expect(hasCapability({ role: 'member', permissions: ['contacts'] }, 'export')).toBe(false);
    expect(hasCapability({ role: 'member', permissions: ['contacts', 'export'] }, 'export')).toBe(true);
    expect(hasCapability({ role: 'member', permissions: ['contacts', 'export'] }, 'bulk_send')).toBe(false);
    expect(cleanPermissions(['contacts', 'export', 'bulk_send', 'nonsense'])).toEqual(['contacts', 'export', 'bulk_send', 'tasks']);
  });
  it('knows which routes are exports and bulk sends', () => {
    expect(capabilityFor('GET', '/api/contacts/export.csv')).toBe('export');
    expect(capabilityFor('POST', '/api/reports/export.csv')).toBe('export');
    expect(capabilityFor('GET', '/api/contacts/abc/privacy-export')).toBe('export');
    expect(capabilityFor('POST', '/api/campaigns/abc/send')).toBe('bulk_send');
    expect(capabilityFor('POST', '/api/reviews/request/bulk')).toBe('bulk_send');
    expect(capabilityFor('GET', '/api/contacts')).toBeUndefined();
    expect(capabilityFor('POST', '/api/campaigns/abc/test')).toBeUndefined();
  });
});

describe('private files and capabilities over HTTP', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let other = '';
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
    other = (await t.api.post('/api/locations', { name: 'Andere Firma' })).data.id;
  });
  afterAll(async () => t.close());

  const login = async (email: string, permissions: string[] | null, location: string) => {
    expect((await t.api.post('/api/users', { email, password: 'passwort-1', locations: [location], permissions })).status).toBe(200);
    const c = client(t.base, { 'x-pghl': '1', 'x-location-id': location });
    expect((await c('POST', '/api/auth/login', { email, password: 'passwort-1' })).status).toBe(200);
    return c;
  };

  it('serves a private file only to its sub-account or with a fresh signed link; public pictures stay public', async () => {
    const priv = await t.api.post('/api/uploads', { name: 'vertrag.pdf', data: PDF, visibility: 'private' });
    expect(priv.status).toBe(200);
    expect(priv.data.visibility).toBe('private');
    const file = priv.data.file as string;
    expect(priv.data.url).toMatch(new RegExp(`/uploads/${file}\\?t=\\d+\\.`));

    // No login, no token → 401.
    const anon = await fetch(`${t.base}/uploads/${file}`);
    expect(anon.status).toBe(401);
    // The owner's session → 200, never in a shared cache.
    const own = await t.api.get(`/uploads/${file}`);
    expect(own.status).toBe(200);
    expect(own.headers.get('cache-control')).toBe('private, no-store');
    // The signed link works without a cookie.
    const signed = await fetch(priv.data.url.replace('http://localhost', t.base));
    expect(signed.status).toBe(200);
    expect(await signed.text()).toContain('secret contract');
    // Expired or tampered token → 403.
    const old = fileToken(t.app, file, Date.now() - 60 * 60_000);
    expect(checkFileToken(t.app, file, old)).toBe('expired');
    expect((await fetch(`${t.base}/uploads/${file}?t=${old}`)).status).toBe(403);
    expect((await fetch(`${t.base}/uploads/${file}?t=${fileToken(t.app, 'other.pdf')}`)).status).toBe(403);
    // A login of another tenant → 404 (not even the existence leaks).
    const stranger = await login('fremd@example.com', null, other);
    const r = await stranger('GET', `/uploads/${file}`);
    expect(r.status).toBe(404);
    expect(r.text).not.toContain('secret contract');
    // No resized public copy of a private file.
    expect((await fetch(`${t.base}/uploads-opt/320/${file}`)).status).toBe(404);

    // Public pictures (funnels, e-mails): permanent link, public cache – as before.
    const pub = await t.api.post('/api/uploads', { name: 'logo.png', data: PNG });
    expect(pub.data.visibility).toBe('public');
    expect(pub.data.url).toBe(`http://localhost/uploads/${pub.data.file}`);
    const p = await fetch(`${t.base}/uploads/${pub.data.file}`);
    expect(p.status).toBe(200);
    expect(p.headers.get('cache-control')).toContain('public');

    // The media library can switch a file to private; the list hands out signed links.
    expect((await t.api.patch(`/api/uploads/${pub.data.id}`, { visibility: 'private' })).data.visibility).toBe('private');
    expect((await fetch(`${t.base}/uploads/${pub.data.file}`)).status).toBe(401);
    const list = (await t.api.get('/api/uploads')).data as any[];
    expect(list.find((u) => u.id === pub.data.id).url).toMatch(/\?t=/);
  });

  it('MEMBER cannot export or bulk-send; ADMIN and OWNER can; a granted MEMBER can export', async () => {
    const loc = t.api.location;
    await t.api.post('/api/contacts', { email: 'kunde@example.com', first_name: 'Kunde' });
    const camp = (await t.api.post('/api/campaigns', { name: 'Newsletter', channel: 'email', subject: 'Hallo', body: 'Text' })).data;

    const member = await login('member@example.com', ['contacts', 'campaigns'], loc);
    expect((await member('GET', '/api/contacts')).status).toBe(200);
    expect((await member('GET', '/api/contacts/export.csv')).status).toBe(403);
    expect((await member('POST', `/api/campaigns/${camp.id}/send`, {})).status).toBe(403);

    const granted = await login('export@example.com', ['contacts', 'export'], loc);
    expect((await granted('GET', '/api/contacts/export.csv')).status).toBe(200);

    const admin = await login('admin@example.com', ['contacts', 'campaigns', 'settings'], loc);
    const csv = await admin('GET', '/api/contacts/export.csv');
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('kunde@example.com');
    expect((await admin('POST', `/api/campaigns/${camp.id}/send`, {})).status).not.toBe(403);

    // OWNER (the instance admin) as before.
    expect((await t.api.get('/api/contacts/export.csv')).status).toBe(200);
    // The team list names the roles.
    const users = (await t.api.get('/api/users')).data as any[];
    expect(Object.fromEntries(users.map((u) => [u.email, u.tenant_role]))).toMatchObject({ 'chef@example.com': 'OWNER', 'member@example.com': 'MEMBER', 'admin@example.com': 'ADMIN' });
  });
});
