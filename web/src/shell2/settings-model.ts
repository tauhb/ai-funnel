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
  /** Sections on one page as tabs; the first has the item's own key. Every tab keeps its own address (settings/<key>). */
  tabs?: SetItem[];
  /** Older addresses of the same page (settings/<key>), so links and tours to them still open it. */
  also?: string[];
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
      { key: 'appearance', label: 'Giao diện', sub: 'Màu sắc và cách hiển thị, chỉ riêng tài khoản của bạn. Đổi là thấy ngay.', words: 'cỡ chữ font icon thanh bên menu mật độ màu sáng tối chủ đề theme' },
      { key: 'subscription', label: 'Gói đang dùng', sub: 'Gói dịch vụ và các khoản đã thanh toán.', words: 'gia hạn nâng cấp hóa đơn phần mềm' },
    ],
  },
  {
    key: 'channels',
    label: 'Kênh liên lạc',
    items: [
      { key: 'channels', label: 'Các kênh nhắn tin', sub: 'Tin nhắn từ mọi kênh về chung một hộp thư. Bấm một kênh để nối hoặc sửa.', words: 'facebook instagram whatsapp meta messenger fanpage zalo oa telegram discord slack linkedin tiktok kênh khác', also: ['more-channels'] },
      {
        key: 'messaging',
        label: 'Email và SMS',
        sub: 'Tên và địa chỉ khách thấy khi nhận tin của bạn.',
        words: 'smtp gmail outlook brandname hộp thư gửi đi',
        tabs: [
          { key: 'messaging', label: 'Gửi và nhận', sub: '' },
          { key: 'deliverability', label: 'Để email không vào spam', sub: 'Xác thực tên miền gửi thư.', words: 'spf dkim dmarc tên miền dns' },
        ],
      },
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
      {
        key: 'ai',
        label: 'Trợ lý AI',
        sub: 'AI trả lời khách thế nào và biết những gì.',
        words: 'bot trả lời giọng văn',
        tabs: [
          { key: 'ai', label: 'Cách trả lời', sub: '' },
          { key: 'ai-knowledge', label: 'Kiến thức', sub: 'Câu hỏi thường gặp và điều AI được nói.', words: 'hỏi đáp faq' },
          { key: 'ai-bot', label: 'Chat trên website', sub: 'AI tự trả lời ô chat và khi nào chuyển cho người.', words: 'bot giờ làm việc đặt lịch' },
          { key: 'ai-intro', label: 'Câu giới thiệu', sub: 'Lời AI tự giới thiệu với khách.', words: 'chào' },
          { key: 'memory', label: 'Kho ghi nhớ', sub: 'Điều AI nhớ về doanh nghiệp và khách.', words: 'cognee' },
          { key: 'ai-consent', label: 'Dữ liệu gửi đi', sub: 'Đồng ý hoặc rút lại việc gửi dữ liệu cho AI nước ngoài.', words: 'đồng ý quyền riêng tư dữ liệu cá nhân nước ngoài ghi chú tin nhắn' },
          { key: 'ai-usage', label: 'Chi phí', sub: 'Đã dùng bao nhiêu và mức trần mỗi tháng.', words: 'giới hạn token tiền' },
        ],
      },
      {
        key: 'ai-providers',
        label: 'Kết nối AI',
        sub: 'Nối tài khoản AI của bạn, chọn AI nào làm việc gì.',
        words: 'nhà cung cấp openai claude gemini khóa key',
        tabs: [
          { key: 'ai-providers', label: 'Tài khoản', sub: '' },
          { key: 'ai-models', label: 'Dùng cho việc gì', sub: 'AI nào làm việc nào và nghĩ kỹ đến đâu.', words: 'model mức suy nghĩ suy luận' },
          { key: 'voice', label: 'Giọng nói', sub: 'Giọng đọc và nhận dạng tiếng nói.', words: 'tts' },
        ],
      },
      { key: 'ai-tools', label: 'Công cụ AI', sub: 'Ứng dụng AI được phép dùng dữ liệu của bạn.', words: 'mcp' },
    ],
  },
  {
    key: 'advanced',
    label: 'Nâng cao',
    items: [
      { key: 'fields', label: 'Trường dữ liệu và thẻ', sub: 'Thông tin riêng bạn muốn lưu cho mỗi khách.', words: 'tag nhãn tùy chỉnh' },
      { key: 'custom-values', label: 'Giá trị dùng chung', sub: 'Ghi một lần, dùng trong mọi tin nhắn và trang.', words: 'biến' },
      { key: 'import', label: 'Nhập dữ liệu', sub: 'Đưa khách, cơ hội và lịch sử từ phần mềm cũ vào đây. Xem trước, chạy thử, hoàn tác được.', words: 'hubspot csv excel gohighlevel chuyển từ phần mềm cũ chuyển đổi', also: ['umzug'] },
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
  const hit = (i: SetItem, g: SetGroup) => words.every((w) => fold(`${i.label} ${i.sub} ${i.words ?? ''} ${g.label}`).includes(w));
  return menu.flatMap((g) => g.items.flatMap((i) => [i, ...(i.tabs?.slice(1) ?? [])].filter((x) => hit(x, g))));
}

export function findSetting(menu: SetGroup[], key: string): { group: SetGroup; item: SetItem } | null {
  for (const group of menu) for (const item of group.items) if (item.key === key || item.tabs?.some((t) => t.key === key) || item.also?.includes(key)) return { group, item };
  return null;
}

/** The sections of Cài đặt a login sees (as pages/Settings.tsx lists them), for pages outside it shown in its frame (Thùng rác). */
export function settingsKeysFor(admin: boolean, plan: boolean): string[] {
  return SET_GROUPS.flatMap((g) => g.items.filter((i) => !i.route).flatMap((i) => i.tabs?.map((t) => t.key) ?? [i.key])).filter((k) => (k === 'team' || k === 'locations' ? admin : k === 'subscription' ? plan : true));
}
