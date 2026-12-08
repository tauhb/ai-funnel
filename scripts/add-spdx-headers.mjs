#!/usr/bin/env node
/**
 * AI Funnel – SPDX header + modification notice for every source file changed versus upstream HyperLevel.
 *
 * AGPL-3.0 §5(a) asks modified files to carry a prominent notice that they were changed. This script adds, at the top of each
 * source file that was added or modified since the upstream base (shebang kept first):
 *
 *   // SPDX-License-Identifier: AGPL-3.0-only
 *   // Modified by Công ty TNHH Rainmaker Genius — see NOTICE
 *
 * The upstream base is `git merge-base HEAD <origin default branch>` (origin/HEAD, else origin/main / origin/master); nothing is
 * fetched or pushed. Override with --base <ref>. The company comes from --company, else PGHL_COMPANY_NAME, else the placeholder
 * "Công ty TNHH Rainmaker Genius". The licence id defaults to AGPL-3.0-only because upstream is licensed "AGPL-3.0-only" (package.json, NOTICE);
 * a modified version may not widen that to "-or-later". Override with --license only if the licensing really changes.
 *
 * Idempotent: a file that already has an SPDX line in its first lines is left alone. Files outside our own sources (vendored
 * assets in web/public, generated output, node_modules) are skipped.
 *
 * Usage:
 *   node scripts/add-spdx-headers.mjs --dry-run          # list what would change and the count
 *   node scripts/add-spdx-headers.mjs                    # write the headers
 *   node scripts/add-spdx-headers.mjs --base <ref> --company "Công ty X" --license AGPL-3.0-only
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const dryRun = flag('--dry-run') || flag('-n');
const verbose = flag('--verbose') || flag('-v');
const license = opt('--license') || 'AGPL-3.0-only';
const company = (opt('--company') || process.env.PGHL_COMPANY_NAME || '').trim() || 'Công ty TNHH Rainmaker Genius';

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (...a) => {
  try {
    return git(...a);
  } catch {
    return '';
  }
};

/** The upstream default branch as the remote knows it locally (no fetch). */
function upstreamRef() {
  const head = tryGit('symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD');
  if (head) return head.replace(/^refs\/remotes\//, '');
  for (const b of ['origin/main', 'origin/master']) if (tryGit('rev-parse', '--verify', '--quiet', b)) return b;
  return '';
}

const baseRef = opt('--base') || upstreamRef();
if (!baseRef) {
  console.error('add-spdx-headers: no upstream ref found (origin/HEAD, origin/main, origin/master). Pass --base <ref>.');
  process.exit(2);
}
const base = tryGit('merge-base', 'HEAD', baseRef);
if (!base) {
  console.error(`add-spdx-headers: no merge-base between HEAD and ${baseRef}.`);
  process.exit(2);
}

/** Comment style per extension: line prefix, or a block wrapper. */
const LINE = { '.ts': '//', '.tsx': '//', '.mts': '//', '.cts': '//', '.js': '//', '.jsx': '//', '.mjs': '//', '.cjs': '//', '.kt': '//', '.kts': '//', '.java': '//', '.sh': '#', '.py': '#' };
const BLOCK = { '.css': ['/*', '*/'], '.scss': ['/*', '*/'] };
const SKIP = [/^node_modules\//, /(^|\/)node_modules\//, /^dist[^/]*\//, /^web\/public\//, /^docs-site\/public\//, /\.min\.(js|css)$/, /\.d\.ts$/, /^android\/.*\/build\//];

const header = (ext) => {
  const lines = [`SPDX-License-Identifier: ${license}`, `Modified by ${company} — see NOTICE`];
  if (LINE[ext]) return lines.map((l) => `${LINE[ext]} ${l}`).join('\n') + '\n';
  const [a, b] = BLOCK[ext];
  return lines.map((l) => `${a} ${l} ${b}`).join('\n') + '\n';
};

// Added or modified since the base, including uncommitted changes in the working tree.
const changed = git('diff', '--name-only', '--diff-filter=AM', base)
  .split('\n')
  .filter(Boolean);

const todo = [];
let skippedHasHeader = 0;
for (const file of changed) {
  const ext = extname(file).toLowerCase();
  if (!LINE[ext] && !BLOCK[ext]) continue;
  if (SKIP.some((re) => re.test(file))) continue;
  const path = join(root, file);
  if (!existsSync(path)) continue;
  const text = readFileSync(path, 'utf8');
  if (/SPDX-License-Identifier:/.test(text.split('\n').slice(0, 6).join('\n'))) {
    skippedHasHeader++;
    continue;
  }
  todo.push({ file, path, ext, text });
}

for (const t of todo) {
  if (verbose || dryRun) console.log(`${dryRun ? 'would add' : 'add'}: ${t.file}`);
  if (dryRun) continue;
  let body = t.text;
  const bom = body.startsWith('﻿') ? '﻿' : '';
  if (bom) body = body.slice(1);
  let shebang = '';
  if (body.startsWith('#!')) {
    const nl = body.indexOf('\n');
    shebang = nl < 0 ? `${body}\n` : body.slice(0, nl + 1);
    body = nl < 0 ? '' : body.slice(nl + 1);
  }
  writeFileSync(t.path, bom + shebang + header(t.ext) + body);
}

console.log(
  `add-spdx-headers: base ${baseRef} @ ${base.slice(0, 10)} · ${changed.length} files changed · ${todo.length} ${dryRun ? 'would get' : 'got'} a header` +
    ` · ${skippedHasHeader} already had one · licence ${license} · company "${company}"${dryRun ? ' (dry run, nothing written)' : ''}`,
);
