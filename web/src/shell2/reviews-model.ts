/**
 * Đánh giá of shell v2 (Reviews.tsx): one feed out of the three stores – own requests (/api/reviews), Google
 * (/api/google-reviews) and the other platforms (/api/review-items) – with the filters and the summary line.
 */

export type ReviewKind = 'own' | 'google' | 'item';

export interface FeedReview {
  key: string;
  kind: ReviewKind;
  id: string;
  /** own | google | the platform source (facebook, trustpilot …) */
  source: string;
  sourceLabel: string;
  rating: number | null;
  title: string;
  text: string;
  author: string;
  authorUrl: string;
  contactId: string | null;
  at: string;
  reply: string;
  replyAt: string | null;
  draft: string;
  /** ai | auto | edited | '' */
  draftSource: string;
  /** Answered here and published (or sent to the customer). */
  direct: boolean;
  link: string;
  replyLink: string;
  public?: boolean;
  channel?: string;
}

export const SOURCE_WORD: Record<string, string> = { own: 'Yêu cầu riêng', google: 'Google', facebook: 'Facebook' };

const iso = (v: unknown) => (typeof v === 'string' && v ? v : '');

export function ownToFeed(rows: any[]): FeedReview[] {
  return rows
    .filter((r) => r.rating)
    .map((r) => ({
      key: `own:${r.id}`,
      kind: 'own' as const,
      id: r.id,
      source: 'own',
      sourceLabel: SOURCE_WORD.own,
      rating: r.rating,
      title: '',
      text: r.comment ?? '',
      author: r.name || '',
      authorUrl: '',
      contactId: r.contact_id ?? null,
      at: iso(r.responded_at) || iso(r.created_at),
      reply: r.reply_text ?? '',
      replyAt: r.reply_at ?? null,
      draft: r.reply_draft ?? '',
      draftSource: '',
      direct: !!r.contact_id,
      link: '',
      replyLink: '',
      public: !!r.public,
      channel: r.channel,
    }));
}

/** Google: a reply goes out here only through the connected business profile (review keys "accounts/…"). */
export function googleToFeed(g: any): FeedReview[] {
  if (!g?.reviews) return [];
  const business = !!g.business?.ready;
  return g.reviews.map((r: any) => ({
    key: `google:${r.id}`,
    kind: 'google' as const,
    id: r.id,
    source: 'google',
    sourceLabel: 'Google',
    rating: r.rating,
    title: '',
    text: r.text ?? '',
    author: r.contact_name || r.author || '',
    authorUrl: r.author_url ?? '',
    contactId: r.contact_id ?? null,
    at: iso(r.published_at) || iso(r.first_seen_at),
    reply: r.reply_text ?? '',
    replyAt: r.reply_at ?? null,
    draft: r.reply_draft ?? '',
    draftSource: r.reply_draft_source ?? '',
    direct: business && String(r.review_key ?? '').startsWith('accounts/'),
    link: r.link ?? '',
    replyLink: r.link ?? '',
  }));
}

export function itemsToFeed(items: any[] | undefined): FeedReview[] {
  return (items ?? []).map((r: any) => ({
    key: `item:${r.id}`,
    kind: 'item' as const,
    id: r.id,
    source: r.source,
    sourceLabel: r.platform || SOURCE_WORD[r.source] || r.source,
    rating: r.rating ?? (r.recommend === true ? 5 : r.recommend === false ? 1 : null),
    title: r.title ?? '',
    text: r.text ?? '',
    author: r.contact_name || r.author || '',
    authorUrl: r.author_url ?? '',
    contactId: r.contact_id ?? null,
    at: iso(r.published_at) || iso(r.first_seen_at),
    reply: r.reply_text ?? '',
    replyAt: r.reply_at ?? null,
    draft: r.reply_draft ?? '',
    draftSource: r.reply_draft_source ?? '',
    direct: !!r.can_reply,
    link: r.link ?? '',
    replyLink: r.reply_link || r.link || '',
  }));
}

export function mergeFeed(...lists: FeedReview[][]): FeedReview[] {
  return lists.flat().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

export interface ReviewFilter {
  source: string;
  stars: number;
  open: boolean;
}

export const NO_FILTER: ReviewFilter = { source: '', stars: 0, open: false };

export function filterFeed(list: FeedReview[], f: ReviewFilter): FeedReview[] {
  return list.filter((r) => (!f.source || r.source === f.source) && (!f.stars || r.rating === f.stars) && (!f.open || !r.reply));
}

/** The sources present, in a stable order (own first, then Google, then the platforms by name), with their count. */
export function sourcesOf(list: FeedReview[]): { id: string; label: string; n: number }[] {
  const m = new Map<string, { id: string; label: string; n: number }>();
  for (const r of list) {
    const s = m.get(r.source) ?? { id: r.source, label: r.sourceLabel, n: 0 };
    s.n++;
    m.set(r.source, s);
  }
  const rank = (id: string) => (id === 'google' ? 0 : id === 'own' ? 2 : 1);
  return [...m.values()].sort((a, b) => rank(a.id) - rank(b.id) || a.label.localeCompare(b.label));
}

const avg = (xs: FeedReview[]) => {
  const rated = xs.filter((r) => r.rating);
  return rated.length ? rated.reduce((s, r) => s + (r.rating ?? 0), 0) / rated.length : null;
};

/** Average, count, unanswered and the trend: the average of the last 30 days against the 30 days before. */
export function summarize(list: FeedReview[], now = new Date()) {
  const t = now.getTime();
  const day = 86400000;
  const recent = list.filter((r) => r.at && t - Date.parse(r.at) <= 30 * day);
  const before = list.filter((r) => r.at && t - Date.parse(r.at) > 30 * day && t - Date.parse(r.at) <= 60 * day);
  const a = avg(list);
  const ra = avg(recent);
  const ba = avg(before);
  return {
    average: a === null ? null : Math.round(a * 10) / 10,
    count: list.length,
    recent: recent.length,
    open: list.filter((r) => !r.reply).length,
    trend: ra !== null && ba !== null ? Math.round((ra - ba) * 10) / 10 : null,
  };
}

/** 4,6 – one decimal with a comma. */
export const oneDec = (n: number) => n.toFixed(1).replace('.', ',');

export const starLine = (n: number | null) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '');

/** A template's body as plain text for the reply box. */
export function templateText(t: { body?: string; is_html?: number | boolean }): string {
  const body = String(t.body ?? '');
  if (!t.is_html) return body;
  return body
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .trim();
}

/** Fills the customer's name into a reply template ({{contact.first_name}}, {{contact.name}}). */
export function fillTemplate(text: string, who: string): string {
  return text.replace(/\{\{\s*contact\.(first_name|name|full_name)(\|[^}]*)?\s*\}\}/g, (_m, _k, fb) => who || (fb ? String(fb).slice(1) : ''));
}

/** The bulk route's reasons (German source texts) in a few words. */
export function skipWord(reason: string): string {
  if (reason === 'Keine E-Mail-Adresse') return 'chưa có email';
  if (reason === 'Keine Telefonnummer') return 'chưa có số điện thoại';
  if (reason === 'Kontakt nicht gefunden') return 'không tìm thấy khách';
  const m = /^Schon in den letzten (\d+) Tagen gefragt$/.exec(reason);
  if (m) return `đã được hỏi trong ${m[1]} ngày qua`;
  return reason;
}
