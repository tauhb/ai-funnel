import { centsToMoney } from '../core/util.js';
import type { StoreSettings } from './store-model.js';
import { provinceName } from './vn-divisions.js';

/**
 * The shop's policy pages for Vietnam (pure): what Nghị định 248/2026/NĐ-CP (Điều 4–14, 17) and Luật Bảo vệ quyền lợi người tiêu dùng
 * (Điều 16, 17, 21, 37, 38) want published, written from the company data and the store's settings. Nothing is invented: a missing
 * detail is printed as "[Cần điền: …]" and listed by `missing`. Drafts – a lawyer should read them before the shop opens.
 */

export interface PolicySettings {
  /** Day and issuer of the business registration (number and issuer are in the company data). */
  reg_date: string;
  /** Days after delivery in which goods may be sent back without a fault; 0 = only faulty or wrong goods. */
  return_days: number;
  /** Who pays the way back when nothing is wrong with the goods. */
  return_payer: 'buyer' | 'shop';
  inspect: boolean;
  /** Working days in which a complaint is answered. */
  answer_days: number;
  handling: string;
  carriers: string;
  retention_years: number;
  limits: string;
  /** The seller looked the texts over (date). */
  reviewed_at: string;
  /** Page slug → `updated_at` as written here: a page changed by hand since then is not overwritten. */
  written: Record<string, string>;
}
export const DEFAULT_POLICY: PolicySettings = { reg_date: '', return_days: 7, return_payer: 'buyer', inspect: true, answer_days: 3, handling: '', carriers: '', retention_years: 3, limits: '', reviewed_at: '', written: {} };

const text = (v: unknown, max: number) => String(v ?? '').replace(/[<>]/g, '').trim().slice(0, max);
const int = (v: unknown, min: number, max: number, d: number) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.max(min, Math.min(max, Math.round(Number(v)))) : d);
export function cleanPolicy(v: any): PolicySettings {
  const b = { ...DEFAULT_POLICY, ...(v && typeof v === 'object' ? v : {}) };
  return {
    reg_date: text(b.reg_date, 40),
    return_days: int(b.return_days, 0, 365, 7),
    return_payer: b.return_payer === 'shop' ? 'shop' : 'buyer',
    inspect: b.inspect !== false,
    answer_days: int(b.answer_days, 1, 30, 3),
    handling: text(b.handling, 80),
    carriers: text(b.carriers, 200),
    retention_years: int(b.retention_years, 1, 20, 3),
    limits: text(b.limits, 1000),
    reviewed_at: text(b.reviewed_at, 40),
    written: Object.fromEntries(Object.entries(b.written ?? {}).filter(([k, x]) => /^[a-z-]{1,40}$/.test(k) && typeof x === 'string').slice(0, 20)) as Record<string, string>,
  };
}

export interface PolicyInput {
  company: { company: string; owner: string; street: string; city: string; email: string; phone: string; register_no: string; register_court: string; vat_id: string };
  store: StoreSettings;
  policy: PolicySettings;
  /** Payment methods the checkout offers, in words. */
  payments: string[];
  /** Measuring tools found on the website (Google Analytics …). */
  trackers: string[];
  site: string;
  date: string;
}

export const POLICY_PAGES = [
  ['thong-tin-phap-ly', 'Thông tin người bán'],
  ['dieu-khoan', 'Điều khoản mua hàng'],
  ['thanh-toan', 'Giá và thanh toán'],
  ['giao-hang', 'Giao hàng'],
  ['doi-tra', 'Đổi trả và hoàn tiền'],
  ['bao-mat', 'Bảo mật thông tin'],
  ['khieu-nai', 'Tiếp nhận khiếu nại'],
] as const;
export type PolicySlug = (typeof POLICY_PAGES)[number][0];

/** What the pages still need, and where it is entered. */
export function missing(i: PolicyInput): { key: string; label: string }[] {
  const c = i.company;
  const out: [string, string, boolean][] = [
    ['company', 'Tên doanh nghiệp hoặc hộ kinh doanh', !!c.company],
    ['owner', 'Người đại diện', !!c.owner],
    ['street', 'Địa chỉ', !!c.street],
    ['city', 'Tỉnh/thành phố', !!c.city],
    ['phone', 'Số điện thoại', !!c.phone],
    ['email', 'Email', !!c.email],
    ['register_no', 'Số đăng ký kinh doanh', !!c.register_no],
    ['reg_date', 'Ngày cấp đăng ký', !!i.policy.reg_date],
    ['register_court', 'Nơi cấp đăng ký', !!c.register_court],
    ['vat_id', 'Mã số thuế', !!c.vat_id],
    ['handling', 'Thời gian chuẩn bị hàng', !!i.policy.handling],
    ['carriers', 'Đơn vị giao hàng', !!i.policy.carriers],
    ['shipping', 'Phí giao hàng (Thiết lập cửa hàng)', i.store.shipping.length > 0],
    ['payments', 'Cách thanh toán (Thiết lập cửa hàng)', i.payments.length > 0],
  ];
  return out.filter(([, , ok]) => !ok).map(([key, label]) => ({ key, label }));
}

/** A page as blocks of the site builder: the headings are real headings, so the shop can edit piece by piece. */
export const policyBlocks = (slug: PolicySlug, name: string, i: PolicyInput) => {
  const [first, ...rest] = policyText(slug, i).split(/^## /m);
  const text = (t: string, n: number) => ({ id: `${slug}-t${n}`, type: 'text', text: t.trim(), padding: 0 });
  return [
    { id: `${slug}-h`, type: 'heading', text: name, level: 1, pt: 56 },
    text(first, 0),
    ...rest.flatMap((part, n) => {
      const [head, ...body] = part.split('\n');
      return [{ id: `${slug}-h${n + 1}`, type: 'heading', text: head, level: 2, padding: 0, pt: 28, fs: { desktop: 68, phone: 84 } }, text(body.join('\n'), n + 1)];
    }),
    { id: `${slug}-end`, type: 'spacer', height: 56 },
  ];
};

const need = (v: string, what: string) => v || `[Cần điền: ${what}]`;
const list = (rows: (string | false | '')[]) => rows.filter(Boolean).map((r) => `- ${r}`).join('\n');

export function policyText(slug: PolicySlug, i: PolicyInput): string {
  const { company: c, store: s, policy: p } = i;
  const shop = s.name || c.company;
  const money = (n: number) => centsToMoney(n, s.currency);
  const contact = `điện thoại ${need(c.phone, 'số điện thoại')}, email ${need(c.email, 'email')}`;
  const effective = `Áp dụng từ ngày ${i.date} cho đơn đặt từ ngày này.`;
  switch (slug) {
    case 'thong-tin-phap-ly':
      return `Website ${i.site} thuộc sở hữu và do đơn vị dưới đây vận hành.

${list([
  `Tên: ${need(c.company, 'tên doanh nghiệp hoặc hộ kinh doanh')}`,
  `Người đại diện: ${need(c.owner, 'người đại diện')}`,
  `Địa chỉ: ${need([c.street, c.city].filter(Boolean).join(', '), 'địa chỉ')}`,
  `Số đăng ký kinh doanh: ${need(c.register_no, 'số đăng ký')}, cấp ngày ${need(p.reg_date, 'ngày cấp')}, nơi cấp ${need(c.register_court, 'nơi cấp')}`,
  `Mã số thuế: ${need(c.vat_id, 'mã số thuế')}`,
  `Điện thoại: ${need(c.phone, 'số điện thoại')}`,
  `Email: ${need(c.email, 'email')}`,
])}`;
    case 'dieu-khoan':
      return `${effective} Các trang Giá và thanh toán, Giao hàng, Đổi trả và hoàn tiền, Bảo mật thông tin, Tiếp nhận khiếu nại là một phần của điều khoản này.

## Người bán
${need(c.company, 'tên người bán')}, ${need([c.street, c.city].filter(Boolean).join(', '), 'địa chỉ')}, ${contact}. Thông tin đăng ký đầy đủ ở trang Thông tin người bán.

## Đặt hàng
1. Chọn sản phẩm, loại hàng và số lượng, rồi thêm vào giỏ.
2. Ở trang thanh toán, điền người nhận, chọn cách giao và cách trả tiền. Trang này hiện đủ tên hàng, số lượng, giá, giảm giá, phí giao và tổng tiền.
3. Bạn sửa được mọi thông tin trước khi bấm nút đặt hàng.
4. Sau khi đặt, bạn nhận link xem lại đơn. Bạn có thể mở, in hoặc lưu trang này bất cứ lúc nào.

Hợp đồng được giao kết khi ${shop} xác nhận đơn hoặc nhận được tiền thanh toán trước. Hợp đồng kết thúc khi hai bên đã làm xong nghĩa vụ của mình.

## Hủy đơn
Bạn hủy miễn phí khi hàng chưa được giao cho đơn vị vận chuyển, bằng cách liên hệ ${contact}. ${shop} chỉ hủy đơn khi hết hàng, không liên hệ được với bạn hoặc không giao được tới địa chỉ đã cho, và báo lại lý do. Tiền đã trả được hoàn đủ.

## Giá
Giá áp dụng là giá trên đơn lúc đặt. ${shop} không đổi giá khi giao hàng.

## Quyền và nghĩa vụ của người mua
${list(['Được cung cấp thông tin đúng và đủ về hàng hóa, người bán và giao dịch.', 'Được đổi trả, khiếu nại, khởi kiện và yêu cầu bồi thường theo pháp luật.', 'Cung cấp đúng tên, số điện thoại, địa chỉ nhận hàng và thanh toán đủ theo đơn.'])}

## Quyền và nghĩa vụ của người bán
${list(['Giao đúng hàng, đúng số lượng, chất lượng và thời hạn đã công bố.', 'Chịu trách nhiệm về hàng hóa, kể cả khi thuê bên khác vận chuyển.', 'Bảo vệ thông tin cá nhân của người mua.', 'Nhận đủ tiền theo đơn đã giao.'])}

## Khi thông tin không đúng hoặc không đủ
Nếu ${shop} cung cấp thông tin không chính xác hoặc không đầy đủ, bạn có quyền chấm dứt hợp đồng trong 30 ngày kể từ ngày giao kết mà không mất phí, trừ phần hàng đã sử dụng. Tiền được hoàn trong 30 ngày kể từ ngày bạn thông báo.

## Bất khả kháng
Khi thiên tai, dịch bệnh, hỏa hoạn, quyết định của cơ quan nhà nước hoặc sự kiện khách quan khác làm một bên không thực hiện được đơn, bên đó báo ngay cho bên kia. Hai bên thỏa thuận lùi thời hạn hoặc hủy đơn và hoàn đủ tiền đã trả.

## Điều kiện và giới hạn bán hàng
${p.limits || `${shop} chỉ giao tới các khu vực nêu ở trang Giao hàng.`}

## Thứ tự hiển thị sản phẩm
Sản phẩm xếp theo thứ tự do ${shop} sắp đặt. Khi bạn chọn, danh sách xếp theo giá, hàng mới hoặc tên. Không có vị trí nào được bên thứ ba trả tiền.

## Đánh giá
Chỉ người đã nhận hàng viết được đánh giá. ${shop} trả lời được mọi đánh giá, và chỉ ẩn đánh giá có ngôn từ tục tĩu, lộ thông tin cá nhân, quảng cáo, không nói về sản phẩm hoặc trái pháp luật. Số đánh giá bị ẩn và lý do hiện trên trang sản phẩm.

## Giải quyết tranh chấp
Hai bên thương lượng trước. Nếu không thống nhất, bạn có thể yêu cầu hòa giải, trọng tài hoặc khởi kiện tại tòa án có thẩm quyền theo pháp luật Việt Nam.`;
    case 'thanh-toan':
      return `${effective}

## Giá
Giá trên website là số tiền bạn trả cho sản phẩm, đã gồm thuế giá trị gia tăng nếu có, tính bằng ${s.currency === 'VND' ? 'đồng Việt Nam' : s.currency}. Giá chưa gồm phí giao hàng. Phí giao và mọi khoản giảm hiện riêng ở trang thanh toán trước khi bạn đặt.

## Cách thanh toán
${i.payments.length ? list(i.payments) : '[Cần điền: cách thanh toán]'}
${s.cod_enabled && s.cod_max_cents ? `\nThanh toán khi nhận hàng áp dụng cho đơn đến ${money(s.cod_max_cents)}.\n` : ''}
Đơn trả trước cần thanh toán ngay sau khi đặt. Đơn thanh toán khi nhận hàng thì trả đủ cho người giao lúc nhận.

## An toàn thanh toán
Thẻ và ví điện tử được xử lý trên trang của đơn vị thanh toán. ${shop} không nhìn thấy và không lưu số thẻ, mật khẩu hay mã OTP của bạn, và không bao giờ hỏi các thông tin này.

## Hoàn tiền
Tiền hoàn về đúng cách bạn đã trả, trừ khi bạn đồng ý cách khác. Với đơn trả tiền mặt, ${shop} chuyển khoản vào tài khoản bạn cung cấp. Thời hạn ở trang Đổi trả và hoàn tiền.`;
    case 'giao-hang': {
      const rates = s.shipping.map((r) => {
        const where = r.provinces.length ? r.provinces.map((k) => provinceName(k) || k).join(', ') : 'toàn quốc';
        const fee = r.type === 'flat' ? (r.price_cents ? money(r.price_cents) : 'miễn phí') : r.tiers.map((t) => `đến ${t.up_to_g.toLocaleString('vi-VN')} g ${money(t.price_cents)}`).join('; ');
        return `${r.name}, ${where}: ${fee}${r.free_over_cents ? `, miễn phí cho đơn từ ${money(r.free_over_cents)}` : ''}${r.delivery ? `. Thời gian giao: ${r.delivery}` : ''}`;
      });
      return `${effective}

## Khu vực và phí giao
${rates.length ? list(rates) : '[Cần điền: phí và khu vực giao hàng]'}

Tỉnh, thành phố có mức phí riêng thì áp dụng mức riêng đó.

## Thời hạn
${shop} chuẩn bị hàng trong ${need(p.handling, 'thời gian chuẩn bị hàng')} kể từ khi xác nhận đơn. Thời gian giao ở trên tính từ lúc đơn vị vận chuyển nhận hàng. Nếu chậm hơn, ${shop} báo cho bạn; bạn có thể chờ thêm hoặc hủy đơn và nhận lại đủ tiền.

## Đơn vị giao hàng
${need(p.carriers, 'đơn vị giao hàng')}. ${shop} chịu trách nhiệm về hàng cho tới khi bạn nhận. Hàng hư hỏng hoặc mất trên đường được giao lại hoặc hoàn tiền.

## Kiểm hàng khi nhận
${p.inspect ? 'Bạn được mở gói xem đúng mẫu, đúng loại, đủ số lượng và không hư hỏng trước khi trả tiền, nhưng không dùng thử. Hàng không đúng thì bạn từ chối nhận và không mất phí.' : `Đơn vị giao hàng không cho mở gói trước khi trả tiền. Nếu hàng không đúng hoặc hư hỏng, hãy chụp lại và báo ${shop} để đổi hoặc hoàn tiền miễn phí.`}

## Chứng từ
Mỗi gói hàng có phiếu giao ghi mã đơn, người gửi, người nhận và nội dung hàng. Mã vận đơn hiện ở trang xem đơn khi hàng đã gửi.`;
    }
    case 'doi-tra':
      return `${effective}

## Hàng lỗi, sai hoặc không như mô tả
Bạn được đổi hàng đúng hoặc trả lại và nhận đủ tiền, gồm cả phí giao. ${shop} trả mọi chi phí gửi lại. Hãy báo ngay khi phát hiện, kèm ảnh nếu có.

## Đổi ý
${p.return_days ? `Bạn được đổi hoặc trả trong ${p.return_days} ngày kể từ ngày nhận, khi hàng chưa dùng, còn đủ nhãn mác và bao bì. ${p.return_payer === 'shop' ? `${shop} trả phí gửi lại.` : 'Bạn trả phí gửi lại.'}\n\nHàng đã mở niêm phong mà không bán lại được vì lý do vệ sinh, thực phẩm tươi, hàng làm riêng theo yêu cầu và sản phẩm số đã tải thì không áp dụng mục đổi ý.` : `${shop} chưa nhận đổi trả khi bạn đổi ý. Các quyền ở mục trên và ở mục dưới vẫn giữ nguyên.`}

## Khi thông tin cung cấp không đúng hoặc không đủ
Trong 30 ngày kể từ ngày giao kết hợp đồng, bạn có quyền chấm dứt hợp đồng mà không mất phí, trừ phần hàng đã sử dụng.

## Cách làm
1. Liên hệ ${contact}, cho biết mã đơn và lý do.
2. ${shop} trả lời trong ${p.answer_days} ngày làm việc, kèm địa chỉ và cách gửi hàng.
3. Bạn gửi hàng. ${shop} kiểm tra khi nhận rồi đổi hàng hoặc hoàn tiền.

## Thời hạn hoàn tiền
${shop} hoàn tiền sớm nhất có thể và không quá 30 ngày kể từ ngày bạn thông báo chấm dứt hợp đồng hoặc yêu cầu trả hàng được chấp nhận. Tiền về đúng cách bạn đã trả, trừ khi bạn đồng ý cách khác. Nếu trả chậm, ${shop} trả thêm tiền lãi theo pháp luật dân sự.

## Bảo hành
Sản phẩm có bảo hành thì thời hạn và điều kiện ghi ở trang sản phẩm hoặc phiếu bảo hành đi kèm.`;
    case 'bao-mat':
      return `${effective}

## Ai chịu trách nhiệm
${need(c.company, 'tên đơn vị')}, ${need([c.street, c.city].filter(Boolean).join(', '), 'địa chỉ')}, ${contact}, quyết định việc dùng và bảo vệ thông tin của bạn.

## Thông tin thu thập
${list(['Khi đặt hàng: họ tên, số điện thoại, địa chỉ nhận hàng, email nếu bạn điền, ghi chú và nội dung đơn.', 'Khi liên hệ hoặc điền biểu mẫu: những gì bạn gửi.', 'Khi viết đánh giá: tên hiển thị, số sao, nhận xét và ảnh. Các thông tin này hiện công khai.', 'Khi dùng website: một cookie giữ giỏ hàng.', i.trackers.length ? `Công cụ đo lường: ${i.trackers.join(', ')}.` : ''])}

## Mục đích
${list(['Xác nhận, giao hàng, thu tiền, đổi trả và bảo hành.', 'Trả lời câu hỏi và khiếu nại.', 'Lập hóa đơn, lưu chứng từ theo quy định.', 'Gửi quảng cáo chỉ khi bạn đã đồng ý riêng. Bạn đặt hàng được mà không cần đồng ý nhận quảng cáo, và rút lại lúc nào cũng được.'])}

## Chia sẻ
Thông tin cần thiết được chuyển cho đơn vị giao hàng${p.carriers ? ` (${p.carriers})` : ''}, đơn vị thanh toán bạn chọn, đơn vị cung cấp máy chủ và phần mềm vận hành website, và cơ quan nhà nước khi pháp luật yêu cầu. ${shop} không bán thông tin của bạn.

## Thời gian lưu
Thông tin đơn hàng được lưu ${p.retention_years} năm kể từ khi đơn hoàn tất, hoặc lâu hơn nếu pháp luật về kế toán, thuế yêu cầu. Hết hạn thì xóa.

## Bảo vệ
Website dùng kết nối mã hóa. Chỉ người phụ trách mới xem được đơn hàng, bằng tài khoản riêng. Nếu có sự cố lộ thông tin, ${shop} báo cơ quan có thẩm quyền và báo cho bạn theo quy định.

## Quyền của bạn
Bạn được biết, đồng ý hoặc không đồng ý, rút lại sự đồng ý, xem, sửa, yêu cầu cung cấp, xóa, hạn chế hoặc phản đối việc xử lý thông tin của mình; được khiếu nại, tố cáo, khởi kiện và yêu cầu bồi thường.

Gửi yêu cầu qua ${contact}, kèm số điện thoại hoặc email đã dùng để đặt hàng. ${shop} phản hồi trong 2 ngày làm việc và thực hiện trong:

${list(['10 ngày với yêu cầu xem, sửa hoặc cung cấp thông tin.', '15 ngày với yêu cầu ngừng, hạn chế hoặc phản đối xử lý.', '20 ngày với yêu cầu xóa.'])}

Khi cần bên thứ ba cùng thực hiện hoặc yêu cầu phức tạp, thời hạn có thể dài hơn theo quy định và ${shop} báo rõ lý do.`;
    case 'khieu-nai':
      return `${effective}

## Gửi khiếu nại
${list([`Email: ${need(c.email, 'email')}`, `Điện thoại: ${need(c.phone, 'số điện thoại')}`, `Trực tiếp hoặc thư: ${need([c.street, c.city].filter(Boolean).join(', '), 'địa chỉ')}`])}

Hãy cho biết mã đơn, vấn đề gặp phải, mong muốn của bạn và ảnh hoặc chứng từ nếu có.

## Cách xử lý
1. ${shop} xác nhận đã nhận khiếu nại trong 1 ngày làm việc.
2. ${shop} kiểm tra và trả lời hướng giải quyết trong ${p.answer_days} ngày làm việc.
3. Khi hai bên thống nhất, ${shop} thực hiện và báo lại kết quả. Mọi trao đổi được lưu cùng đơn hàng.

## Khi chưa đồng ý
Bạn có thể liên hệ cơ quan bảo vệ quyền lợi người tiêu dùng tại địa phương, tổ chức xã hội bảo vệ người tiêu dùng, hoặc yêu cầu hòa giải, trọng tài, tòa án giải quyết.`;
  }
}
