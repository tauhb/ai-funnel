# Hướng dẫn vận hành Agency trên AI Funnel

**Dành cho:** chủ agency và nhân viên agency · **Cập nhật:** 09/12/2026

Agency là đơn vị đứng sau AI Funnel: dựng hệ thống, đóng gói thành sản phẩm mang thương hiệu của mình, rồi bán cho các doanh
nghiệp. Mỗi doanh nghiệp khách hàng có một **sub-account** riêng – dữ liệu tách biệt hoàn toàn với các sub-account khác.
Khách dùng sub-account ra sao: xem [huong-dan-sub-account.md](huong-dan-sub-account.md). Phần máy chủ (cài đặt, sao lưu, cập
nhật, sự cố): xem [so-tay-van-hanh.md](so-tay-van-hanh.md).

```
Agency (bạn)
 ├─ Sub-account "Hệ thống"      ← gửi mail hệ thống, không bán
 ├─ Sub-account của agency      ← agency tự dùng để bán hàng, không giới hạn dung lượng
 ├─ Sub-account Khách A  (gói Cơ bản)
 ├─ Sub-account Khách B  (gói Pro)
 └─ …
```

## 1. Màn hình agency

Bấm **← AI Funnel Demo** (tên agency) ở góc trên để ra màn agency; chọn tên một doanh nghiệp để vào sub-account đó.

| Menu | Dùng để |
| --- | --- |
| **Tổng quan** | Số sub-account, doanh thu gói, việc cần chú ý |
| **Doanh nghiệp** | *Danh sách* sub-account; *Mọi khách hàng*, *Mọi cơ hội*, *Mọi công việc* gộp từ tất cả sub-account; *Tài liệu*; *Chuyển hệ thống* (đưa khách từ phần mềm cũ sang) |
| **Gói & doanh thu** | *Gói & thuê bao* – tạo gói, gán gói, gia hạn; *Link đối tác* |
| **Mẫu dựng sẵn** | Bộ cài sẵn (phễu, workflow, form, lịch …) để áp cho sub-account mới |
| **Thương hiệu riêng** | *Logo & màu*, *Tên miền*, *Trang đăng nhập* |
| **Đội ngũ** | Nhân viên của agency và quyền của họ |
| **Cài đặt** | *Hệ thống* (vận hành, sao lưu), *Tích hợp*, *Nhà cung cấp AI*, *Công cụ AI*, *API & MCP*, *Máy chủ MCP*, *Nhật ký*, *Góp ý* |

## 2. Thiết lập agency (làm một lần)

1. **Thương hiệu riêng → Logo & màu:** logo, màu, tên sản phẩm. Khách chỉ thấy thương hiệu của bạn.
2. **Thương hiệu riêng → Tên miền** và **Trang đăng nhập:** khách đăng nhập ở `app.<ten-mien-cua-ban>.vn` với giao diện của bạn.
3. **Mail hệ thống:** tạo sub-account "Hệ thống", cấu hình Resend trong đó (*Cài đặt → Email và SMS gửi đi*), rồi ở **Trang đăng
   nhập** chọn sub-account này tại mục **Gửi liên kết email qua**. Từ đó mail mời, quên mật khẩu, thông báo đều gửi bằng tên miền
   của bạn. Chi tiết: [so-tay-van-hanh.md](so-tay-van-hanh.md#31-mail-hệ-thống-của-agency).
4. **Cài đặt → Nhà cung cấp AI:** nhập khóa API (OpenAI, Anthropic, Gemini …) để các sub-account dùng AI. Chi phí AI tính vào tài
   khoản của bạn – cân nhắc khi định giá gói. Gói cước cá nhân ChatGPT/Claude chỉ dùng cho người đó tự làm việc, **không** dùng
   cho trả lời khách tự động hay workflow.
5. **Đội ngũ:** mời nhân viên agency, chỉ cấp quyền cần thiết (người làm hỗ trợ không cần quyền gói cước, doanh thu).
6. **Cài đặt → Hệ thống:** kiểm tra sao lưu và bật cảnh báo.

## 3. Chuẩn bị sản phẩm để bán

### 3.1 Gói cước

**Gói & doanh thu → Gói & thuê bao → tạo gói.** Mỗi gói có giá, chu kỳ (tháng/năm), các **khu vực được dùng** (ví dụ tắt Khóa học
cho gói thấp) và các giới hạn: số khách hàng, số nhân viên, số phễu & website, số khóa học, email / SMS / lượt gọi AI mỗi tháng,
**Dung lượng (MB)** (để trống = 1024 MB). Với email, SMS, AI khi vượt giới hạn: *chặn lại* hoặc *tính thêm tiền (Stripe)*.

Gợi ý chia gói (con số để tham khảo, chỉnh theo giá của bạn):

| Gói | Cho ai | Giới hạn gợi ý |
| --- | --- | --- |
| Cơ bản | Cửa hàng, cá nhân kinh doanh | 1 nhân viên, 1.000 khách hàng, 2 phễu, 500 lượt AI/tháng, 1 GB, tắt Khóa học |
| Tăng trưởng | Doanh nghiệp nhỏ có đội sale | 5 nhân viên, 10.000 khách hàng, 10 phễu, 3.000 lượt AI/tháng, 2 GB |
| Pro | Trung tâm đào tạo, chuỗi | 15 nhân viên, 50.000 khách hàng, không giới hạn phễu, 10 khóa học, 10.000 lượt AI/tháng, 5 GB |

### 3.2 Mẫu dựng sẵn

**Mẫu dựng sẵn** là thứ giúp khách dùng được ngay ngày đầu. Dựng một sub-account mẫu cho từng ngành (spa, giáo dục, bất động
sản …) gồm phễu, form, lịch hẹn, pipeline, workflow chào khách mới, mẫu tin nhắn – rồi lưu thành mẫu. Khi tạo sub-account cho
khách, chọn mẫu đúng ngành.

Lần đầu khách mở một sub-account trống, màn **chào mừng** hỏi ngành và nạp bộ cài sẵn của ngành đó. Ngành **giáo dục** và **bán
lẻ** còn có menu riêng: giáo dục thấy *Khóa học* ở vị trí chính, bán lẻ thấy *Đơn hàng*. Sub-account tạo từ mẫu dựng sẵn thì đã có
nội dung nên không hiện màn này.

## 4. Nhận một khách mới (quy trình chuẩn)

Khách chuyển khoản, agency tạo tài khoản – không cần trang đăng ký hay Stripe.

1. **Nhận tiền** (chuyển khoản), ghi lại số tiền và kỳ hạn.
2. **Doanh nghiệp → Danh sách → thêm doanh nghiệp:** tên, múi giờ, liên hệ, **mẫu dựng sẵn** (tích *bật workflow ngay* nếu mẫu đã
   chạy ổn, không thì workflow để ở dạng nháp), cùng email và mật khẩu đầu tiên của chủ doanh nghiệp. Tài khoản này chỉ vào được
   đúng sub-account đó.
3. **Gói & thuê bao → Gán gói → không qua Stripe**, trạng thái *đang hoạt động*, ô **Đã trả đến** = ngày hết hạn.
4. **Gửi thông tin đăng nhập** cho khách (địa chỉ đăng nhập, email). Khuyên khách đổi mật khẩu ngay và bật bảo mật hai lớp.
5. **Buổi hướng dẫn đầu tiên (30–60 phút)**, đi theo [huong-dan-sub-account.md](huong-dan-sub-account.md) mục 2: thông tin
   doanh nghiệp, kết nối kênh (Zalo OA, Facebook, email riêng), nhận tiền VietQR, thêm nhân viên.
6. Ghi khách vào pipeline của chính agency (sub-account của agency) để theo dõi gia hạn và bán thêm.

**Kiểm tra xong khi:** khách đăng nhập được, nhận được tin nhắn thử từ ít nhất một kênh, gửi được một email thử bằng tên miền của họ.

## 5. Gia hạn, nhắc nợ, tạm dừng

- **7 ngày trước** ngày *Đã trả đến*, khách thấy dải thông báo nhắc gia hạn.
- **Quá hạn:** gói tự chuyển sang *chờ thanh toán*, có thời gian ân hạn, sau đó *tạm dừng*. Dữ liệu vẫn còn.
- **Khách trả tiền:** bấm **Gia hạn** ở danh sách – cộng thêm một kỳ (từ ngày hết hạn, hoặc từ hôm nay nếu đã quá hạn) và mở lại
  tài khoản.
- **Nâng/hạ gói:** gán gói khác. Hạ gói mà khách đang vượt giới hạn mới thì phần vượt bị chặn tới khi khách xóa bớt.
- **Khách nghỉ hẳn:** xuất dữ liệu cho khách nếu họ yêu cầu, rồi xóa sub-account (sau khi xóa, bản sao lưu cũ vẫn còn tới khi hết
  hạn giữ – báo khách thời hạn này).

## 6. Hỗ trợ khách hằng ngày

- **Vào sub-account của khách** từ *Doanh nghiệp → Danh sách* để xem đúng màn hình khách đang thấy. Mọi thao tác đều ghi vào
  **Cài đặt → Nhật ký** – chỉ vào khi khách nhờ.
- **Khách quên mật khẩu:** khách tự bấm *Quên mật khẩu?* ở trang đăng nhập (link dùng một lần, hạn 30 phút). Không thấy mail →
  kiểm tra mail hệ thống.
- **Khách tự quản lý nhân viên:** chủ doanh nghiệp tự thêm/bớt người ở *Cài đặt → Nhân viên và quyền* trong giới hạn của gói –
  agency không phải làm hộ.
- **Báo hết dung lượng:** khách nhận cảnh báo ở 90 % và 100 %. Hướng dẫn xóa tệp cũ, để video trên YouTube/Bunny/Vimeo, hoặc bán
  nâng gói.
- **Lỗi kênh** (Zalo mất kết nối, Zalo OA không nhận tin …): xem bảng ở [so-tay-van-hanh.md](so-tay-van-hanh.md#8-xử-lý-sự-cố).
- **Góp ý của khách:** *Cài đặt → Góp ý* – xem hằng tuần.

## 7. Lịch làm việc của agency

| Khi nào | Việc |
| --- | --- |
| Hằng ngày | Xem *Tổng quan*; trả lời yêu cầu hỗ trợ; khách mới → làm mục 4 |
| Hằng tuần | Danh sách khách sắp hết hạn (7 ngày tới) → gọi nhắc; xem *Góp ý*; xem sub-account gần đầy dung lượng |
| Hằng tháng | Đối soát tiền nhận với ngày *Đã trả đến*; cập nhật mẫu dựng sẵn; cập nhật phiên bản máy chủ ([so-tay-van-hanh.md](so-tay-van-hanh.md#6-cập-nhật-phiên-bản)); xem chi phí AI so với doanh thu gói |
| Hằng quý | Rà quyền nhân viên agency (ai nghỉ thì khóa); xem *Nhật ký* có truy cập lạ không; nhắc khách có Zalo OA kết nối lại nếu báo lỗi token |

## 8. Pháp lý khi bán ở Việt Nam

- **Dữ liệu tách biệt:** mỗi sub-account chỉ thấy dữ liệu của mình. Nhân viên agency chỉ vào sub-account của khách khi cần hỗ trợ.
- **Gửi dữ liệu cho AI nước ngoài:** mỗi sub-account tự đồng ý hoặc từ chối ở *Cài đặt → Gửi dữ liệu cho AI nước ngoài*. Không bật
  hộ khách.
- **Nhật ký kiểm toán:** giữ *Cài đặt → Nhật ký*, không xóa – đây là bằng chứng khi có tranh chấp hoặc rò rỉ.
- **Rò rỉ dữ liệu:** báo cơ quan chuyên trách trong 72 giờ (Nghị định 13/2023/NĐ-CP) – quy trình ở
  [so-tay-van-hanh.md](so-tay-van-hanh.md#10-khi-có-rò-rỉ-dữ-liệu).
- **Zalo cá nhân** là kênh không chính thức: khi tư vấn khách, nói rõ rủi ro bị khóa tài khoản và khuyên dùng Zalo OA.
- **Giấy phép AGPL-3.0:** AI Funnel là mã nguồn mở. Nếu agency sửa mã nguồn và cho khách dùng qua mạng, phải công bố mã nguồn đã
  sửa (repo công khai đã đáp ứng). Khách xem ở *Cài đặt → Mã nguồn mở / Giấy phép*.
