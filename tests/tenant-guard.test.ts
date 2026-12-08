import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { makeTenantGuard, tenantGuardOn } from '../server/core/tenant-guard.js';

/** AI Funnel #17: dev/staging warning for queries on tenant tables without location_id. */
describe('tenant guard', () => {
  it('is off unless asked for, and always off in production', () => {
    expect(tenantGuardOn({})).toBe(false);
    expect(tenantGuardOn({ PGHL_TENANT_GUARD: '1' })).toBe(true);
    expect(tenantGuardOn({ PGHL_TENANT_GUARD: '1', PGHL_PRODUCTION: '1' })).toBe(false);
  });

  it('reports each unscoped query once and leaves scoped ones alone', () => {
    const raw = new DatabaseSync(':memory:');
    raw.exec('CREATE TABLE contacts (id TEXT, location_id TEXT, name TEXT); CREATE TABLE users (id TEXT, name TEXT)');
    const out: string[] = [];
    const g = makeTenantGuard(raw, (s) => out.push(s));
    g.check('SELECT * FROM contacts WHERE location_id = ? AND id = ?');
    g.check('SELECT * FROM users WHERE id = ?');
    g.check('SELECT * FROM contacts /* all-tenants */ WHERE name = ?');
    g.check('SELECT * FROM contacts WHERE id = ?');
    g.check('SELECT * FROM contacts WHERE id = ?');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/contacts.*WHERE id = \?/);
    expect(g.reported).toHaveLength(1);
  });
});
