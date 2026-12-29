import { Fragment, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as KE } from 'react';
import { ChevronRight, MoreHorizontal, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { api } from '../api';
import { act, confirmAsk, Modal, navigate, pressable, toast, useLoad } from '../ui';
import { lazyPages } from '../lazy';
import { usePmMeta, type Meta, type ProjectDetail, type Task } from '../pages/PmKit';
import { Pop } from './DealTable';
import { A } from './parts';
import { Avatar, PrioDot, TaskPanel } from './TaskPanel';
import {
  applyFilter,
  boardColumns,
  dayIn,
  ddmm,
  dropPlace,
  filterCount,
  isLate,
  listGroups,
  NO_FILTER,
  PRIO_LABEL,
  sortTasks,
  type Filter,
  type Group,
  type PmTask,
  type Sort,
} from './projects-model';
import './deals.css';
import './projects.css';
// Rare windows of the former page, loaded only when opened so the page keeps its own chunk.
const { NewProject, NewTask, SaveView } = lazyPages(() => import('../pages/Pm'), 'NewProject', 'NewTask', 'SaveView');
const { PmBudgetStrip } = lazyPages(() => import('../pages/PmBudget'), 'PmBudgetStrip');

/**
 * Dự án & công việc of shell v2 (`pm`, `pm/<id>`): which project, what is where, what is late?
 * One line of tools – the project, Bảng / Danh sách, search, one "Lọc" – then the board: a column per status with its count,
 * cards dragged between columns and within one (or moved with ← →), a "+" per column. Danh sách is a table of five columns,
 * grouped and sorted, with ticks for changing many at once. A card or row opens the task's side panel (TaskPanel.tsx).
 * Rare things – new project, all projects, calendar, Gantt, workload, budget, project settings, time, profit – sit in ⋯ and open
 * the former page (`pm/<id>?view=gantt` …). The former full page stays at `pm?view=full`.
 * Data: GET /api/pm/projects, /api/pm/projects/:id, /api/pm/tasks?project_id=, POST /api/pm/tasks/:id/move, /api/pm/tasks/bulk,
 * /api/pm/views.
 */

type Mode = 'board' | 'list';
interface ProjectRow {
  id: string;
  name: string;
  color: string;
  status: 'active' | 'paused' | 'done' | 'archived';
  is_default: boolean;
  progress: number;
  contact_name: string;
  company_name: string;
  opportunity_name: string;
  owner_name: string;
  due_at: string | null;
  stats: { tasks: number; done: number; overdue: number; next_due: string | null; logged_seconds: number };
}
interface SavedView {
  id: string;
  name: string;
  kind: string;
  shared: boolean;
  config: { filters?: Record<string, any>; list?: { group?: string; sort?: string; dir?: 'asc' | 'desc' } };
}

const KEY = 'aif.pm.';
const read = (k: string) => {
  try {
    return localStorage.getItem(KEY + k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(KEY + k, v);
  } catch {
    /* private window: the choice lasts this visit */
  }
};
const STATE: Record<string, string> = { active: 'Đang chạy', paused: 'Tạm dừng', done: 'Đã xong', archived: 'Lưu trữ' };
// The saved views are shared with the former page, which names a few things differently.
const GROUP_OLD: Record<string, Group> = { section: 'section', status: 'status', assignee: 'who', priority: 'prio', due: 'due', none: 'none' };
const SORT_OLD: Record<string, Sort> = { manual: 'manual', due: 'due', priority: 'prio', title: 'title', created: 'created', updated: 'updated' };
const oldOf = <T extends string>(map: Record<string, T>, v: T) => Object.keys(map).find((k) => map[k] === v) ?? v;

export function ProjectsBoard({ id }: { id?: string }) {
  const meta = usePmMeta();
  const url = new URLSearchParams(location.search);
  const all = useLoad(() => api.get<ProjectRow[]>('/api/pm/projects?status=all'), []);
  const [mode, setModeState] = useState<Mode>(() => (url.get('view') === 'list' || (url.get('view') !== 'board' && read('mode') === 'list') ? 'list' : 'board'));
  const setMode = (m: Mode) => (setModeState(m), write('mode', m));
  const [n, setN] = useState(0);
  const [f, setF] = useState<Filter>(NO_FILTER);
  const [subs, setSubsState] = useState(read('subs') === '1');
  const setSubs = (v: boolean) => (setSubsState(v), write('subs', v ? '1' : '0'));
  const [group, setGroupState] = useState<Group>(() => (read('group') as Group) || 'status');
  const [sort, setSortState] = useState<{ by: Sort; dir: 'asc' | 'desc' }>(() => {
    try {
      return JSON.parse(read('sort') ?? '') ?? { by: 'manual', dir: 'asc' };
    } catch {
      return { by: 'manual', dir: 'asc' };
    }
  });
  const setGroup = (g: Group) => (setGroupState(g), write('group', g));
  const setSort = (s: { by: Sort; dir: 'asc' | 'desc' }) => (setSortState(s), write('sort', JSON.stringify(s)));
  const [filterOpen, setFilterOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [modal, setModal] = useState<null | 'project' | 'task' | 'save' | 'budget'>(null);
  const [openId, setOpenId] = useState<string | null>(url.get('task'));
  const [activeView, setActiveView] = useState('');

  const rows = all.data ?? [];
  // No project in the address: the last one opened, else the first running one with tasks, else "Chung".
  const pid = id ?? (rows.find((p) => p.id === read('project'))?.id || rows.find((p) => p.status === 'active' && !p.is_default && p.stats.tasks)?.id || rows.find((p) => p.status === 'active')?.id || rows[0]?.id);
  useEffect(() => void (pid && write('project', pid)), [pid]);
  const proj = useLoad(() => (pid ? api.get<ProjectDetail>(`/api/pm/projects/${pid}`) : Promise.resolve(undefined)), [pid, n]);
  const list = useLoad(() => (pid ? api.get<{ tasks: PmTask[] }>(`/api/pm/tasks?project_id=${pid}&limit=2000`) : Promise.resolve({ tasks: [] as PmTask[] })), [pid, n]);
  const views = useLoad(() => (pid ? api.get<SavedView[]>(`/api/pm/views?project_id=${pid}`) : Promise.resolve([] as SavedView[])), [pid]);
  // Moves shown at once and kept until the next load.
  const [moved, setMoved] = useState<Record<string, Partial<PmTask>>>({});
  useEffect(() => setMoved({}), [list.data]);
  const reload = () => (setN((x) => x + 1), all.reload());

  const p = proj.data;
  const tz = meta?.timezone ?? 'Asia/Ho_Chi_Minh';
  const today = dayIn(new Date().toISOString(), tz)!;
  const me = meta?.me.id ?? null;
  const tasks = useMemo(() => (list.data?.tasks ?? []).map((t) => (moved[t.id] ? { ...t, ...moved[t.id] } : t)), [list.data, moved]);
  const shown = useMemo(() => applyFilter(tasks, f, me, today, tz), [tasks, f, me, today, tz]);
  const tags = useMemo(() => [...new Set(tasks.flatMap((t) => t.tags))].sort((a, b) => a.localeCompare(b, 'vi')), [tasks]);
  const row = rows.find((r) => r.id === pid);
  const count = filterCount(f) + (subs ? 1 : 0);

  const open = (tid: string | null) => {
    setOpenId(tid);
    const q = new URLSearchParams(location.search);
    if (tid) q.set('task', tid);
    else q.delete('task');
    history.replaceState(history.state, '', location.pathname + (q.toString() ? `?${q}` : ''));
  };
  const pick = (v: string) => (setF(NO_FILTER), setActiveView(''), setMoved({}), navigate(`pm/${v}`));
  const move = async (t: PmTask, body: { status_id?: string; before_id?: string; after_id?: string }, order?: number) => {
    const st = p?.statuses.find((s) => s.id === body.status_id);
    setMoved((m) => ({ ...m, [t.id]: { ...m[t.id], ...(st ? { status_id: st.id, status: st, done: st.category === 'done' } : {}), ...(order !== undefined ? { position: order } : {}) } }));
    const r = await act(() => api.post(`/api/pm/tasks/${t.id}/move`, body));
    if (!r) setMoved((m) => ({ ...m, [t.id]: {} }));
    else setN((x) => x + 1);
  };
  const applyView = (v: SavedView) => {
    setActiveView(v.id);
    const o = v.config.filters ?? {};
    setF({ q: o.q ?? '', who: o.assignee ?? '', status: o.status ?? '', prio: o.priority ?? '', tag: o.tag ?? '', due: o.due === 'month' ? '' : (o.due ?? ''), done: o.done !== false });
    if (v.kind === 'board' || v.kind === 'list') setMode(v.kind);
    if (v.config.list) {
      if (v.config.list.group) setGroup(GROUP_OLD[v.config.list.group] ?? 'status');
      if (v.config.list.sort) setSort({ by: SORT_OLD[v.config.list.sort] ?? 'manual', dir: v.config.list.dir ?? 'asc' });
    }
  };

  if (all.data && !rows.length)
    return (
      <div className="s2-today pj-page">
        <h1>Dự án</h1>
        <p className="t2-empty">Chưa có dự án nào.</p>
        <button className="btn" data-tour="pm-new-project" onClick={() => setModal('project')}>
          + Dự án mới
        </button>
        {modal === 'project' && <NewProject meta={meta} onClose={() => setModal(null)} />}
      </div>
    );

  const done = row?.stats.done ?? 0;
  const total = row?.stats.tasks ?? 0;
  const late = tasks.filter((t) => isLate(t, today, tz)).length;
  const customer = p?.contact_name || p?.company_name || p?.opportunity_name;
  const customerTo = p?.contact_id ? `contacts/${p.contact_id}` : p?.company_id ? `companies/${p.company_id}` : 'opportunities';

  return (
    <div className="s2-today dl-page pj-page">
      <header className="t2-head">
        <div>
          <h1>Dự án</h1>
          <p>
            {!p ? (
              ' '
            ) : (
              <>
                <b className="num">
                  {done}/{total}
                </b>{' '}
                việc xong
                {late ? (
                  <>
                    {' · '}
                    <b className="t2-bad">{late} quá hạn</b>
                  </>
                ) : null}
                {p.due_at ? <> · hạn {ddmm(dayIn(p.due_at, tz))}</> : null}
                {customer ? (
                  <>
                    {' · '}
                    <A to={customerTo}>{customer}</A>
                  </>
                ) : null}
              </>
            )}
          </p>
        </div>
        <div className="t2-acts">
          <A to="pm/my" className="btn secondary">
            Việc của tôi
          </A>
          <button className="btn" onClick={() => setModal('task')} disabled={!p}>
            + Công việc
          </button>
        </div>
      </header>

      <div className="ct-tools dl-tools pj-tools">
        <span className="dl-pipe" data-tour="pm-projects">
          <span className="pj-pdot" style={{ '--pc': row?.color } as CSSProperties} aria-hidden="true" />
          <select className="ct-sel" value={pid ?? ''} onChange={(e) => pick(e.target.value)} aria-label="Dự án">
            {(['active', 'paused', 'done', 'archived'] as const).map((s) => {
              const of = rows.filter((r) => r.status === s);
              return of.length ? (
                <optgroup key={s} label={STATE[s]}>
                  {of.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.stats.tasks - r.stats.done})
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
          <span className="ct-rel">
            <button className="btn secondary dl-ico" aria-label="Thêm thao tác với dự án" data-tour-holds={menu ? undefined : 'pm-new-project pm-view-gantt pm-view-settings'} aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <MoreHorizontal size={16} />
            </button>
            {menu && (
              <Pop onClose={() => setMenu(false)}>
                <button role="menuitem" data-tour="pm-new-project" onClick={() => (setMenu(false), setModal('project'))}>
                  Dự án mới
                </button>
                <MenuLink to="pm?view=full">Mọi dự án</MenuLink>
                {pid && (
                  <>
                    <div className="pj-sep" role="separator" />
                    <MenuLink to={`pm/${pid}?view=calendar`}>Lịch</MenuLink>
                    <MenuLink to={`pm/${pid}?view=gantt`} tour="pm-view-gantt">Gantt</MenuLink>
                    <MenuLink to={`pm/${pid}?view=workload`}>Khối lượng công việc</MenuLink>
                    <button role="menuitem" onClick={() => (setMenu(false), setModal('budget'))}>
                      Ngân sách & chi phí
                    </button>
                    <MenuLink to={`pm/${pid}?view=settings`} tour="pm-view-settings">Cài đặt dự án</MenuLink>
                  </>
                )}
                <div className="pj-sep" role="separator" />
                <MenuLink to={pid ? `time?project=${pid}` : 'time'}>Chấm công dự án</MenuLink>
                <MenuLink to={pid ? `profit?project=${pid}` : 'profit'}>Lợi nhuận dự án</MenuLink>
              </Pop>
            )}
          </span>
        </span>
        {/* the tour waits for pm-views to appear once the new project is made: not while the dialog is open */}
        <div className="ct-seg" role="group" aria-label="Cách xem" data-tour={modal ? undefined : 'pm-views'}>
          {(
            [
              ['board', 'Bảng'],
              ['list', 'Danh sách'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} aria-pressed={mode === k} data-tour={`pm-view-${k}`} data-tour-holds={k === 'board' && mode !== k ? 'pm-board' : undefined} onClick={() => setMode(k)}>
              {l}
            </button>
          ))}
        </div>
        <label className="c2-search dl-search">
          <Search size={15} aria-hidden="true" />
          <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Tìm công việc…" aria-label="Tìm công việc" />
        </label>
        <span className="ct-rel">
          <button className={`btn secondary dl-filterb${count || activeView ? ' on' : ''}`} data-tour="pm-filters" aria-expanded={filterOpen} onClick={() => setFilterOpen(!filterOpen)}>
            <SlidersHorizontal size={15} aria-hidden="true" /> Lọc{count ? ` · ${count}` : ''}
          </button>
          {filterOpen && (
            <Pop onClose={() => setFilterOpen(false)} className="dl-filter" bare>
              <Chips
                legend="Người làm"
                value={f.who}
                onChange={(who) => setF({ ...f, who })}
                options={[
                  ['', 'Tất cả'],
                  ['me', 'Tôi'],
                  ['none', 'Chưa giao'],
                  ...(meta?.team ?? []).filter((u) => u.id !== me).map((u) => [u.id, u.name] as [string, string]),
                ]}
              />
              <Chips
                legend="Trạng thái"
                value={f.status}
                onChange={(status) => setF({ ...f, status })}
                options={[
                  ['', 'Tất cả'],
                  ...(p?.statuses ?? []).map((s) => [s.id, s.name] as [string, string]),
                ]}
              />
              <Chips
                legend="Ưu tiên"
                value={f.prio}
                onChange={(prio) => setF({ ...f, prio })}
                options={[
                  ['', 'Tất cả'],
                  ...[4, 3, 2, 1, 0].map((x) => [String(x), PRIO_LABEL[x]] as [string, string]),
                ]}
              />
              <Chips
                legend="Hạn"
                value={f.due}
                onChange={(due) => setF({ ...f, due })}
                options={[
                  ['', 'Tất cả'],
                  ['overdue', 'Quá hạn'],
                  ['today', 'Hôm nay'],
                  ['week', '7 ngày tới'],
                  ['none', 'Chưa có hạn'],
                ]}
              />
              {tags.length > 0 && <Chips legend="Thẻ" value={f.tag} onChange={(tag) => setF({ ...f, tag })} options={[['', 'Tất cả'], ...tags.map((x) => [x, x] as [string, string])]} />}
              <fieldset className="dl-fsec">
                <legend>Hiển thị</legend>
                <label className="ct-check">
                  <input type="checkbox" checked={f.done} onChange={(e) => setF({ ...f, done: e.target.checked })} /> Hiện việc đã xong
                </label>
                <label className="ct-check">
                  <input type="checkbox" checked={subs} onChange={(e) => setSubs(e.target.checked)} /> Hiện việc con thành thẻ riêng
                </label>
              </fieldset>
              <fieldset className="dl-fsec">
                <legend>Bộ lọc đã lưu</legend>
                <div className="dl-chips">
                  {(views.data ?? []).map((v) => (
                    <button key={v.id} className="dl-chip" aria-pressed={activeView === v.id} onClick={() => applyView(v)}>
                      {v.name}
                      {v.shared ? ' · nhóm' : ''}
                    </button>
                  ))}
                  <button className="dl-chip" onClick={() => (setFilterOpen(false), setModal('save'))}>
                    + Lưu bộ lọc này
                  </button>
                </div>
                {activeView && (
                  <button
                    className="btn small ghost pj-danger pj-left"
                    onClick={async () => {
                      if (!confirmAsk('Xoá bộ lọc đã lưu này?')) return;
                      if (await act(() => api.del(`/api/pm/views/${activeView}`), 'Đã xoá bộ lọc')) (setActiveView(''), views.reload());
                    }}
                  >
                    Xoá bộ lọc đang chọn
                  </button>
                )}
              </fieldset>
              <div className="dl-fend">
                <button className="btn small ghost" disabled={!count && !f.q && !activeView} onClick={() => (setF(NO_FILTER), setSubs(false), setActiveView(''))}>
                  Bỏ lọc
                </button>
                <button className="btn small" onClick={() => setFilterOpen(false)}>
                  Xong
                </button>
              </div>
            </Pop>
          )}
        </span>
      </div>

      {!p || !list.data || !meta ? (
        <div className="ct-wait" aria-busy="true" />
      ) : mode === 'board' ? (
        <Board key={p.id} project={p} tasks={subs ? shown : shown.filter((t) => !t.parent_id)} all={tasks} today={today} tz={tz} onOpen={open} onMove={move} onAdded={() => setN((x) => x + 1)} />
      ) : (
        <List project={p} tasks={shown} meta={meta} today={today} tz={tz} group={group} onGroup={setGroup} sort={sort} onSort={setSort} filtered={filterCount(f) > 0 || !!f.q} onOpen={open} reload={() => setN((x) => x + 1)} />
      )}

      {openId && <TaskPanel key={openId} id={openId} inProject onClose={() => open(null)} onChanged={reload} onOpen={open} />}
      {modal === 'project' && <NewProject meta={meta} onClose={() => setModal(null)} />}
      {modal === 'task' && p && meta && <NewTask project={p} meta={meta as Meta} onClose={() => setModal(null)} onCreated={(t: Task) => (setModal(null), reload(), open(t.id))} />}
      {modal === 'save' && meta && (
        <SaveView
          manager={meta.me.manager}
          onClose={() => setModal(null)}
          onSave={async (name: string, shared: boolean) => {
            const filters = { q: f.q, assignee: f.who, status: f.status, priority: f.prio, tag: f.tag, due: f.due, done: f.done };
            const r = await act(() => api.post<SavedView>('/api/pm/views', { name, shared, kind: mode, project_id: pid, config: { filters, list: { group: oldOf(GROUP_OLD, group), sort: oldOf(SORT_OLD, sort.by), dir: sort.dir } } }), 'Đã lưu bộ lọc');
            if (r) (setModal(null), await views.reload(), setActiveView(r.id));
          }}
        />
      )}
      {modal === 'budget' && pid && (
        <Modal title="Ngân sách & chi phí" onClose={() => setModal(null)} wide>
          <Suspense fallback={<div className="ct-wait" aria-busy="true" />}>
            <PmBudgetStrip projectId={pid} />
          </Suspense>
        </Modal>
      )}
    </div>
  );
}

function MenuLink({ to, tour, children }: { to: string; tour?: string; children: React.ReactNode }) {
  return (
    <A to={to} className="dl-mi" tour={tour}>
      {children}
    </A>
  );
}

function Chips({ legend, value, onChange, options }: { legend: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <fieldset className="dl-fsec">
      <legend>{legend}</legend>
      <div className="dl-chips">
        {options.map(([k, l]) => (
          <button key={k || '-'} className="dl-chip" aria-pressed={value === k} onClick={() => onChange(k)}>
            {l}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- board */

export function TaskCard({ t, today, tz, drag, onOpen, onKey, onDragStart, onDragEnd }: { t: PmTask; today: string; tz: string; drag?: boolean; onOpen: () => void; onKey?: (e: KE) => void; onDragStart?: (e: React.DragEvent) => void; onDragEnd?: () => void }) {
  const due = dayIn(t.due_at, tz);
  const late = isLate(t, today, tz);
  const checks = (t.checklists ?? []).flatMap((c) => c.items);
  return (
    <article
      className={`dl-card pj-card${drag ? ' dragging' : ''}${t.done ? ' done' : ''}`}
      data-id={t.id}
      draggable={!!onDragStart}
      tabIndex={0}
      role="button"
      aria-label={`${t.title}${due ? `, hạn ${ddmm(due)}${late ? ', quá hạn' : ''}` : ''}${t.assignees[0] ? `, ${t.assignees[0].name}` : ''}. Enter để mở, mũi tên trái phải để chuyển cột.`}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') return void (e.preventDefault(), onOpen());
        onKey?.(e);
      }}
    >
      <b className="dl-cname">{t.title}</b>
      {t.parent_id && <span className="dl-cwho">↳ việc con</span>}
      <div className="dl-crow">
        <PrioDot p={t.priority} />
        {due && <span className={`num pj-due${late ? ' late' : ''}`}>{ddmm(due)}</span>}
        {t.subtasks.total > 0 && (
          <span className="pj-mini num" title="Việc con">
            ☰ {t.subtasks.done}/{t.subtasks.total}
          </span>
        )}
        {checks.length > 0 && (
          <span className="pj-mini num" title="Danh sách kiểm tra">
            ✓ {checks.filter((c) => c.done).length}/{checks.length}
          </span>
        )}
        {t.blocked && (
          <span className="pj-mini warn" title="Đang chờ việc khác">
            ⏸
          </span>
        )}
        <span className="pj-avs">
          {t.assignees.slice(0, 2).map((a) => (
            <Avatar key={a.id} name={a.name} small />
          ))}
          {!t.assignees.length && <Avatar small />}
        </span>
      </div>
    </article>
  );
}

function Board({ project, tasks, all, today, tz, onOpen, onMove, onAdded }: { project: ProjectDetail; tasks: PmTask[]; all: PmTask[]; today: string; tz: string; onOpen: (id: string) => void; onMove: (t: PmTask, body: { status_id?: string; before_id?: string; after_id?: string }, order?: number) => void; onAdded: () => void }) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ col: string; i: number } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [active, setActive] = useState(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chip = barRef.current?.children[active] as HTMLElement | undefined;
    const bar = barRef.current;
    if (chip && bar && bar.offsetParent) bar.scrollTo({ left: chip.offsetLeft - 16, behavior: 'smooth' });
  }, [active]);
  const cols = boardColumns(project.statuses, tasks);
  const end = () => (setDrag(null), setOver(null));
  const byId = (id: string) => all.find((t) => t.id === id);
  // Where in a column the pointer is: before the first card whose middle lies below it.
  const indexAt = (el: HTMLElement, y: number) => {
    let i = 0;
    for (const c of el.querySelectorAll<HTMLElement>('.pj-card')) {
      if (c.dataset.id === drag) continue;
      const r = c.getBoundingClientRect();
      if (y > r.top + r.height / 2) i++;
      else break;
    }
    return i;
  };
  const step = (t: PmTask, dir: -1 | 1) => {
    const i = project.statuses.findIndex((s) => s.id === (t.status_id ?? project.statuses[0]?.id));
    const next = project.statuses[i + dir];
    if (next) onMove(t, { status_id: next.id });
  };
  const add = async (status: string) => {
    const v = title.trim();
    if (!v) return setAdding(null);
    setTitle('');
    if (await act(() => api.post('/api/pm/tasks', { title: v, project_id: project.id, status_id: status }))) onAdded();
  };
  const onScroll = () => {
    const el = boardRef.current;
    if (el && el.clientWidth) setActive(Math.round(el.scrollLeft / el.clientWidth));
  };
  const show = (i: number) => {
    (boardRef.current?.children[i] as HTMLElement | undefined)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
    setActive(i);
  };

  return (
    <>
      <div className="dl-stagebar" role="tablist" aria-label="Cột trạng thái" ref={barRef}>
        {cols.map((c, i) => (
          <button key={c.id} role="tab" aria-selected={active === i} onClick={() => show(i)}>
            {c.name} <span className="num">{c.tasks.length}</span>
          </button>
        ))}
      </div>
      <div className="dl-board pj-board" data-tour="pm-board" ref={boardRef} onScroll={onScroll} aria-label="Công việc theo trạng thái">
        {cols.map((c) => (
          <section
            key={c.id}
            className={`dl-col pj-col${over?.col === c.id ? ' over' : ''}`}
            aria-label={`${c.name}, ${c.tasks.length} công việc`}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              const i = indexAt(e.currentTarget, e.clientY);
              if (over?.col !== c.id || over.i !== i) setOver({ col: c.id, i });
            }}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              const t = byId(e.dataTransfer.getData('text/plain') || drag || '');
              const i = indexAt(e.currentTarget, e.clientY);
              end();
              if (!t) return;
              const place = dropPlace(c.tasks, i, t.id);
              const rest = c.tasks.filter((x) => x.id !== t.id);
              const order = rest.length ? (i <= 0 ? rest[0].position - 1 : i >= rest.length ? rest[rest.length - 1].position + 1 : (rest[i - 1].position + rest[i].position) / 2) : 0;
              const same = (t.status_id ?? project.statuses[0]?.id) === c.id;
              if (same && c.tasks.findIndex((x) => x.id === t.id) === i) return;
              onMove(t, { ...(same ? {} : { status_id: c.id }), ...place }, order);
            }}
          >
            <header>
              <span className="ct-pill dl-own" style={{ '--stage': c.color } as CSSProperties}>
                {c.name}
              </span>
              <span className="ct-soft num">{c.tasks.length}</span>
              <button className="dl-fold" aria-label={`Thêm công việc vào ${c.name}`} title="Thêm công việc" onClick={() => (setAdding(c.id), setTitle(''))}>
                <Plus size={15} />
                <span className="pj-addtxt">Thêm việc</span>
              </button>
            </header>
            {adding === c.id && (
              <input
                className="pj-quick"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => (e.key === 'Enter' ? void add(c.id) : e.key === 'Escape' && setAdding(null))}
                onBlur={() => void add(c.id)}
                placeholder="Tên công việc, Enter để thêm"
                aria-label={`Công việc mới trong ${c.name}`}
              />
            )}
            {c.tasks.map((t, i) => (
              <div key={t.id} className={over?.col === c.id && over.i === i && drag !== t.id ? 'pj-gap' : undefined}>
                <TaskCard
                  t={t}
                  today={today}
                  tz={tz}
                  drag={drag === t.id}
                  onOpen={() => onOpen(t.id)}
                  onDragStart={(e) => (e.dataTransfer.setData('text/plain', t.id), (e.dataTransfer.effectAllowed = 'move'), setDrag(t.id))}
                  onDragEnd={end}
                  onKey={(e) => {
                    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                    e.preventDefault();
                    step(t, e.key === 'ArrowLeft' ? -1 : 1);
                  }}
                />
              </div>
            ))}
            {!c.tasks.length && adding !== c.id && <div className="dl-empty">Kéo thẻ vào đây</div>}
          </section>
        ))}
      </div>
    </>
  );
}

/* ----------------------------------------------------------------------------------------------------------------- list */

const GROUPS: [Group, string][] = [
  ['status', 'Trạng thái'],
  ['section', 'Phần'],
  ['who', 'Người làm'],
  ['prio', 'Ưu tiên'],
  ['due', 'Hạn'],
  ['none', 'Không nhóm'],
];

function List({ project, tasks, meta, today, tz, group, onGroup, sort, onSort, filtered, onOpen, reload }: { project: ProjectDetail; tasks: PmTask[]; meta: Meta; today: string; tz: string; group: Group; onGroup: (g: Group) => void; sort: { by: Sort; dir: 'asc' | 'desc' }; onSort: (s: { by: Sort; dir: 'asc' | 'desc' }) => void; filtered: boolean; onOpen: (id: string) => void; reload: () => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [openKids, setOpenKids] = useState<Set<string>>(new Set());
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const top = tasks.filter((t) => !t.parent_id || !tasks.some((x) => x.id === t.parent_id));
  const groups = listGroups(sortTasks(top, sort.by, sort.dir), group, { statuses: project.statuses, sections: project.sections, team: meta.team, today, tz });
  const kidsOf = (id: string) => sortTasks(tasks.filter((t) => t.parent_id === id), sort.by, sort.dir);
  const head = (by: Sort, label: string) => (
    <button className="dl-sort" onClick={() => onSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' })} aria-label={`Sắp theo ${label}`}>
      {label} {sort.by === by && <span aria-hidden="true">{sort.dir === 'asc' ? '↑' : '↓'}</span>}
    </button>
  );
  const bulk = async (body: Record<string, unknown>, ok: string) => {
    const r = await act(() => api.post<{ updated: number; failed: { id: string; error: string }[] }>('/api/pm/tasks/bulk', { ids: [...sel], ...body }));
    if (!r) return;
    if (r.failed.length) toast(`${r.updated} đã đổi, ${r.failed.length} không đổi được: ${r.failed[0].error}`);
    else toast(ok);
    setSel(new Set());
    reload();
  };
  const add = async (defaults: Record<string, unknown>) => {
    const v = title.trim();
    setAdding(null);
    setTitle('');
    if (v && (await act(() => api.post('/api/pm/tasks', { title: v, project_id: project.id, ...defaults })))) reload();
  };
  const line = (t: PmTask, depth: number): React.ReactNode => {
    const due = dayIn(t.due_at, tz);
    const late = isLate(t, today, tz);
    const kids = openKids.has(t.id) ? kidsOf(t.id) : [];
    return (
      <Fragment key={t.id}>
        <tr className={sel.has(t.id) ? 'on' : undefined}>
          <td className="dl-tick">
            <input type="checkbox" checked={sel.has(t.id)} aria-label={`Chọn ${t.title}`} onChange={(e) => setSel(new Set(e.target.checked ? [...sel, t.id] : [...sel].filter((x) => x !== t.id)))} />
          </td>
          <td className="ct-who">
            <div className="dl-td pj-tname" style={{ '--depth': depth } as CSSProperties}>
              <input
                type="checkbox"
                className="pj-done s"
                checked={t.done}
                aria-label={t.done ? `Mở lại ${t.title}` : `${t.title} đã xong`}
                onChange={async (e) => (await act(() => api.patch(`/api/pm/tasks/${t.id}`, { done: e.target.checked }))) && reload()}
              />
              {t.subtasks.total > 0 ? (
                <button className="pj-caret" aria-expanded={openKids.has(t.id)} aria-label={openKids.has(t.id) ? `Ẩn việc con của ${t.title}` : `Hiện việc con của ${t.title}`} onClick={() => setOpenKids(new Set(openKids.has(t.id) ? [...openKids].filter((x) => x !== t.id) : [...openKids, t.id]))}>
                  <ChevronRight size={14} />
                </button>
              ) : null}
              <span className={`pj-ttl${t.done ? ' done' : ''}`} {...pressable(() => onOpen(t.id))}>
                {t.title}
              </span>
              {t.subtasks.total > 0 && <span className="pj-mini num">{t.subtasks.done}/{t.subtasks.total}</span>}
            </div>
          </td>
          <td>
            <div className="dl-td" {...pressable(() => onOpen(t.id))}>
              {t.status && (
                <span className="ct-pill dl-own" style={{ '--stage': t.status.color } as CSSProperties}>
                  {t.status.name}
                </span>
              )}
            </div>
          </td>
          <td>
            <div className="dl-td dl-owner" {...pressable(() => onOpen(t.id))}>
              {t.assignees.length ? (
                <>
                  <Avatar name={t.assignees[0].name} small /> <span className="pj-clip">{t.assignees.map((a) => a.name).join(', ')}</span>
                </>
              ) : (
                <span className="ct-soft">Chưa giao</span>
              )}
            </div>
          </td>
          <td>
            <div className="dl-td" {...pressable(() => onOpen(t.id))}>
              <span className={`num pj-due${late ? ' late' : ''}`}>{due ? ddmm(due) : '–'}</span>
            </div>
          </td>
          <td>
            <div className="dl-td" {...pressable(() => onOpen(t.id))}>
              <PrioDot p={t.priority} /> <span className="ct-soft">{t.priority ? PRIO_LABEL[t.priority] : '–'}</span>
            </div>
          </td>
        </tr>
        {kids.map((k) => line(k, depth + 1))}
      </Fragment>
    );
  };

  return (
    <div className="pj-list">
      <div className="pj-listbar">
        <label>
          <span className="ct-soft">Nhóm theo</span>
          <select className="ct-sel" value={group} onChange={(e) => onGroup(e.target.value as Group)}>
            {GROUPS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="ct-soft">Sắp theo</span>
          <select className="ct-sel" value={sort.by} onChange={(e) => onSort({ ...sort, by: e.target.value as Sort })}>
            <option value="manual">Thứ tự trên bảng</option>
            <option value="due">Hạn</option>
            <option value="prio">Ưu tiên</option>
            <option value="title">Tên</option>
            <option value="created">Ngày tạo</option>
            <option value="updated">Ngày sửa</option>
          </select>
        </label>
      </div>
      {sel.size > 0 && (
        <div className="dl-bulk" role="toolbar" aria-label="Sửa nhiều công việc">
          <b>{sel.size} đã chọn</b>
          <select aria-label="Đổi trạng thái" value="" onChange={(e) => e.target.value && void bulk({ patch: { status_id: e.target.value } }, 'Đã đổi trạng thái')}>
            <option value="">Trạng thái…</option>
            {project.statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select aria-label="Giao cho" value="" onChange={(e) => e.target.value && void bulk({ patch: { add_assignees: [e.target.value] } }, 'Đã giao việc')}>
            <option value="">Giao cho…</option>
            {meta.team.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <select aria-label="Đổi ưu tiên" value="" onChange={(e) => e.target.value !== '' && void bulk({ patch: { priority: Number(e.target.value) } }, 'Đã đổi ưu tiên')}>
            <option value="">Ưu tiên…</option>
            {[4, 3, 2, 1, 0].map((x) => (
              <option key={x} value={x}>
                {PRIO_LABEL[x]}
              </option>
            ))}
          </select>
          <select aria-label="Đổi phần" value="" onChange={(e) => e.target.value && void bulk({ patch: { section_id: e.target.value === '-' ? null : e.target.value } }, 'Đã đổi phần')}>
            <option value="">Phần…</option>
            <option value="-">Chưa có phần</option>
            {project.sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input type="date" aria-label="Đặt hạn" onChange={(e) => e.target.value && void bulk({ patch: { due_at: e.target.value } }, 'Đã đặt hạn')} />
          <span className="dl-tagbox">
            <input
              placeholder="+ thẻ, Enter"
              aria-label="Thêm thẻ"
              onKeyDown={(e) => {
                const v = e.currentTarget.value.trim();
                if (e.key === 'Enter' && v) (void bulk({ add_tags: [v] }, 'Đã thêm thẻ'), (e.currentTarget.value = ''));
              }}
            />
          </span>
          <button className="btn small ghost pj-danger" onClick={() => confirmAsk(`Xoá ${sel.size} công việc?`) && void bulk({ action: 'delete' }, 'Đã xoá')}>
            Xoá
          </button>
          <button className="btn small ghost" onClick={() => setSel(new Set())}>
            Bỏ chọn
          </button>
        </div>
      )}
      {!tasks.length ? (
        <p className="t2-empty">{filtered ? 'Không có công việc nào khớp bộ lọc.' : 'Dự án chưa có công việc nào.'}</p>
      ) : (
        <div className="ct-wrap dl-list">
          <table className="ct-table">
            <thead>
              <tr>
                <th className="dl-tick">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả"
                    checked={sel.size > 0 && sel.size === top.length}
                    onChange={(e) => setSel(new Set(e.target.checked ? top.map((t) => t.id) : []))}
                  />
                </th>
                <th className="ct-who">{head('title', 'Công việc')}</th>
                <th>Trạng thái</th>
                <th>Người làm</th>
                <th>{head('due', 'Hạn')}</th>
                <th>{head('prio', 'Ưu tiên')}</th>
              </tr>
            </thead>
            {groups.map((g) => {
              const shut = folded.has(g.key);
              return (
                <tbody key={g.key}>
                  {g.label && (
                    <tr className="pj-grp">
                      <td colSpan={6}>
                        <button className="pj-caret" aria-expanded={!shut} onClick={() => setFolded(new Set(shut ? [...folded].filter((x) => x !== g.key) : [...folded, g.key]))}>
                          <ChevronRight size={14} />
                          <b className={g.key === 'late' ? 't2-bad' : undefined}>{g.label}</b> <span className="ct-soft num">{g.tasks.length}</span>
                        </button>
                      </td>
                    </tr>
                  )}
                  {!shut && g.tasks.map((t) => line(t, 0))}
                  {!shut && (
                    <tr className="pj-addrow">
                      <td />
                      <td colSpan={5}>
                        {adding === g.key ? (
                          <input
                            className="pj-quick"
                            autoFocus
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            onKeyDown={(e) => (e.key === 'Enter' ? void add(g.defaults) : e.key === 'Escape' && setAdding(null))}
                            onBlur={() => void add(g.defaults)}
                            placeholder="Tên công việc, Enter để thêm"
                            aria-label={g.label ? `Công việc mới trong ${g.label}` : 'Công việc mới'}
                          />
                        ) : (
                          <button className="pj-addbtn" onClick={() => (setAdding(g.key), setTitle(''))}>
                            + Thêm công việc
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </div>
  );
}
