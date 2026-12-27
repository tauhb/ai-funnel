/** The menu of Cài đặt (shell v2): six groups (research/revamp §5.5) – kept apart so the tests can run it without a browser. */

import { SYSTEM_GROUP } from '../single-business';

export interface SetItem {
  key: string;
  label: string;
  /** One line under the page's heading. */
  sub: string;
  /** What people type when they look for it. */
  words?: string;
  /** Another page of the app instead of a section of settings. */
  route?: string;
}
export interface SetGroup {
  key: string;
  label: string;
  items: SetItem[];
}

export const SET_GROUPS: SetGroup[] = [
  {
    key: 'business',
    label: 'Doanh nghiệp',
    items: [
      { key: 'company', label: 'Thông tin doanh nghiệp', sub: 'Hiện trên hóa đơn, trang đặt lịch và tin nhắn gửi khách.', words: 'tên địa chỉ điện thoại logo múi giờ công ty' },
      { key: 'appearance', label: 'Giao diện', sub: 'Màu sắc và cách hiển thị, chỉ riêng tài khoản của bạn.', words: 'màu sáng tối chủ đề theme' },
      { key: 'subscription', label: 'Gói đang dùng', sub: 'Gói dịch vụ và các khoản đã thanh toán.', words: 'gia hạn nâng cấp hóa đơn phần mềm' },
    ],
  },
  {
    key: 'channels',
    label: 'Kênh liên lạc',
    items: [
      { key: 'channels', label: 'Facebook, Instagram, WhatsApp', sub: 'Tin nhắn từ các trang này về chung một hộp thư.', words: 'meta messenger fanpage' },
      { key: 'more-channels', label: 'Kênh khác', sub: 'Zalo cá nhân, Zalo OA, Telegram và các kênh còn lại.', words: 'telegram discord slack linkedin tiktok zalo' },
      { key: 'messaging', label: 'Email và SMS gửi đi', sub: 'Tên và địa chỉ khách thấy khi nhận tin của bạn.', words: 'smtp gmail outlook brandname hộp thư' },
      { key: 'deliverability', label: 'Để email không vào spam', sub: 'Xác thực tên miền gửi thư.', words: 'spf dkim dmarc tên miền dns' },
      { key: 'telephony', label: 'Tổng đài', sub: 'Số điện thoại, gọi trên trình duyệt và cuộc gọi do AI trả lời.', words: 'gọi điện thoại hộp thư thoại' },
      { key: 'chat', label: 'Chat trên website', sub: 'Ô chat để khách hỏi ngay trên trang của bạn.', words: 'live chat nhúng widget' },
    ],
  },
  {
    key: 'sales',
    label: 'Bán hàng',
    items: [
      { key: 'stripe', label: 'Nhận tiền', sub: 'Khách quét VietQR, tiền về thẳng tài khoản của bạn.', words: 'vietqr sepay ngân hàng thẻ paypal stripe thanh toán chuyển khoản' },
      { key: 'billing', label: 'Hóa đơn và thuế', sub: 'Thông tin người bán, thuế suất và hạn thanh toán.', words: 'mst mã số thuế vat gtgt số hóa đơn' },
      { key: 'reviews', label: 'Đánh giá', sub: 'Xin đánh giá sau khi phục vụ và trả lời trên Google.', words: 'google sao review' },
      { key: 'video-store', label: 'Kho video', sub: 'Nơi chứa video khóa học, trong tài khoản của chính bạn.', words: 'cloudflare r2 bucket lưu trữ khóa học bài giảng tải lên' },
    ],
  },
  {
    key: 'team',
    label: 'Đội ngũ',
    items: [
      { key: 'team', label: 'Nhân viên và quyền', sub: 'Ai vào được phần nào.', words: 'người dùng vai trò phân quyền' },
      { key: 'locations', label: 'Các doanh nghiệp con', sub: 'Thêm, sửa và sắp xếp các doanh nghiệp bạn quản lý.', words: 'sub account chi nhánh tài khoản con' },
      { key: 'inbox', label: 'Chia tin nhắn', sub: 'Tin mới về tay ai và phải trả lời trong bao lâu.', words: 'giờ làm việc sla hộp thư chung phân công' },
      { key: 'helpdesk', label: 'Phiếu hỗ trợ', sub: 'Hạn xử lý và cổng hỗ trợ khách.', words: 'ticket sla' },
      { key: 'account', label: 'Tài khoản của tôi', sub: 'Mật khẩu, bảo mật hai lớp, lịch và thiết bị của bạn.', words: 'mật khẩu 2fa google calendar ngôn ngữ thông báo' },
    ],
  },
  {
    key: 'ai',
    label: 'AI',
    items: [
      { key: 'ai', label: 'Trợ lý AI', sub: 'AI trả lời khách thế nào và khi nào.', words: 'bot trả lời giọng văn' },
      { key: 'memory', label: 'Kho ghi nhớ', sub: 'Điều AI biết về doanh nghiệp và khách.', words: 'kiến thức' },
      { key: 'voice', label: 'Giọng nói', sub: 'Giọng đọc và nhận dạng tiếng nói.', words: 'tts' },
      { key: 'ai-providers', label: 'Nhà cung cấp AI', sub: 'Nối tài khoản AI của bạn.', words: 'openai claude gemini khóa key' },
      { key: 'ai-consent', label: 'Gửi dữ liệu cho AI nước ngoài', sub: 'Đồng ý hoặc rút lại việc gửi dữ liệu ra nước ngoài.', words: 'đồng ý quyền riêng tư dữ liệu cá nhân nước ngoài ghi chú tin nhắn' },
      { key: 'ai-tools', label: 'Công cụ AI', sub: 'Ứng dụng AI được phép dùng dữ liệu của bạn.', words: 'mcp' },
    ],
  },
  {
    key: 'advanced',
    label: 'Nâng cao',
    items: [
      { key: 'fields', label: 'Trường dữ liệu và thẻ', sub: 'Thông tin riêng bạn muốn lưu cho mỗi khách.', words: 'tag nhãn tùy chỉnh' },
      { key: 'custom-values', label: 'Giá trị dùng chung', sub: 'Ghi một lần, dùng trong mọi tin nhắn và trang.', words: 'biến' },
      { key: 'import', label: 'Nhập dữ liệu', sub: 'Đưa khách từ hệ thống khác vào đây.', words: 'hubspot csv excel nhập' },
      { key: 'umzug', label: 'Chuyển từ phần mềm cũ', sub: 'Từng bước chuyển sang AI Funnel.', words: 'gohighlevel chuyển đổi' },
      { key: 'consent', label: 'Đồng ý và pháp lý', sub: 'Khách đồng ý nhận tin và quyền riêng tư.', words: 'bảo mật dữ liệu cá nhân' },
      { key: 'api', label: 'API và webhook', sub: 'Nối với phần mềm khác.', words: 'zapier make n8n khóa tích hợp' },
      { key: 'license', label: 'Mã nguồn mở / Giấy phép', sub: 'Giấy phép AGPL-3.0 và mã nguồn của phần mềm.', words: 'agpl license mã nguồn bản quyền' },
      { key: 'trash', label: 'Thùng rác', sub: '', words: 'khôi phục xóa', route: 'trash' },
    ],
  },
];

/** AI Funnel: the menu of an instance for one business (web/src/single-business.ts). */
export const systemMenu = (): SetGroup[] => SET_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.key !== 'locations') })).concat(SYSTEM_GROUP);

/** The menu for the sections this login has (`keys`); `extra` = routes of the app it may open. */
export function settingsMenu(keys: string[], extra: string[] = [], groups: SetGroup[] = SET_GROUPS): SetGroup[] {
  return groups.map((g) => ({ ...g, items: g.items.filter((i) => (i.route ? extra.includes(i.route) : keys.includes(i.key))) })).filter((g) => g.items.length);
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/** Every typed word (with or without accents) must appear in the label, the line below it, the group or the search words. */
export function searchSettings2(menu: SetGroup[], q: string): SetItem[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return menu.flatMap((g) => g.items.filter((i) => words.every((w) => fold(`${i.label} ${i.sub} ${i.words ?? ''} ${g.label}`).includes(w))));
}

export function findSetting(menu: SetGroup[], key: string): { group: SetGroup; item: SetItem } | null {
  for (const group of menu) for (const item of group.items) if (item.key === key) return { group, item };
  return null;
}

/** The sections of Cài đặt a login sees (as pages/Settings.tsx lists them), for pages outside it shown in its frame (Thùng rác). */
export function settingsKeysFor(admin: boolean, plan: boolean): string[] {
  return SET_GROUPS.flatMap((g) => g.items.filter((i) => !i.route).map((i) => i.key)).filter((k) => (k === 'team' || k === 'locations' ? admin : k === 'subscription' ? plan : true));
}
