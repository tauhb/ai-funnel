/**
 * Bình luận → tin nhắn of shell v2 (CommentDmHome.tsx): the rule as one plain sentence, the numbers, the log lines and the
 * checks before saving. Same data as the classic page (pages/CommentDm.tsx) and the API /api/ig-comments/* (modules/igcomments.ts).
 */

export type Kind = 'comment' | 'story_reply';
export type Platform = 'instagram' | 'facebook' | 'both';

export interface RuleButton {
  type: 'reply' | 'url';
  title: string;
  value: string;
}

export interface Rule {
  id?: string;
  name: string;
  kind: Kind;
  platform: Platform | string;
  scope: 'all' | 'post';
  media_id: string;
  media_label: string;
  keywords: string[];
  match_mode: 'contains' | 'exact' | 'any' | string;
  public_replies: string[];
  dm_text: string;
  link_url: string;
  link_label: string;
  buttons: RuleButton[];
  tags: string[];
  workflow_id: string;
  max_per_hour: number;
  once_per_person: boolean;
  enabled: boolean;
  stats?: { matches: number; dms: number; replies: number; failed: number; last_at: string | null };
}

export interface Ev {
  id: string;
  rule_id: string | null;
  rule_name: string | null;
  platform: 'instagram' | 'facebook';
  kind: string;
  from_name: string;
  from_username: string;
  text: string;
  keyword: string;
  status: string;
  public_status: string;
  dm_status: string;
  contact_id: string | null;
  error: string;
  created_at: string;
}

export interface Status {
  instagram: { configured: boolean; account_id: string; username: string };
  facebook: { configured: boolean; page_id: string; page_name: string };
  webhook_url: string;
  permissions: { instagram: string[]; facebook: string[] };
  webhook_fields: { instagram: string[]; page: string[] };
  policy: string[];
  last_7_days: { matches: number; dms: number; failed: number; rate_limited: number };
}

export const PLATFORMS: [Platform, string][] = [
  ['instagram', 'Instagram'],
  ['facebook', 'Facebook'],
  ['both', 'Cả hai'],
];
export const MODES: [string, string][] = [
  ['contains', 'Có chứa từ khóa'],
  ['exact', 'Đúng bằng từ khóa'],
  ['any', 'Mọi bình luận'],
];

export const platformText = (p: string) => (p === 'facebook' ? 'Facebook' : p === 'both' ? 'Instagram + Facebook' : 'Instagram');

export const blankRule = (): Rule => ({
  name: '',
  kind: 'comment',
  platform: 'instagram',
  scope: 'all',
  media_id: '',
  media_label: '',
  keywords: [],
  match_mode: 'contains',
  public_replies: ['Mình đã nhắn riêng cho bạn rồi nhé 📩'],
  dm_text: '',
  link_url: '',
  link_label: 'Mở ngay',
  buttons: [],
  tags: [],
  workflow_id: '',
  max_per_hour: 60,
  once_per_person: true,
  enabled: true,
});

const quote = (s: string) => `“${s}”`;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** "“giá”, “học phí” hoặc “bao nhiêu”" – or "bất kỳ điều gì". */
export function keywordsText(r: Pick<Rule, 'keywords' | 'match_mode'>): string {
  if (r.match_mode === 'any' || !r.keywords.length) return 'bất kỳ điều gì';
  const k = r.keywords.map(quote);
  const list = k.length > 1 ? `${k.slice(0, -1).join(', ')} hoặc ${k[k.length - 1]}` : k[0];
  return r.match_mode === 'exact' ? `đúng ${list}` : list;
}

/** Where the rule listens: "dưới bài “…”", "dưới mọi bài trên Instagram", "trả lời story". */
export function whereText(r: Pick<Rule, 'kind' | 'scope' | 'media_label' | 'media_id' | 'platform'>): string {
  if (r.kind === 'story_reply') return 'khi trả lời story Instagram';
  if (r.scope === 'post') return `dưới bài ${quote(cut(r.media_label || r.media_id || '…', 48))}`;
  return `dưới mọi bài trên ${platformText(r.platform)}`;
}

/** What happens: "trả lời công khai và nhắn riêng" / "nhắn riêng". */
export function thenText(r: Pick<Rule, 'kind' | 'public_replies' | 'tags' | 'workflow_id'>): string {
  const pub = r.kind !== 'story_reply' && r.public_replies.some((x) => x.trim());
  const parts = [pub ? 'trả lời công khai và nhắn riêng' : 'nhắn riêng'];
  if (r.tags.length) parts.push(`gắn thẻ ${r.tags.join(', ')}`);
  if (r.workflow_id) parts.push('chạy quy trình');
  return parts.join(', ');
}

/** The rule as one sentence: "Khi ai đó bình luận “giá” dưới bài X → trả lời công khai và nhắn riêng". */
export function ruleSentence(r: Rule): { when: string; then: string } {
  const when = r.kind === 'story_reply' ? `Khi ai đó trả lời story Instagram bằng ${keywordsText(r)}` : `Khi ai đó bình luận ${keywordsText(r)} ${whereText(r)}`;
  return { when, then: thenText(r) };
}

const num = (n: number) => n.toLocaleString('vi-VN');

/** "4 lần bắt · 3 tin nhắn · 1 lỗi · gần nhất 07/12" */
export function ruleStats(r: Rule, day: (iso?: string | null) => string): string {
  const s = r.stats;
  if (!s || !s.matches) return 'Chưa bắt được bình luận nào';
  return [`${num(s.matches)} lần bắt`, `${num(s.dms)} tin nhắn`, s.last_at ? `gần nhất ${day(s.last_at)}` : ''].filter(Boolean).join(' · ');
}

/** The three numbers: comments caught, messages sent (7 days, from status) and new customers (distinct contacts in the log, 7 days). */
export function keyNumbers(s: Status | undefined, events: Ev[] | undefined, nowMs = Date.now()) {
  const since = nowMs - 7 * 864e5;
  const people = new Set((events ?? []).filter((e) => e.contact_id && Date.parse(e.created_at) > since).map((e) => e.contact_id));
  return {
    caught: s?.last_7_days.matches ?? 0,
    sent: s?.last_7_days.dms ?? 0,
    failed: s?.last_7_days.failed ?? 0,
    limited: s?.last_7_days.rate_limited ?? 0,
    people: people.size,
  };
}

/** A log line's state: label + tone for t2-st. */
export function evState(e: Ev): [string, 'ok' | 'wait' | 'bad' | ''] {
  if (e.status === 'failed' || e.dm_status === 'failed') return ['Lỗi', 'bad'];
  if (e.status === 'rate_limited') return ['Chờ giới hạn', 'wait'];
  if (e.status === 'queued' || e.status === 'processing') return ['Đang xử lý', 'wait'];
  if (e.dm_status === 'skipped') return ['Đã nhận trước', ''];
  if (e.dm_status === 'sent') return ['Đã nhắn', 'ok'];
  return ['Xong', ''];
}

/** "Hỏi giá khóa… · Instagram · trả lời công khai: đã gửi" */
export function evDetail(e: Ev): string {
  const parts = [e.rule_name || 'Quy tắc đã xóa', `${e.platform === 'facebook' ? 'Facebook' : 'Instagram'}${e.kind === 'story_reply' ? ' (story)' : ''}`];
  if (e.public_status) parts.push(`trả lời công khai: ${e.public_status === 'sent' ? 'đã gửi' : 'lỗi'}`);
  return parts.join(' · ');
}

export const evWho = (e: Ev) => (e.from_username ? `@${e.from_username}` : e.from_name || 'Không rõ');

/** What still blocks saving, in the order of the steps (same checks as the classic dialog and the server). */
export function ruleProblem(r: Rule): { step: 'where' | 'keys' | 'dm'; text: string } | null {
  if (r.kind !== 'story_reply' && r.scope === 'post' && !r.media_id.trim()) return { step: 'where', text: 'Chọn bài viết hoặc nhập ID của bài.' };
  if (r.match_mode !== 'any' && !r.keywords.length) return { step: 'keys', text: 'Thêm ít nhất một từ khóa – hoặc chọn “Mọi bình luận”.' };
  if (!r.dm_text.trim() && !r.link_url.trim() && !r.buttons.some((b) => b.title.trim())) return { step: 'dm', text: 'Tin nhắn riêng cần nội dung, liên kết hoặc nút.' };
  if (r.link_url.trim() && !/^https:\/\//i.test(r.link_url.trim())) return { step: 'dm', text: 'Liên kết phải bắt đầu bằng https://' };
  return null;
}

/** What goes to the API: trimmed replies, buttons with a title. */
export function ruleBody(r: Rule) {
  const { stats: _s, id: _i, ...rest } = r;
  return { ...rest, public_replies: r.public_replies.map((x) => x.trim()).filter(Boolean), buttons: r.buttons.filter((b) => b.title.trim()) };
}

/** Buttons the DM shows (link first), at most 3 together. */
export function dmButtons(r: Pick<Rule, 'link_url' | 'link_label' | 'buttons'>): RuleButton[] {
  const out: RuleButton[] = [];
  if (r.link_url.trim()) out.push({ type: 'url', title: r.link_label || 'Mở ngay', value: r.link_url });
  return [...out, ...r.buttons.filter((b) => b.title.trim())].slice(0, 3);
}
