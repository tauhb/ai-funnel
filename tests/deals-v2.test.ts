import { describe, expect, it } from 'vitest';
import { avatarLetter, columns, daysInStage, daysLate, dealQuery, DEFAULT_COLS, neighbour, pickPipeline, toggleColumn, type Deal } from '../web/src/shell2/deals-model';

/** Cơ hội of shell v2: the board's sums, the late flag and the keyboard move. */
describe('Cơ hội board (shell v2)', () => {
  const stages = [
    { id: 'a', name: 'Mới' },
    { id: 'b', name: 'Báo giá' },
    { id: 'c', name: 'Chờ thanh toán' },
  ];
  const deal = (id: string, stage_id: string, value: number, currency = 'VND', expected_close_date: string | null = null): Deal => ({ id, name: id, value, currency, stage_id, contact_id: id, expected_close_date });

  it('sums each column in the main currency only', () => {
    const cols = columns(stages, [deal('1', 'a', 4_000_000), deal('2', 'a', 1_990_000), deal('3', 'b', 500, 'USD'), deal('4', 'c', 9_000_000)], 'VND');
    expect(cols.map((c) => [c.id, c.deals.length, c.sum])).toEqual([
      ['a', 2, 5_990_000],
      ['b', 1, 0],
      ['c', 1, 9_000_000],
    ]);
  });
  it('says how many days a deal is past its expected close', () => {
    expect(daysLate(deal('1', 'a', 0, 'VND', '2026-11-28'), '2026-12-02')).toBe(4);
    expect(daysLate(deal('1', 'a', 0, 'VND', '2026-12-02'), '2026-12-02')).toBe(0);
    expect(daysLate(deal('1', 'a', 0), '2026-12-02')).toBe(0);
  });
  it('moves to the stage left or right, not past the edge', () => {
    expect(neighbour(stages, 'b', 1)).toBe('c');
    expect(neighbour(stages, 'b', -1)).toBe('a');
    expect(neighbour(stages, 'c', 1)).toBeUndefined();
    expect(neighbour(stages, 'x', 1)).toBeUndefined();
  });
  it('keeps sums in other currencies apart', () => {
    const [a] = columns(stages, [deal('1', 'a', 4_000_000), deal('2', 'a', 500, 'USD'), deal('3', 'a', 200, 'USD')], 'VND');
    expect(a.sum).toBe(4_000_000);
    expect(a.other).toEqual({ USD: 700 });
  });
  it('counts whole days in the stage, from the last move or else the start', () => {
    const now = Date.parse('2026-12-06T10:00:00Z');
    expect(daysInStage({ stage_changed_at: '2026-12-01T09:00:00Z', created_at: '2026-11-01T00:00:00Z' }, now)).toBe(5);
    expect(daysInStage({ stage_changed_at: null, created_at: '2026-11-26T10:00:00Z' }, now)).toBe(10);
    expect(daysInStage({}, now)).toBe(0);
  });
  it('puts the given name on the avatar (last word in Vietnamese)', () => {
    expect(avatarLetter('Nguyễn Thảo Vy')).toBe('V');
    expect(avatarLetter('ánh')).toBe('Á');
    expect(avatarLetter('admin@vidu.vn')).toBe('A');
    expect(avatarLetter('')).toBe('?');
  });
  it('opens the asked pipeline, else the busiest; the list may show all', () => {
    const list = [{ id: 'p1', open_count: 2 }, { id: 'p2', open_count: 9 }];
    expect(pickPipeline(list, 'p1', false)?.id).toBe('p1');
    expect(pickPipeline(list, 'gone', false)?.id).toBe('p2');
    expect(pickPipeline(list, '', true)).toBeNull();
    expect(pickPipeline(list, '', false)?.id).toBe('p2');
  });
  it('shows five list columns by default and adds others in a fixed order', () => {
    expect(DEFAULT_COLS).toHaveLength(5);
    expect(toggleColumn(DEFAULT_COLS, 'contact_phone')).toEqual([...DEFAULT_COLS, 'contact_phone']);
    expect(toggleColumn([...DEFAULT_COLS, 'contact_phone'], 'status')).toEqual([...DEFAULT_COLS, 'status', 'contact_phone']);
    expect(toggleColumn(['name'], 'name')).toEqual(['name']);
  });
  it('builds the query of the board, the list and the export', () => {
    expect(dealQuery({ pipeline: 'p1', status: 'open', q: ' Lan ' })).toBe('status=open&pipeline_id=p1&q=Lan');
    expect(dealQuery({ status: 'all', q: '', sort: '-value', filters: [{ field: 'value', op: 'gt', value: 5 }] })).toBe('status=all&sort=-value&filters=%5B%7B%22field%22%3A%22value%22%2C%22op%22%3A%22gt%22%2C%22value%22%3A5%7D%5D');
  });
});
