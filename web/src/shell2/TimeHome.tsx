import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { MoreHorizontal, Play, Square, X } from 'lucide-react';
import { api, currentLocation } from '../api';
import { act, confirmAsk, Modal, pressable, toast, useLoad } from '../ui';
import { can, useSession } from '../session';
import { usePmMeta, useTick, zonedIso, type Meta, type Project, type Task } from '../pages/PmKit';
import { Pop } from './DealTable';
import { A } from './parts';
import { addDays, byDay, clock, dayLabel, dayProjects, ddmm, hoursNum, hoursText, mondayOf, parseMinutes, weekGrid, weekRange, wdShort, type EntryLike } from './time-model';
import './deals.css';
import './projects.css';
import './time-profit.css';

/**
 * Chấm công of shell v2 (`time`, `time/log`, `time/pending`): what runs now, where did the week go, what waits for approval?
 * On top the timer bar (dự án, việc, ghi chú, Bắt đầu / Dừng); then three small tabs – Tuần (a calm grid ngày × dự án; a cell
 * opens a side panel with that day's entries and a quick add), Nhật ký (the last two weeks by day, every entry editable) and
 * Chờ duyệt (managers). Submitting, approving, rejecting and reopening a week sit under the grid; export, reports, invoicing
 * hours and settings sit in ⋯ (the last three open the former page's tabs `time/reports|billing|settings`).
 * On a phone the grid becomes a list of the week's days. `?project=<id>` (from the project board) narrows everything to one project.
 * Data: /api/pm/timer, /api/pm/time, /api/pm/timesheet, /api/pm/timesheet/pending|submit|decide, /api/pm/time/export.csv.
 */

interface Entry extends EntryLike {
  user_id: string;
  user_name: string;
  started_at: string;
  ended_at: string | null;
  has_clock: boolean;
  note: string;
  running: boolean;
  approval: string;
  invoice_number: string | null;
  auto_stopped: boolean;
}
interface Running extends Entry {
  location_name: string;
  other_location: boolean;
}
interface Sheet {
  week: string;
  days: string[];
  user_id: string;
  total: number;
  billable_total: number;
  entries: Entry[];
  status: 'open' | 'submitted' | 'approved' | 'rejected';
  note: string;
  locked: boolean;
  approval_required: boolean;
}
interface Pending {
  user_id: string;
  user_name: string;
  week: string;
  submitted_at: string;
}
type Tab = 'week' | 'log' | 'pending';

const WEEK_STATE: Record<Sheet['status'], [string, string]> = {
  open: ['Đang mở', ''],
  submitted: ['Chờ duyệt', 'wait'],
  approved: ['Đã duyệt', 'ok'],
  rejected: ['Bị từ chối', 'bad'],
};
const APPROVAL: Record<string, string> = {
  submitted: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Bị từ chối',
};
const bump = () => window.dispatchEvent(new Event('pm:timer'));
const tabOf = (t: string): Tab => (t === 'log' ? 'log' : t === 'pending' ? 'pending' : 'week');

export function TimeHome({ tab = '' }: { tab?: string }) {
  const meta = usePmMeta();
  const session = useSession();
  const payments = can(session, 'payments');
  const [cur, setCur] = useState<Tab>(tabOf(tab));
  const [projectId, setProjectId] = useState(() => new URLSearchParams(location.search).get('project') ?? '');
  const projects = useLoad(() => api.get<Project[]>('/api/pm/projects?status=all'), []);
  const pending = useLoad(() => api.get<Pending[]>('/api/pm/timesheet/pending'), []);
  const [n, setN] = useState(0);
  const reload = () => (setN((x) => x + 1), pending.reload(), bump());
  const [focus, setFocus] = useState<{ user: string; week: string } | null>(null);
  const [menu, setMenu] = useState(false);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    const on = () => setN((x) => x + 1);
    window.addEventListener('pm:timer', on);
    return () => window.removeEventListener('pm:timer', on);
  }, []);
  const go = (t: Tab) => {
    setCur(t);
    history.replaceState(history.state, '', `${location.pathname.replace(/\/time(\/.*)?$/, '/time')}${t === 'week' ? '' : `/${t}`}${location.search}`);
  };
  const clearProject = () => {
    setProjectId('');
    const q = new URLSearchParams(location.search);
    q.delete('project');
    history.replaceState(history.state, '', location.pathname + (q.toString() ? `?${q}` : ''));
  };

  if (!meta) return <div className="s2-today tm-page ct-wait" aria-busy="true" />;
  const manager = meta.me.manager;
  const tz = meta.timezone;
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const week = mondayOf(today);
  const proj = (projects.data ?? []).find((p) => p.id === projectId);
  const nPending = pending.data?.length ?? 0;
  const loc = encodeURIComponent(currentLocation());
  const csv = `/api/pm/time/export.csv?from=${addDays(week, -21)}&to=${addDays(week, 6)}&user_id=${manager ? 'all' : 'me'}${projectId ? `&project_id=${projectId}` : ''}&locationId=${loc}`;

  return (
    <div className="s2-today tm-page">
      <header className="t2-head">
        <div>
          <h1>Chấm công</h1>
          <WeekSum n={n} week={week} me={meta.me.id ?? ''} projectId={projectId} />
        </div>
        <div className="t2-acts">
          <button className="btn secondary" data-tour="pm-manual-entry" onClick={() => setManual(true)}>
            + Nhập giờ
          </button>
          <span className="ct-rel">
            <button className="btn secondary dl-ico" aria-label="Thêm thao tác chấm công" data-tour-holds={menu ? undefined : 'pm-time-tab-reports pm-time-tab-billing'} aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <MoreHorizontal size={16} />
            </button>
            {menu && (
              <Pop right onClose={() => setMenu(false)}>
                <a role="menuitem" className="dl-mi" href={csv}>
                  Xuất CSV (4 tuần gần nhất)
                </a>
                <MenuLink to="time/reports" tour="pm-time-tab-reports">Báo cáo giờ</MenuLink>
                {payments && <MenuLink to="time/billing" tour="pm-time-tab-billing">Lập hoá đơn từ giờ</MenuLink>}
                {manager && <MenuLink to="time/settings">Cài đặt chấm công & đơn giá</MenuLink>}
                <div className="pj-sep" role="separator" />
                <MenuLink to={projectId ? `profit?project=${projectId}` : 'profit'}>Lợi nhuận dự án</MenuLink>
                <MenuLink to={projectId ? `pm/${projectId}` : 'pm'}>Dự án & công việc</MenuLink>
                <MenuLink to="time?view=full">Trang đầy đủ</MenuLink>
              </Pop>
            )}
          </span>
        </div>
      </header>

      <TimerBar projects={projects.data ?? []} preset={projectId} n={n} onChange={reload} />

      <div className="ct-tools tm-tools">
        <div className="ct-seg" role="group" aria-label="Xem">
          <button aria-pressed={cur === 'week'} data-tour="pm-time-tab-week" data-tour-holds={cur === 'week' ? undefined : 'pm-timesheet'} onClick={() => go('week')}>
            Tuần
          </button>
          <button aria-pressed={cur === 'log'} onClick={() => go('log')}>
            Nhật ký
          </button>
          {manager && (
            <button aria-pressed={cur === 'pending'} onClick={() => go('pending')}>
              Chờ duyệt
              {nPending ? <span className="tm-count">{nPending}</span> : null}
            </button>
          )}
        </div>
        {proj && (
          <span className="tm-chip">
            <i className="pj-pdot" style={{ '--pc': proj.color } as CSSProperties} aria-hidden="true" />
            {proj.name}
            <button aria-label="Bỏ lọc dự án" onClick={clearProject}>
              <X size={13} />
            </button>
          </span>
        )}
      </div>

      {cur === 'week' ? (
        <WeekView meta={meta} today={today} n={n} projectId={projectId} focus={focus} onChanged={reload} />
      ) : cur === 'log' ? (
        <LogView meta={meta} today={today} n={n} projectId={projectId} onChanged={reload} />
      ) : (
        <PendingView list={pending.data} onOpen={(p) => (setFocus({ user: p.user_id, week: p.week }), go('week'))} onDecided={reload} />
      )}

      {manual && <ManualEntry meta={meta} today={today} projects={projects.data ?? []} preset={projectId} onClose={() => setManual(false)} onSaved={() => (setManual(false), reload())} />}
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

/** "Tuần này 32,5 giờ · 28 giờ tính phí" under the title. */
function WeekSum({ n, week, me, projectId }: { n: number; week: string; me: string; projectId: string }) {
  const s = useLoad(() => (me ? api.get<{ entries: Entry[] }>(`/api/pm/time?from=${week}&to=${addDays(week, 6)}&user_id=me&limit=1000`) : Promise.resolve({ entries: [] as Entry[] })), [n, week, me]);
  const list = (s.data?.entries ?? []).filter((e) => !projectId || e.project_id === projectId);
  const total = list.reduce((a, e) => a + e.seconds, 0);
  const bill = list.filter((e) => e.billable).reduce((a, e) => a + e.seconds, 0);
  return (
    <p>
      Tuần này của bạn <b className="num">{hoursText(total)}</b> · <b className="num">{hoursText(bill)}</b> tính phí
    </p>
  );
}

// --- timer --------------------------------------------------------------------------------------------------------------------

function TaskSelect({ project, value, onChange, label = 'Việc' }: { project: string; value: string; onChange: (id: string) => void; label?: string }) {
  const tasks = useLoad(() => (project ? api.get<{ tasks: Task[] }>(`/api/pm/tasks?project_id=${project}&done=open&limit=300&sort=title`) : Promise.resolve({ tasks: [] as Task[] })), [project]);
  return (
    <select className="ct-sel" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} disabled={!project}>
      <option value="">Không gắn việc</option>
      {(tasks.data?.tasks ?? []).map((t) => (
        <option key={t.id} value={t.id}>
          {t.parent_id ? '↳ ' : ''}
          {t.title}
        </option>
      ))}
    </select>
  );
}

function ProjectSelect({ projects, value, onChange }: { projects: Project[]; value: string; onChange: (id: string) => void }) {
  return (
    <select className="ct-sel" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Dự án">
      <option value="">Chọn dự án…</option>
      {projects
        .filter((p) => p.status !== 'archived')
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </select>
  );
}

function TimerBar({ projects, preset, n, onChange }: { projects: Project[]; preset: string; n: number; onChange: () => void }) {
  const timer = useLoad(() => api.get<{ running: Running | null; today_seconds: number }>('/api/pm/timer'), [n]);
  const [project, setProject] = useState(preset);
  const [task, setTask] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => setProject(preset), [preset]);
  useTick(1000);
  const run = timer.data?.running;
  const elapsed = run ? (Date.now() - Date.parse(run.started_at)) / 1000 : 0;
  const todayS = timer.data?.today_seconds ?? 0;
  return (
    <section className={`tm-timer${run ? ' on' : ''}`} aria-label="Bấm giờ" data-tour={run ? 'pm-timer-card' : 'pm-timer-card pm-timer-pick'}>
      {run ? (
        <>
          <span className="tm-clock num" aria-live="off">
            {clock(elapsed)}
          </span>
          <div className="tm-what">
            <b>{run.task_title || run.project_name || 'Đang bấm giờ'}</b>
            <small>
              {run.task_title && run.project_name ? run.project_name : ''}
              {run.other_location ? ` · ở ${run.location_name}` : ''}
            </small>
          </div>
          <input className="tm-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú (tuỳ chọn)" aria-label="Ghi chú" />
          <button
            className="btn danger tm-go"
            onClick={async () => {
              const r = await act(() =>
                api.post<{ discarded?: boolean }>('/api/pm/timer/stop', {
                  note: note || undefined,
                }),
              );
              if (r?.discarded) toast('Dưới 1 giây – không lưu');
              if (r) (setNote(''), onChange());
            }}
          >
            <Square size={14} aria-hidden="true" /> Dừng
          </button>
        </>
      ) : (
        <>
          <ProjectSelect projects={projects} value={project} onChange={(v) => (setProject(v), setTask(''))} />
          <TaskSelect project={project} value={task} onChange={setTask} />
          <input className="tm-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú (tuỳ chọn)" aria-label="Ghi chú" />
          <button
            className="btn tm-go"
            disabled={!project && !task}
            onClick={async () => {
              const r = await act(() =>
                api.post('/api/pm/timer/start', {
                  project_id: project || undefined,
                  task_id: task || undefined,
                  note: note || undefined,
                }),
              );
              if (r) (setNote(''), onChange());
            }}
          >
            <Play size={14} aria-hidden="true" /> Bắt đầu
          </button>
        </>
      )}
      <small className="tm-today" title="Mỗi người chỉ chạy một bộ bấm giờ – bắt đầu cái mới sẽ dừng cái cũ.">
        Hôm nay <b className="num">{hoursText(todayS)}</b>
      </small>
    </section>
  );
}

// --- week ---------------------------------------------------------------------------------------------------------------------

function WeekView({ meta, today, n, projectId, focus, onChanged }: { meta: Meta; today: string; n: number; projectId: string; focus: { user: string; week: string } | null; onChanged: () => void }) {
  const [week, setWeek] = useState(focus?.week ?? mondayOf(today));
  const [user, setUser] = useState(focus?.user ?? meta.me.id ?? meta.team[0]?.id ?? '');
  useEffect(() => {
    if (focus) (setWeek(focus.week), setUser(focus.user));
  }, [focus]);
  const sheet = useLoad(() => api.get<Sheet>(`/api/pm/timesheet?week=${week}&user_id=${user}`), [week, user, n]);
  const [cell, setCell] = useState<{
    project: string | null;
    name: string;
    color: string;
    day: string;
  } | null>(null);
  const [note, setNote] = useState('');
  const s = sheet.data;
  const own = user === meta.me.id;
  const days = s?.days ?? Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const entries = useMemo(() => (s?.entries ?? []).filter((e) => !projectId || e.project_id === projectId), [s, projectId]);
  const g = useMemo(() => weekGrid(entries, days), [entries, days]);
  const max = Math.max(1, ...days.map((d) => g.totals[d] ?? 0));
  const decide = async (decision: 'approve' | 'reject' | 'reopen', msg: string) => {
    if (
      await act(
        () =>
          api.post('/api/pm/timesheet/decide', {
            user_id: user,
            week,
            decision,
            note: decision === 'reopen' ? '' : note,
          }),
        msg,
      )
    )
      (setNote(''), onChanged());
  };
  const person = meta.team.find((p) => p.id === user);
  return (
    <section className="tm-week">
      <div className="tm-weekbar">
        <div className="tm-nav">
          <button className="btn secondary dl-ico" aria-label="Tuần trước" onClick={() => setWeek(addDays(week, -7))}>
            ‹
          </button>
          <button className="btn secondary" onClick={() => setWeek(mondayOf(today))} disabled={week === mondayOf(today)}>
            Tuần này
          </button>
          <button className="btn secondary dl-ico" aria-label="Tuần sau" onClick={() => setWeek(addDays(week, 7))}>
            ›
          </button>
        </div>
        <h2 className="num">{weekRange(week)}</h2>
        {meta.me.manager && (
          <select className="ct-sel tm-who" value={user} onChange={(e) => setUser(e.target.value)} aria-label="Người">
            {meta.team.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.id === meta.me.id ? ' (tôi)' : ''}
              </option>
            ))}
          </select>
        )}
      </div>

      {!s ? (
        sheet.error ? (
          <p className="t2-empty">{sheet.error}</p>
        ) : (
          <div className="ct-wait" aria-busy="true" />
        )
      ) : (
        <>
          <div className="tm-gridwrap">
            <table className="tm-grid">
              <thead>
                <tr>
                  <th scope="col" className="tm-gp">
                    Dự án
                  </th>
                  {days.map((d) => (
                    <th key={d} scope="col" className={d === today ? 'today' : ''}>
                      <span>{wdShort(d)}</span> <small className="num">{ddmm(d)}</small>
                    </th>
                  ))}
                  <th scope="col" className="tm-gt">
                    Tổng
                  </th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.key}>
                    <th scope="row" className="tm-gp">
                      <span className="tm-gpn">
                        <i className="pj-pdot" style={{ '--pc': r.color } as CSSProperties} aria-hidden="true" />
                        <span>{r.name}</span>
                      </span>
                    </th>
                    {days.map((d) => (
                      <td key={d} className={d === today ? 'today' : ''}>
                        <button
                          className="tm-cell num"
                          aria-label={`${r.name}, ${dayLabel(d)}: ${hoursText(r.days[d] ?? 0)}`}
                          onClick={() =>
                            setCell({
                              project: r.project_id,
                              name: r.name,
                              color: r.color,
                              day: d,
                            })
                          }
                        >
                          {hoursNum(r.days[d] ?? 0) || <span className="tm-dot">·</span>}
                        </button>
                      </td>
                    ))}
                    <td className="tm-gt num">{hoursNum(r.total)}</td>
                  </tr>
                ))}
                {!g.rows.length && (
                  <tr>
                    <td colSpan={9} className="tm-none">
                      Tuần này chưa có giờ nào.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className="tm-gp">
                    Tổng
                  </th>
                  {days.map((d) => (
                    <td key={d} className={d === today ? 'today' : ''}>
                      <span className="tm-bar" aria-hidden="true">
                        <i
                          style={{
                            height: `${Math.round(((g.totals[d] ?? 0) / max) * 100)}%`,
                          }}
                        />
                      </span>
                      <span className="num">{hoursNum(g.totals[d] ?? 0)}</span>
                    </td>
                  ))}
                  <td className="tm-gt num">
                    <b>{hoursNum(g.total)}</b>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="tm-days" aria-label="Các ngày trong tuần">
            {days.map((d) => {
              const rows = dayProjects(entries, d);
              const sum = rows.reduce((a, r) => a + r.total, 0);
              // days still ahead with nothing on them stay out of the phone's list
              if (!sum && d > today) return null;
              return (
                <div key={d} className={`tm-day${d === today ? ' today' : ''}`}>
                  <h3>
                    <span>{d === today ? `Hôm nay · ${ddmm(d)}` : dayLabel(d)}</span>
                    <b className="num">{sum ? hoursText(sum) : '—'}</b>
                  </h3>
                  {rows.map((r) => (
                    <div
                      key={r.key}
                      className="tm-dayrow"
                      {...pressable(() =>
                        setCell({
                          project: r.project_id,
                          name: r.name,
                          color: r.color,
                          day: d,
                        }),
                      )}
                    >
                      <i className="pj-pdot" style={{ '--pc': r.color } as CSSProperties} aria-hidden="true" />
                      <span>{r.name}</span>
                      <b className="num">{hoursText(r.total)}</b>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          <footer className="tm-foot" data-tour="pm-timesheet">
            <span className="tm-sum">
              <b className="num">{hoursText(s.total)}</b> · {hoursText(s.billable_total)} tính phí
            </span>
            <span className={`t2-st ${WEEK_STATE[s.status][1]}`}>{WEEK_STATE[s.status][0]}</span>
            {s.note && <span className="tm-mnote">“{s.note}”</span>}
            <span className="grow" />
            {own && s.approval_required && (s.status === 'open' || s.status === 'rejected') && (
              <button className="btn" disabled={!s.entries.length} onClick={async () => (await act(() => api.post('/api/pm/timesheet/submit', { week }), 'Đã gửi tuần để duyệt')) && onChanged()}>
                Gửi duyệt tuần
              </button>
            )}
            {meta.me.manager && s.status === 'submitted' && (
              <>
                <input className="tm-dnote" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú cho người làm" aria-label="Ghi chú duyệt" />
                <button className="btn secondary" onClick={() => decide('reject', 'Đã từ chối tuần')}>
                  Từ chối
                </button>
                <button className="btn" onClick={() => decide('approve', 'Đã duyệt tuần')}>
                  Duyệt tuần{person && !own ? ` của ${person.name}` : ''}
                </button>
              </>
            )}
            {meta.me.manager && (s.status === 'approved' || s.status === 'rejected') && (
              <button className="btn secondary" onClick={() => decide('reopen', 'Đã mở lại tuần')}>
                Mở lại tuần
              </button>
            )}
          </footer>
          {s.locked && (
            <p className="tm-hint">
              Tuần này {s.status === 'approved' ? 'đã duyệt' : 'đã gửi'} nên đã khoá{meta.me.manager && s.status === 'approved' ? ' – quản lý có thể mở lại.' : '.'}
            </p>
          )}
        </>
      )}

      {cell && s && (
        <CellPanel
          meta={meta}
          cell={cell}
          entries={s.entries.filter((e) => e.day === cell.day && (e.project_id ?? null) === cell.project)}
          canAdd={own && !s.locked}
          showUser={!own}
          onClose={() => setCell(null)}
          onChanged={onChanged}
        />
      )}
    </section>
  );
}

/** A cell of the week (one project, one day): its entries and a quick add. */
function CellPanel({
  meta,
  cell,
  entries,
  canAdd,
  showUser,
  onClose,
  onChanged,
}: {
  meta: Meta;
  cell: { project: string | null; name: string; color: string; day: string };
  entries: Entry[];
  canAdd: boolean;
  showUser: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const box = useRef<HTMLElement>(null);
  const [task, setTask] = useState('');
  const [dur, setDur] = useState('');
  const [note, setNote] = useState('');
  const [bill, setBill] = useState(true);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal') && onClose();
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('keydown', key), back?.focus?.());
  }, [onClose]);
  const minutes = parseMinutes(dur);
  const sum = entries.reduce((a, e) => a + e.seconds, 0);
  void meta;
  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel tm-panel" role="dialog" aria-modal="true" aria-label={`${cell.name}, ${dayLabel(cell.day)}`} tabIndex={-1} ref={box}>
        <header className="c2-ph">
          <i className="pj-pdot tm-bigdot" style={{ '--pc': cell.color } as CSSProperties} aria-hidden="true" />
          <div className="c2-who">
            <h2>{cell.name}</h2>
            <small>
              {dayLabel(cell.day)} · <b className="num">{hoursText(sum)}</b>
            </small>
          </div>
          <button className="icon-btn" aria-label="Đóng" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="tm-entries">
          {entries.length ? (
            entries.map((e) => <EntryRow key={e.id} e={e} tz={meta.timezone} showUser={showUser} inCell onChanged={onChanged} />)
          ) : (
            <p className="t2-empty">Chưa có giờ nào trong ô này.</p>
          )}
        </div>
        {canAdd && cell.project !== null && (
          <form
            className="tm-add"
            onSubmit={async (ev) => {
              ev.preventDefault();
              if (!minutes) return;
              if (
                await act(
                  () =>
                    api.post('/api/pm/time', {
                      task_id: task || undefined,
                      project_id: task ? undefined : (cell.project ?? undefined),
                      date: cell.day,
                      minutes,
                      note,
                      billable: bill,
                    }),
                  'Đã ghi giờ',
                )
              )
                (setDur(''), setNote(''), onChanged());
            }}
          >
            <h3>Thêm giờ</h3>
            <TaskSelect project={cell.project ?? ''} value={task} onChange={setTask} />
            <div className="tm-addrow">
              <input value={dur} onChange={(e) => setDur(e.target.value)} placeholder="1:30 · 1,5h · 45m" aria-label="Thời lượng" inputMode="decimal" />
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú" aria-label="Ghi chú" />
            </div>
            <label className="ct-check">
              <input type="checkbox" checked={bill} onChange={(e) => setBill(e.target.checked)} /> Tính phí khách
            </label>
            <button className="btn" disabled={!minutes}>
              Ghi {minutes ? hoursText(minutes * 60) : 'giờ'}
            </button>
          </form>
        )}
      </aside>
    </>
  );
}

/** One time entry: when, what, note (edited in place), billable, hours, delete. */
function EntryRow({ e, tz, showUser, inCell, onChanged }: { e: Entry; tz: string; showUser?: boolean; inCell?: boolean; onChanged: () => void }) {
  const [note, setNote] = useState(e.note);
  useEffect(() => setNote(e.note), [e.note]);
  const locked = !!e.invoice_number || e.running;
  const hm = (iso: string) =>
    new Intl.DateTimeFormat('vi-VN', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(iso));
  return (
    <div className="tm-entry">
      <span className="tm-when num">{e.has_clock ? `${hm(e.started_at)}–${e.ended_at ? hm(e.ended_at) : '…'}` : ''}</span>
      <div className="tm-ewhat">
        <span className="tm-etitle">
          <i className="pj-pdot" style={{ '--pc': e.project_color } as CSSProperties} aria-hidden="true" />
          <span className="tm-et">{e.task_title || (inCell ? 'Không gắn việc' : e.project_name) || 'Không gắn việc'}</span>
          {!inCell && e.task_title && e.project_name ? <small>{e.project_name}</small> : null}
          {showUser && <small>{e.user_name}</small>}
        </span>
        <input
          className="tm-plain"
          value={note}
          disabled={locked}
          placeholder="Ghi chú…"
          aria-label="Ghi chú"
          onChange={(ev) => setNote(ev.target.value)}
          onBlur={async () => note !== e.note && (await act(() => api.patch(`/api/pm/time/${e.id}`, { note }))) && onChanged()}
        />
        <span className="tm-tags">
          {e.invoice_number ? (
            <span className="t2-st ok">HĐ {e.invoice_number}</span>
          ) : e.approval !== 'open' && APPROVAL[e.approval] ? (
            <span className={`t2-st ${e.approval === 'approved' ? 'ok' : e.approval === 'rejected' ? 'bad' : 'wait'}`}>{APPROVAL[e.approval]}</span>
          ) : null}
          {e.auto_stopped && (
            <span className="t2-st wait" title="Bộ bấm giờ chạy quá lâu nên đã tự dừng – hãy kiểm tra lại giờ">
              Tự dừng
            </span>
          )}
        </span>
      </div>
      <label className="tm-bill" title="Tính phí khách">
        <input
          type="checkbox"
          checked={e.billable}
          disabled={locked}
          onChange={async (ev) =>
            (await act(() =>
              api.patch(`/api/pm/time/${e.id}`, {
                billable: ev.target.checked,
              }),
            )) && onChanged()
          }
          aria-label="Tính phí khách"
        />
        <span>₫</span>
      </label>
      <b className="tm-dur num">{e.running ? 'đang chạy' : hoursText(e.seconds)}</b>
      {!locked ? (
        <button className="icon-btn" aria-label="Xoá dòng giờ" onClick={async () => confirmAsk('Xoá dòng giờ này?') && (await act(() => api.del(`/api/pm/time/${e.id}`), 'Đã xoá')) && onChanged()}>
          <X size={15} />
        </button>
      ) : (
        <span className="tm-gap" />
      )}
    </div>
  );
}

// --- log ------------------------------------------------------------------------------------------------------------------------

function LogView({ meta, today, n, projectId, onChanged }: { meta: Meta; today: string; n: number; projectId: string; onChanged: () => void }) {
  const [scope, setScope] = useState<'me' | 'all'>('me');
  const from = addDays(today, -13);
  const r = useLoad(() => api.get<{ entries: Entry[] }>(`/api/pm/time?from=${from}&to=${today}&user_id=${scope}&limit=500${projectId ? `&project_id=${projectId}` : ''}`), [scope, n, projectId]);
  const days = byDay((r.data?.entries ?? []).filter((e) => !projectId || e.project_id === projectId));
  return (
    <section className="tm-log">
      <div className="tm-weekbar">
        <h2>Hai tuần qua</h2>
        <span className="grow" />
        {meta.me.manager && (
          <div className="ct-seg" role="group" aria-label="Giờ của ai">
            <button aria-pressed={scope === 'me'} onClick={() => setScope('me')}>
              Của tôi
            </button>
            <button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
              Cả nhóm
            </button>
          </div>
        )}
      </div>
      {!r.data ? (
        <div className="ct-wait" aria-busy="true" />
      ) : !days.length ? (
        <p className="t2-empty">Chưa có giờ nào. Bấm “Bắt đầu” hoặc “+ Nhập giờ”.</p>
      ) : (
        days.map((d) => (
          <div key={d.day} className="tm-logday">
            <h3>
              <span>{d.day === today ? `Hôm nay · ${ddmm(d.day)}` : dayLabel(d.day)}</span>
              <b className="num">{hoursText(d.total)}</b>
            </h3>
            {d.list.map((e) => (
              <EntryRow key={e.id} e={e} tz={meta.timezone} showUser={scope === 'all'} onChanged={onChanged} />
            ))}
          </div>
        ))
      )}
    </section>
  );
}

// --- pending ----------------------------------------------------------------------------------------------------------------

function PendingView({ list, onOpen, onDecided }: { list: Pending[] | undefined; onOpen: (p: Pending) => void; onDecided: () => void }) {
  if (!list) return <div className="ct-wait" aria-busy="true" />;
  if (!list.length) return <p className="t2-empty">Không có tuần nào chờ duyệt.</p>;
  return (
    <div className="pf-box">
      <table className="tm-pend">
        <thead>
          <tr>
            <th scope="col">Người</th>
            <th scope="col">Tuần</th>
            <th scope="col">Gửi lúc</th>
            <th scope="col">
              <span className="sr-only">Thao tác</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {list.map((p) => (
            <tr key={`${p.user_id}${p.week}`} {...pressable(() => onOpen(p))}>
              <td>
                <b>{p.user_name}</b>
              </td>
              <td className="num">{weekRange(p.week)}</td>
              <td className="num">{p.submitted_at ? ddmm(p.submitted_at.slice(0, 10)) : '—'}</td>
              <td className="tm-pact">
                <button className="btn secondary small" onClick={(e) => (e.stopPropagation(), onOpen(p))}>
                  Xem tuần
                </button>
                <button
                  className="btn small"
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (
                      await act(
                        () =>
                          api.post('/api/pm/timesheet/decide', {
                            user_id: p.user_id,
                            week: p.week,
                            decision: 'approve',
                            note: '',
                          }),
                        `Đã duyệt tuần của ${p.user_name}`,
                      )
                    )
                      onDecided();
                  }}
                >
                  Duyệt
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- manual entry -----------------------------------------------------------------------------------------------------------

function ManualEntry({ meta, today, projects, preset, onClose, onSaved }: { meta: Meta; today: string; projects: Project[]; preset: string; onClose: () => void; onSaved: () => void }) {
  const [project, setProject] = useState(preset);
  const [task, setTask] = useState('');
  const [mode, setMode] = useState<'duration' | 'range'>('duration');
  const [day, setDay] = useState(today);
  const [dur, setDur] = useState('');
  const [from, setFrom] = useState('09:00');
  const [to, setTo] = useState('10:00');
  const [note, setNote] = useState('');
  const [bill, setBill] = useState(true);
  const [user, setUser] = useState(meta.me.id ?? '');
  const minutes = parseMinutes(dur);
  const ok = (project || task) && (mode === 'duration' ? !!minutes : from < to);
  const save = async () => {
    const body: Record<string, unknown> = {
      project_id: project || undefined,
      task_id: task || undefined,
      note,
      billable: bill,
      user_id: meta.me.manager && user !== meta.me.id ? user : undefined,
    };
    if (mode === 'duration') Object.assign(body, { date: day, minutes });
    else
      Object.assign(body, {
        start_at: zonedIso(day, from, meta.timezone),
        end_at: zonedIso(day, to, meta.timezone),
      });
    if (await act(() => api.post('/api/pm/time', body), 'Đã ghi giờ')) onSaved();
  };
  return (
    <Modal
      title="Nhập giờ"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" disabled={!ok} onClick={save}>
            Ghi giờ
          </button>
        </>
      }
    >
      <div className="tm-form">
        <label>
          <span>Dự án</span>
          <ProjectSelect projects={projects} value={project} onChange={(v) => (setProject(v), setTask(''))} />
        </label>
        <label>
          <span>Việc</span>
          <TaskSelect project={project} value={task} onChange={setTask} />
        </label>
        <div className="ct-seg" role="group" aria-label="Cách nhập">
          <button type="button" aria-pressed={mode === 'duration'} onClick={() => setMode('duration')}>
            Thời lượng
          </button>
          <button type="button" aria-pressed={mode === 'range'} onClick={() => setMode('range')}>
            Từ – đến
          </button>
        </div>
        <div className="tm-addrow">
          <label>
            <span>Ngày</span>
            <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} />
          </label>
          {mode === 'duration' ? (
            <label>
              <span>Thời lượng</span>
              <input value={dur} onChange={(e) => setDur(e.target.value)} placeholder="1:30 · 1,5h · 45m" />
            </label>
          ) : (
            <>
              <label>
                <span>Từ</span>
                <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label>
                <span>Đến</span>
                <input type="time" value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
            </>
          )}
        </div>
        <label>
          <span>Ghi chú</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {meta.me.manager && (
          <label>
            <span>Người làm</span>
            <select className="ct-sel" value={user} onChange={(e) => setUser(e.target.value)}>
              {meta.team.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.id === meta.me.id ? ' (tôi)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="ct-check">
          <input type="checkbox" checked={bill} onChange={(e) => setBill(e.target.checked)} /> Tính phí khách
        </label>
        {mode === 'range' && <p className="tm-hint">Giờ có giờ bắt đầu–kết thúc của một người không được chồng nhau (đổi trong cài đặt).</p>}
        {minutes ? <p className="tm-hint">= {hoursText(minutes * 60)}</p> : null}
      </div>
    </Modal>
  );
}
