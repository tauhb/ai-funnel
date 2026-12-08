import { describe, expect, it } from 'vitest';
import { applyFilter, boardColumns, dayIn, ddmm, dropPlace, filterCount, initial, isLate, listGroups, myGroups, NO_FILTER, sortTasks, type PmTask } from '../web/src/shell2/projects-model';

/** Dự án & công việc of shell v2: the board's columns, drop places, filters, the list's groups and "Việc của tôi". */
describe('Dự án & công việc (shell v2)', () => {
  const tz = 'Asia/Ho_Chi_Minh';
  const today = '2026-12-06';
  const statuses = [
    { id: 'todo', name: 'Cần làm', category: 'todo' as const, color: '#94a3b8' },
    { id: 'doing', name: 'Đang làm', category: 'active' as const, color: '#3b82f6' },
    { id: 'done', name: 'Đã xong', category: 'done' as const, color: '#10b981' },
  ];
  const task = (id: string, o: Partial<PmTask> = {}): PmTask => ({
    id,
    project_id: 'p',
    section_id: null,
    parent_id: null,
    title: id,
    status_id: 'todo',
    status: null,
    done: false,
    priority: 0,
    due_at: null,
    position: 0,
    tags: [],
    assignees: [],
    subtasks: { total: 0, done: 0 },
    ...o,
  });

  it('shows dates as dd/mm in the location zone and flags late open tasks', () => {
    expect(ddmm('2026-12-09')).toBe('09/12');
    expect(dayIn('2026-12-05T18:00:00.000Z', tz)).toBe('2026-12-06');
    expect(dayIn('2026-12-05T00:00:00.000Z', tz)).toBe('2026-12-05');
    expect(isLate(task('a', { due_at: '2026-12-05' }), today, tz)).toBe(true);
    expect(isLate(task('a', { due_at: '2026-12-05', done: true }), today, tz)).toBe(false);
    expect(isLate(task('a', { due_at: '2026-12-06' }), today, tz)).toBe(false);
  });

  it('puts every task in its status column, in order, tasks without a status in the first', () => {
    const cols = boardColumns(statuses, [task('b', { position: 2 }), task('a', { position: 1 }), task('c', { status_id: 'doing' }), task('d', { status_id: null })]);
    expect(cols.map((c) => c.tasks.map((t) => t.id))).toEqual([['d', 'a', 'b'], ['c'], []]);
  });

  it('finds the neighbours of a dropped card, leaving the card itself out', () => {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(dropPlace(list, 0)).toEqual({ after_id: undefined, before_id: 'a' });
    expect(dropPlace(list, 2, 'a')).toEqual({ after_id: 'c', before_id: undefined });
    expect(dropPlace(list, 1, 'b')).toEqual({ after_id: 'a', before_id: 'c' });
  });

  it('filters by person, status, priority, due date and done', () => {
    const tasks = [task('mine', { assignees: [{ id: 'me', name: 'Hoàng Bá Tầu' }], due_at: '2026-12-01', priority: 4 }), task('free', { due_at: '2026-12-06' }), task('over', { done: true, status_id: 'done' })];
    const ids = (f: Partial<typeof NO_FILTER>) => applyFilter(tasks, { ...NO_FILTER, ...f }, 'me', today, tz).map((t) => t.id);
    expect(ids({ who: 'me' })).toEqual(['mine']);
    expect(ids({ who: 'none' })).toEqual(['free', 'over']);
    expect(ids({ due: 'overdue' })).toEqual(['mine']);
    expect(ids({ due: 'today' })).toEqual(['free']);
    expect(ids({ prio: '4' })).toEqual(['mine']);
    expect(ids({ status: 'done' })).toEqual(['over']);
    expect(ids({ done: false })).toEqual(['mine', 'free']);
    expect(filterCount({ ...NO_FILTER, who: 'me', done: false })).toBe(2);
  });

  it('groups the list by status (empty statuses too), by due date and by person', () => {
    const tasks = [task('a', { due_at: '2026-12-01' }), task('b', { status_id: 'doing', due_at: '2026-12-06', assignees: [{ id: 'u', name: 'Trần Minh Quân' }] }), task('c')];
    const ctx = { statuses, sections: [], team: [], today, tz };
    expect(listGroups(tasks, 'status', ctx).map((g) => [g.label, g.tasks.length])).toEqual([
      ['Cần làm', 2],
      ['Đang làm', 1],
      ['Đã xong', 0],
    ]);
    expect(listGroups(tasks, 'due', ctx).map((g) => g.label)).toEqual(['Quá hạn', 'Hôm nay', 'Chưa có hạn']);
    expect(listGroups(tasks, 'who', ctx).map((g) => [g.label, g.defaults])).toEqual([
      ['Chưa giao', {}],
      ['Trần Minh Quân', { assignees: ['u'] }],
    ]);
  });

  it('sorts by due date and priority, either way', () => {
    const tasks = [task('a', { due_at: '2026-12-09', priority: 1 }), task('b', { due_at: '2026-12-02', priority: 4 }), task('c', { priority: 2 })];
    expect(sortTasks(tasks, 'due', 'asc').map((t) => t.id)).toEqual(['b', 'a', 'c']);
    expect(sortTasks(tasks, 'prio', 'asc').map((t) => t.id)).toEqual(['b', 'c', 'a']);
    expect(sortTasks(tasks, 'prio', 'desc').map((t) => t.id)).toEqual(['a', 'c', 'b']);
  });

  it('"Việc của tôi": Hôm nay / Sắp tới / Quá hạn / Chưa có hạn', () => {
    const g = myGroups([task('t', { due_at: '2026-12-06' }), task('s2', { due_at: '2026-12-20' }), task('s1', { due_at: '2026-12-07' }), task('l', { due_at: '2026-11-30' }), task('n')], today, tz);
    expect(g.today.map((t) => t.id)).toEqual(['t']);
    expect(g.soon.map((t) => t.id)).toEqual(['s1', 's2']);
    expect(g.late.map((t) => t.id)).toEqual(['l']);
    expect(g.none.map((t) => t.id)).toEqual(['n']);
  });

  it('an avatar shows the given name, the last word of a Vietnamese name', () => {
    expect(initial('Nguyễn Thu Hà')).toBe('H');
    expect(initial('')).toBe('?');
  });
});
