/** Pure helpers of Cài đặt → Nhân viên và quyền (shell v2, TeamSettings.tsx) – kept apart so the tests can run them without a browser. */

import { splitVietName } from './customers-model';

/** The areas a member may open (server/core/permissions.ts PERMISSIONS), in Vietnamese. Unknown keys fall back to the server's label. */
export const AREA_VI: Record<string, string> = {
  dashboard: 'Tổng quan',
  conversations: 'Tin nhắn',
  calendars: 'Lịch hẹn',
  contacts: 'Khách hàng',
  tasks: 'Công việc & dự án',
  opportunities: 'Cơ hội bán hàng',
  campaigns: 'Chiến dịch & mẫu',
  workflows: 'Tự động hóa',
  funnels: 'Phễu & website',
  courses: 'Khóa học & hội viên',
  forms: 'Biểu mẫu',
  payments: 'Hóa đơn & sản phẩm',
  reviews: 'Đánh giá',
  social: 'Mạng xã hội',
  helpdesk: 'Phiếu hỗ trợ & trợ giúp',
  canvas: 'Bảng vẽ & thiết kế',
  accounting: 'Kế toán',
  inventory: 'Kho & mua hàng',
  personal: 'Nhân sự',
  wiki: 'Wiki & tài liệu',
  teamchat: 'Chat nội bộ',
  office: 'Văn phòng (tài liệu, bảng tính)',
  settings: 'Cài đặt doanh nghiệp',
};

/** Ready-made roles (server/modules/role-templates.ts ROLE_PRESETS) in Vietnamese. */
export const PRESET_VI: Record<string, { name: string; description: string }> = {
  sales: { name: 'Kinh doanh', description: 'Khách hàng, cơ hội, lịch và tin nhắn – không vào cài đặt.' },
  marketing: { name: 'Marketing', description: 'Chiến dịch, website, biểu mẫu, mạng xã hội, đánh giá.' },
  support: { name: 'Chăm sóc khách hàng', description: 'Tin nhắn, phiếu hỗ trợ và khách hàng.' },
  accounting: { name: 'Kế toán', description: 'Hóa đơn và kế toán, khách hàng chỉ xem.' },
  assistant: { name: 'Trợ lý (chỉ xem)', description: 'Xem khách hàng, lịch và cơ hội, không sửa gì.' },
};

/** Areas a new member gets when the admin narrows "all areas" for the first time (pages/PermissionPicker.tsx DEFAULT_CLIENT_PERMS). */
export const DEFAULT_AREAS = ['dashboard', 'conversations', 'calendars', 'contacts', 'tasks', 'funnels', 'forms'];

export const areaLabel = (key: string, server?: Record<string, string>) => AREA_VI[key] ?? server?.[key] ?? key;

export interface StaffUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  /** OWNER / ADMIN / MEMBER (server/core/permissions.ts tenantRole) */
  tenant_role?: 'OWNER' | 'ADMIN' | 'MEMBER';
  locations: string[];
  permissions: string[] | null;
  created_at: string;
  totp_enabled: boolean;
  last_login?: string | null;
}

/** Users have one "Họ và tên" box, typed family name first; the avatar shows the given name's letter (the last word). */
export function avatarLetter(name: string, email: string): string {
  const given = splitVietName(name || '').first_name || email;
  return (given.charAt(0) || '?').toUpperCase();
}

/** OWNER / ADMIN / MEMBER in Vietnamese (server/core/permissions.ts ROLE_LABELS). */
export const ROLE_VI = { OWNER: 'Chủ sở hữu', ADMIN: 'Quản trị viên', MEMBER: 'Thành viên' } as const;

/** Rights beside the areas: a MEMBER has them only when granted (server/core/permissions.ts CAPABILITIES). */
export const CAPABILITY_VI: Record<string, string> = { export: 'Xuất dữ liệu (CSV, báo cáo)', bulk_send: 'Gửi hàng loạt (email, SMS, chiến dịch)' };

/** The role column: Chủ sở hữu, the role template's name, Quản trị viên or Thành viên. */
export function roleLabel(u: Pick<StaffUser, 'role' | 'id' | 'tenant_role'>, assignments: Record<string, string>, templates: { id: string; name: string }[]): string {
  if (u.role === 'admin') return ROLE_VI.OWNER;
  const t = templates.find((x) => x.id === assignments[u.id]);
  if (t) return t.name;
  return u.tenant_role === 'ADMIN' ? ROLE_VI.ADMIN : ROLE_VI.MEMBER;
}

/** The status column: never signed in yet / signed in with 2FA ("Có 2 lớp") / signed in without 2FA. */
export function staffStatus(u: Pick<StaffUser, 'totp_enabled' | 'last_login'>): readonly [string, 'ok' | 'wait' | 'none'] {
  if (!u.last_login) return ['Chưa đăng nhập', 'none'];
  return u.totp_enabled ? ['Có 2 lớp', 'ok'] : ['Đang dùng', 'wait'];
}

/** Toggle one area in a member's list; "contacts" carries "tasks" as on the server (cleanPermissions). */
export function toggleArea(list: string[], key: string, on: boolean): string[] {
  if (on) return list.includes(key) ? list : [...list, key];
  return list.filter((x) => x !== key);
}
