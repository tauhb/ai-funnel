import type { Mapping, MappingKey, SeedAccount } from './acc-chart.js';

/**
 * Hệ thống tài khoản theo Thông tư 133/2016/TT-BTC (doanh nghiệp nhỏ và vừa): những tài khoản chi tiết một doanh nghiệp nhỏ dùng
 * hằng tháng. Tài khoản 6421/6422 được mở chi tiết (64211 …) để thấy tiền đi đâu; báo cáo cộng theo đầu số.
 * Chuẩn bị sổ sách cho kế toán – không thay phần mềm kế toán và không nộp tờ khai.
 */

/** 8 % thay cho 10 % đến hết ngày này (Nghị định 174/2025/NĐ-CP, Nghị quyết 204/2025/QH15). */
export const VAT8_UNTIL = '2026-12-31';
/** Hóa đơn mua từ 5 triệu đồng (gồm thuế) trả tiền mặt thì không được khấu trừ thuế đầu vào (NĐ 181/2025, Điều 26). Đơn vị: xu (đồng × 100). */
export const CASH_LIMIT_CENTS = 5_000_000 * 100;

type Extra = Partial<SeedAccount>;
const T = (type: SeedAccount['type']) => (n: string, name: string, extra: Extra = {}): SeedAccount => ({ n, name, type, ...extra });
const A = T('asset');
const L = T('liability');
const Q = T('equity');
const I = T('income');
const E = T('expense');

export const TT133: SeedAccount[] = [
  A('1111', 'Tiền mặt', { kind: 'cash' }),
  A('1121', 'Tiền gửi ngân hàng', { kind: 'bank' }),
  A('1281', 'Tiền gửi có kỳ hạn'),
  A('131', 'Phải thu của khách hàng', { kind: 'receivable' }),
  A('1331', 'Thuế GTGT được khấu trừ của hàng hóa, dịch vụ', { kind: 'vat_in' }),
  A('1332', 'Thuế GTGT được khấu trừ của TSCĐ', { kind: 'vat_in' }),
  A('1388', 'Phải thu khác (cổng thanh toán)', { kind: 'transit' }),
  A('141', 'Tạm ứng'),
  A('152', 'Nguyên liệu, vật liệu'),
  A('153', 'Công cụ, dụng cụ'),
  A('154', 'Chi phí sản xuất, kinh doanh dở dang'),
  A('155', 'Thành phẩm'),
  A('156', 'Hàng hóa'),
  A('2111', 'TSCĐ hữu hình'),
  A('2113', 'TSCĐ vô hình'),
  A('2141', 'Hao mòn TSCĐ hữu hình'),
  A('242', 'Chi phí trả trước'),
  L('331', 'Phải trả cho người bán', { kind: 'payable' }),
  L('33311', 'Thuế GTGT đầu ra', { kind: 'vat_out' }),
  L('33312', 'Thuế GTGT hàng nhập khẩu', { kind: 'vat_out' }),
  L('3334', 'Thuế thu nhập doanh nghiệp'),
  L('3335', 'Thuế thu nhập cá nhân'),
  L('3338', 'Thuế bảo vệ môi trường và các loại thuế khác'),
  L('3339', 'Phí, lệ phí và các khoản phải nộp khác'),
  L('334', 'Phải trả người lao động'),
  L('335', 'Chi phí phải trả'),
  L('3382', 'Kinh phí công đoàn'),
  L('3383', 'Bảo hiểm xã hội'),
  L('3384', 'Bảo hiểm y tế'),
  L('3385', 'Bảo hiểm thất nghiệp'),
  L('3387', 'Doanh thu chưa thực hiện'),
  L('3388', 'Phải trả, phải nộp khác'),
  L('3411', 'Các khoản đi vay'),
  Q('4111', 'Vốn góp của chủ sở hữu'),
  Q('4118', 'Vốn khác'),
  Q('4211', 'Lợi nhuận chưa phân phối năm trước'),
  Q('4212', 'Lợi nhuận chưa phân phối năm nay'),
  I('5111', 'Doanh thu bán hàng hóa', { grp: 'revenue' }),
  I('5112', 'Doanh thu bán thành phẩm', { grp: 'revenue' }),
  I('5113', 'Doanh thu cung cấp dịch vụ', { grp: 'revenue' }),
  I('5118', 'Doanh thu khác', { grp: 'revenue' }),
  I('515', 'Doanh thu hoạt động tài chính', { grp: 'interest_income' }),
  E('632', 'Giá vốn hàng bán', { grp: 'cogs' }),
  E('635', 'Chi phí tài chính', { grp: 'interest_costs' }),
  E('64211', 'Quảng cáo, tiếp thị', { grp: 'marketing' }),
  E('64212', 'Lương bộ phận bán hàng', { grp: 'personnel' }),
  E('64213', 'Vận chuyển, giao hàng', { grp: 'other_costs' }),
  E('64218', 'Chi phí bán hàng khác', { grp: 'other_costs' }),
  E('64221', 'Lương bộ phận quản lý', { grp: 'personnel' }),
  E('64222', 'Thuê văn phòng, mặt bằng', { grp: 'rooms' }),
  E('64223', 'Điện, nước, internet, điện thoại', { grp: 'admin' }),
  E('64224', 'Phần mềm, công cụ, đồ dùng văn phòng', { grp: 'admin' }),
  E('64225', 'Khấu hao TSCĐ', { grp: 'depreciation' }),
  E('64226', 'Thuế, phí, lệ phí', { grp: 'admin' }),
  E('64227', 'Phí ngân hàng, cổng thanh toán', { grp: 'admin' }),
  E('64228', 'Chi phí quản lý khác', { grp: 'other_costs' }),
  I('711', 'Thu nhập khác', { grp: 'other_income' }),
  E('811', 'Chi phí khác', { grp: 'other_costs' }),
  E('821', 'Chi phí thuế TNDN', { grp: 'other_costs' }),
  Q('911', 'Xác định kết quả kinh doanh'),
];

/** Doanh thu mặc định theo việc chính của doanh nghiệp. */
export const VN_REVENUE: Record<'service' | 'goods', string> = { service: '5113', goods: '5111' };

/** Every mapping key of the module has to point somewhere; a Vietnamese chart has one revenue and one tax account per direction. */
export const vnMapping = (revenue = VN_REVENUE.service): Mapping => ({
  bank: '1121', cash: '1111', transit: '1388', receivable: '131', payable: '331',
  revenue19: revenue, revenue7: revenue, revenue0: revenue, revenue_small: revenue, revenue_ig: revenue, revenue_rc: revenue,
  vat_out19: '33311', vat_out7: '33311', vat_in19: '1331', vat_in7: '1331', vat_rc_in: '1331', vat_rc_out: '33312', vat_pay: '33311',
  fees: '64227', default_expense: '64228', private_withdrawal: '4111', private_deposit: '4111', opening: '4111',
});

/** The mappings people see; `revenue19` and the two tax accounts stand for all rates. */
export const VN_MAPPING_LABELS: Partial<Record<MappingKey, string>> = {
  bank: 'Ngân hàng',
  cash: 'Tiền mặt',
  transit: 'Cổng thanh toán',
  receivable: 'Phải thu khách hàng',
  payable: 'Phải trả người bán',
  revenue19: 'Doanh thu',
  vat_out19: 'Thuế GTGT đầu ra',
  vat_in19: 'Thuế GTGT đầu vào',
  fees: 'Phí ngân hàng, cổng thanh toán',
  default_expense: 'Chi phí mặc định',
};
/** Keys that follow a visible one. */
export const VN_MAPPING_FOLLOW: Partial<Record<MappingKey, MappingKey[]>> = {
  revenue19: ['revenue7', 'revenue0', 'revenue_small', 'revenue_ig', 'revenue_rc'],
  vat_out19: ['vat_out7', 'vat_pay'],
  vat_in19: ['vat_in7', 'vat_rc_in'],
};

const plain = (s: string) => s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '');
const HINTS: [RegExp, string][] = [
  [/facebook|meta platforms|google (ads|asia|ireland)|tiktok|quang cao|marketing|truyen thong|in an|banner|su kien/, '64211'],
  [/giao hang|van chuyen|chuyen phat|ghn|ghtk|viettel post|vnpost|j&t|ninja van|grab|ahamove|buu dien/, '64213'],
  [/thue (van phong|mat bang|nha|kho)|coworking|toong|regus|dreamplex/, '64222'],
  [/dien luc|evn|tien dien|cap nuoc|tien nuoc|internet|fpt telecom|viettel|vnpt|mobifone|vinaphone|dien thoai|cuoc vien thong/, '64223'],
  [/phan mem|software|hosting|domain|ten mien|cloud|aws|amazon web|microsoft|adobe|canva|openai|anthropic|zoom|notion|misa|van phong pham|may tinh|muc in/, '64224'],
  [/phi ngan hang|phi chuyen tien|phi duy tri|vnpay|momo|payoo|onepay|zalopay|stripe|payos/, '64227'],
  [/le phi|mon bai|cong chung|thue mon bai/, '64226'],
  [/lai vay|lai suat/, '635'],
  [/nhap hang|hang hoa|gia von|nguyen lieu/, '632'],
];
export const vnHint = (text: string): string | undefined => HINTS.find(([re]) => re.test(plain(text)))?.[1];
