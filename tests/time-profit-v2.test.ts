import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  byDay,
  clock,
  dayLabel,
  dayProjects,
  hoursNum,
  hoursText,
  hText,
  mondayOf,
  monthsOf,
  parseMinutes,
  pctText,
  periodRange,
  vnd,
  weekGrid,
  weekRange,
  type EntryLike,
} from '../web/src/shell2/time-model';

/** Chấm công and Lợi nhuận dự án of shell v2: formats, the week grid, the phone's day list and the profit periods. */
describe('Chấm công & Lợi nhuận dự án (shell v2)', () => {
  const e = (id: string, day: string, hours: number, project: string | null, billable = true): EntryLike => ({
    id,
    day,
    seconds: hours * 3600,
    billable,
    project_id: project,
    project_name: project ? `Dự án ${project}` : '',
    project_color: '#0891b2',
    task_id: null,
    task_title: '',
  });

  it('writes hours as "7,5 giờ", money in VND without decimals, shares with a comma', () => {
    expect(hoursText(7.5 * 3600)).toBe('7,5 giờ');
    expect(hoursText(0)).toBe('0 giờ');
    expect(hoursNum(0)).toBe('');
    expect(hoursNum(2 * 3600)).toBe('2');
    expect(hText(193.5)).toBe('193,5 giờ');
    expect(vnd(125_000_000)).toMatch(/^1\.250\.000\s?₫$/);
    expect(pctText(38.66)).toBe('38,7%');
    expect(pctText(null)).toBe('—');
    expect(clock(3725)).toBe('1:02:05');
  });

  it('reads durations like 1:30, 1,5h, 45m, 2 and "1,5 giờ"', () => {
    expect(parseMinutes('1:30')).toBe(90);
    expect(parseMinutes('1,5h')).toBe(90);
    expect(parseMinutes('1.5 h')).toBe(90);
    expect(parseMinutes('45m')).toBe(45);
    expect(parseMinutes('45 phút')).toBe(45);
    expect(parseMinutes('2')).toBe(120);
    expect(parseMinutes('1,5 giờ')).toBe(90);
    expect(parseMinutes('abc')).toBeNull();
    expect(parseMinutes('')).toBeNull();
  });

  it('days as T2 07/12, weeks from Monday', () => {
    expect(mondayOf('2026-12-07')).toBe('2026-12-07');
    expect(mondayOf('2026-12-06')).toBe('2026-11-30');
    expect(dayLabel('2026-12-06')).toBe('CN 06/12');
    expect(weekRange('2026-11-30')).toBe('30/11 – 06/12');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('builds the week as projects × days, biggest project first, with day and billable sums', () => {
    const days = Array.from({ length: 7 }, (_, i) => addDays('2026-11-30', i));
    const g = weekGrid([e('1', '2026-11-30', 2, 'a'), e('2', '2026-11-30', 1, 'b', false), e('3', '2026-12-01', 3, 'b'), e('4', '2026-12-08', 5, 'a'), e('5', '2026-12-02', 1, null)], days);
    expect(g.rows.map((r) => r.key)).toEqual(['b', 'a', '']);
    expect(g.rows[0].days['2026-11-30']).toBe(3600);
    expect(g.rows[2].name).toBe('Không gắn dự án');
    expect(g.totals['2026-11-30']).toBe(3 * 3600);
    expect(g.total).toBe(7 * 3600);
    expect(g.billable).toBe(6 * 3600);
  });

  it('lists entries by day, newest first, and a day by project for the phone', () => {
    const list = [e('1', '2026-12-01', 1, 'a'), e('2', '2026-12-02', 2, 'a'), e('3', '2026-12-02', 1, 'b')];
    expect(byDay(list).map((d) => [d.day, d.total / 3600])).toEqual([
      ['2026-12-02', 3],
      ['2026-12-01', 1],
    ]);
    expect(dayProjects(list, '2026-12-02').map((r) => [r.key, r.total / 3600])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
  });

  it('periods of the profit view and the months of its chart', () => {
    expect(periodRange('year', '2026-12-07')).toEqual({ from: '2026-01-01', to: '2026-12-07' });
    expect(periodRange('quarter', '2026-11-15')).toEqual({ from: '2026-10-01', to: '2026-11-15' });
    expect(periodRange('month', '2026-12-07')).toEqual({ from: '2026-12-01', to: '2026-12-07' });
    expect(periodRange('custom', '2026-12-07', { from: '2026-03-01', to: '2026-04-30' })).toEqual({ from: '2026-03-01', to: '2026-04-30' });
    expect(monthsOf('2026-10-15', '2026-12-07')).toEqual([
      { key: '2026-10', from: '2026-10-15', to: '2026-10-31' },
      { key: '2026-11', from: '2026-11-01', to: '2026-11-30' },
      { key: '2026-12', from: '2026-12-01', to: '2026-12-07' },
    ]);
    expect(monthsOf('2024-01-01', '2026-12-07')).toHaveLength(12);
  });

  it('shell v2 opens the new screens; reports, billing, settings, budgets, retainers, costs and ?view=full stay the former page', () => {
    const main = readFileSync(new URL('../web/src/main.tsx', import.meta.url), 'utf8');
    expect(main).toMatch(/\['', 'week', 'log', 'pending'\]\.includes\(id \?\? ''\)\) return <TimeHome/);
    expect(main).toMatch(/const own2 = shell === 'v2' && view !== 'full';/);
    expect(main).toMatch(/if \(own2 && !id\) return <ProfitHome \/>/);
    const board = readFileSync(new URL('../web/src/shell2/ProjectsBoard.tsx', import.meta.url), 'utf8');
    expect(board).toContain('time?project=${pid}');
    expect(board).toContain('profit?project=${pid}');
  });
});
