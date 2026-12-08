import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { colLabel, dayLong, dm, flip, hhmm, isOn, monthCells, rangeTitle, shiftMonth, toneOf, weekday } from '../web/src/shell2/calendar-board-model';

describe('Lịch hẹn v2 (shell2/calendar-board-model)', () => {
  it('writes days as dd/mm and weeks from Monday', () => {
    expect(dm('2026-12-01')).toBe('01/12');
    expect(weekday('2026-11-30')).toBe(0); // Monday
    expect(weekday('2026-12-06')).toBe(6); // Sunday
    expect(colLabel('2026-11-30')).toBe('T2 30/11');
    expect(dayLong('2026-12-06')).toBe('Chủ nhật, 06/12');
    expect(rangeTitle('week', ['2026-11-30', '2026-12-06'], '2026-12-02')).toBe('30/11 – 06/12/2026');
    expect(rangeTitle('week', ['2026-12-28', '2027-01-03'], '2026-12-30')).toBe('28/12/2026 – 03/01/2027');
    expect(rangeTitle('month', [], '2026-12-15')).toBe('Tháng 12/2026');
  });

  it('shows times in 24 hours', () => {
    expect(hhmm(0)).toBe('00:00');
    expect(hhmm(13 * 60 + 5)).toBe('13:05');
    expect(hhmm(23 * 60 + 45)).toBe('23:45');
  });

  it('builds the mini month as six weeks starting on a Monday', () => {
    const cells = monthCells('2026-12-15');
    expect(cells).toHaveLength(42);
    expect(cells[0]).toEqual({ ymd: '2026-11-30', inMonth: false });
    expect(cells[1]).toEqual({ ymd: '2026-12-01', inMonth: true });
    expect(cells.every((c, i) => weekday(c.ymd) === i % 7)).toBe(true);
    expect(shiftMonth('2026-12-15', 1)).toBe('2027-01-01');
    expect(shiftMonth('2026-01-15', -1)).toBe('2025-12-01');
  });

  it('turns calendar colours from the accent', () => {
    expect(toneOf(0)).toBe('oklch(from var(--brand) 0.62 0.13 calc(h + 0))');
    expect(toneOf(1)).toContain('calc(h + 200)');
    expect(toneOf(9)).toBe(toneOf(1));
    expect(toneOf(0)).not.toMatch(/#|rgb|hsl/);
  });

  it('toggles calendars where "none chosen" means all', () => {
    const all = ['a', 'b', 'c'];
    expect(isOn([], 'b')).toBe(true);
    expect(flip([], all, 'b')).toEqual(['a', 'c']);
    expect(flip(['a', 'c'], all, 'b')).toEqual([]);
    expect(isOn(['a'], 'b')).toBe(false);
  });

  it('is the screen of shell v2 and keeps the classic one elsewhere', () => {
    const page = readFileSync(new URL('../web/src/pages/Calendars.tsx', import.meta.url), 'utf8');
    expect(page).toContain("import('../shell2/CalendarBoard')");
    expect(page).toMatch(/board && tab === 'view'/);
    const board = readFileSync(new URL('../web/src/shell2/CalendarBoard.tsx', import.meta.url), 'utf8');
    for (const word of ['Cài đặt lịch', 'Đặt lịch', 'Dời lịch', 'Hủy', 'Nhắn tin']) expect(board).toContain(word);
    // names come from the server (contactName), never joined here
    expect(board).not.toMatch(/first_name, *\w*\.?last_name/);
  });
});
