/** Chợ ứng dụng (shell v2): the API's shapes and the plain-Vietnamese words for categories, permissions and risk. */

export interface ScopeInfo {
  key: string;
  label: string;
  hint: string;
  risk: 'low' | 'medium' | 'high';
  write: boolean;
}

export interface Card {
  id: string;
  name: string;
  icon: string;
  description: string;
  category: string;
  category_label: string;
  version: string;
  scopes: ScopeInfo[];
  risk: 'low' | 'medium' | 'high';
  installs: number;
  rating: number | null;
  reviews: number;
  votes: number;
  screenshots: string[];
  installed: boolean;
  installed_scope: 'private' | 'location' | null;
  enabled: boolean;
  update_available: boolean;
  killed: boolean;
  in_core: boolean;
  core_version: string;
  published_at: string | null;
  owner?: { user: string; location: string };
}
export interface Entries {
  page: { title: string } | null;
  panels: { id: string; on: string; title: string }[];
  widgets: { id: string; title: string }[];
  actions: { id: string; label: string }[];
  jobs: { id: string; label: string }[];
}
export interface ChangeRow {
  version: string;
  changelog: string;
  at: string;
}
export interface Detail extends Card {
  entries: Entries;
  changelog: ChangeRow[];
  update: { from: string; to: string; changelog: ChangeRow[]; new_scopes: { key: string; label: string; risk: string }[] } | null;
  my_review: { rating: number; body: string } | null;
  can_review: boolean;
}
export interface Catalogue {
  plugins: Card[];
  categories: { key: string; label: string; count: number }[];
  can_install: boolean;
}
export interface Review {
  id: string;
  rating: number;
  body: string;
  mine: boolean;
  author: string;
  updated_at: string;
}

export const CATEGORY_VI: Record<string, string> = {
  vertrieb: 'Bán hàng & cơ hội',
  kontakte: 'Khách hàng & việc',
  kommunikation: 'Tin nhắn',
  berichte: 'Báo cáo & số liệu',
  ki: 'AI & tóm tắt',
  service: 'Chăm sóc khách',
  marketing: 'Marketing',
  sonstiges: 'Khác',
};
export const categoryText = (key: string, fallback = '') => CATEGORY_VI[key] ?? (fallback || key);

/** What a permission lets the plugin do, said plainly (the server's table stays the source of truth for keys and risk). */
export const SCOPE_VI: Record<string, [label: string, hint: string]> = {
  'contacts:read': ['Đọc danh sách khách hàng', 'Tên, email, số điện thoại, thẻ, ghi chú và việc cần làm của khách'],
  'contacts:write': ['Thêm và sửa khách hàng', 'Tạo khách mới, sửa thông tin, gắn thẻ'],
  'notes:write': ['Viết ghi chú cho khách', 'Thêm ghi chú vào hồ sơ khách'],
  'tasks:read': ['Xem việc cần làm', 'Việc của bạn, hạn chót và khách liên quan'],
  'tasks:write': ['Tạo và sửa việc cần làm', 'Tạo việc mới, sửa và đánh dấu xong'],
  'conversations:read': ['Đọc tin nhắn với khách', 'Email, SMS, chat … giữa bạn và khách'],
  'opportunities:read': ['Xem cơ hội bán hàng', 'Cơ hội và quy trình bán hàng, giá trị, giai đoạn'],
  'opportunities:write': ['Sửa cơ hội bán hàng', 'Chuyển giai đoạn, đổi trạng thái và giá trị'],
  'calendars:read': ['Xem lịch hẹn', 'Các lịch và cuộc hẹn đã đặt'],
  'companies:read': ['Xem danh sách công ty', 'Công ty và thông tin của họ'],
  'companies:write': ['Thêm và sửa công ty', 'Tạo và sửa công ty'],
  'tickets:read': ['Đọc phiếu hỗ trợ', 'Phiếu hỗ trợ của bộ phận chăm sóc khách'],
  'invoices:read': ['Xem hoá đơn và báo giá', 'Hoá đơn, báo giá và số tiền'],
  'objects:read': ['Xem dữ liệu riêng', 'Bản ghi trong các đối tượng bạn tự tạo'],
  'objects:write': ['Thêm dữ liệu riêng', 'Tạo bản ghi trong các đối tượng bạn tự tạo'],
  'reports:read': ['Xem số liệu báo cáo', 'Tổng hợp từ mọi nguồn dữ liệu báo cáo'],
  'ai:run': ['Dùng AI', 'Viết nội dung bằng AI của tài khoản (tốn token)'],
};
export const scopeText = (s: ScopeInfo): [string, string] => SCOPE_VI[s.key] ?? [s.label, s.hint];

export const RISK_VI: Record<string, [label: string, tone: 'ok' | 'wait' | 'bad']> = { low: ['Rủi ro thấp', 'ok'], medium: ['Rủi ro vừa', 'wait'], high: ['Rủi ro cao', 'bad'] };
export const riskOf = (r: string) => RISK_VI[r] ?? RISK_VI.medium;

export const SORTS: [string, string][] = [
  ['popular', 'Phổ biến nhất'],
  ['rating', 'Đánh giá cao nhất'],
  ['new', 'Mới nhất'],
];

export const installsText = (n: number) => `${n.toLocaleString('vi-VN')} lượt cài`;
export const ratingText = (v: number | null) => (v === null ? '' : v.toLocaleString('vi-VN', { maximumFractionDigits: 1 }));

/** "Có gì bên trong": what the plugin adds to the app, one short line each. */
export function insideLines(e: Entries): string[] {
  return [
    ...(e.page ? [`Trang trong menu: ${e.page.title}`] : []),
    ...e.panels.map((x) => `Khung trên trang ${x.on === 'contact' ? 'khách hàng' : 'cơ hội'}: ${x.title}`),
    ...e.widgets.map((x) => `Widget bảng điều khiển: ${x.title}`),
    ...e.actions.map((x) => `Bước tự động hoá: ${x.label}`),
    ...e.jobs.map((x) => `Việc chạy định kỳ: ${x.label}`),
  ];
}

/** The live preview's entry points (page, widgets, panels). */
export function previewEntries(e: Entries): { key: string; label: string }[] {
  return [
    ...(e.page ? [{ key: 'page', label: `Trang: ${e.page.title}` }] : []),
    ...e.widgets.map((w) => ({ key: `widget:${w.id}`, label: `Widget: ${w.title}` })),
    ...e.panels.map((x) => ({ key: `panel:${x.id}`, label: `Khung: ${x.title}` })),
  ];
}
