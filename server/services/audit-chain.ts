import { appendFileSync } from 'node:fs';
import type { App } from '../core/app.js';
import { sha256 } from '../core/util.js';

/**
 * AI Funnel – append-only audit log (research/compliance/bao-cao-tuan-thu-vn.md §3.1, #7).
 *
 * - Triggers (migration security:002-append-only) refuse every UPDATE/DELETE on audit_log. Exceptions:
 *   1. erasing personal data: `summary` and/or `actor` may be replaced by a tombstone ('[gelöscht]' / '[đã xóa]'),
 *      every other column stays as it was;
 *   2. pruning by retention or the demo wipe: only while a row exists in `audit_gate` (see withAuditGate), and the
 *      prune writes an audit entry of its own.
 * - Hash chain: each row stores prev_hash and hash = sha256(prev_hash + row content). The personal fields (actor,
 *   summary) enter the chain only as pii_hash = sha256(actor + '\n' + summary), so a tombstone keeps the chain valid.
 * - PGHL_AUDIT_EXPORT_PATH: each row is also appended (without actor/summary) to a JSONL file – a copy outside the
 *   database, ideally on append-only/WORM storage.
 */

export const TOMBSTONES = ['[gelöscht]', '[đã xóa]'];
export const GENESIS = '0'.repeat(64);

export interface ChainRow {
  id: string;
  at: string;
  user_id: string | null;
  actor: string;
  via: string;
  ip: string;
  action: string;
  route: string;
  location_id: string | null;
  entity_id: string | null;
  summary: string;
}

export const piiHash = (actor: string, summary: string) => sha256(`${actor}\n${summary}`);

export function chainHash(prev: string, r: Omit<ChainRow, 'actor' | 'summary'>, pii: string): string {
  return sha256(prev + JSON.stringify([r.id, r.at, r.user_id ?? null, r.via, r.ip, r.action, r.route, r.location_id ?? null, r.entity_id ?? null, pii]));
}

let exportWarned = false;
/** Inserts one audit row with its place in the chain (inside a transaction: the previous hash cannot change meanwhile). */
export function appendAudit(app: App, row: ChainRow, env: NodeJS.ProcessEnv = process.env) {
  const pii_hash = piiHash(row.actor, row.summary);
  let out: Record<string, unknown> = {};
  app.db.tx(() => {
    const prev_hash = app.db.get<{ hash: string }>('SELECT hash FROM audit_log WHERE hash IS NOT NULL ORDER BY rowid DESC LIMIT 1')?.hash ?? GENESIS;
    const hash = chainHash(prev_hash, row, pii_hash);
    app.db.insert('audit_log', { ...row, pii_hash, prev_hash, hash });
    out = { id: row.id, at: row.at, user_id: row.user_id, via: row.via, ip: row.ip, action: row.action, route: row.route, location_id: row.location_id, entity_id: row.entity_id, pii_hash, prev_hash, hash };
  });
  const path = env.PGHL_AUDIT_EXPORT_PATH?.trim();
  if (path) {
    try {
      appendFileSync(path, `${JSON.stringify(out)}\n`, { mode: 0o600 });
    } catch (e) {
      if (!exportWarned) console.warn(`[audit] không ghi được bản sao nhật ký ra ${path}: ${(e as Error).message}`);
      exportWarned = true;
    }
  }
}

export interface VerifyResult {
  ok: boolean;
  checked: number;
  /** Rows from before the chain existed (no hash). */
  legacy: number;
  /** Rows whose personal fields were erased (tombstone) – chain still valid. */
  tombstoned: number;
  /** First broken row and why. */
  broken?: { id: string; reason: string };
}

/** Walks the whole log in insertion order and checks every link and every hash. */
export function verifyAuditChain(app: App): VerifyResult {
  const res: VerifyResult = { ok: true, checked: 0, legacy: 0, tombstoned: 0 };
  let last: string | null = null;
  let after = -1;
  for (;;) {
    const page = app.db.all<ChainRow & { rid: number; prev_hash: string | null; hash: string | null; pii_hash: string | null }>('SELECT rowid AS rid, * FROM audit_log WHERE rowid > ? ORDER BY rowid LIMIT 2000', after);
    if (!page.length) break;
    for (const r of page) {
      after = r.rid;
      const fail = (reason: string) => {
        res.ok = false;
        res.broken = { id: r.id, reason };
      };
      if (!r.hash) {
        if (last === null) {
          res.legacy++;
          continue;
        }
        fail('dòng không có hash sau khi chuỗi đã bắt đầu');
        return res;
      }
      // The first chained row (or the first after a prune) is the anchor: its prev_hash is taken as it is.
      if (last !== null && r.prev_hash !== last) {
        fail('prev_hash không khớp dòng trước (dòng bị xóa hoặc chèn)');
        return res;
      }
      if (chainHash(r.prev_hash ?? '', r, r.pii_hash ?? '') !== r.hash) {
        fail('hash không khớp nội dung (dòng bị sửa)');
        return res;
      }
      const tomb = TOMBSTONES.includes(r.summary) || TOMBSTONES.includes(r.actor);
      if (tomb) res.tombstoned++;
      else if (piiHash(r.actor, r.summary) !== r.pii_hash) {
        fail('actor/summary bị sửa');
        return res;
      }
      last = r.hash;
      res.checked++;
    }
  }
  return res;
}

/** Runs `fn` with the delete protection of audit_log lifted (same transaction). Only for pruning and the demo wipe. */
export function withAuditGate<T>(app: App, reason: string, fn: () => T): T {
  return app.db.tx(() => {
    app.db.run('INSERT INTO audit_gate (reason) VALUES (?)', reason.slice(0, 200));
    try {
      return fn();
    } finally {
      app.db.run('DELETE FROM audit_gate');
    }
  });
}

/** Retention in days from PGHL_AUDIT_RETENTION_DAYS; 0 / unset = keep forever (default). */
export function auditRetentionDays(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.PGHL_AUDIT_RETENTION_DAYS ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Deletes entries older than `days` – the only regular delete path; it leaves an audit entry with the new chain anchor. */
export function pruneAudit(app: App, days: number, write: (summary: string) => void): number {
  if (days <= 0) return 0;
  const cutoff = new Date(Date.now() - days * 864e5).toISOString();
  const n = withAuditGate(app, `retention ${days}d`, () => app.db.run('DELETE FROM audit_log WHERE at < ?', cutoff).changes);
  if (n) {
    const anchor = app.db.get<{ prev_hash: string | null }>('SELECT prev_hash FROM audit_log WHERE hash IS NOT NULL ORDER BY rowid LIMIT 1')?.prev_hash ?? '';
    write(`xóa ${n} dòng trước ${cutoff} (hạn lưu ${days} ngày); neo chuỗi: ${anchor}`);
  }
  return n;
}
