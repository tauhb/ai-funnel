/** Pure helpers of the "Hôm nay" page (shell v2) – kept apart so the tests can run them without a browser. */

/** 6 → "6 phút", 95 → "1 giờ 35 phút", 3000 → "2 ngày". */
export function waitLabel(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} phút`;
  if (m < 24 * 60) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} giờ ${r} phút` : `${h} giờ`;
  }
  return `${Math.floor(m / (24 * 60))} ngày`;
}

/** Change in percent, one decimal; null when there is nothing to compare with. */
export function deltaPct(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / before) * 1000) / 10;
}

/** A message channel → [icon, label]. */
export function channelOf(channel: string): [string, string] {
  const c = (channel || '').toLowerCase();
  if (c.includes('zalo')) return ['chat', 'Zalo'];
  if (c.includes('whatsapp')) return ['whatsapp', 'WhatsApp'];
  if (c.includes('instagram')) return ['instagram', 'Instagram'];
  if (c.includes('messenger') || c.includes('facebook') || c === 'fb') return ['messenger', 'Facebook'];
  if (c.includes('mail')) return ['email', 'Email'];
  if (c.includes('sms')) return ['sms', 'SMS'];
  if (c.includes('call') || c.includes('phone')) return ['phone', 'Điện thoại'];
  if (c.includes('form')) return ['forms', 'Form web'];
  return ['chat', 'Chat web'];
}

/** Nothing has happened in this business yet: the page offers the first steps instead of zeros. */
export const isFresh = (d: { waiting: { count: number }; todo: unknown[]; schedule: unknown[]; kpis: { contacts: { last7: number; prev7: number } | null; revenue: { last30: number; prev30: number } | null } }): boolean =>
  !d.waiting.count && !d.todo.length && !d.schedule.length && !d.kpis.contacts?.last7 && !d.kpis.contacts?.prev7 && !d.kpis.revenue?.last30 && !d.kpis.revenue?.prev30;

/** "Thứ Năm, 3 tháng 12" of a local day (YYYY-MM-DD). */
export const dayTitle = (ymd: string): string => {
  const s = new Intl.DateTimeFormat('vi-VN', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${ymd}T00:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
};
