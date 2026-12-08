/**
 * Pure parts of Dự án & công việc in shell v2 (ProjectsBoard.tsx, TaskPanel.tsx, MyTasks.tsx): dates as dd/mm, lateness, the
 * board's columns, the list's groups and the "Việc của tôi" buckets. No React here, so tests/projects-v2.test.ts can run it.
 */

export interface PmPerson {
  id: string;
  name: string;
}
export interface PmStatus {
  id: string;
  name: string;
  category: 'todo' | 'active' | 'done';
  color: string;
  position?: number;
}
export interface PmSection {
  id: string;
  name: string;
}
/** The part of a task (GET /api/pm/tasks) the v2 screens read. */
export interface PmTask {
  id: string;
  project_id: string | null;
  section_id: string | null;
  parent_id: string | null;
  title: string;
  description?: string;
  status_id: string | null;
  status: { id: string; name: string; category: string; color: string } | null;
  done: boolean;
  priority: number;
  due_at: string | null;
  start_at?: string | null;
  position: number;
  tags: string[];
  assignees: PmPerson[];
  subtasks: { total: number; done: number };
  checklists?: { items: { done: boolean }[] }[];
  blocked?: boolean;
  contact_id?: string | null;
  contact_name?: string;
  project?: { id: string; name: string; color: string; is_default?: boolean } | null;
  created_at?: string;
  updated_at?: string | null;
}

export const PRIO_LABEL = ['Không', 'Thấp', 'Bình thường', 'Cao', 'Khẩn cấp'];

/** The calendar day of a stored time in the location's zone ("2026-12-06"); date-only values stay as they are. */
export function dayIn(iso: string | null | undefined, tz: string): string | null {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso) || /T00:00:00(\.000)?Z$/.test(iso)) return iso.slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(+d)) return null;
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    return iso.slice(0, 10);
  }
}

/** "2026-12-09" → "09/12". */
export const ddmm = (ymd: string | null | undefined) => (ymd ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}` : '');

export const isLate = (t: Pick<PmTask, 'done' | 'due_at'>, today: string, tz: string) => {
  const d = dayIn(t.due_at, tz);
  return !t.done && !!d && d < today;
};

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** A board column per status, its tasks in their order. */
export function boardColumns(statuses: PmStatus[], tasks: PmTask[]) {
  const first = statuses[0]?.id;
  return statuses.map((s) => ({ ...s, tasks: tasks.filter((t) => (t.status_id ?? first) === s.id).sort((a, b) => a.position - b.position) }));
}

/** The neighbours a dropped card lands between: what the server needs to give it a place (POST /api/pm/tasks/:id/move). */
export function dropPlace(list: { id: string }[], index: number, skip?: string) {
  const rest = list.filter((t) => t.id !== skip);
  return { after_id: rest[index - 1]?.id, before_id: rest[index]?.id };
}

export interface Filter {
  q: string;
  who: string; // '' | 'me' | 'none' | user id
  status: string;
  prio: string;
  tag: string;
  due: string; // '' | overdue | today | week | none
  done: boolean; // show done tasks
}
export const NO_FILTER: Filter = { q: '', who: '', status: '', prio: '', tag: '', due: '', done: true };
export const filterCount = (f: Filter) => [f.who, f.status, f.prio, f.tag, f.due].filter(Boolean).length + (f.done ? 0 : 1);

export function applyFilter(tasks: PmTask[], f: Filter, me: string | null, today: string, tz: string) {
  const q = f.q.trim().toLowerCase();
  return tasks.filter((t) => {
    if (!f.done && t.done) return false;
    if (q && !t.title.toLowerCase().includes(q) && !(t.description ?? '').toLowerCase().includes(q) && !t.tags.some((x) => x.toLowerCase().includes(q))) return false;
    if (f.who === 'none' ? t.assignees.length > 0 : f.who && !t.assignees.some((a) => a.id === (f.who === 'me' ? me : f.who))) return false;
    if (f.status && t.status_id !== f.status && t.status?.category !== f.status) return false;
    if (f.prio && String(t.priority) !== f.prio) return false;
    if (f.tag && !t.tags.includes(f.tag)) return false;
    if (f.due) {
      const d = dayIn(t.due_at, tz);
      if (f.due === 'none') return !d;
      if (!d) return false;
      if (f.due === 'overdue') return !t.done && d < today;
      if (f.due === 'today') return d === today;
      if (f.due === 'week') return d >= today && d <= addDays(today, 6);
    }
    return true;
  });
}

export type Group = 'status' | 'section' | 'who' | 'prio' | 'due' | 'none';
export type Sort = 'manual' | 'due' | 'prio' | 'title' | 'created' | 'updated';

/** The list's groups (Danh sách), each with what a task dropped or added there gets. */
export function listGroups(tasks: PmTask[], by: Group, ctx: { statuses: PmStatus[]; sections: PmSection[]; team: PmPerson[]; today: string; tz: string }) {
  const out: { key: string; label: string; tasks: PmTask[]; defaults: Record<string, unknown> }[] = [];
  const put = (key: string, label: string, t: PmTask | null, defaults: Record<string, unknown> = {}) => {
    let g = out.find((x) => x.key === key);
    if (!g) out.push((g = { key, label, tasks: [], defaults }));
    if (t) g.tasks.push(t);
  };
  if (by === 'status') ctx.statuses.forEach((s) => put(s.id, s.name, null, { status_id: s.id }));
  if (by === 'section') ctx.sections.forEach((s) => put(s.id, s.name, null, { section_id: s.id }));
  for (const t of tasks) {
    if (by === 'status') put(t.status_id ?? ctx.statuses[0]?.id ?? '-', t.status?.name ?? ctx.statuses[0]?.name ?? '', t);
    else if (by === 'section') {
      const s = ctx.sections.find((x) => x.id === t.section_id);
      if (s) put(s.id, s.name, t);
      else put('-', 'Chưa có phần', t);
    } else if (by === 'who') {
      const a = t.assignees[0];
      if (a) put(a.id, a.name, t, { assignees: [a.id] });
      else put('-', 'Chưa giao', t);
    } else if (by === 'prio') put(`p${t.priority}`, PRIO_LABEL[t.priority] ?? '', t, { priority: t.priority });
    else if (by === 'due') {
      const d = dayIn(t.due_at, ctx.tz);
      const k = !d ? 'none' : !t.done && d < ctx.today ? 'late' : d === ctx.today ? 'today' : d <= addDays(ctx.today, 6) ? 'week' : 'later';
      put(k, { late: 'Quá hạn', today: 'Hôm nay', week: 'Tuần này', later: 'Sau đó', none: 'Chưa có hạn' }[k]!, t);
    } else put('all', '', t);
  }
  if (by === 'prio') out.sort((a, b) => Number(b.key.slice(1)) - Number(a.key.slice(1)));
  if (by === 'due') out.sort((a, b) => ['late', 'today', 'week', 'later', 'none'].indexOf(a.key) - ['late', 'today', 'week', 'later', 'none'].indexOf(b.key));
  return out;
}

export function sortTasks(tasks: PmTask[], by: Sort, dir: 'asc' | 'desc') {
  const key = (t: PmTask): string | number =>
    by === 'due' ? (t.due_at ?? '9999') : by === 'prio' ? -t.priority : by === 'title' ? t.title.toLocaleLowerCase('vi') : by === 'created' ? (t.created_at ?? '') : by === 'updated' ? (t.updated_at ?? t.created_at ?? '') : t.position;
  const s = [...tasks].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    return typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'vi');
  });
  return dir === 'desc' ? s.reverse() : s;
}

/** "Việc của tôi": Hôm nay / Sắp tới / Quá hạn, then those without a date. */
export function myGroups<T extends Pick<PmTask, 'done' | 'due_at'>>(tasks: T[], today: string, tz: string) {
  const g = { today: [] as T[], soon: [] as T[], late: [] as T[], none: [] as T[] };
  for (const t of tasks) {
    const d = dayIn(t.due_at, tz);
    if (!d) g.none.push(t);
    else if (d === today) g.today.push(t);
    else if (d > today) g.soon.push(t);
    else if (t.done) g.today.push(t);
    else g.late.push(t);
  }
  const byDue = (a: T, b: T) => String(a.due_at).localeCompare(String(b.due_at));
  g.soon.sort(byDue);
  g.late.sort(byDue);
  return g;
}

/** Letters of an avatar: the last word of a Vietnamese name is the given name ("Nguyễn Thu Hà" → "H"). */
export const initial = (name: string | null | undefined) => {
  const w = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  return (w[w.length - 1]?.[0] ?? '?').toLocaleUpperCase('vi');
};
