import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeAudit } from '../server/modules/security.js';
import { pruneAudit, verifyAuditChain, withAuditGate } from '../server/services/audit-chain.js';
import { startTestApp } from './helpers.js';

/** AI Funnel #7: audit log is append-only, hash-chained, tombstone-only erasure, audited prune, JSONL export. */
describe('append-only audit log', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  const exportFile = join(mkdtempSync(join(tmpdir(), 'pghl-audit-')), 'audit.jsonl');
  beforeAll(async () => {
    process.env.PGHL_AUDIT_EXPORT_PATH = exportFile;
    t = await startTestApp();
    await t.setup();
  });
  afterAll(async () => {
    delete process.env.PGHL_AUDIT_EXPORT_PATH;
    await t.close();
  });

  it('chains every row and verifies', () => {
    for (let i = 0; i < 5; i++) writeAudit(t.app, { action: 'test.write', summary: `Kunde ${i} – anna@example.com`, locationId: t.api.location || null });
    const v = verifyAuditChain(t.app);
    expect(v.ok).toBe(true);
    expect(v.checked).toBeGreaterThanOrEqual(5);
    const rows = t.app.db.all<any>('SELECT prev_hash, hash FROM audit_log ORDER BY rowid');
    for (let i = 1; i < rows.length; i++) expect(rows[i].prev_hash).toBe(rows[i - 1].hash);
  });

  it('refuses UPDATE and DELETE, and inserts without a hash', () => {
    const row = t.app.db.get<any>(`SELECT id FROM audit_log WHERE action = 'test.write' LIMIT 1`)!;
    expect(() => t.app.db.run(`UPDATE audit_log SET action = 'x' WHERE id = ?`, row.id)).toThrow(/ghi thêm/);
    expect(() => t.app.db.run(`UPDATE audit_log SET summary = 'harmlos' WHERE id = ?`, row.id)).toThrow(/ghi thêm/);
    expect(() => t.app.db.run('DELETE FROM audit_log WHERE id = ?', row.id)).toThrow(/ghi thêm/);
    expect(() => t.app.db.insert('audit_log', { id: 'raw1', at: new Date().toISOString(), action: 'raw' })).toThrow(/hash/);
  });

  it('allows tombstoning personal fields; the chain stays valid', () => {
    const n = t.app.db.run(`UPDATE audit_log SET summary = '[gelöscht]', actor = '[gelöscht]' WHERE action = 'test.write' AND summary LIKE '%anna@%'`).changes;
    expect(n).toBe(5);
    const v = verifyAuditChain(t.app);
    expect(v.ok).toBe(true);
    expect(v.tombstoned).toBeGreaterThanOrEqual(5);
  });

  it('detects tampering done with the triggers out of the way', () => {
    const row = t.app.db.get<any>(`SELECT id FROM audit_log WHERE action = 'test.write' LIMIT 1 OFFSET 2`)!;
    t.app.db.raw.exec('DROP TRIGGER audit_log_no_update');
    t.app.db.run(`UPDATE audit_log SET action = 'test.forged' WHERE id = ?`, row.id);
    const v = verifyAuditChain(t.app);
    expect(v.ok).toBe(false);
    expect(v.broken?.id).toBe(row.id);
    t.app.db.run(`UPDATE audit_log SET action = 'test.write' WHERE id = ?`, row.id);
    expect(verifyAuditChain(t.app).ok).toBe(true);
  });

  it('prunes only through the gate and audits the prune', () => {
    // Default: keep (0 = no prune); recent rows are never pruned.
    expect(pruneAudit(t.app, 0, () => undefined)).toBe(0);
    expect(pruneAudit(t.app, 30, () => undefined)).toBe(0);
    // The oldest rows go through the gate; the chain verifies from the new anchor.
    const oldest = t.app.db.get<any>('SELECT rowid AS r FROM audit_log ORDER BY rowid LIMIT 1')!.r;
    expect(withAuditGate(t.app, 'test', () => t.app.db.run('DELETE FROM audit_log WHERE rowid = ?', oldest).changes)).toBe(1);
    expect(verifyAuditChain(t.app).ok).toBe(true);
    expect(t.app.db.get<any>('SELECT COUNT(*) AS n FROM audit_gate').n).toBe(0);
    expect(() => t.app.db.run('DELETE FROM audit_log')).toThrow();
  });

  it('copies each row (without actor/summary) to the JSONL export', () => {
    const lines = readFileSync(exportFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines.length).toBeGreaterThanOrEqual(5);
    expect(lines.at(-1)).toHaveProperty('hash');
    expect(lines.some((l) => 'summary' in l || 'actor' in l)).toBe(false);
  });

  it('admin can run the verification over HTTP', async () => {
    const r = await t.api.get('/api/admin/audit/verify');
    expect(r.status).toBe(200);
    expect(r.data.ok).toBe(true);
  });
});
