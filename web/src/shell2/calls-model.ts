/**
 * Cuộc gọi of shell v2 (CallsHome.tsx): the words and small sums of the call log – kept apart from the screen so they can be tested.
 * The back end is the classic one (server/modules/telephony.ts, GET /api/calls).
 */

export type CallTab = 'all' | 'missed' | 'recorded' | 'voicemail' | 'out';
export type CallView = 'log' | 'stats' | 'setup' | 'dialer' | 'intel';
export type SetupTab = 'numbers' | 'ivr' | 'scripts' | 'settings';

/** The tabs over the list: Tất cả / Gọi nhỡ / Có ghi âm, the rarer filters in the "Lọc" row. */
export const TABS: [CallTab, string][] = [
  ['all', 'Tất cả'],
  ['missed', 'Gọi nhỡ'],
  ['recorded', 'Có ghi âm'],
];
export const MORE_TABS: [CallTab, string][] = [
  ['voicemail', 'Hộp thư thoại'],
  ['out', 'Gọi đi'],
];

/** The query of a tab for GET /api/calls ("Có ghi âm" is narrowed in the browser: the server has no filter for it). */
export function tabQuery(tab: CallTab): Record<string, string> {
  if (tab === 'missed') return { status: 'missed,voicemail', direction: 'in' };
  if (tab === 'voicemail') return { status: 'voicemail' };
  if (tab === 'out') return { direction: 'out' };
  if (tab === 'recorded') return { status: 'completed,voicemail' };
  return {};
}

export const keepRow = (tab: CallTab, c: { has_recording?: boolean }) => tab !== 'recorded' || !!c.has_recording;

/** Where an address leads: `calls`, `calls/log/<id>`, `calls/stats`, `calls/numbers` … `calls/intel/<id>`. */
export function viewOf(tab?: string): { view: CallView; setup?: SetupTab } {
  if (tab === 'stats') return { view: 'stats' };
  if (tab === 'dialer') return { view: 'dialer' };
  if (tab === 'intel') return { view: 'intel' };
  if (tab === 'numbers' || tab === 'ivr' || tab === 'scripts' || tab === 'settings') return { view: 'setup', setup: tab };
  return { view: 'log' };
}

type Tone = 'ok' | 'bad' | 'warn' | 'run' | 'off';
const STATUS: Record<string, [string, Tone]> = {
  initiated: ['Đang kết nối', 'run'],
  ringing: ['Đang đổ chuông', 'run'],
  'in-progress': ['Đang gọi', 'run'],
  completed: ['Đã nghe', 'ok'],
  missed: ['Gọi nhỡ', 'bad'],
  voicemail: ['Hộp thư thoại', 'warn'],
  busy: ['Máy bận', 'off'],
  'no-answer': ['Không nghe máy', 'off'],
  failed: ['Lỗi', 'bad'],
  canceled: ['Đã hủy', 'off'],
};
export const statusWord = (s: string): [string, Tone] => STATUS[s] ?? [s, 'off'];

export const directionWord = (c: { direction: string }) => (c.direction === 'in' ? 'Gọi đến' : 'Gọi đi');

const ROUTE: Record<string, string> = { ivr: 'Menu tổng đài', group: 'Nhóm', ai: 'Lễ tân AI', voicemail: 'Hộp thư thoại', forward: 'Chuyển tiếp', user: 'Một người' };
export const routeWord = (c: { route_kind?: string; route_path?: string }) => c.route_path || (c.route_kind && c.route_kind !== 'default' ? ROUTE[c.route_kind] ?? c.route_kind : '');

/** "6:52", "1:02:05". */
export function duration(sec: number | null | undefined): string {
  const s = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
}

/** The length shown in a row: the talk, or the voicemail; nothing for a call nobody took. */
export function lengthOf(c: { answered?: number | boolean; status: string; duration?: number; recording_duration?: number | null }): string {
  if (c.answered) return duration(c.duration);
  if (c.status === 'voicemail' && c.recording_duration) return duration(c.recording_duration);
  return '';
}

const p2 = (n: number) => String(n).padStart(2, '0');
/** Time of a row: "09:59" today, "Hôm qua", else "05/12". */
export function listTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  if (day(d) === day(now)) return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (day(d) === day(y)) return 'Hôm qua';
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`;
}
/** "07/12 09:59". */
export const fullTime = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};

/** "0:43 giờ" / "25 phút" for the talk time tile. */
export function talkText(sec: number): string {
  if (sec < 3600) return `${Math.round(sec / 60)} phút`;
  return `${Math.floor(sec / 3600)}:${p2(Math.floor((sec % 3600) / 60))} giờ`;
}

/** Calls per day over the last `days` days (local days, oldest first) – keys as YYYY-MM-DD for the trend chart. */
export function perDay(calls: { started_at: string }[], days: number, pick: (c: any) => boolean = () => true, now = new Date()): { keys: string[]; values: number[] } {
  const keys: string[] = [];
  const at = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const k = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    at.set(k, keys.length);
    keys.push(k);
  }
  const values = keys.map(() => 0);
  for (const c of calls) {
    if (!pick(c)) continue;
    const d = new Date(c.started_at);
    const i = at.get(`${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`);
    if (i !== undefined) values[i]++;
  }
  return { keys, values };
}

/** A ranking of `calls` by a label (source of the campaign, the route), the largest first. */
export function rankBy(calls: any[], label: (c: any) => string): { label: string; n: number }[] {
  const m = new Map<string, number>();
  for (const c of calls) {
    const l = label(c);
    if (l) m.set(l, (m.get(l) ?? 0) + 1);
  }
  return [...m].map(([l, n]) => ({ label: l, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'vi')).slice(0, 6);
}

export const sentimentWord = (s?: string) => ({ positiv: 'Tích cực', negativ: 'Tiêu cực', neutral: 'Trung tính', gemischt: 'Lẫn lộn' })[s ?? ''] ?? '';
export const intelStateWord = (s?: string | null) => (s === 'failed' ? 'Phân tích lỗi' : s === 'done' ? '' : 'Đang phân tích…');
