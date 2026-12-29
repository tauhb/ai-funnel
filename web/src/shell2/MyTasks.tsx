import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Pause, Play } from 'lucide-react';
import { api } from '../api';
import { act, pressable, useLoad } from '../ui';
import { usePmMeta } from '../pages/PmKit';
import { A } from './parts';
import { Avatar, PrioDot, TaskPanel } from './TaskPanel';
import { dayIn, ddmm, isLate, myGroups, type PmTask } from './projects-model';
import './deals.css';
import './projects.css';

/**
 * Việc của tôi (`pm/my` and `tasks` in shell v2): what is mine across every project, grouped Hôm nay / Sắp tới / Quá hạn, then
 * without a date and what I watch. "Cả nhóm" is the account's whole task list (the former `tasks` page: open / done / all) and
 * "Xong hôm nay" what was ticked off today. A row opens the task's side panel; the ▶ button starts or stops the timer.
 * Data: GET /api/pm/my-tasks?watching=1, /api/pm/tasks?done=, /api/undo/done-today, /api/pm/timer.
 */

interface My {
  today: string;
  buckets: Record<'overdue' | 'today' | 'week' | 'later' | 'nodate', PmTask[]>;
  total: number;
  watching: PmTask[];
}
type Tab = 'mine' | 'team' | 'today';

export function MyTasks() {
  const meta = usePmMeta();
  const url = new URLSearchParams(location.search);
  const [tab, setTab] = useState<Tab>('mine');
  const [teamDone, setTeamDone] = useState<'open' | 'done' | 'all'>('open');
  const [project, setProject] = useState('');
  const [n, setN] = useState(0);
  const [openId, setOpenId] = useState<string | null>(url.get('task'));
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const my = useLoad(() => api.get<My>('/api/pm/my-tasks?watching=1'), [n]);
  const team = useLoad(() => (tab === 'team' ? api.get<{ tasks: PmTask[] }>(`/api/pm/tasks?done=${teamDone}&sort=due&limit=500`) : Promise.resolve(null)), [tab, teamDone, n]);
  const doneToday = useLoad(() => (tab === 'today' ? api.get<any[]>('/api/undo/done-today') : Promise.resolve(null)), [tab, n]);
  const projects = useLoad(() => api.get<{ id: string; name: string; is_default: boolean }[]>('/api/pm/projects'), []);
  const timer = useLoad(() => api.get<{ running: { task_id: string | null } | null }>('/api/pm/timer'), [n]);
  useEffect(() => {
    const on = () => timer.reload();
    window.addEventListener('pm:timer', on);
    return () => window.removeEventListener('pm:timer', on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tz = meta?.timezone ?? 'Asia/Ho_Chi_Minh';
  const today = dayIn(new Date().toISOString(), tz)!;
  const reload = () => setN((x) => x + 1);
  const home = projects.data?.find((p) => p.is_default);
  const inProject = (t: { project_id?: string | null }) => !project || t.project_id === project;

  const mine = useMemo(() => {
    const b = my.data?.buckets;
    const all = b ? [...b.overdue, ...b.today, ...b.week, ...b.later, ...b.nodate].filter(inProject) : [];
    return myGroups(all, today, tz);
  }, [my.data, project, today, tz]); // eslint-disable-line react-hooks/exhaustive-deps
  const watching = (my.data?.watching ?? []).filter(inProject);

  const open = (id: string | null) => {
    setOpenId(id);
    const q = new URLSearchParams(location.search);
    if (id) q.set('task', id);
    else q.delete('task');
    history.replaceState(history.state, '', location.pathname + (q.toString() ? `?${q}` : ''));
  };
  const add = async () => {
    const v = title.trim();
    if (!v || !meta?.me.id) return;
    const pid = project || home?.id;
    if (await act(() => api.post('/api/pm/tasks', { title: v, project_id: pid, assignees: [meta.me.id], due_at: due || undefined }), 'Đã thêm công việc')) (setTitle(''), setDue(''), reload());
  };
  const late = mine.late.length;

  const rows = (list: PmTask[]) => list.map((t) => <Row key={t.id} t={t} today={today} tz={tz} running={timer.data?.running?.task_id === t.id} onOpen={() => open(t.id)} onChanged={reload} />);
  const section = (key: string, label: string, list: PmTask[], bad?: boolean) =>
    list.length ? (
      <section key={key} className="pj-mysec" aria-label={label} data-tour="tasks-list">
        <h2 className={bad ? 't2-bad' : undefined}>
          {label} <span className="ct-soft num">{list.length}</span>
        </h2>
        <div className="pj-rows">{rows(list)}</div>
      </section>
    ) : null;

  return (
    <div className="s2-today pj-page pj-my">
      <header className="t2-head">
        <div>
          <h1>Việc của tôi</h1>
          <p>
            {my.data ? (
              <>
                <b className="num">{mine.today.length}</b> việc hôm nay
                {late ? (
                  <>
                    {' · '}
                    <b className="t2-bad">{late} quá hạn</b>
                  </>
                ) : null}
              </>
            ) : (
              ' '
            )}
          </p>
        </div>
        <div className="t2-acts">
          <A to="time" className="btn secondary">
            Bấm giờ
          </A>
          <A to="pm" className="btn secondary">
            Dự án
          </A>
        </div>
      </header>

      <div className="ct-tools dl-tools pj-tools">
        <div className="ct-seg" role="group" aria-label="Xem việc của ai">
          {(
            [
              ['mine', 'Của tôi'],
              ['today', 'Xong hôm nay'],
              ['team', 'Cả nhóm'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} data-tour={k === 'today' ? 'tab-today' : undefined} data-tour-holds={tab === k ? undefined : k === 'mine' ? 'tasks-title tasks-new tasks-add tasks-list' : k === 'team' ? 'tab-done' : undefined} aria-pressed={tab === k} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>
        {tab !== 'today' && (
          <select className="ct-sel" value={project} onChange={(e) => setProject(e.target.value)} aria-label="Lọc theo dự án">
            <option value="">Mọi dự án</option>
            {(projects.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        {tab === 'team' && (
          <select className="ct-sel" data-tour="tab-done" value={teamDone} onChange={(e) => setTeamDone(e.target.value as 'open')} aria-label="Trạng thái">
            <option value="open">Chưa xong</option>
            <option value="done">Đã xong</option>
            <option value="all">Tất cả</option>
          </select>
        )}
      </div>

      {tab === 'mine' && (
        <form
          className="pj-myadd"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input data-tour="tasks-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="+ Việc mới cho tôi" aria-label="Việc mới cho tôi" />
          <input type="date" data-tour="tasks-new" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Hạn của việc mới" />
          <button className="btn" data-tour="tasks-add" disabled={!title.trim() || !(project || home)}>
            Thêm
          </button>
        </form>
      )}

      {tab === 'mine' ? (
        !my.data ? (
          <div className="ct-wait" aria-busy="true" />
        ) : mine.today.length + mine.soon.length + mine.late.length + mine.none.length + watching.length === 0 ? (
          <p className="t2-empty" data-tour="tasks-list">Không có việc nào – chưa ai giao gì cho bạn.</p>
        ) : (
          <>
            {section('today', 'Hôm nay', mine.today)}
            {section('soon', 'Sắp tới', mine.soon)}
            {section('late', 'Quá hạn', mine.late, true)}
            {section('none', 'Chưa có hạn', mine.none)}
            {section('watch', 'Đang theo dõi', watching)}
          </>
        )
      ) : tab === 'team' ? (
        !team.data ? (
          <div className="ct-wait" aria-busy="true" />
        ) : (
          (() => {
            const list = team.data.tasks.filter(inProject);
            return list.length ? <div className="pj-rows pj-mysec">{rows(list)}</div> : <p className="t2-empty">Không có công việc nào.</p>;
          })()
        )
      ) : !doneToday.data ? (
        <div className="ct-wait" aria-busy="true" />
      ) : doneToday.data.length ? (
        <div className="pj-rows pj-mysec">
          {doneToday.data.map((t) => (
            <Row key={t.id} t={{ ...t, done: !!t.done, assignees: [], tags: [], subtasks: { total: 0, done: 0 }, priority: 0 }} today={today} tz={tz} onOpen={() => open(t.id)} onChanged={reload} />
          ))}
        </div>
      ) : (
        <p className="t2-empty">Hôm nay chưa xong việc nào.</p>
      )}

      {openId && <TaskPanel key={openId} id={openId} onClose={() => open(null)} onChanged={reload} onOpen={open} />}
    </div>
  );
}

function Row({ t, today, tz, running, onOpen, onChanged }: { t: PmTask; today: string; tz: string; running?: boolean; onOpen: () => void; onChanged: () => void }) {
  const due = dayIn(t.due_at, tz);
  const late = isLate(t, today, tz);
  return (
    <div className={`pj-row${t.done ? ' done' : ''}`}>
      <input type="checkbox" className="pj-done s" checked={t.done} aria-label={t.done ? `Mở lại ${t.title}` : `${t.title} đã xong`} onChange={async (e) => (await act(() => api.patch(`/api/pm/tasks/${t.id}`, { done: e.target.checked }))) && onChanged()} />
      <span className="pj-rmain" {...pressable(onOpen)}>
        <span className="pj-ttl">
          <PrioDot p={t.priority} /> {t.parent_id && <span className="ct-soft">↳ </span>}
          {t.title}
        </span>
        <small className="ct-soft">
          {t.project && (
            <>
              <i className="pj-pdot" style={{ '--pc': t.project.color } as CSSProperties} aria-hidden="true" /> {t.project.name}
            </>
          )}
          {t.contact_name ? <> · {t.contact_name}</> : null}
        </small>
      </span>
      {t.status && (
        <span className="ct-pill dl-own pj-rst" style={{ '--stage': t.status.color } as CSSProperties}>
          {t.status.name}
        </span>
      )}
      <span className="pj-avs">{t.assignees.slice(0, 2).map((a) => <Avatar key={a.id} name={a.name} small />)}</span>
      <span className={`num pj-due${late ? ' late' : ''}`}>{due ? ddmm(due) : ''}</span>
      {running !== undefined && !t.done ? (
        <button
          className={`icon-btn pj-timer${running ? ' on' : ''}`}
          aria-label={running ? `Dừng bấm giờ cho ${t.title}` : `Bấm giờ cho ${t.title}`}
          title={running ? 'Dừng bấm giờ' : 'Bấm giờ'}
          onClick={async () => {
            if (await act(() => (running ? api.post('/api/pm/timer/stop', {}) : api.post('/api/pm/timer/start', { task_id: t.id })))) (window.dispatchEvent(new Event('pm:timer')), onChanged());
          }}
        >
          {running ? <Pause size={15} /> : <Play size={15} />}
        </button>
      ) : (
        <span className="pj-timer" />
      )}
    </div>
  );
}
