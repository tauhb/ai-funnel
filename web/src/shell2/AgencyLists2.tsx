import { useState } from 'react';
import { Search } from 'lucide-react';
import { api, euro } from '../api';
import { useOpenProject, useProjects } from '../nav';
import { useSession } from '../session';
import { navigate, pressable, useLoad } from '../ui';
import { legacyText } from '../i18n/legacy';
import { Mark } from './AgencyHome';
import { Chips, RouteTabs, useSettled, when } from './agency-parts';
import { dayMonth, Head } from './parts';
import './agency-lists.css';

/**
 * Danh sách chung of shell v2 (wave 10): the customers, deals and tasks of every business in one calm screen with three tabs.
 * Each tab is its own route (agency/contacts, agency/deals, agency/tasks), a business chip narrows it, a click works in that
 * business. Names come from the server (personName, family name first). The classic lists: ?view=full.
 */

type Tab = 'contacts' | 'deals' | 'tasks';
const TABS = [
  ['agency/contacts', 'Khách hàng'],
  ['agency/deals', 'Cơ hội'],
  ['agency/tasks', 'Công việc'],
] as const;

interface Contact {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  company?: string;
  location_id: string;
  project: string;
  open_deals: number;
  last_activity_at?: string;
  created_at: string;
}
interface Deal {
  id: string;
  name: string;
  value: number;
  status: 'open' | 'won' | 'lost' | 'abandoned';
  location_id: string;
  project: string;
  pipeline_id: string;
  stage: string;
  contact: string;
  email?: string;
  updated_at: string;
}
interface Task {
  id: string;
  title: string;
  description?: string;
  due_at?: string | null;
  location_id: string;
  project: string;
  contact: string;
}

/** The business marks in the order of the agency's list, so a business keeps its colour on every screen. */
function useBiz() {
  const session = useSession();
  const order = new Map(session.locations.map((l, i) => [l.id, i]));
  return (id: string, name: string) => (
    <span className="ag3-biz">
      <Mark name={name} i={order.get(id) ?? 0} />
      <span>{name}</span>
    </span>
  );
}

/** Chips of the businesses found in a list, with how many each has. */
function bizChips(rows: { location_id: string; project: string }[]): [string, string, number][] {
  const m = new Map<string, [string, number]>();
  for (const r of rows) m.set(r.location_id, [r.project, (m.get(r.location_id)?.[1] ?? 0) + 1]);
  return [...m.entries()].sort((a, b) => a[1][0].localeCompare(b[1][0], 'vi')).map(([id, [n, c]]) => [id, n, c]);
}

export function AgencyAllLists({ tab }: { tab: Tab }) {
  return (
    <div className="s2-today ag3">
      <Head title="Danh sách chung">Khách, cơ hội và việc của mọi doanh nghiệp.</Head>
      <RouteTabs label="Danh sách chung" tabs={TABS} value={`agency/${tab}`} />
      {tab === 'contacts' && <Contacts />}
      {tab === 'deals' && <Deals />}
      {tab === 'tasks' && <Tasks />}
    </div>
  );
}

function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="c2-search ag3-search">
      <Search size={16} aria-hidden="true" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} />
    </label>
  );
}

const PAGE = 50;

function More({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  if (shown >= total) return null;
  return (
    <p className="c2-more">
      <button className="btn ghost small" onClick={onMore}>
        Xem thêm {Math.min(PAGE, total - shown)} / còn {total - shown}
      </button>
    </p>
  );
}

/* ------------------------------------------------------------------------------------------------------------------ */

function Contacts() {
  const projects = useProjects();
  const open = useOpenProject();
  const biz = useBiz();
  const [q, setQ] = useState('');
  const [loc, setLoc] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const dq = useSettled(q);
  const { data } = useLoad<{ total: number; contacts: Contact[] }>(() => api.get(`/api/agency/contacts?q=${encodeURIComponent(dq)}&location_id=${loc}`), [dq, loc]);
  const chips: [string, string, number?][] = [['', 'Tất cả'], ...projects.filter((p) => p.stats?.contacts).map((p) => [p.id, p.name, p.stats!.contacts] as [string, string, number])];
  const rows = data?.contacts ?? [];
  return (
    <section className="ag3-sec">
      <div className="ag3-bar">
        <SearchBox value={q} onChange={(v) => (setQ(v), setLimit(PAGE))} label="Tên, email, công ty, điện thoại" />
        {data && (
          <span className="ag3-count">
            {data.total} khách{data.total > rows.length ? `, ${rows.length} hoạt động gần nhất` : ''}
          </span>
        )}
      </div>
      {chips.length > 2 && <Chips label="Doanh nghiệp" value={loc} onChange={(v) => (setLoc(v), setLimit(PAGE))} options={chips} />}
      {!data ? (
        <div className="ag3-wait" aria-busy="true" />
      ) : rows.length ? (
        <>
          <table className="t2-table ag3-table">
            <thead>
              <tr>
                <th>Khách hàng</th>
                <th className="t2-hm">Liên hệ</th>
                <th>Doanh nghiệp</th>
                <th className="num t2-hm">Cơ hội mở</th>
                <th className="t2-hm">Hoạt động</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((c) => (
                <tr key={c.id} className="ag3-row" {...pressable(() => open(c.location_id, `contacts/${c.id}`))} aria-label={`Mở hồ sơ ${c.name}`}>
                  <td>
                    <span className="ag3-two">
                      <b>{c.name}</b>
                      {c.company && <small>{c.company}</small>}
                    </span>
                  </td>
                  <td className="t2-hm">
                    <span className="ag3-two">
                      <span>{c.phone || c.email || '—'}</span>
                      {c.phone && c.email && <small>{c.email}</small>}
                    </span>
                  </td>
                  <td>{biz(c.location_id, c.project)}</td>
                  <td className="num t2-hm">{c.open_deals || <span className="c2-muted">0</span>}</td>
                  <td className="t2-hm c2-muted">{when(c.last_activity_at ?? c.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <More shown={limit} total={rows.length} onMore={() => setLimit(limit + PAGE)} />
        </>
      ) : (
        <p className="t2-empty">Không tìm thấy khách nào.</p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------------------------------------------------------ */

const STATUS = [
  ['open', 'Đang mở'],
  ['won', 'Thắng'],
  ['lost', 'Thua'],
  ['all', 'Tất cả'],
] as const;
type Status = (typeof STATUS)[number][0];
const STATUS_TEXT: Record<string, [string, string]> = { won: ['Thắng', 'ok'], lost: ['Thua', 'bad'], abandoned: ['Bỏ dở', ''] };

function Deals() {
  const open = useOpenProject();
  const biz = useBiz();
  const [status, setStatus] = useState<Status>('open');
  const [q, setQ] = useState('');
  const [loc, setLoc] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const dq = useSettled(q);
  const { data } = useLoad<Deal[]>(() => api.get(`/api/agency/opportunities?status=${status}&q=${encodeURIComponent(dq)}`), [status, dq]);
  const all = data ?? [];
  const chips: [string, string, number?][] = [['', 'Tất cả', all.length], ...bizChips(all)];
  const rows = loc ? all.filter((o) => o.location_id === loc) : all;
  const sum = rows.reduce((s, o) => s + (o.value || 0), 0);
  const stages = new Map<string, number>();
  for (const o of rows) if (o.stage) stages.set(legacyText(o.stage), (stages.get(legacyText(o.stage)) ?? 0) + 1);
  return (
    <section className="ag3-sec">
      <div className="ag3-bar">
        <SearchBox value={q} onChange={(v) => (setQ(v), setLimit(PAGE))} label="Cơ hội, email, công ty" />
        <div className="ct-seg" role="group" aria-label="Trạng thái">
          {STATUS.map(([k, l]) => (
            <button key={k} aria-pressed={status === k} onClick={() => (setStatus(k), setLimit(PAGE))}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {chips.length > 2 && <Chips label="Doanh nghiệp" value={chips.some((c) => c[0] === loc) ? loc : ''} onChange={(v) => (setLoc(v), setLimit(PAGE))} options={chips} />}
      {data && rows.length > 0 && (
        <p className="ag3-sum">
          <b>
            {rows.length} cơ hội · {euro(sum)}
          </b>
          {stages.size > 0 && <span>{[...stages.entries()].map(([k, n]) => `${k} ${n}`).join(' · ')}</span>}
          {loc && (
            <button className="btn ghost small" onClick={() => open(loc, 'opportunities')}>
              Mở bảng cơ hội
            </button>
          )}
        </p>
      )}
      {!data ? (
        <div className="ag3-wait" aria-busy="true" />
      ) : rows.length ? (
        <>
          <table className="t2-table ag3-table">
            <thead>
              <tr>
                <th>Cơ hội</th>
                <th>Doanh nghiệp</th>
                <th className="t2-hm">Giai đoạn</th>
                <th className="num">Giá trị</th>
                <th className="t2-hm">Cập nhật</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((o) => {
                const st = STATUS_TEXT[o.status];
                return (
                  <tr key={o.id} className="ag3-row" {...pressable(() => open(o.location_id, `opportunities?pipeline=${o.pipeline_id}`))} aria-label={`Mở ${o.name}`}>
                    <td>
                      <span className="ag3-two">
                        <b>{o.name}</b>
                        <small>{o.contact || o.email || '—'}</small>
                      </span>
                    </td>
                    <td>{biz(o.location_id, o.project)}</td>
                    <td className="t2-hm">{st ? <span className={`t2-st ${st[1]}`}>{st[0]}</span> : <span className="ag3-stage">{legacyText(o.stage) || '—'}</span>}</td>
                    <td className="num ag3-money">{euro(o.value)}</td>
                    <td className="t2-hm c2-muted">{when(o.updated_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <More shown={limit} total={rows.length} onMore={() => setLimit(limit + PAGE)} />
        </>
      ) : (
        <p className="t2-empty">Không có cơ hội nào.</p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------------------------------------------------------ */

function Tasks() {
  const session = useSession();
  const biz = useBiz();
  const [done, setDone] = useState(false);
  const [loc, setLoc] = useState('');
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(PAGE);
  const tasks = useLoad<Task[]>(() => api.get(`/api/agency/tasks${done ? '?status=done' : ''}`), [done]);
  const all = (tasks.data ?? []).filter((t) => !gone.has(t.id));
  const chips: [string, string, number?][] = [['', 'Tất cả', all.length], ...bizChips(all)];
  const rows = loc ? all.filter((t) => t.location_id === loc) : all;
  const now = new Date().toISOString();
  const finish = async (t: Task) => {
    const r = await fetch(`/api/tasks/${t.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-pghl': '1', 'x-location-id': t.location_id }, body: JSON.stringify({ done: true }) });
    if (r.ok) setGone(new Set([...gone, t.id]));
  };
  const work = (t: Task) => {
    session.switchLocation(t.location_id);
    navigate('tasks');
  };
  return (
    <section className="ag3-sec">
      <div className="ag3-bar">
        <div className="ct-seg" role="group" aria-label="Trạng thái">
          <button aria-pressed={!done} onClick={() => (setDone(false), setLimit(PAGE))}>
            Đang mở
          </button>
          <button aria-pressed={done} onClick={() => (setDone(true), setLimit(PAGE))}>
            Đã xong
          </button>
        </div>
      </div>
      {chips.length > 2 && <Chips label="Doanh nghiệp" value={chips.some((c) => c[0] === loc) ? loc : ''} onChange={(v) => (setLoc(v), setLimit(PAGE))} options={chips} />}
      {!tasks.data ? (
        <div className="ag3-wait" aria-busy="true" />
      ) : rows.length ? (
        <>
          <table className="t2-table ag3-table">
            <thead>
              <tr>
                <th>Công việc</th>
                <th className="t2-hm">Khách</th>
                <th>Doanh nghiệp</th>
                <th>Hạn</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((t) => (
                <tr key={t.id}>
                  <td>
                    <span className="ag3-task">
                      {!done && <input type="checkbox" aria-label={`Xong: ${t.title}`} onChange={() => void finish(t)} />}
                      <span className="ag3-two">
                        <b>{t.title}</b>
                        {t.description && <small>{String(t.description).slice(0, 140)}</small>}
                      </span>
                    </span>
                  </td>
                  <td className="t2-hm">{t.contact || <span className="c2-muted">—</span>}</td>
                  <td>
                    <button className="ag3-link" onClick={() => work(t)} aria-label={`Mở công việc của ${t.project}`}>
                      {biz(t.location_id, t.project)}
                    </button>
                  </td>
                  <td>{t.due_at ? <span className={!done && t.due_at < now ? 'ag3-late' : 'c2-muted'}>{dayMonth(t.due_at)}</span> : <span className="c2-muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <More shown={limit} total={rows.length} onMore={() => setLimit(limit + PAGE)} />
        </>
      ) : (
        <p className="t2-empty">{done ? 'Chưa có việc nào xong.' : 'Không còn việc nào – xong hết.'}</p>
      )}
    </section>
  );
}
