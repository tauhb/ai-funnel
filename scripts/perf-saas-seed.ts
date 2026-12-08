/**
 * Load-test data in the shape of the SaaS platform (docs/performance-saas.md): many tenants with a few thousand contacts each, every
 * tenant with an owner login, a published workflow, a form and work in progress. Fictional data, the log provider – nothing is sent.
 *
 *   node --no-warnings --import tsx scripts/perf-saas-seed.ts --data-dir ./perf-saas [--tenants 200] [--min 5000] [--max 20000]
 *
 * Writes sessions.json (a ready session, location and form per tenant) into the data folder for scripts/perf-saas-load.mjs.
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createApp } from '../server/core/app.js';
import { loadConfig } from '../server/config.js';
import { MODULES } from '../server/modules/index.js';
import { createLocation } from '../server/modules/core.js';
import { hashPassword, id, sha256, token } from '../server/core/util.js';

const args = process.argv.slice(2);
const opt = (name: string, d: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : d);
const dir = resolve(opt('data-dir', './perf-saas'));
const TENANTS = Number(opt('tenants', '200'));
const MIN = Number(opt('min', '5000'));
const MAX = Number(opt('max', '20000'));
if (existsSync(dir) && readdirSync(dir).some((f) => f.startsWith('pghl.db'))) throw new Error(`${dir} already holds a database`);
mkdirSync(dir, { recursive: true });

let a = 20261204;
const rnd = () => {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(x: readonly T[]) => x[Math.floor(rnd() * x.length)];
const iso = (ms: number) => new Date(ms).toISOString();
const LAST = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô'];
const FIRST = ['An', 'Bình', 'Chi', 'Dũng', 'Hà', 'Hương', 'Khánh', 'Lan', 'Minh', 'Nam', 'Ngọc', 'Phương', 'Quân', 'Thảo', 'Trang', 'Tuấn', 'Vy', 'Yến'];
const TAGS = ['lead', 'khach-hang', 'ban-tin', 'vip', 'webinar', 'doi-tac'];
const WORDS = 'xin chào cảm ơn bạn đã quan tâm báo giá lịch hẹn khóa học tư vấn hôm nay ngày mai thanh toán giao hàng sản phẩm dịch vụ khuyến mãi hỗ trợ liên hệ'.split(' ');
const text = (n: number) => Array.from({ length: n }, () => pick(WORDS)).join(' ');
const DAY = 864e5;
const now = Date.now();
const at = (days: number) => now - rnd() * days * DAY;

const inst = createApp({ ...loadConfig({ ...process.env, PGHL_DATA_DIR: dir, PGHL_DEMO_MODE: '0' }), tickMs: 0, demoMode: false }, MODULES);
const { db } = inst.app;
const raw = db.raw;
const t0 = Date.now();
const hash = hashPassword('perf-pass-123');
db.insert('users', { id: id(), email: 'perf@example.test', name: 'Perf Admin', password_hash: hash, role: 'admin', locations: [], created_at: iso(now) });

const ins = (table: string, cols: string) => raw.prepare(`INSERT INTO ${table} (${cols}) VALUES (${cols.split(',').map(() => '?').join(',')})`);
const S = {
  contact: ins('contacts', 'id,location_id,first_name,last_name,email,phone,company,city,country,source,tags,assigned_to,last_activity_at,created_at,updated_at'),
  deal: ins('opportunities', 'id,location_id,pipeline_id,stage_id,contact_id,name,value,status,source,created_at,updated_at,stage_changed_at,closed_at'),
  conv: ins('conversations', 'id,location_id,contact_id,unread,last_message,last_message_at,created_at,last_in_at,last_out_at'),
  msg: ins('messages', 'id,location_id,conversation_id,contact_id,channel,direction,subject,body,status,created_at'),
  task: ins('tasks', 'id,location_id,contact_id,title,description,due_at,done,created_at,completed_at'),
  inv: ins('invoices', 'id,location_id,kind,number,contact_id,title,items,subtotal_cents,tax_cents,total_cents,currency,status,public_token,issued_at,due_at,paid_at,created_at,updated_at,finalised_at,doc_hash'),
  act: ins('activities', 'id,location_id,contact_id,type,summary,created_at'),
  appt: ins('appointments', 'id,location_id,calendar_id,contact_id,title,start_at,end_at,status,manage_token,created_at'),
  run: ins('workflow_runs', 'id,workflow_id,location_id,contact_id,status,cursor,next_run_at,created_at,updated_at'),
};
const out: { cookie: string; loc: string; form: string; contacts: number }[] = [];
const totals: Record<string, number> = {};
const add = (k: string, n = 1) => (totals[k] = (totals[k] ?? 0) + n);

for (let i = 0; i < TENANTS; i++) {
  raw.exec('BEGIN');
  const n = Math.round(MIN + rnd() * (MAX - MIN));
  const loc = createLocation(db, `Doanh nghiệp ${i + 1}`, 'Asia/Ho_Chi_Minh').id as string;
  const p = db.get<{ id: string; stages: string }>('SELECT id, stages FROM pipelines WHERE location_id = ?', loc)!;
  const stages = (JSON.parse(p.stages) as { id: string }[]).map((s) => s.id);
  const user = id();
  db.insert('users', { id: user, email: `chu${i + 1}@example.test`, name: `Chủ ${i + 1}`, password_hash: hash, role: 'member', locations: [loc], created_at: iso(now) });
  const tid = id();
  db.insert('cloud_tenants', { id: tid, name: `Doanh nghiệp ${i + 1}`, slug: `dn-${i + 1}`, email: `chu${i + 1}@example.test`, location_id: loc, owner_user_id: user, created_at: iso(now), updated_at: iso(now) });
  db.insert('cloud_locations', { location_id: loc, tenant_id: tid, role: 'primary', created_at: iso(now) });
  db.insert('cloud_members', { user_id: user, tenant_id: tid, role: 'owner', all_locations: 1, created_at: iso(now) });
  const cookie = token(32);
  db.insert('sessions', { token_hash: sha256(cookie), user_id: user, created_at: iso(now), expires_at: iso(now + 30 * DAY) });
  const form = id();
  db.insert('forms', { id: form, location_id: loc, name: 'Đăng ký tư vấn', kind: 'form', fields: [{ id: 'f1', name: 'first_name', label: 'Tên', type: 'text' }, { id: 'f2', name: 'email', label: 'Email', type: 'email', required: true }, { id: 'f3', name: 'phone', label: 'Điện thoại', type: 'phone' }], settings: {}, created_at: iso(now), updated_at: iso(now) });
  const cal = id();
  db.insert('calendars', { id: cal, location_id: loc, name: 'Tư vấn', slug: `tu-van-${i + 1}`, timezone: 'Asia/Ho_Chi_Minh', created_at: iso(now) });
  const wf = id();
  db.insert('workflows', {
    id: wf, location_id: loc, name: 'Chăm khách mới', status: 'active', trigger: { type: 'form.submitted', config: {} },
    steps: [
      { id: 's1', type: 'add_tag', tags: ['lead'] },
      { id: 's2', type: 'send_email', purpose: 'transactional', subject: 'Cảm ơn {{contact.first_name}}', body: 'Chúng tôi đã nhận được yêu cầu của bạn.' },
      { id: 's3', type: 'create_task', title: 'Gọi {{contact.name}}', due_in_days: 1 },
      { id: 's4', type: 'wait', amount: 1, unit: 'days' },
      { id: 's5', type: 'add_tag', tags: ['da-cham'] },
    ],
    settings: {}, created_at: iso(now), updated_at: iso(now),
  });
  const ids: string[] = [];
  for (let k = 0; k < n; k++) {
    const c = id();
    ids.push(c);
    const made = at(730);
    const tags = rnd() < 0.6 ? [...new Set([pick(TAGS), ...(rnd() < 0.3 ? [pick(TAGS)] : [])])] : [];
    S.contact.run(c, loc, pick(FIRST), pick(LAST), `k${i}.${k}@example.test`, `+849${String(Math.floor(rnd() * 1e8)).padStart(8, '0')}`, '', pick(['Hà Nội', 'TP.HCM', 'Đà Nẵng']), 'VN', pick(['Website', 'Facebook', 'Form', 'Import']), JSON.stringify(tags), rnd() < 0.7 ? user : null, iso(made + rnd() * (now - made)), iso(made), iso(made));
  }
  add('contacts', n);
  for (let k = 0; k < n * 0.2; k++) {
    const st = rnd() < 0.7 ? 'open' : rnd() < 0.67 ? 'won' : 'lost';
    const made = iso(at(365));
    S.deal.run(id(), loc, p.id, st === 'won' ? stages[stages.length - 1] : pick(stages), pick(ids), `Cơ hội ${k}`, Math.round(rnd() * 200) * 10_000_000, st, 'Website', made, made, made, st === 'open' ? null : made);
    add('deals');
  }
  for (let k = 0; k < n * 0.4; k++) {
    const cv = id();
    const when = at(90);
    const inLast = rnd() < 0.05;
    S.conv.run(cv, loc, ids[k], inLast ? 1 : 0, text(4), iso(when), iso(when - 30 * DAY), iso(inLast ? when : when - 36e5), iso(inLast ? when - 36e5 : when));
    const m = 1 + Math.floor(rnd() * 9);
    for (let j = 0; j < m; j++) S.msg.run(id(), loc, cv, ids[k], rnd() < 0.6 ? 'email' : 'sms', j % 2 ? 'out' : 'in', '', text(8 + Math.floor(rnd() * 15)), j % 2 ? 'sent' : 'received', iso(when - (m - j) * 36e5));
    add('conversations');
    add('messages', m);
  }
  for (let k = 0; k < n * 0.1; k++) {
    const made = at(180);
    const done = rnd() < 0.8;
    S.task.run(id(), loc, pick(ids), text(4), '', iso(made + rnd() * 20 * DAY), done ? 1 : 0, iso(made), done ? iso(made + DAY) : null);
    add('tasks');
  }
  for (let k = 0; k < n * 0.08; k++) {
    const t = at(365);
    const net = Math.round(1 + rnd() * 100) * 10_000_000;
    const status = pick(['draft', 'sent', 'paid', 'paid', 'paid']);
    S.inv.run(id(), loc, 'invoice', `HD-${k + 1}`, pick(ids), 'Dịch vụ', JSON.stringify([{ name: 'Dịch vụ', qty: 1, price_cents: net, tax_rate: 10 }]), net, net / 10, net * 1.1, 'VND', status, id(24), iso(t), iso(t + 14 * DAY), status === 'paid' ? iso(t + 5 * DAY) : null, iso(t), iso(t), status === 'draft' ? null : iso(t), status === 'draft' ? null : 'perf');
    add('invoices');
  }
  for (let k = 0; k < n; k++) S.act.run(id(), loc, pick(ids), pick(['note', 'email', 'call', 'stage']), text(4), iso(at(365)));
  add('activities', n);
  for (let k = 0; k < 300; k++) {
    const t = now + (rnd() - 0.8) * 60 * DAY;
    S.appt.run(id(), loc, cal, pick(ids), 'Tư vấn', iso(t), iso(t + 18e5), 'confirmed', id(24), iso(now - 70 * DAY));
  }
  add('appointments', 300);
  for (let k = 0; k < n * 0.05; k++) {
    S.run.run(id(), wf, loc, pick(ids), 'waiting', '[4]', iso(now + 2 * DAY + rnd() * 20 * DAY), iso(now), iso(now));
    add('workflow_runs');
  }
  raw.exec('COMMIT');
  out.push({ cookie, loc, form, contacts: n });
  if (i % 20 === 19) console.log(`${i + 1} tenants, ${totals.contacts} contacts, ${Math.round((Date.now() - t0) / 1000)} s`);
}
// Seeded messages were not just sent: nothing waits for the automations that follow outgoing mail.
raw.exec('DELETE FROM message_outbound_queue');
raw.exec('PRAGMA analysis_limit = 1000; ANALYZE');
writeFileSync(join(dir, 'sessions.json'), JSON.stringify(out), { mode: 0o600 });
console.log(JSON.stringify(totals), `${Math.round((Date.now() - t0) / 1000)} s`);
await inst.close();
