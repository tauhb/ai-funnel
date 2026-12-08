/**
 * Pure helpers of the contact profile of shell v2 (Profile.tsx, ProfileList.tsx): the follow-up strip, the health words,
 * the second line of the contact list. No React here, so tests/shell2-profile-model.test.ts can check them.
 */

/** YYYY-MM-DD `n` days after `from` (local date). */
export function inDays(n: number, from = new Date()): string {
  const x = new Date(from);
  x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

/** dd/mm, the year only when it is not this one: "07/12", "05/01/27". */
export function shortDate(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dm = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  return d.getFullYear() === now.getFullYear() ? dm : `${dm}/${String(d.getFullYear()).slice(2)}`;
}

/** dd/mm/yy, always with the year (the "Tạo" date of the head). */
export function dayYear(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}`;
}

/** dd/mm hh:mm for the history (today: "Hôm nay hh:mm"). */
export function when(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === now.toDateString()) return `Hôm nay ${hm}`;
  return `${shortDate(iso, now)} ${hm}`;
}

export interface FollowUp {
  due_at: string | null;
  due?: boolean;
  note?: string;
  set_by?: string | null;
  created_at?: string;
}

/** The words of the follow-up strip: what is set, and the line after it. */
export function followText(f: FollowUp | null | undefined, now = new Date()): { title: string; sub: string; on: boolean } {
  if (!f?.due_at) return { title: 'Theo dõi lại', sub: 'Hoãn đến một ngày, tự hiện lại khi đến hạn.', on: false };
  const day = String(f.due_at).slice(0, 10);
  const today = inDays(0, now);
  const note = f.note?.trim() ?? '';
  if (day <= today) return { title: day === today ? 'Theo dõi lại hôm nay' : `Quá hạn theo dõi · ${shortDate(day, now)}`, sub: note, on: true };
  return { title: `Đã hoãn đến ${shortDate(day, now)}`, sub: note || 'Tự hiện lại vào ngày đó, hoặc ngay khi khách trả lời.', on: true };
}

export const HEALTH_WORD: Record<string, string> = { green: 'Tốt', yellow: 'Trung bình', red: 'Nghiêm trọng' };

/** What the list can show under a name ("chọn cột" of the narrow list). */
export const LIST_FIELDS: [string, string][] = [
  ['company', 'Công ty'],
  ['phone', 'Điện thoại'],
  ['email', 'Email'],
  ['source', 'Nguồn'],
  ['tags', 'Thẻ'],
  ['created', 'Ngày tạo'],
];
export const LIST_DEFAULT = ['company', 'phone'];

/** The second line of a row: the chosen fields that hold something, joined by " · ". */
export function subLine(c: Record<string, any>, keys: string[], now = new Date()): string {
  const v = (k: string): string => {
    if (k === 'source') return c.source_label || c.source || '';
    if (k === 'tags') return Array.isArray(c.tags) ? c.tags.slice(0, 3).join(', ') : '';
    if (k === 'created') return c.created_at ? `Tạo ${shortDate(c.created_at, now)}` : '';
    return String(c[k] ?? '');
  };
  return keys.map(v).filter(Boolean).join(' · ');
}

/** Two letters for the avatar, as Vietnamese people sign: the last two words ("Phạm Ngọc Mai" → "NM", "Lê Anh Tuấn" → "AT"). */
export function initials(name: string): string {
  const w = name.trim().split(/\s+/).filter((x) => /\p{L}/u.test(x));
  if (!w.length) return '?';
  if (w.length === 1) return w[0].charAt(0).toUpperCase();
  return (w[w.length - 2].charAt(0) + w[w.length - 1].charAt(0)).toUpperCase();
}

/** Only the fields that changed (an edit must not write the shown source label back as the stored source). */
export function changed(before: Record<string, any>, after: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const k of Object.keys(after)) {
    if (k === 'custom') {
      const a = after.custom ?? {};
      const b = before.custom ?? {};
      const diff = Object.fromEntries(Object.keys(a).filter((x) => (a[x] ?? '') !== (b[x] ?? '')).map((x) => [x, a[x]]));
      if (Object.keys(diff).length) out.custom = diff;
    } else if ((after[k] ?? '') !== (before[k] ?? '')) out[k] = after[k];
  }
  return out;
}
