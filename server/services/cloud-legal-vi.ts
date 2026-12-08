/**
 * AI Funnel: the hosted service's legal texts for a Vietnamese instance – starting points under Vietnamese law (Bộ luật Dân sự
 * 2015, Luật Thương mại, Luật Giao dịch điện tử, Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân), with the same placeholders as
 * the German defaults (server/services/cloud-legal.ts). NO legal advice: the operator has them checked before use.
 */
import type { LegalDoc } from './cloud-legal.js';

export const LEGAL_TITLE_VI: Record<LegalDoc, string> = {
  agb: 'Điều khoản sử dụng dịch vụ',
  avv: 'Thỏa thuận xử lý dữ liệu cá nhân',
  datenschutz: 'Chính sách quyền riêng tư',
  impressum: 'Thông tin pháp lý',
};

const NOTE = `> **Bản mẫu – không phải tư vấn pháp lý.** Văn bản này chỉ là điểm khởi đầu, có các ô cần điền. Hãy nhờ luật sư xem và chỉnh lại trước khi dùng, rồi xóa ghi chú này.`;

export const DEFAULT_LEGAL_VI: Record<LegalDoc, string> = {
  agb: `${NOTE}

## 1. Phạm vi áp dụng và các bên

Điều khoản này áp dụng khi doanh nghiệp, hộ kinh doanh hoặc cá nhân kinh doanh (gọi chung là "Khách hàng") sử dụng {{service}} (gọi là "Dịch vụ"). Bên cung cấp là {{operator.name}}, {{operator.address}} ("Nhà cung cấp"). Điều kiện riêng của Khách hàng chỉ có hiệu lực khi Nhà cung cấp đồng ý bằng văn bản.

## 2. Dịch vụ

Nhà cung cấp cung cấp phần mềm {{service}} dưới dạng dịch vụ trực tuyến (SaaS) theo gói Khách hàng chọn. Mọi tính năng đều có trong mọi gói; các gói chỉ khác nhau ở số người dùng và, với gói Agency, ở white-label và tài khoản khách hàng con. Phạm vi dịch vụ theo mô tả trên trang bảng giá tại thời điểm đăng ký.

## 3. Giao kết hợp đồng và dùng thử

Hợp đồng được giao kết khi Khách hàng xác nhận địa chỉ email và hoàn tất đăng ký (giao dịch điện tử theo Luật Giao dịch điện tử). Thời gian dùng thử là {{trial_days}} ngày, miễn phí. Nếu Khách hàng không hủy trước khi hết hạn dùng thử, hoặc đã khai báo phương thức thanh toán, hợp đồng chuyển sang gói trả phí.

## 4. Giá và thanh toán

Giá áp dụng là giá trên trang bảng giá tại thời điểm giao kết. Giá tính theo doanh nghiệp, không tính theo từng người dùng. Phí được thanh toán trước, theo tháng hoặc theo năm, qua đơn vị thanh toán. Mức dùng vượt giới hạn sử dụng hợp lý (ví dụ SMS) có thể được tính theo giá vốn cộng phụ phí; các giới hạn được hiển thị trong ứng dụng. Hóa đơn được xuất theo quy định về hóa đơn điện tử.

## 5. Thời hạn và chấm dứt

Gói dịch vụ không xác định thời hạn và Khách hàng có thể hủy bất cứ lúc nào, có hiệu lực vào cuối kỳ đã thanh toán – trong ứng dụng, mục "Tài khoản cloud". Quyền đơn phương chấm dứt hợp đồng theo quy định của pháp luật không bị ảnh hưởng.

## 6. Chậm thanh toán

Nếu một khoản thanh toán không thành công, Nhà cung cấp thông báo cho Khách hàng và cho thêm {{grace_days}} ngày. Sau đó tài khoản chuyển sang chế độ chỉ đọc (dữ liệu vẫn xem và xuất được). Sau {{retention_days}} ngày tiếp theo, Nhà cung cấp mời Khách hàng xuất dữ liệu và báo trước việc xóa; dữ liệu bị xóa sau {{deletion_notice_days}} ngày nếu vẫn chưa nhận được thanh toán.

## 7. Trách nhiệm của Khách hàng

Khách hàng bảo vệ thông tin đăng nhập, sử dụng Dịch vụ đúng pháp luật và bảo đảm đã có sự đồng ý hoặc căn cứ pháp lý cần thiết để xử lý dữ liệu của khách hàng của mình (Nghị định 13/2023/NĐ-CP). Khi có hành vi lạm dụng (ví dụ thư rác, lừa đảo, nội dung vi phạm pháp luật), Nhà cung cấp có quyền tạm dừng gửi tin, gỡ website và biểu mẫu, hoặc khóa tài khoản; nếu tỷ lệ khiếu nại hoặc thư bị trả lại vượt giới hạn nêu trong ứng dụng, việc gửi tự động tạm dừng. Nhà cung cấp thông báo lý do cho Khách hàng mỗi khi áp dụng biện pháp như vậy và tiếp nhận báo cáo nội dung vi phạm qua biểu mẫu trên website.

## 8. Tính sẵn sàng và bảo trì

Nhà cung cấp nỗ lực duy trì Dịch vụ hoạt động ổn định. Việc bảo trì được báo trước khi có thể. Tình trạng hoạt động hiện tại được hiển thị trên trang trạng thái.

## 9. Dữ liệu của Khách hàng và xuất dữ liệu

Nhà cung cấp xử lý dữ liệu cá nhân trong tài khoản của Khách hàng với vai trò bên xử lý dữ liệu, theo Thỏa thuận xử lý dữ liệu cá nhân. Dữ liệu thuộc về Khách hàng. Khách hàng có thể xuất toàn bộ dữ liệu bất cứ lúc nào (tệp ZIP gồm JSON và CSV) và xóa tài khoản.

## 10. Trách nhiệm bồi thường

Nhà cung cấp chịu trách nhiệm bồi thường thiệt hại thực tế phát sinh do lỗi của mình theo quy định của pháp luật. Trừ trường hợp cố ý hoặc pháp luật có quy định khác, tổng mức bồi thường không vượt quá số tiền Khách hàng đã thanh toán trong 12 tháng gần nhất. Nhà cung cấp không chịu trách nhiệm về thiệt hại gián tiếp hoặc lợi nhuận bị mất.

## 11. Sửa đổi

Nhà cung cấp có thể sửa đổi điều khoản này cho thời gian tới. Thay đổi được thông báo trước cho Khách hàng và có hiệu lực nếu Khách hàng không phản đối trong vòng bốn tuần.

## 12. Luật áp dụng và giải quyết tranh chấp

Điều khoản này tuân theo pháp luật Việt Nam. Tranh chấp được ưu tiên giải quyết bằng thương lượng; nếu không thành, sẽ do Tòa án có thẩm quyền nơi Nhà cung cấp đặt trụ sở giải quyết.

Cập nhật: {{date}} · Phiên bản {{version}}`,

  avv: `${NOTE}

## Thỏa thuận xử lý dữ liệu cá nhân

giữa **{{customer.company}}** (bên kiểm soát dữ liệu, "Khách hàng") và **{{operator.name}}**, {{operator.address}} (bên xử lý dữ liệu, "Nhà cung cấp"), theo Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân.

## 1. Đối tượng và thời hạn

Nhà cung cấp xử lý dữ liệu cá nhân thay mặt Khách hàng khi cung cấp {{service}}. Thời hạn theo hợp đồng chính (Điều khoản sử dụng dịch vụ).

## 2. Hình thức và mục đích xử lý

Lưu trữ, hiển thị, liên kết và truyền dữ liệu liên hệ, trao đổi, lịch hẹn, hóa đơn và các dữ liệu khác mà Khách hàng nhập, nhập khẩu hoặc thu thập qua biểu mẫu, kênh và tích hợp – nhằm phục vụ việc Khách hàng vận hành CRM, liên lạc, marketing và quản lý.

## 3. Loại dữ liệu và chủ thể dữ liệu

Dữ liệu: họ tên, thông tin liên hệ, nội dung trao đổi, lịch hẹn, dữ liệu hợp đồng và hóa đơn, dữ liệu sử dụng. Chủ thể dữ liệu: khách hàng, khách hàng tiềm năng, nhân viên và đối tác của Khách hàng.

## 4. Nghĩa vụ của Nhà cung cấp

- Chỉ xử lý dữ liệu theo chỉ dẫn của Khách hàng (việc sử dụng ứng dụng được coi là chỉ dẫn).
- Yêu cầu nhân viên giữ bí mật.
- Áp dụng biện pháp kỹ thuật và tổ chức phù hợp để bảo vệ dữ liệu (xem Phụ lục 1).
- Hỗ trợ Khách hàng đáp ứng yêu cầu của chủ thể dữ liệu (xem, sửa, xóa) – ứng dụng có chức năng xuất và xóa theo từng liên hệ.
- Hỗ trợ đánh giá tác động xử lý dữ liệu và thông báo ngay cho Khách hàng khi xảy ra vi phạm bảo vệ dữ liệu.
- Xóa hoặc trả lại toàn bộ dữ liệu khi hợp đồng kết thúc (xuất trong ứng dụng; xóa theo thời hạn trong Điều khoản sử dụng dịch vụ).
- Cung cấp thông tin cần thiết và cho phép kiểm tra việc tuân thủ.

## 5. Bên xử lý phụ

Khách hàng đồng ý việc sử dụng các bên xử lý phụ nêu trong Phụ lục 2. Nhà cung cấp thông báo trước khi có thay đổi; Khách hàng có thể phản đối nếu có lý do chính đáng.

Nhà cung cấp AI ở nước ngoài (danh sách công khai tại /legal/subprocessors) chỉ nhận dữ liệu khi Khách hàng đã đồng ý riêng – khi đăng ký hoặc trong Cài đặt → AI – và ngừng nhận ngay khi Khách hàng rút lại.

Các tích hợp do Khách hàng tự kết nối (máy chủ MCP, Composio, webhook hoặc tích hợp riêng) là lựa chọn và trách nhiệm của Khách hàng; Nhà cung cấp chỉ chuyển dữ liệu tới đó theo chỉ dẫn của Khách hàng.

## 6. Truy cập hỗ trợ

Nhà cung cấp chỉ truy cập tài khoản của Khách hàng khi Khách hàng đã bật quyền truy cập hỗ trợ trong ứng dụng. Mỗi lần truy cập đều được ghi lại và Khách hàng xem được trong nhật ký.

## 7. Chuyển dữ liệu ra nước ngoài

Máy chủ xử lý dữ liệu do {{operator.hosting}} vận hành. Việc chuyển dữ liệu cá nhân ra nước ngoài chỉ thực hiện khi đáp ứng điều kiện của pháp luật, bao gồm lập hồ sơ đánh giá tác động chuyển dữ liệu ra nước ngoài khi được yêu cầu. [Điền các bảo đảm cho bên xử lý phụ ở nước ngoài, nếu có.]

## Phụ lục 1 – Biện pháp kỹ thuật và tổ chức

[Kiểm soát ra vào, kiểm soát đăng nhập, phân quyền truy cập, mã hóa (đường truyền và thông tin đăng nhập lưu trữ), tách biệt dữ liệu giữa các khách hàng, ghi nhật ký, sao lưu, khả năng khôi phục – Nhà cung cấp điền]

## Phụ lục 2 – Bên xử lý phụ

- Thanh toán: [điền đơn vị thanh toán]
- Lưu trữ máy chủ: {{operator.hosting}}
- Gửi email hệ thống: [điền nhà cung cấp]
- Nhà cung cấp AI ở nước ngoài (chỉ khi Khách hàng đồng ý): Anthropic (Hoa Kỳ), OpenAI (Hoa Kỳ), Google (Hoa Kỳ), Composio (Hoa Kỳ) và các nhà cung cấp khác trong danh sách tại /legal/subprocessors

Cập nhật: {{date}} · Phiên bản {{version}} · Khách hàng: {{customer.company}}`,

  datenschutz: `${NOTE}

## 1. Bên kiểm soát dữ liệu

{{operator.name}}, {{operator.address}} · Email: {{operator.email}}

## 2. Dữ liệu chúng tôi xử lý và mục đích

- **Khi xem trang bảng giá và trang đăng ký:** không đặt cookie, không gắn dịch vụ theo dõi. Máy chủ xử lý trong thời gian ngắn các dữ liệu kết nối cần thiết về kỹ thuật (địa chỉ IP, thời điểm) để hiển thị trang và chống lạm dụng.
- **Khi đăng ký:** tên công ty, họ tên, email, gói đã chọn và mã băm mật khẩu hoặc mã định danh Google, để thực hiện hợp đồng. Sau khi gửi biểu mẫu, chúng tôi đặt một cookie cần thiết về kỹ thuật để gắn việc hoàn tất đăng ký với cùng trình duyệt.
- **Khi thanh toán:** qua đơn vị thanh toán. Dữ liệu thẻ đi thẳng tới đơn vị thanh toán, không qua chúng tôi.
- **Bằng chứng đồng ý:** phiên bản và thời điểm bạn chấp nhận Điều khoản sử dụng dịch vụ, Thỏa thuận xử lý dữ liệu và chính sách này.
- **Khi đăng nhập bằng Google:** chúng tôi nhận email đã xác minh và họ tên.

## 3. Bên nhận dữ liệu

Đơn vị thanh toán, {{operator.hosting}} (lưu trữ máy chủ), [dịch vụ email]. Chúng tôi có thỏa thuận xử lý dữ liệu hoặc khuôn khổ tương đương với tất cả các bên này.

## 4. Thời gian lưu trữ

Dữ liệu hợp đồng được lưu khi tài khoản còn tồn tại và trong thời hạn pháp luật yêu cầu (ví dụ chứng từ kế toán); bản đăng ký chưa hoàn tất bị xóa sau thời gian ngắn.

## 5. Quyền của bạn

Theo Nghị định 13/2023/NĐ-CP, bạn có quyền được biết, đồng ý hoặc rút lại sự đồng ý, truy cập, chỉnh sửa, xóa, hạn chế xử lý, nhận dữ liệu (trong ứng dụng là chức năng xuất), phản đối xử lý và khiếu nại. Liên hệ: {{operator.email}}.

Cập nhật: {{date}} · Phiên bản {{version}}`,

  impressum: `${NOTE}

## Thông tin doanh nghiệp

{{operator.name}}
{{operator.address}}

Người đại diện: {{operator.representative}}

Liên hệ: {{operator.email}} · {{operator.phone}}

Giấy chứng nhận đăng ký doanh nghiệp: {{operator.register}}

Mã số thuế: {{operator.vat_id}}

Chịu trách nhiệm nội dung: {{operator.representative}}`,
};
