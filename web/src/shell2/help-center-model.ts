/** Trung tâm trợ giúp of shell v2 (HelpCenter.tsx, HelpArticle.tsx): shapes and small helpers. */

export interface KbCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  articles: number;
  published: number;
}

export interface KbArticle {
  id: string;
  title: string;
  slug: string;
  status: 'draft' | 'published';
  category_id: string | null;
  category_name: string;
  views: number;
  helpful_yes: number;
  helpful_no: number;
  updated_at: string;
  url: string;
  preview_url?: string;
  body?: string;
  excerpt?: string;
  tags?: string[];
  seo?: { title?: string; description?: string; noindex?: boolean };
}

export interface KbInfo {
  enabled: boolean;
  url: string;
  slug: string;
}

export type StatusTab = 'all' | 'published' | 'draft';
export const STATUS_TABS: readonly (readonly [StatusTab, string])[] = [
  ['all', 'Tất cả'],
  ['published', 'Đã đăng'],
  ['draft', 'Nháp'],
];

/** [label, t2-st tone] */
export const articleState = (s: string): [string, string] => (s === 'published' ? ['Đã đăng', 'ok'] : ['Nháp', '']);

export const num = (n: number) => n.toLocaleString('vi-VN');

/** "90% hữu ích" from the readers' votes, or '' without votes. */
export function helpfulText(a: Pick<KbArticle, 'helpful_yes' | 'helpful_no'>) {
  const votes = a.helpful_yes + a.helpful_no;
  return votes ? `${Math.round((a.helpful_yes / votes) * 100)}% hữu ích` : '';
}

/** The address without the scheme, for the link chip: "hotro.vn/help/hoc-vien". */
export const shortUrl = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

/** The Markdown hint below the text. */
export const MD_HINT = '## tiêu đề · **đậm** · *nghiêng* · - danh sách · [link](https://…) · ![ảnh](https://…) · > ghi chú · ``` code · link YouTube/Vimeo một dòng riêng thành video';
