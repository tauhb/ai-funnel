/**
 * Ứng dụng (shell v2, research/revamp/DE_XUAT_REVAMP_UX.md §5.3): the features most businesses do not need every day.
 * Each app is a switch; on, its routes show in the menu, off, they leave it (the data stays, the address still opens).
 * The switches are a view preference of the person (`apps` in appearance-model.ts), locked with the menu by the agency.
 * Shared by the server (validation) and the web app (page, menu).
 *
 * A group with `menu` is one entry of the menu, its apps are the sub-entries (nav2.ts appEntries); the apps of the other groups have
 * their place in an entry of nav2.ts. So the page and the menu show the same groups.
 * German-only features (SEPA, DATEV bookkeeping, Mahnwesen) are not offered on a Vietnamese instance and are not listed.
 */

export interface AppDef {
  key: string;
  label: string;
  /** The name in the menu, when shorter. */
  short?: string;
  text: string;
  /** Menu icon (web/src/icons.tsx). */
  icon: string;
  /** The routes the switch shows or hides; the first is where the app opens. */
  routes: string[];
}

export const APP_GROUPS: { label: string; menu?: { key: string; icon: string }; apps: AppDef[] }[] = [
  {
    label: 'Bán hàng & dịch vụ',
    apps: [
      { key: 'shop', label: 'Cửa hàng online', text: 'Sản phẩm, giỏ hàng, đơn hàng', icon: 'store', routes: ['shop'] },
      { key: 'gift-cards', label: 'Phiếu quà tặng', text: 'Bán và nhận phiếu quà tặng', icon: 'gift', routes: ['gift-cards'] },
      { key: 'reviews', label: 'Đánh giá Google', text: 'Xin và trả lời đánh giá', icon: 'reviews', routes: ['reviews'] },
      { key: 'affiliates', label: 'Cộng tác viên', text: 'Hoa hồng cho người giới thiệu', icon: 'affiliates', routes: ['affiliates'] },
      { key: 'helpdesk', label: 'Chăm sóc sau bán', text: 'Phiếu hỗ trợ, kho kiến thức', icon: 'ticket', routes: ['tickets', 'help-center'] },
    ],
  },
  {
    label: 'Đào tạo',
    menu: { key: 'learn', icon: 'courses' },
    apps: [
      { key: 'courses', label: 'Khóa học online', short: 'Khóa học', text: 'Bài học, tiến độ học viên', icon: 'courses', routes: ['courses'] },
      { key: 'quizzes', label: 'Quiz & chứng chỉ', text: 'Bài kiểm tra, cấp chứng chỉ', icon: 'award', routes: ['quizzes'] },
      { key: 'community', label: 'Cộng đồng', text: 'Nhóm thành viên, bài viết, sự kiện', icon: 'community', routes: ['community'] },
    ],
  },
  {
    label: 'Làm việc nhóm',
    menu: { key: 'team', icon: 'teamchat' },
    apps: [
      { key: 'pm', label: 'Dự án & công việc', text: 'Việc, tiến độ, chấm công', icon: 'gantt', routes: ['pm', 'tasks', 'time'] },
      { key: 'team-chat', label: 'Chat nhóm', text: 'Nhắn tin trong đội ngũ', icon: 'teamchat', routes: ['team-chat'] },
      { key: 'office', label: 'Tài liệu & bảng tính', text: 'Soạn thảo ngay trong app', icon: 'office', routes: ['office'] },
      { key: 'wiki', label: 'Wiki nội bộ', text: 'Quy trình của đội ngũ', icon: 'wiki', routes: ['wiki'] },
      { key: 'canvas', label: 'Bảng ý tưởng', text: 'Vẽ sơ đồ, ghi chú cùng nhau', icon: 'canvas', routes: ['canvas'] },
    ],
  },
  {
    label: 'Vận hành',
    menu: { key: 'ops', icon: 'warehouse' },
    apps: [
      { key: 'inventory', label: 'Kho hàng', text: 'Tồn kho, nhập hàng', icon: 'warehouse', routes: ['inventory'] },
      { key: 'accounting', label: 'Kế toán', text: 'Sổ sách Thông tư 133, thuế GTGT', icon: 'ledger', routes: ['accounting'] },
      { key: 'hr', label: 'Nhân sự', text: 'Hồ sơ, nghỉ phép', icon: 'hr', routes: ['personal'] },
    ],
  },
  {
    label: 'Công cụ',
    apps: [
      { key: 'marktplatz', label: 'Chợ ứng dụng', text: 'Plugin dựng sẵn, cài một chạm', icon: 'puzzle', routes: ['marktplatz'] },
      { key: 'werkstatt', label: 'Xưởng', text: 'Tự tạo plugin cho doanh nghiệp', icon: 'hammer', routes: ['werkstatt', 'plugin'] },
      { key: 'umzug', label: 'Chuyển dữ liệu', text: 'Từ GoHighLevel, HubSpot và hệ thống khác', icon: 'umzug', routes: ['umzug'] },
    ],
  },
];

export const APPS: AppDef[] = APP_GROUPS.flatMap((g) => g.apps);
export const APP_KEYS: string[] = APPS.map((a) => a.key);
/** What a new login starts with (the prototype's choice): a shop, reviews and projects. */
export const DEFAULT_APPS: string[] = ['shop', 'reviews', 'pm'];

/** The app a route belongs to (undefined: a core route, always in the menu). */
export const appOfRoute = (route: string): AppDef | undefined => APPS.find((a) => a.routes.includes(route));

/** May the menu show `route` with these apps on? Core routes always; app routes only while their app is on. */
export const appAllows = (route: string, on: readonly string[]): boolean => {
  const app = appOfRoute(route);
  return !app || on.includes(app.key);
};
