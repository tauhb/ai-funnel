#!/usr/bin/env node
/**
 * Mixed load on a server with perf-saas-seed data (docs/performance-saas.md): people of every tenant clicking through the screens at a
 * steady rate (open loop: a slow server does not slow the clicks down), writes among the reads, so the result cache is worth what it
 * is worth on a live platform. Every tenant uses its own session and its own client address (PGHL_BEHIND_PROXY=1).
 *
 *   node scripts/perf-saas-load.mjs --data-dir ./perf-saas --url http://127.0.0.1:4800 --rate 10,20,40 --seconds 60 [--campaigns 10]
 */
import http from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const BASE = new URL(opt('url', 'http://127.0.0.1:4800'));
const RATES = opt('rate', '10,20,40').split(',').map(Number);
const SECONDS = Number(opt('seconds', 60));
const CAMPAIGNS = Number(opt('campaigns', 0));
const tenants = JSON.parse(readFileSync(join(opt('data-dir', './perf-saas'), 'sessions.json'), 'utf8'));
const agent = new http.Agent({ keepAlive: true, maxSockets: 500 });
const rand = (n) => Math.floor(Math.random() * n);

function hit(t, method, path, body) {
  return new Promise((resolve) => {
    const i = tenants.indexOf(t);
    const start = performance.now();
    const req = http.request({ agent, host: BASE.hostname, port: BASE.port, method, path, timeout: 60_000, headers: { cookie: `pghl_session=${t.cookie}`, 'x-pghl': '1', 'x-location-id': t.loc, 'x-forwarded-for': `10.${rand(200)}.${i % 250}.${1 + rand(250)}`, 'accept-encoding': 'br, gzip', ...(body ? { 'content-type': 'application/json' } : {}) } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, ms: performance.now() - start, body: Buffer.concat(chunks), enc: res.headers['content-encoding'] }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => resolve({ status: 0, ms: performance.now() - start, body: Buffer.from(String(e.message)) }));
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

let seq = Date.now();
// weight, name, request: what people do on a working day
const MIX = [
  [14, 'hôm nay', (t) => ['GET', '/api/today']],
  [6, 'bảng điều khiển', (t) => ['GET', '/api/dashboard']],
  [12, 'khách hàng (2.0)', (t) => ['GET', '/api/customers']],
  [8, 'liên hệ', (t) => ['GET', '/api/contacts?limit=50']],
  [6, 'tìm liên hệ', (t) => ['GET', `/api/contacts?q=${['Minh', 'Trang', 'k1', '0912'][rand(4)]}&limit=50`]],
  [14, 'hộp thư', (t) => ['GET', '/api/conversations']],
  [8, 'cơ hội', (t) => ['GET', '/api/opportunities']],
  [5, 'công việc', (t) => ['GET', '/api/tasks']],
  [4, 'hóa đơn', (t) => ['GET', '/api/invoices']],
  [3, 'marketing', (t) => ['GET', '/api/marketing/overview']],
  [3, 'tìm toàn app', (t) => ['GET', '/api/search?q=Trang']],
  [4, 'lịch', (t) => ['GET', `/api/appointments?from=${new Date(Date.now() - 7 * 864e5).toISOString()}&to=${new Date(Date.now() + 7 * 864e5).toISOString()}`]],
  [7, 'GHI form công khai', (t) => ['POST', `/api/public/forms/${t.form}/submit`, { first_name: 'Khách', email: `moi${seq++}@example.test`, phone: `+849${String(rand(1e8)).padStart(8, '0')}` }]],
  [4, 'GHI tạo liên hệ', (t) => ['POST', '/api/contacts', { first_name: 'Nhập', email: `tay${seq++}@example.test` }]],
  [2, 'GHI tạo việc', (t) => ['POST', '/api/tasks', { title: 'Gọi lại' }]],
];
const total = MIX.reduce((s, m) => s + m[0], 0);
const pickMix = () => {
  let r = Math.random() * total;
  return MIX.find((m) => (r -= m[0]) < 0) ?? MIX[0];
};
const pct = (s, p) => (s.length ? s[Math.min(s.length - 1, Math.floor((s.length * p) / 100))] : 0);
const f = (n) => Math.round(n);

const report = [];
// Every request once, so a broken path shows before the clock runs.
for (const m of MIX) {
  const r = await hit(tenants[0], ...m[2](tenants[0]));
  if (r.status >= 400 || !r.status) console.log(`! ${m[1]}: HTTP ${r.status} ${r.enc ? '(nén)' : r.body.toString().slice(0, 160)}`);
}
if (CAMPAIGNS) {
  const t0 = performance.now();
  let people = 0;
  for (let i = 0; i < CAMPAIGNS; i++) {
    const t = tenants[i];
    const go = async (m, p, b) => {
      const r = await new Promise((res) => {
        const req = http.request({ agent, host: BASE.hostname, port: BASE.port, method: m, path: p, headers: { cookie: `pghl_session=${t.cookie}`, 'x-pghl': '1', 'x-location-id': t.loc, 'content-type': 'application/json', 'accept-encoding': 'identity' } }, (x) => { const c = []; x.on('data', (d) => c.push(d)); x.on('end', () => res({ s: x.statusCode, d: JSON.parse(Buffer.concat(c).toString() || 'null') })); });
        req.end(JSON.stringify(b));
      });
      return r;
    };
    const c = await go('POST', '/api/campaigns', { name: 'Tải', channel: 'email', subject: 'Chào {{contact.first_name}}', body: 'Ưu đãi tháng này', filter: {} });
    const s0 = performance.now();
    const s = await go('POST', `/api/campaigns/${c.d?.id}/send`, {});
    if (s.s >= 400) console.log('! gửi chiến dịch', s.s, JSON.stringify(s.d).slice(0, 200));
    people += s.d?.recipients ?? 0;
    if (i < 3) console.log(`chiến dịch ${i + 1}: ${s.d?.recipients} người, bấm gửi mất ${f(performance.now() - s0)} ms`);
  }
  console.log(`${CAMPAIGNS} chiến dịch, ${people} người, khởi động ${f(performance.now() - t0)} ms`);
}

for (const rate of RATES) {
  const lat = new Map();
  let errors = 0;
  let inflight = 0;
  let maxIn = 0;
  const codes = {};
  const pend = [];
  const start = performance.now();
  let sent = 0;
  while (performance.now() - start < SECONDS * 1000) {
    const due = ((performance.now() - start) / 1000) * rate;
    while (sent < due) {
      sent++;
      const m = pickMix();
      const t = tenants[rand(tenants.length)];
      inflight++;
      maxIn = Math.max(maxIn, inflight);
      pend.push(hit(t, ...m[2](t)).then((r) => {
        inflight--;
        if (!r.status || r.status >= 400) { errors++; codes[r.status] = (codes[r.status] ?? 0) + 1; }
        else (lat.get(m[1]) ?? lat.set(m[1], []).get(m[1])).push(r.ms);
      }));
    }
    await new Promise((r) => setTimeout(r, 5));
  }
  await Promise.all(pend);
  const secs = (performance.now() - start) / 1000;
  const all = [...lat.values()].flat().sort((x, y) => x - y);
  console.log(`\n== ${rate}/s trong ${SECONDS} s: ${all.length} xong (${(all.length / secs).toFixed(1)}/s), lỗi ${errors} ${JSON.stringify(codes)}, chờ tối đa ${maxIn} | p50 ${f(pct(all, 50))} p95 ${f(pct(all, 95))} p99 ${f(pct(all, 99))} max ${f(all.at(-1) ?? 0)} ms`);
  const rows = [...lat].map(([name, l]) => (l.sort((x, y) => x - y), { name, n: l.length, p50: f(pct(l, 50)), p95: f(pct(l, 95)), max: f(l.at(-1)) }));
  for (const r of rows.sort((x, y) => y.p50 - x.p50)) console.log(`  ${r.name.padEnd(22)} ${String(r.n).padStart(5)}  p50 ${String(r.p50).padStart(6)}  p95 ${String(r.p95).padStart(6)}  max ${String(r.max).padStart(6)}`);
  report.push({ rate, errors, done: all.length, p50: pct(all, 50), p95: pct(all, 95), p99: pct(all, 99), rows });
}
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(report, null, 2));
agent.destroy();
