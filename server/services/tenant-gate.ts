import type { App } from '../core/app.js';

/**
 * AI Funnel (#12, research/compliance/bao-cao-tuan-thu-vn.md): background jobs (app.onTick) must not keep working for a cloud
 * customer that is deleted, suspended (abuse) or expired (read-only after a failed/ended subscription, deletion date passed) –
 * no campaign mails, workflow steps or social posts in its name. Outside cloud mode every sub-account is active (no-op).
 *
 * The answer is cached until the next write (db.memo) and at most 15 s, so a job loop may ask per row.
 */
export function inactiveLocations(app: App): Set<string> {
  if (!app.config.cloudMode) return EMPTY;
  return app.db.memo('tenant-gate:inactive', 15_000, () => {
    try {
      const flags = app.db.get(`SELECT 1 AS x FROM sqlite_master WHERE name = 'cloud_abuse_flags'`) ? 'LEFT JOIN cloud_abuse_flags f ON f.tenant_id = t.id' : '';
      const rows = app.db.all<{ id: string }>(
        `SELECT l.location_id AS id FROM cloud_locations l JOIN cloud_tenants t ON t.id = l.tenant_id ${flags}
         WHERE t.deleted_at IS NOT NULL OR t.read_only_since IS NOT NULL OR (t.deletion_at IS NOT NULL AND t.deletion_at <= ?)${flags ? ' OR f.suspended_at IS NOT NULL' : ''}`,
        new Date().toISOString(),
      );
      return new Set(rows.map((r) => r.id));
    } catch {
      // Cloud tables missing (module not loaded): nothing to gate.
      return EMPTY;
    }
  });
}
const EMPTY: Set<string> = new Set();

/** Whether background jobs may run for this sub-account (always true outside cloud mode). */
export function tenantActive(app: App, locationId: string | null | undefined): boolean {
  if (!app.config.cloudMode || !locationId) return true;
  return !inactiveLocations(app).has(locationId);
}

/** The inactive sub-accounts as a JSON array, for `AND location_id NOT IN (SELECT value FROM json_each(?))` in a job query. */
export const inactiveJson = (app: App) => JSON.stringify([...inactiveLocations(app)]);
