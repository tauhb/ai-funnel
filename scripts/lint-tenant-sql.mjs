#!/usr/bin/env node
/**
 * AI Funnel – tenant SQL lint (compliance: tenant isolation, see CONTRIBUTING.md).
 *
 * 1. Tenant tables: every table whose CREATE TABLE (or ALTER TABLE … ADD COLUMN) in server/ has a `location_id` column.
 * 2. Statements: every string / template literal in server/**\/*.ts that holds a SELECT, UPDATE or DELETE.
 * 3. A hit: the statement reads or writes a tenant table (FROM / JOIN / UPDATE / DELETE FROM / INTO) and does not mention
 *    `location_id` anywhere. That is not always a bug (lookup by a globally unique token, a child table reached through a
 *    scoped parent, an operator-wide job), so known-safe hits live in scripts/tenant-sql-allowlist.json, keyed by file, table
 *    and a hash of the whitespace-normalised statement (moving code around does not invalidate an entry; changing the SQL does).
 *
 * Usage:
 *   node scripts/lint-tenant-sql.mjs             # exit 1 on hits that are not allowlisted
 *   node scripts/lint-tenant-sql.mjs --update    # write every current hit into the allowlist (review the diff!)
 *   node scripts/lint-tenant-sql.mjs --tables    # print the tenant tables it derived
 *   node scripts/lint-tenant-sql.mjs --json      # machine-readable hits
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWLIST = join(root, 'scripts/tenant-sql-allowlist.json');
const args = new Set(process.argv.slice(2));
const SCAN_DIRS = ['server'];
const SKIP = [/^server\/i18n\//, /\.d\.ts$/];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

/**
 * The string and template literals of a TypeScript file (comments skipped), with their line. Template literals keep their
 * `${…}` parts as text (nested templates inside them are scanned too), so the statement is checked as written.
 */
function literals(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  const lineAt = (pos) => src.slice(0, pos).split('\n').length;
  function readQuoted(q) {
    const start = i++;
    while (i < n && src[i] !== q && src[i] !== '\n') i += src[i] === '\\' ? 2 : 1;
    i++;
    out.push({ text: src.slice(start + 1, i - 1), line: lineAt(start) });
  }
  function readTemplate() {
    const start = i++;
    while (i < n && src[i] !== '`') {
      if (src[i] === '\\') i += 2;
      else if (src[i] === '$' && src[i + 1] === '{') {
        i += 2;
        skipExpr();
      } else i++;
    }
    i++;
    out.push({ text: src.slice(start + 1, i - 1), line: lineAt(start) });
  }
  /** Inside `${ … }`: balance braces, and scan strings/templates inside it. */
  function skipExpr() {
    let depth = 1;
    while (i < n && depth > 0) {
      const c = src[i];
      if (c === '{') depth++, i++;
      else if (c === '}') depth--, i++;
      else if (c === "'" || c === '"') readQuoted(c);
      else if (c === '`') readTemplate();
      else if (c === '/' && src[i + 1] === '/') while (i < n && src[i] !== '\n') i++;
      else if (c === '/' && src[i + 1] === '*') i = src.indexOf('*/', i + 2) + 2 || n;
      else i++;
    }
  }
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') while (i < n && src[i] !== '\n') i++;
    else if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
    } else if (c === "'" || c === '"') readQuoted(c);
    else if (c === '`') readTemplate();
    else i++;
  }
  return out;
}

const files = SCAN_DIRS.flatMap((d) => walk(join(root, d)))
  .map((p) => ({ path: p, rel: relative(root, p).split('\\').join('/') }))
  .filter((f) => !SKIP.some((re) => re.test(f.rel)));

// --- 1. tenant tables -------------------------------------------------------------------------------------------------------
const tenant = new Set();
const allTables = new Set();
for (const f of files) {
  const src = readFileSync(f.path, 'utf8');
  const re = /CREATE\s+(?:VIRTUAL\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?([A-Za-z_][\w]*)["`]?\s*(?:USING\s+\w+\s*)?\(/gi;
  let m;
  while ((m = re.exec(src))) {
    // the column list: up to the matching parenthesis
    let depth = 1;
    let j = re.lastIndex;
    while (j < src.length && depth > 0) {
      if (src[j] === '(') depth++;
      else if (src[j] === ')') depth--;
      j++;
    }
    const name = m[1].toLowerCase();
    allTables.add(name);
    if (/\blocation_id\b/i.test(src.slice(re.lastIndex, j))) tenant.add(name);
  }
  for (const a of src.matchAll(/ALTER\s+TABLE\s+["`]?([A-Za-z_]\w*)["`]?\s+ADD\s+(?:COLUMN\s+)?location_id\b/gi)) tenant.add(a[1].toLowerCase());
}

if (args.has('--tables')) {
  console.log([...tenant].sort().join('\n'));
  console.log(`${tenant.size} tenant tables (of ${allTables.size})`);
  process.exit(0);
}

// --- 2./3. statements --------------------------------------------------------------------------------------------------------
const norm = (sql) => sql.replace(/\s+/g, ' ').trim();
const hash = (sql) => createHash('sha256').update(norm(sql)).digest('hex').slice(0, 16);
const hits = [];
for (const f of files) {
  const src = readFileSync(f.path, 'utf8');
  for (const lit of literals(src)) {
    const sql = lit.text;
    const kind = /^\s*(?:WITH\b[\s\S]*?\)\s*)?(SELECT|UPDATE|DELETE)\b/i.exec(sql)?.[1]?.toUpperCase();
    if (!kind) continue;
    if (/\blocation_id\b/i.test(sql)) continue;
    const tables = new Set();
    for (const m of sql.matchAll(/\b(?:FROM|JOIN|UPDATE|INTO)\s+["`]?([A-Za-z_]\w*)["`]?/gi)) {
      const t = m[1].toLowerCase();
      if (tenant.has(t)) tables.add(t);
    }
    for (const table of tables) hits.push({ file: f.rel, line: lit.line, table, kind, hash: hash(sql), sql: norm(sql).slice(0, 200) });
  }
}

const key = (h) => `${h.file}|${h.table}|${h.hash}`;
if (args.has('--update')) {
  const seen = new Set();
  const entries = hits
    .filter((h) => !seen.has(key(h)) && seen.add(key(h)))
    .map(({ file, table, hash: hh, sql }) => ({ file, table, hash: hh, sql: sql.slice(0, 120) }))
    .sort((a, b) => a.file.localeCompare(b.file) || a.table.localeCompare(b.table) || a.hash.localeCompare(b.hash));
  const doc = {
    note: 'Known tenant-table statements without location_id, reviewed as baseline (scripts/lint-tenant-sql.mjs). New entries need a reason in the PR.',
    entries,
  };
  writeFileSync(ALLOWLIST, JSON.stringify(doc, null, 1) + '\n');
  console.log(`lint-tenant-sql: allowlist written with ${entries.length} entries (${hits.length} hits, ${tenant.size} tenant tables).`);
  process.exit(0);
}

const allowed = new Set(existsSync(ALLOWLIST) ? JSON.parse(readFileSync(ALLOWLIST, 'utf8')).entries.map(key) : []);
const fresh = hits.filter((h) => !allowed.has(key(h)));
const stale = [...allowed].filter((k) => !hits.some((h) => key(h) === k)).length;

if (args.has('--json')) {
  console.log(JSON.stringify({ tenantTables: tenant.size, hits: hits.length, fresh, stale }, null, 1));
} else {
  for (const h of fresh) console.log(`${h.file}:${h.line}  ${h.kind} on tenant table "${h.table}" without location_id\n    ${h.sql}`);
  console.log(
    `lint-tenant-sql: ${tenant.size} tenant tables · ${hits.length} hits · ${hits.length - fresh.length} allowlisted · ${fresh.length} new` +
      (stale ? ` · ${stale} allowlist entries no longer match (run --update to prune)` : ''),
  );
}
process.exit(fresh.length ? 1 : 0);
