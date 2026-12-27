import type { IconName } from '../icons';
import { APP_GROUPS } from '../../../server/services/apps-model';

/**
 * The business menu of shell v2: nine entries plus Ứng dụng and Cài đặt at the foot (research/revamp/aifunnel-prototype.html).
 * Every entry and sub-entry is a route of the app; a sub-entry may be a page below one (`sales/quotes`). Routes that are in no entry
 * (tasks, wiki, office …) stay reachable through Ctrl+K and their address.
 */
export interface Nav2Sub {
  route: string;
  label: string;
  /** More routes that light the sub-entry up. */
  also?: string[];
}
export interface Nav2Item {
  key: string;
  icon: IconName;
  label: string;
  /** Where a click on the entry goes: its first visible sub-entry, else this route. */
  route: string;
  subs?: Nav2Sub[];
  /** More routes that light the entry up (detail pages that are not a sub-entry). */
  also?: string[];
}

export const NAV2: Nav2Item[] = [
  { key: 'home', icon: 'dashboard', label: 'Hôm nay', route: 'dashboard' },
  { key: 'inbox', icon: 'conversations', label: 'Tin nhắn', route: 'conversations', subs: [{ route: 'conversations', label: 'Hộp thư' }, { route: 'tickets', label: 'Hỗ trợ khách' }], also: ['calls', 'help-center'] },
  { key: 'contacts', icon: 'contacts', label: 'Khách hàng', route: 'contacts', also: ['companies', 'objects', 'properties', 'lead-scoring'] },
  { key: 'calendar', icon: 'calendars', label: 'Lịch hẹn', route: 'calendars' },
  {
    key: 'sales',
    icon: 'invoices',
    label: 'Bán hàng',
    route: 'opportunities',
    subs: [
      { route: 'opportunities', label: 'Cơ hội' },
      { route: 'sales/quotes', label: 'Báo giá' },
      { route: 'shop', label: 'Đơn hàng' },
      { route: 'invoices', label: 'Hóa đơn' },
      { route: 'products', label: 'Sản phẩm & dịch vụ' },
      { route: 'gift-cards', label: 'Phiếu quà tặng' },
      { route: 'invoices/payments', label: 'Thanh toán' },
      { route: 'contracts', label: 'Hợp đồng' },
    ],
    also: ['sales', 'payment-plans', 'dunning', 'sepa', 'calc', 'profit'],
  },
  {
    key: 'funnels',
    icon: 'funnels',
    label: 'Phễu & Website',
    route: 'funnels',
    subs: [
      { route: 'funnels', label: 'Phễu & website' },
      { route: 'forms', label: 'Form & khảo sát' },
      { route: 'webinars', label: 'Webinar' },
      { route: 'ai-studio', label: 'AI Studio' },
    ],
    also: ['surveys'],
  },
  {
    key: 'marketing',
    icon: 'campaigns',
    label: 'Marketing',
    route: 'attribution',
    subs: [
      { route: 'attribution', label: 'Tổng quan' },
      { route: 'campaigns', label: 'Chiến dịch' },
      { route: 'social', label: 'Mạng xã hội' },
      { route: 'ads', label: 'Quảng cáo' },
      { route: 'reviews', label: 'Đánh giá' },
      { route: 'affiliates', label: 'Cộng tác viên' },
      { route: 'ki-studio', label: 'Nội dung AI' },
    ],
    also: ['video-studio', 'comment-dm'],
  },
  {
    key: 'auto',
    icon: 'workflows',
    label: 'Tự động & AI',
    route: 'workflows',
    subs: [
      { route: 'workflows', label: 'Quy trình tự động' },
      { route: 'agents', label: 'Nhân viên AI' },
    ],
  },
  { key: 'reports', icon: 'reports', label: 'Báo cáo', route: 'reports', also: ['boards'] },
];

export const NAV2_FOOT: Nav2Item[] = [
  {
    key: 'apps',
    icon: 'apps',
    label: 'Ứng dụng',
    route: 'apps',
    subs: [
      { route: 'apps', label: 'Tất cả ứng dụng' },
      { route: 'marktplatz', label: 'Chợ ứng dụng' },
      { route: 'werkstatt', label: 'Xưởng', also: ['plugin'] },
      { route: 'umzug', label: 'Chuyển dữ liệu' },
    ],
  },
  { key: 'settings', icon: 'settings', label: 'Cài đặt', route: 'settings', also: ['trash'] },
];

/**
 * The menu of an industry (industry-model.ts; DE_XUAT_REVAMP_UX.md §5.2): still nine entries – training and online shops have their own
 * main entry where the others have Lịch hẹn, which then stands under the line.
 */
export function navOf(industry: string | null | undefined): { nav: Nav2Item[]; below: Nav2Item[]; own: string[] } {
  const own: Nav2Item | undefined =
    industry === 'edu'
      ? { key: 'learn', icon: 'courses', label: 'Khóa học', route: 'courses', subs: [{ route: 'courses', label: 'Khóa học' }, { route: 'webinars', label: 'Webinar' }, { route: 'quizzes', label: 'Quiz & chứng chỉ' }, { route: 'community', label: 'Cộng đồng' }] }
      : industry === 'shop'
        ? { key: 'orders', icon: 'cart', label: 'Đơn hàng', route: 'shop', subs: [{ route: 'shop', label: 'Đơn hàng' }, { route: 'products', label: 'Sản phẩm' }, { route: 'gift-cards', label: 'Phiếu quà tặng' }] }
        : undefined;
  if (!own) return { nav: NAV2, below: [], own: [] };
  const taken = new Set([own.route, ...own.subs!.map((s) => s.route)]);
  const nav = NAV2.map((it) => (it.key === 'calendar' ? own : { ...it, subs: it.subs?.filter((s) => !taken.has(s.route)), also: it.also?.filter((r) => !taken.has(r)) }));
  return { nav, below: NAV2.filter((it) => it.key === 'calendar'), own: [own.route] };
}

/** The area of a route: `sales/quotes` is open to whoever may open `sales`. */
export const baseRoute = (route: string) => route.split('/')[0];

/** The sub-entry the current path belongs to: the longest one it equals or lies under. */
export function currentSub(subs: readonly Nav2Sub[], path: string): string | undefined {
  return subs.filter((s) => path === s.route || path.startsWith(`${s.route}/`) || s.also?.includes(baseRoute(path))).sort((a, b) => b.route.length - a.route.length)[0]?.route;
}

/** The entries this person sees: sub-entries they may open, entries with at least one route they may open. */
export function visibleNav(items: Nav2Item[], may: (route: string) => boolean): Nav2Item[] {
  return items.flatMap((it) => {
    if (!it.subs) return may(it.route) ? [it] : [];
    const subs = it.subs.filter((s) => may(baseRoute(s.route)));
    return subs.length ? [{ ...it, subs, route: subs[0].route }] : [];
  });
}

/** The entry the current route belongs to (its route, a sub-entry or one of `also`). */
export function activeKey(items: Nav2Item[], cur: string): string | undefined {
  return items.find((it) => it.route === cur || it.subs?.some((s) => baseRoute(s.route) === cur || s.also?.includes(cur)) || it.also?.includes(cur))?.key;
}

/** The agency frame's own menu: the tabs of the agency page, each under the entry it belongs to (the first sub is the entry itself). */
export interface AgencyNav2 {
  route: string;
  label: string;
  icon: IconName;
  subs?: Nav2Sub[];
}
export const AGENCY_NAV2: AgencyNav2[] = [
  {
    route: 'agency/projects',
    label: 'Tổng quan',
    icon: 'dashboard',
  },
  {
    route: 'agency/clients',
    label: 'Doanh nghiệp',
    icon: 'company',
    subs: [
      { route: 'agency/clients', label: 'Danh sách' },
      { route: 'agency/contacts', label: 'Mọi khách hàng' },
      { route: 'agency/deals', label: 'Mọi cơ hội' },
      { route: 'agency/tasks', label: 'Mọi công việc' },
      { route: 'agency/docs', label: 'Tài liệu' },
      { route: 'agency/umzug', label: 'Chuyển hệ thống' },
    ],
  },
  {
    route: 'agency/saas',
    label: 'Gói & doanh thu',
    icon: 'card',
    subs: [
      { route: 'agency/saas', label: 'Gói & thuê bao' },
      { route: 'agency/partner-links', label: 'Link đối tác' },
    ],
  },
  { route: 'agency/snapshots', label: 'Mẫu dựng sẵn', icon: 'copy' },
  {
    route: 'agency/branding',
    label: 'Thương hiệu riêng',
    icon: 'palette',
    subs: [
      { route: 'agency/branding', label: 'Logo & màu' },
      { route: 'agency/domains', label: 'Tên miền' },
      { route: 'agency/login', label: 'Trang đăng nhập' },
    ],
  },
  { route: 'agency/team', label: 'Đội ngũ', icon: 'contacts' },
  {
    route: 'agency/system',
    label: 'Cài đặt',
    icon: 'settings',
    subs: [
      { route: 'agency/system', label: 'Hệ thống' },
      { route: 'agency/integrations', label: 'Tích hợp' },
      { route: 'agency/ai-providers', label: 'Nhà cung cấp AI' },
      { route: 'agency/ai-tools', label: 'Công cụ AI' },
      { route: 'agency/api', label: 'API & MCP' },
      { route: 'agency/mcp-servers', label: 'Máy chủ MCP' },
      { route: 'agency/audit', label: 'Nhật ký' },
      { route: 'agency/feedback', label: 'Góp ý' },
    ],
  },
];

/** Which agency entry is current: `agency` alone is the overview; tabs outside the menu light nothing. */
export function agencyCurrent(route: string[]): string | undefined {
  const path = `agency/${route[1] ?? 'projects'}`;
  return AGENCY_NAV2.find((n) => n.route === path || n.subs?.some((s) => s.route === path))?.route;
}

/** The title of an agency page: the sub-entry's name (the entry's for its first one). */
export function agencyTitle(tab: string): string {
  const path = `agency/${tab}`;
  const entry = AGENCY_NAV2.find((n) => n.route === path);
  if (tab === 'system') return 'Hệ thống';
  if (tab === 'branding') return 'Logo & màu';
  return entry?.label ?? AGENCY_NAV2.flatMap((n) => n.subs ?? []).find((s) => s.route === path)?.label ?? 'Agency';
}

/** One sentence under the title of an agency page. */
const AGENCY_SUB: Record<string, string> = {
  projects: 'Mọi doanh nghiệp ở dạng thẻ.',
  clients: 'Bảng đầy đủ của mọi doanh nghiệp.',
  contacts: 'Khách của tất cả doanh nghiệp trong một danh sách.',
  deals: 'Cơ hội bán hàng của tất cả doanh nghiệp.',
  tasks: 'Việc cần làm ở tất cả doanh nghiệp.',
  docs: 'Tài liệu dùng chung của agency.',
  umzug: 'Đưa dữ liệu từ hệ thống khác sang đây.',
  saas: 'Gói bán cho khách và tiền thu hằng tháng.',
  'partner-links': 'Link giới thiệu của các dịch vụ bạn dùng.',
  snapshots: 'Đóng gói một doanh nghiệp mẫu để nhân bản cho khách mới.',
  branding: 'Khách đăng nhập thấy tên, logo và màu của bạn.',
  domains: 'Tên miền của bạn và của từng doanh nghiệp.',
  login: 'Cách mọi người đăng nhập.',
  system: 'Máy chủ và các dịch vụ chạy nền có ổn không.',
  integrations: 'Dịch vụ nối một lần, mọi doanh nghiệp cùng dùng.',
  'ai-providers': 'Khóa AI dùng cho mọi doanh nghiệp.',
  'ai-tools': 'Công cụ mà nhân viên AI được phép gọi.',
  api: 'Để phần mềm khác đọc và ghi dữ liệu.',
  'mcp-servers': 'Máy chủ MCP mà AI kết nối tới.',
  audit: 'Ai đã làm gì, lúc nào.',
  feedback: 'Lỗi và mong muốn mọi người gửi về.',
  cloud: 'Khách thuê và máy chủ của bản cloud.',
};
export const agencySub = (tab: string): string => AGENCY_SUB[tab] ?? '';

/** Every route the nine entries show (their own route and sub-entries). */
const routesOf = (nav: Nav2Item[]) => new Set(nav.flatMap((it) => [it.route, ...(it.subs ?? []).map((s) => s.route)]));

/**
 * The menu groups of apps (Đào tạo, Làm việc nhóm, Vận hành), under the nine: one entry per group with the apps switched on as
 * sub-entries; an app alone in its group stands under its own name. Apps that `nav` already lists (training businesses) are left out.
 */
export function appEntries(on: readonly string[], may: (route: string) => boolean, nav: Nav2Item[] = NAV2): Nav2Item[] {
  const routes = routesOf(nav);
  return APP_GROUPS.flatMap((g): Nav2Item[] => {
    if (!g.menu) return [];
    const apps = g.apps.flatMap((a) => {
      const route = on.includes(a.key) && !a.routes.some((r) => routes.has(r)) ? a.routes.find(may) : undefined;
      return route ? [{ key: `app:${a.key}`, icon: a.icon as IconName, label: a.short ?? a.label, route, also: a.routes.filter((r) => r !== route) }] : [];
    });
    if (apps.length < 2) return apps;
    return [{ key: g.menu.key, icon: g.menu.icon as IconName, label: g.label, route: apps[0].route, subs: apps.map((a) => ({ route: a.route, label: a.label, also: a.also })) }];
  });
}
