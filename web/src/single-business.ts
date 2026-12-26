/**
 * AI Funnel: one business per instance (PGHL_SINGLE_BUSINESS=1, `user.single_business` in /api/me – server/core/single-business.ts).
 * The agency disappears: no overview, no list of businesses, plans, partner links or templates. What the owner of a server still
 * needs from it (backups, look, domains, keys, log) sits in Cài đặt → Hệ thống, on the same pages.
 */
import type { SetGroup } from './shell2/settings-model';

let on = false;
export const setSingleBusiness = (v: boolean) => void (on = v);
export const singleBusiness = () => on;

/**
 * Cài đặt → Hệ thống: what the owner needs of the agency pages, for admins only.
 * `locations` is the section that holds the backups; with one business there is nothing else on it.
 */
export const SYSTEM_GROUP: SetGroup = {
  key: 'system',
  label: 'Hệ thống',
  items: [
    { key: 'locations', label: 'Sao lưu', sub: 'Bản sao dữ liệu mỗi ngày, tải về để cất ở nơi khác.', words: 'backup khôi phục dữ liệu tải về' },
    { key: 'sys-brand', label: 'Thương hiệu và tên miền', sub: 'Tên, logo, màu, tên miền và trang đăng nhập.', words: 'domain logo login đăng nhập sso', route: 'agency/branding' },
    { key: 'sys-services', label: 'Dịch vụ và khóa kết nối', sub: 'Nối một lần, mọi nhân viên cùng dùng.', words: 'google microsoft tích hợp ai api mcp postiz composio key', route: 'agency/integrations' },
    { key: 'sys-server', label: 'Máy chủ và nhật ký', sub: 'Máy chủ chạy ra sao, ai đã làm gì, mọi người góp ý gì.', words: 'tình trạng log audit feedback', route: 'agency/system' },
  ],
};

/** The agency tabs that stay, with the entry of Cài đặt → Hệ thống they belong to. */
const TABS: Record<string, string> = {
  branding: 'sys-brand',
  domains: 'sys-brand',
  login: 'sys-brand',
  integrations: 'sys-services',
  'ai-providers': 'sys-services',
  'ai-tools': 'sys-services',
  api: 'sys-services',
  'mcp-servers': 'sys-services',
  system: 'sys-server',
  audit: 'sys-server',
  feedback: 'sys-server',
};
export const systemEntry = (tab?: string): string | undefined => (tab && Object.hasOwn(TABS, tab) ? TABS[tab] : undefined);

/** A route of the agency that is gone with one business (`agency`, `agency/saas`, …; never one of the tabs above). */
export function agencyGone(route?: string): boolean {
  if (!on || !route) return false;
  const [page, tab] = route.split(/[/?]/);
  return page === 'agency' && !systemEntry(tab);
}

/** Names of plans, trades and the like: here "agency" is not this instance's agency. */
const NAMES = /Cloud Agency|Agency retainer|Retainer Agency|đối tác Agency|agency nhỏ|coach/i;
/** The app's own Vietnamese texts without the agency: where it is a place or an owner "hệ thống", where it acts "quản trị viên". */
export function ownWords(text: string): string {
  if (!on || !/agency|(mọi|từng) doanh nghiệp/i.test(text) || NAMES.test(text)) return text;
  return text
    .replace(/Agency(\*{0,2}) → /g, 'Cài đặt$1 → Hệ thống → ')
    .replace(/(quản trị viên|admin) agency/gi, '$1')
    .replace(/((?:khóa|khoá|màu|giao diện|máy chủ|danh mục|mặc định|quyền truy cập|ứng dụng|stripe|thương hiệu|ảnh|bộ|toàn|cả|như|nhóm|cấp)(?: API)?(?: của)?) agency/gi, '$1 hệ thống')
    .replace(/(^|[.:!?–(] ?)Agency/g, '$1Quản trị viên')
    .replace(/agency/gi, 'quản trị viên')
    .replace(/mọi doanh nghiệp/gi, 'cả doanh nghiệp')
    .replace(/từng doanh nghiệp/gi, 'doanh nghiệp');
}
