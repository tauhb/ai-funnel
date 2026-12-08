import { describe, expect, it } from 'vitest';
import { bottom, moved, place, reading, resized, settle, step, type Cell } from '../web/src/shell2/dash-grid';

// Four key numbers in a row, a wide chart and a narrow one below – the arrangement of "Tổng quan bán hàng".
const BOARD: Cell[] = [
  { id: 'a', x: 0, y: 0, w: 3, h: 2 },
  { id: 'b', x: 3, y: 0, w: 3, h: 2 },
  { id: 'c', x: 6, y: 0, w: 3, h: 2 },
  { id: 'd', x: 9, y: 0, w: 3, h: 2 },
  { id: 'e', x: 0, y: 2, w: 8, h: 4 },
  { id: 'f', x: 8, y: 2, w: 4, h: 4 },
];
const overlap = (cs: Cell[]) => cs.some((a) => cs.some((b) => a.id !== b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));

describe('dashboard grid (Bảng tổng hợp, shell v2)', () => {
  it('settle lets cells rise into gaps and never overlaps', () => {
    const loose = BOARD.map((c) => (c.id === 'e' ? { ...c, y: 9 } : c));
    const s = settle(loose);
    expect(s.find((c) => c.id === 'e')!.y).toBe(2);
    expect(overlap(s)).toBe(false);
  });

  it('moved and resized stay inside the 12 columns and the limits', () => {
    expect(moved(BOARD[3], 5, -3)).toMatchObject({ x: 9, y: 0 });
    expect(moved(BOARD[0], -4, 1)).toMatchObject({ x: 0, y: 1 });
    expect(resized(BOARD[5], 3, 20)).toMatchObject({ w: 4, h: 12 });
    expect(resized(BOARD[0], -5, -5)).toMatchObject({ w: 2, h: 2 });
  });

  it('place keeps the moved cell where it was put and pushes the others down', () => {
    const next = place(BOARD, moved(BOARD[3], -9, 0));
    expect(next.find((c) => c.id === 'd')).toMatchObject({ x: 0, y: 0 });
    expect(overlap(next)).toBe(false);
    expect(next.find((c) => c.id === 'a')!.y).toBeGreaterThan(0);
  });

  it('reading order is top to bottom, left to right', () => {
    expect(reading([...BOARD].reverse()).map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('step swaps a cell with its neighbour in reading order (▲ ▼ on a phone)', () => {
    expect(reading(step(BOARD, 'a', 1)).map((c) => c.id)).toEqual(['b', 'a', 'c', 'd', 'e', 'f']);
    expect(reading(step(BOARD, 'e', -1)).map((c) => c.id).indexOf('e')).toBeLessThan(4);
    expect(step(BOARD, 'a', -1)).toBe(BOARD);
    expect(step(BOARD, 'f', 1)).toBe(BOARD);
    expect(overlap(step(BOARD, 'e', -1))).toBe(false);
  });

  it('a new widget goes below everything', () => {
    expect(bottom(BOARD)).toBe(6);
    expect(bottom([])).toBe(0);
  });
});
