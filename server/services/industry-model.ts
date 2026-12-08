/**
 * Bạn kinh doanh gì? (shell v2, research/revamp/DE_XUAT_REVAMP_UX.md §5.2, §6): the six industries of the welcome wizard.
 * Pure data shared by the server (validation) and the web app (wizard, menu); what each one sets up is in industry-packs.ts.
 */
export const INDUSTRY_KEYS = ['spa', 'edu', 'realty', 'shop', 'b2b', 'agency'] as const;
export type IndustryKey = (typeof INDUSTRY_KEYS)[number];
export const isIndustry = (v: unknown): v is IndustryKey => INDUSTRY_KEYS.includes(v as IndustryKey);

export interface FirstTask {
  label: string;
  to: string;
}
export interface Industry {
  key: IndustryKey;
  label: string;
  /** The apps the person starts with (apps-model.ts). */
  apps: string[];
  /** What to do first, at most three. */
  tasks: FirstTask[];
}

const IMPORT: FirstTask = { label: 'Nhập danh sách khách (file CSV)', to: 'contacts?view=full&import=1' };
const BOOKING: FirstTask = { label: 'Xem trang đặt lịch và chia sẻ link', to: 'calendars' };
const STAFF: FirstTask = { label: 'Mời nhân viên vào làm cùng', to: 'settings/team' };

export const INDUSTRIES: Industry[] = [
  { key: 'spa', label: 'Spa, thẩm mỹ, phòng khám', apps: ['reviews', 'gift-cards'], tasks: [IMPORT, BOOKING, STAFF] },
  { key: 'edu', label: 'Khóa học & đào tạo', apps: ['courses', 'community', 'reviews'], tasks: [{ label: 'Tạo khóa học đầu tiên', to: 'courses?new=1' }, { label: 'Xem form đăng ký tư vấn', to: 'forms' }, IMPORT] },
  { key: 'realty', label: 'Bất động sản', apps: ['reviews', 'pm'], tasks: [IMPORT, { label: 'Xem form nhận thông tin dự án', to: 'forms' }, STAFF] },
  { key: 'shop', label: 'Bán hàng online', apps: ['shop', 'reviews', 'inventory'], tasks: [{ label: 'Thêm sản phẩm đầu tiên', to: 'products' }, { label: 'Mở cửa hàng online', to: 'shop?view=full' }, IMPORT] },
  { key: 'b2b', label: 'Dịch vụ B2B', apps: ['pm'], tasks: [IMPORT, BOOKING, { label: 'Tạo cơ hội bán hàng đầu tiên', to: 'opportunities' }] },
  { key: 'agency', label: 'Agency marketing', apps: ['pm', 'team-chat'], tasks: [IMPORT, { label: 'Xem form nhận brief', to: 'forms' }, STAFF] },
];
export const industryOf = (key: string | null | undefined): Industry | undefined => INDUSTRIES.find((i) => i.key === key);
