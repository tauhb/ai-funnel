/** Pure helpers of the Khách hàng page (shell v2) – kept apart so the tests can run them without a browser. */

export type Stage = 'new' | 'care' | 'bought';

export const STAGE_LABEL: Record<Stage, string> = { new: 'Khách mới', care: 'Đang chăm sóc', bought: 'Đã mua' };
export const STAGE_TONE: Record<Stage, 'none' | 'wait' | 'ok'> = { new: 'none', care: 'wait', bought: 'ok' };
export const TABS: ['all' | Stage, string][] = [
  ['all', 'Tất cả'],
  ['new', 'Khách mới'],
  ['care', 'Đang chăm sóc'],
  ['bought', 'Đã mua'],
];

/** "5 phút trước", "3 giờ trước", "Hôm qua", "4 ngày trước", else the date. */
export function agoLabel(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const min = Math.max(0, Math.round((now - t) / 6e4));
  if (min < 60) return min <= 1 ? 'Vừa xong' : `${min} phút trước`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} giờ trước`;
  const days = Math.floor(min / (24 * 60));
  if (days === 1) return 'Hôm qua';
  if (days < 7) return `${days} ngày trước`;
  return new Date(t).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** The letter of the avatar: the given name (the last word of a Vietnamese name, the first_name field). */
export function initial(first: string | undefined, name: string): string {
  const w = (first || '').trim() || name.trim().split(/\s+/)[0] || '?';
  return w.charAt(0).toUpperCase();
}

/** "Nguyễn Thị Lan" → given name "Lan", family "Nguyễn Thị" (Họ – Tên đệm – Tên). One word: the given name. */
export function splitVietName(full: string): { first_name: string; last_name: string } {
  const w = full.trim().split(/\s+/).filter(Boolean);
  if (w.length <= 1) return { first_name: w[0] ?? '', last_name: '' };
  return { first_name: w[w.length - 1], last_name: w.slice(0, -1).join(' ') };
}
