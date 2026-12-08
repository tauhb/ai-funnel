import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocation } from '../server/modules/core.js';
import { runTick } from '../server/services/campaign-run.js';
import { inactiveLocations, tenantActive } from '../server/services/tenant-gate.js';
import { startTestApp } from './helpers.js';

/** AI Funnel #12: background jobs skip deleted / suspended / expired cloud customers; no-op outside cloud mode. */
const iso = () => new Date().toISOString();

describe('tenant gate (cloud mode)', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  const locs: Record<string, string> = {};
  beforeAll(async () => {
    t = await startTestApp({ cloudMode: true });
    const db = t.app.db;
    const tenant = (name: string, extra: Record<string, unknown> = {}) => {
      const loc = createLocation(db, name).id as string;
      const tid = `tn_${name}`;
      db.insert('cloud_tenants', { id: tid, name, slug: name.toLowerCase(), location_id: loc, created_at: iso(), updated_at: iso(), ...extra });
      db.insert('cloud_locations', { location_id: loc, tenant_id: tid, created_at: iso() });
      locs[name] = loc;
      return tid;
    };
    tenant('Active');
    tenant('Expired', { read_only_since: iso() });
    tenant('Gone', { deleted_at: iso() });
    tenant('Due', { deletion_at: new Date(Date.now() - 1000).toISOString() });
    const susp = tenant('Suspended');
    db.insert('cloud_abuse_flags', { tenant_id: susp, suspended_at: iso(), suspend_reason: 'test', updated_at: iso() });
    locs.Own = createLocation(db, 'Operator').id;
  });
  afterAll(() => t.close());

  it('knows which sub-accounts are inactive', () => {
    expect(tenantActive(t.app, locs.Active)).toBe(true);
    expect(tenantActive(t.app, locs.Own)).toBe(true);
    for (const n of ['Expired', 'Gone', 'Due', 'Suspended']) expect(tenantActive(t.app, locs[n]), n).toBe(false);
    expect(inactiveLocations(t.app).size).toBe(4);
  });

  it('the campaign job leaves scheduled campaigns of inactive customers alone', async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    for (const n of ['Active', 'Expired', 'Suspended']) t.app.db.insert('campaigns', { id: `c_${n}`, location_id: locs[n], name: n, status: 'scheduled', scheduled_at: past, created_at: iso(), updated_at: iso() });
    await runTick(t.app);
    const st = (n: string) => t.app.db.get<{ status: string }>('SELECT status FROM campaigns WHERE id = ?', `c_${n}`)!.status;
    expect(st('Active')).not.toBe('scheduled');
    expect(st('Expired')).toBe('scheduled');
    expect(st('Suspended')).toBe('scheduled');
  });
});

describe('tenant gate (self-hosted)', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    t = await startTestApp();
  });
  afterAll(() => t.close());
  it('is a no-op', () => {
    expect(tenantActive(t.app, 'anything')).toBe(true);
    expect(inactiveLocations(t.app).size).toBe(0);
  });
});
