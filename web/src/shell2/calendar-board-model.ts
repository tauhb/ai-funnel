/**
 * Pure helpers of the Lịch hẹn screen in shell v2 (CalendarBoard.tsx): calendar colours turned from the accent, the mini
 * month (weeks start on Monday), labels in dd/mm and 24-hour times. Days are bare "YYYY-MM-DD" strings in the sub-account's zone.
 */

/** Hue steps around the accent, as the stage pills .ct-p1 … .ct-p5 in shell2.css. */
export const TONE_STEPS = [0, 200, 60, 320, 140, 260, 100, 20] as const;

/** The colour of the calendar at this position: the accent turned by a fixed step, so every theme and accent gets its own set. */
export const toneOf = (i: number) => `oklch(from var(--brand) 0.62 0.13 calc(h + ${TONE_STEPS[((i % TONE_STEPS.length) + TONE_STEPS.length) % TONE_STEPS.length]}))`;

/** Calendar id → its tone; calendars keep their place in the list (sorted by name on the server). */
export function tones(ids: string[]): Map<string, string> {
  return new Map(ids.map((id, i) => [id, toneOf(i)]));
}

const pad = (n: number) => String(n).padStart(2, '0');
const utc = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
export const addDay = (ymd: string, n: number) => {
  const d = utc(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** 0 = Monday … 6 = Sunday. */
export const weekday = (ymd: string) => (utc(ymd).getUTCDay() + 6) % 7;

/** "30/11" */
export const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
/** "30/11/2026" */
export const dmy = (ymd: string) => `${dm(ymd)}/${ymd.slice(0, 4)}`;

export const WEEKDAY_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
export const WEEKDAY_LONG = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'] as const;

/** Column label of the time grid: "T2 30/11". */
export const colLabel = (ymd: string) => `${WEEKDAY_SHORT[weekday(ymd)]} ${dm(ymd)}`;
/** "Thứ Ba, 01/12" */
export const dayLong = (ymd: string) => `${WEEKDAY_LONG[weekday(ymd)]}, ${dm(ymd)}`;

/** "09:05" from minutes after midnight (24 hours). */
export const hhmm = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;

/** The heading of the shown range: a day, a week "30/11 – 06/12/2026" or a month "Tháng 12/2026". */
export function rangeTitle(view: string, days: string[], anchor: string): string {
  if (view === 'month') return `Tháng ${Number(anchor.slice(5, 7))}/${anchor.slice(0, 4)}`;
  if (view === 'day' || view === 'team') return `${dayLong(anchor)}/${anchor.slice(0, 4)}`;
  const a = days[0];
  const b = days[days.length - 1];
  return a.slice(0, 4) === b.slice(0, 4) ? `${dm(a)} – ${dmy(b)}` : `${dmy(a)} – ${dmy(b)}`;
}

/** The six weeks of the mini month around `ymd`'s month, Monday first. */
export function monthCells(ymd: string): { ymd: string; inMonth: boolean }[] {
  const first = `${ymd.slice(0, 7)}-01`;
  const start = addDay(first, -weekday(first));
  return Array.from({ length: 42 }, (_, i) => {
    const d = addDay(start, i);
    return { ymd: d, inMonth: d.slice(0, 7) === ymd.slice(0, 7) };
  });
}

/** The first of the month before/after. */
export function shiftMonth(ymd: string, n: number): string {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${pad(mm + 1)}-01`;
}

/** Times of the booking popover's lists: every quarter hour of the day. */
export const QUARTERS = Array.from({ length: 96 }, (_, i) => i * 15);

/** A toggle list where "none chosen" means "all": flip one id. */
export function flip(chosen: string[], all: string[], id: string): string[] {
  const cur = chosen.length ? chosen : all;
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  return next.length === all.length ? [] : next;
}
export const isOn = (chosen: string[], id: string) => !chosen.length || chosen.includes(id);

export const STATUS_V2: Record<string, [string, 'ok' | 'wait' | 'bad' | 'none']> = {
  confirmed: ['Đã xác nhận', 'wait'],
  showed: ['Đã đến', 'ok'],
  noshow: ['Không đến', 'bad'],
  cancelled: ['Đã hủy', 'none'],
  blocked: ['Chặn giờ', 'none'],
};
