/** Pure helpers of the customer table (shell2/CustomerTable.tsx) – apart so the tests can run them without a browser. */

export type ColKey = 'source' | 'phone' | 'email' | 'tags' | 'created';
export const OPTIONAL_COLS: [ColKey, string][] = [
  ['source', 'Nguồn'],
  ['phone', 'Điện thoại'],
  ['email', 'Email'],
  ['tags', 'Thẻ'],
  ['created', 'Ngày tạo'],
];
const KEY = 'aif.customers.cols';

/** The extra columns this device shows (none by default: five columns stay readable). */
export function colsOf(): ColKey[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((k): k is ColKey => OPTIONAL_COLS.some(([c]) => c === k)) : [];
  } catch {
    return [];
  }
}
export function toggleCol(cols: ColKey[], k: ColKey): ColKey[] {
  const next = cols.includes(k) ? cols.filter((c) => c !== k) : OPTIONAL_COLS.map(([c]) => c).filter((c) => c === k || cols.includes(c));
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: the choice lasts this visit */
  }
  return next;
}

/** Pale stage colours in order along the pipeline (ct-p0 … ct-p5 in shell2.css). */
export const stageTone = (i: number) => Math.max(0, i) % 6;

/** The follow-up cell: "Hôm nay", "Quá hạn · 03/12" (the one red mark), "07/12", or a dash. `today` is YYYY-MM-DD of the location. */
export function followLabel(iso: string | null, today: string, local = (d: Date) => d.toLocaleDateString('en-CA')): { text: string; tone: 'none' | 'late' | 'today' | 'later' } {
  if (!iso) return { text: '—', tone: 'none' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { text: '—', tone: 'none' };
  const day = local(d);
  const dm = `${day.slice(8, 10)}/${day.slice(5, 7)}`;
  if (day < today) return { text: `Quá hạn · ${dm}`, tone: 'late' };
  if (day === today) return { text: 'Hôm nay', tone: 'today' };
  return { text: day.slice(0, 4) === today.slice(0, 4) ? dm : `${dm}/${day.slice(0, 4)}`, tone: 'later' };
}
