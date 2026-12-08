/**
 * The menu of shell v3: what a business of this industry opens every day, in this order. Everything else sits under "Thêm"
 * (areas-model.ts: pin and unpin work as in the Einfach-Modus), and goals other than the default add their areas.
 */
const DAILY = ['dashboard', 'conversations', 'contacts', 'calendars', 'opportunities', 'invoices', 'funnels', 'campaigns', 'workflows', 'reports'];
const BY_INDUSTRY: Record<string, string[]> = {
  spa: ['dashboard', 'conversations', 'calendars', 'contacts', 'invoices', 'reviews', 'campaigns', 'workflows', 'reports'],
  edu: ['dashboard', 'conversations', 'contacts', 'courses', 'webinars', 'opportunities', 'invoices', 'funnels', 'campaigns', 'reports'],
  realty: ['dashboard', 'conversations', 'contacts', 'opportunities', 'calendars', 'funnels', 'ads', 'campaigns', 'workflows', 'reports'],
  shop: ['dashboard', 'conversations', 'contacts', 'shop', 'products', 'invoices', 'campaigns', 'social', 'workflows', 'reports'],
  b2b: ['dashboard', 'conversations', 'contacts', 'opportunities', 'calendars', 'invoices', 'tasks', 'pm', 'campaigns', 'reports'],
  agency: ['dashboard', 'conversations', 'contacts', 'opportunities', 'tasks', 'funnels', 'social', 'ads', 'campaigns', 'reports'],
};
export const dailyOf = (industry: string | null | undefined): string[] => BY_INDUSTRY[industry ?? ''] ?? DAILY;

/** Short everyday words for the menu (the pages keep their own titles unless they know this shell). */
export const NAME: Record<string, string> = {
  conversations: 'Tin nhắn',
  contacts: 'Khách hàng',
  calendars: 'Lịch hẹn',
  invoices: 'Hóa đơn',
  shop: 'Đơn hàng',
  funnels: 'Phễu & website',
  workflows: 'Tự động',
  agents: 'Nhân viên AI',
  social: 'Mạng xã hội',
};
/** Page titles that say the menu's word (shell v3). */
const TITLE: Record<string, string> = { 'Liên hệ': 'Khách hàng', 'Tự động hóa': 'Tự động', 'Cửa hàng trực tuyến': 'Đơn hàng', 'Hội thoại': 'Tin nhắn', 'Lập lịch mạng xã hội': 'Mạng xã hội' };
export const calmTitle = <T,>(title: T): T | string => (typeof title === 'string' && TITLE[title]) || title;

/** Menu entries with the words above; group headings stay. */
export const rename = <T extends readonly unknown[]>(entries: T[]): T[] => entries.map((n) => (n[0] !== 'group' && NAME[n[0] as string] ? ([n[0], n[1], NAME[n[0] as string], ...n.slice(3)] as unknown as T) : n));
