/** Pure helpers of the Mạng xã hội screen of the new frame (SocialPlanner.tsx, SocialComposer.tsx). */

export interface Channel {
  id: string;
  name: string;
  identifier: string;
  picture?: string;
  disabled?: boolean;
  supported?: boolean;
  video?: boolean;
  limit?: number | null;
  label?: string;
}

export interface Post {
  id: string;
  content: string;
  publishDate: string;
  state: string;
  releaseURL?: string | null;
  group?: string;
  integration?: { id: string; name: string; identifier?: string; providerIdentifier?: string; picture?: string };
}

/** The letter or sign a platform shows in its little badge. */
export const GLYPH: Record<string, string> = { x: '𝕏', linkedin: 'in', 'linkedin-page': 'in', facebook: 'f', instagram: '◎', 'instagram-standalone': '◎', youtube: '▶', tiktok: '♪', threads: '@', bluesky: 'b', mastodon: 'm', telegram: '✈', gmb: 'G', listmonk: '✉', pinterest: 'P', nostr: 'n', vk: 'vk' };

/** Platform names (the composer's preview tabs, the connect list). */
export const PLATFORM: Record<string, string> = {
  x: 'X (Twitter)',
  linkedin: 'LinkedIn cá nhân',
  'linkedin-page': 'Trang LinkedIn',
  facebook: 'Trang Facebook',
  instagram: 'Instagram (qua Facebook)',
  'instagram-standalone': 'Instagram',
  threads: 'Threads',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  pinterest: 'Pinterest',
  gmb: 'Google Business Profile',
  bluesky: 'Bluesky',
  mastodon: 'Mastodon',
  telegram: 'Telegram',
};

/** Post states of Postiz → label and the dot class of `.t2-st` / the card colour. */
export const STATE: Record<string, { label: string; tone: 'plan' | 'ok' | 'bad' | 'draft' }> = {
  QUEUE: { label: 'Đã lên lịch', tone: 'plan' },
  PUBLISHED: { label: 'Đã đăng', tone: 'ok' },
  ERROR: { label: 'Lỗi', tone: 'bad' },
  DRAFT: { label: 'Nháp', tone: 'draft' },
};
export const stateOf = (s: string) => STATE[s] ?? { label: s, tone: 'draft' as const };

/** How a preview is drawn: a feed post, a square photo, a tall video, a short text. */
export type PreviewKind = 'feed' | 'photo' | 'video' | 'short';
export function previewKind(identifier: string): PreviewKind {
  if (identifier.startsWith('instagram') || identifier === 'pinterest') return 'photo';
  if (identifier === 'tiktok' || identifier === 'youtube') return 'video';
  if (['x', 'threads', 'bluesky', 'mastodon', 'nostr'].includes(identifier)) return 'short';
  return 'feed';
}
export const needsImage = (identifier: string) => identifier.startsWith('instagram');

// --- dates ------------------------------------------------------------------------------------------------------------

export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const localInput = (d: Date) => `${ymd(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const WEEKDAY_LONG = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
/** "Thứ Ba, 08/12" */
export const dayTitle = (d: Date) => `${WEEKDAY_LONG[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
/** "08/12 · 09:00" */
export const whenShort = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} · ${hhmm(iso)}`;
};

/** Monday of the week `d` is in, at 00:00. */
export function weekStart(d: Date) {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

export type View = 'week' | 'month' | 'list';

/** The days a view shows around `anchor`: a week (7), a month grid of six weeks (42) or the month itself (list). */
export function viewDays(view: View, anchor: Date): Date[] {
  const first = view === 'week' ? weekStart(anchor) : view === 'month' ? weekStart(new Date(anchor.getFullYear(), anchor.getMonth(), 1)) : new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const n = view === 'week' ? 7 : view === 'month' ? 42 : new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
  return Array.from({ length: n }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i));
}

/** Moves the anchor one step of the view back or forward. */
export function shiftAnchor(view: View, anchor: Date, by: number) {
  return view === 'week' ? new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + 7 * by) : new Date(anchor.getFullYear(), anchor.getMonth() + by, 1);
}

/** "Tháng 12, 2026" or "07 – 13/12/2026" */
export function viewTitle(view: View, anchor: Date) {
  if (view !== 'week') return `Tháng ${anchor.getMonth() + 1}, ${anchor.getFullYear()}`;
  const days = viewDays('week', anchor);
  const a = days[0];
  const b = days[6];
  const dd = (d: Date) => String(d.getDate()).padStart(2, '0');
  const mm = (d: Date) => String(d.getMonth() + 1).padStart(2, '0');
  return a.getMonth() === b.getMonth() ? `${dd(a)} – ${dd(b)}/${mm(b)}/${b.getFullYear()}` : `${dd(a)}/${mm(a)} – ${dd(b)}/${mm(b)}/${b.getFullYear()}`;
}

/** Posts by day (YYYY-MM-DD), each day sorted by time. */
export function byDay(posts: Post[]) {
  const m = new Map<string, Post[]>();
  for (const p of [...posts].sort((a, b) => a.publishDate.localeCompare(b.publishDate))) {
    const k = ymd(new Date(p.publishDate));
    m.set(k, [...(m.get(k) ?? []), p]);
  }
  return m;
}

/** The time a click on a day suggests: 10:00 that day, or an hour from now when that is already past. `null` for past days. */
export function slotFor(day: Date, now = new Date()): Date | null {
  if (ymd(day) < ymd(now)) return null;
  const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10, 0, 0, 0);
  if (at.getTime() < now.getTime()) {
    const later = new Date(now.getTime() + 3600_000);
    later.setMinutes(0, 0, 0);
    return later;
  }
  return at;
}

// --- composing -----------------------------------------------------------------------------------------------------------

/** The text one channel gets: its own when it has one, else the shared one. */
export const textFor = (channelId: string, shared: string, own: Record<string, string>) => (own[channelId] !== undefined ? own[channelId] : shared);

/** Channels whose text is too long for them: [channel, length, limit]. */
export function tooLong(chosen: Channel[], shared: string, own: Record<string, string>) {
  return chosen.map((c) => [c, textFor(c.id, shared, own).length, c.limit ?? Infinity] as const).filter(([, n, max]) => n > max);
}

/**
 * The posts to send: channels with the same text go together (one Postiz post group), each channel with its own text alone.
 * Empty texts are left out.
 */
export function sendGroups(ids: string[], shared: string, own: Record<string, string>) {
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const text = textFor(id, shared, own).trim();
    if (!text) continue;
    groups.set(text, [...(groups.get(text) ?? []), id]);
  }
  return [...groups].map(([content, integration_ids]) => ({ content, integration_ids }));
}

/** Short summary of what is shown in the period: counts per state. */
export function stateCounts(posts: Post[]) {
  const c = { QUEUE: 0, PUBLISHED: 0, ERROR: 0, DRAFT: 0 } as Record<string, number>;
  for (const p of posts) c[p.state] = (c[p.state] ?? 0) + 1;
  return c;
}

/** "12,5%" with a sign, for the analytics tiles. */
export function pctChange(v: unknown) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  return `${n > 0 ? '+' : ''}${n.toFixed(1).replace('.', ',')}%`;
}
