/**
 * The grid of a dashboard (Bảng tổng hợp, shell v2): 12 columns, every widget a cell {x, y, w, h} in grid units. Pure
 * helpers, kept apart so the tests run them without a browser – the same rules as the classic grid
 * (pages/ReportDashboard.tsx): a moved or resized cell stays where it was put, the others rise as far as they can.
 */

export const COLS = 12;
export const MIN_W = 2;
export const MIN_H = 2;
export const MAX_H = 12;

export interface Cell {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const hit = (a: Cell, b: Cell) => a.id !== b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Places `fixedId` where it is, then lets every other cell rise as far as it can without overlapping. */
export function settle<T extends Cell>(cells: T[], fixedId?: string): T[] {
  const fixed = cells.find((c) => c.id === fixedId);
  const placed: T[] = fixed ? [fixed] : [];
  for (const c of cells.filter((x) => x !== fixed).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const n = { ...c };
    while (n.y > 0 && !placed.some((p) => hit({ ...n, y: n.y - 1 }, p))) n.y--;
    while (placed.some((p) => hit(n, p))) n.y++;
    placed.push(n);
  }
  return cells.map((c) => placed.find((p) => p.id === c.id)!);
}

/** A cell moved by whole columns / rows, kept inside the grid. */
export function moved<T extends Cell>(c: T, dx: number, dy: number): T {
  return { ...c, x: Math.max(0, Math.min(COLS - c.w, c.x + dx)), y: Math.max(0, c.y + dy) };
}

/** A cell made wider / taller by whole columns / rows, within the limits. */
export function resized<T extends Cell>(c: T, dw: number, dh: number): T {
  return { ...c, w: Math.max(MIN_W, Math.min(COLS - c.x, c.w + dw)), h: Math.max(MIN_H, Math.min(MAX_H, c.h + dh)) };
}

/** `cells` with `next` in place of its old self, settled around it and then once more as a whole. */
export function place<T extends Cell>(cells: T[], next: T): T[] {
  return settle(settle(cells.map((c) => (c.id === next.id ? next : c)), next.id));
}

/** Reading order: top to bottom, left to right – the order of the one column on a phone. */
export const reading = <T extends Cell>(cells: T[]) => [...cells].sort((a, b) => a.y - b.y || a.x - b.x);

/**
 * Moves a cell one step up or down in reading order (the ▲ ▼ buttons of the phone): it swaps places with its neighbour,
 * each taking the other's top-left corner.
 */
export function step<T extends Cell>(cells: T[], id: string, dir: -1 | 1): T[] {
  const order = reading(cells);
  const i = order.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return cells;
  const a = order[i];
  const b = order[j];
  const swapped = cells.map((c) => (c.id === a.id ? { ...c, x: Math.min(b.x, COLS - c.w), y: b.y } : c.id === b.id ? { ...c, x: Math.min(a.x, COLS - c.w), y: a.y } : c));
  return settle(swapped, a.id);
}

/** Where a new widget goes: below everything else. */
export const bottom = (cells: { y: number; h: number }[]) => cells.reduce((m, c) => Math.max(m, c.y + c.h), 0);
