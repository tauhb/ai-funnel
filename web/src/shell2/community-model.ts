/** Pure helpers of the Cộng đồng screens of shell v2 (CommunityHome.tsx, CommunityGroup2.tsx). */

export interface Channel {
  id: string;
  name: string;
  emoji?: string;
  category?: string;
  admin_only?: number | boolean;
}

/** Channels in their order, grouped by category (a group without a category first, unnamed). */
export function channelGroups(channels: Channel[]): { category: string; channels: Channel[] }[] {
  const out: { category: string; channels: Channel[] }[] = [];
  for (const c of channels) {
    const cat = (c.category ?? '').trim();
    let g = out.find((x) => x.category === cat);
    if (!g) out.push((g = { category: cat, channels: [] }));
    g.channels.push(c);
  }
  return out.sort((a, b) => (a.category ? 1 : 0) - (b.category ? 1 : 0));
}

/** Markdown reduced to a line of plain text for the feed. */
export const plain = (md: string) =>
  String(md ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_#>`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** "vừa xong", "5 phút", "3 giờ", "hôm qua", "4 ngày", then "16/12". */
export function since(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  const m = Math.round((now - t) / 60_000);
  if (m < 1) return 'vừa xong';
  if (m < 60) return `${m} phút`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} giờ`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'hôm qua';
  if (d < 7) return `${d} ngày`;
  const x = new Date(t);
  return `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}`;
}

export interface FeedFilter {
  channel: string;
  view: '' | 'hidden' | 'reported';
  q: string;
}
export const NO_FEED_FILTER: FeedFilter = { channel: '', view: '', q: '' };

/** Query string for /api/community/groups/:id/posts (reported posts are picked in the browser). */
export function feedQuery(f: FeedFilter): string {
  const p = new URLSearchParams();
  if (f.channel) p.set('channel_id', f.channel);
  if (f.view === 'hidden') p.set('status', 'hidden');
  if (f.q.trim()) p.set('q', f.q.trim());
  p.set('limit', '100');
  return p.toString();
}

/** Who wrote a post: the contact's name (family name first) or the name it was written under. */
export const authorOf = (p: { by_team?: boolean; contact?: { name?: string } | null; author_name?: string }) => (p.by_team ? p.author_name || 'Nhóm' : p.contact?.name || p.author_name || 'Thành viên');

/** One line under the title of the home page. */
export function homeSummary(groups: { members: number; posts_week?: number; status: string }[]): string {
  if (!groups.length) return 'Chưa có nhóm nào';
  const active = groups.filter((g) => g.status === 'active');
  const members = active.reduce((n, g) => n + (g.members || 0), 0);
  const week = active.reduce((n, g) => n + (g.posts_week || 0), 0);
  return `${groups.length} nhóm · ${members} thành viên · ${week} bài trong 7 ngày`;
}

/** Who can get into a group, in a few words. */
export function accessShort(a: { mode?: string; course_ids?: string[]; tags?: string[] } | undefined, courseTitle: (id: string) => string | undefined): string {
  if (a?.mode === 'courses') return `Học viên: ${(a.course_ids ?? []).map((id) => courseTitle(id) ?? '?').join(', ') || '—'}`;
  if (a?.mode === 'tags') return `Thẻ: ${(a.tags ?? []).join(', ') || '—'}`;
  if (a?.mode === 'join') return 'Tham gia qua trang cộng đồng';
  return 'Mọi người trong khu thành viên';
}
