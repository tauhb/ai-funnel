import type { DatabaseSync } from 'node:sqlite';

/**
 * AI Funnel (#17, research/compliance/bao-cao-tuan-thu-vn.md): SQLite has no row-level security. This is the RLS-like safety net
 * for development and staging: every new SQL text (prepared once, then cached – so the check runs once per distinct query) that
 * touches a tenant table (a table with a `location_id` column) without mentioning `location_id` is reported once, with the
 * calling line. It does not block anything.
 *
 * On with PGHL_TENANT_GUARD=1 (or =warn); always off with PGHL_PRODUCTION=1, so production pays nothing (one boolean check per
 * cache miss). Queries that rightly span every tenant (background jobs, the operator's tools) can say so with a comment
 * `/* all-tenants *\/` in the SQL.
 */
export function tenantGuardOn(env: NodeJS.ProcessEnv = process.env): boolean {
  const v = env.PGHL_TENANT_GUARD;
  return (v === '1' || v === 'warn') && env.PGHL_PRODUCTION !== '1';
}

const TABLE_REF = /\b(?:FROM|JOIN|UPDATE|INTO)\s+["`[]?(\w+)/gi;
const SKIP = /^\s*(?:PRAGMA|CREATE|ALTER|DROP|BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|ANALYZE|VACUUM|REINDEX)\b/i;

export interface TenantGuard {
  check(sql: string): void;
  /** Forget the list of tenant tables (after a schema change). */
  reset(): void;
  /** What was reported so far (for tests and a debug view). */
  readonly reported: { sql: string; tables: string[]; at: string }[];
}

export function makeTenantGuard(raw: DatabaseSync, warn: (s: string) => void = (s) => console.warn(s)): TenantGuard {
  let tenant: Set<string> | null = null;
  const seen = new Set<string>();
  const reported: TenantGuard['reported'] = [];
  const tables = () =>
    (tenant ??= new Set(
      (raw.prepare(`SELECT m.name AS name FROM sqlite_master m, pragma_table_info(m.name) p WHERE m.type = 'table' AND p.name = 'location_id'`).all() as { name: string }[]).map((r) => r.name),
    ));
  return {
    reported,
    reset: () => {
      tenant = null;
    },
    check(sql) {
      if (seen.has(sql) || SKIP.test(sql) || /location_id/i.test(sql) || /\/\*\s*all-tenants\s*\*\//i.test(sql)) return;
      seen.add(sql);
      const hit = [...new Set([...sql.matchAll(TABLE_REF)].map((m) => m[1]))].filter((t) => tables().has(t));
      if (!hit.length) return;
      reported.push({ sql, tables: hit, at: new Date().toISOString() });
      const caller = (new Error().stack ?? '').split('\n').slice(1).find((l) => !/core[/\\](db|tenant-guard)\.[jt]s/.test(l))?.trim() ?? '';
      warn(`[tenant-guard] truy vấn bảng tenant (${hit.join(', ')}) không lọc location_id: ${sql.replace(/\s+/g, ' ').slice(0, 200)}${caller ? `\n    ${caller}` : ''}`);
    },
  };
}
