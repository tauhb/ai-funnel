# Cài và bàn giao AI Funnel cho một doanh nghiệp

**Dành cho:** người cài AI Funnel trên VPS của khách rồi bàn giao hẳn, và chủ doanh nghiệp nhận bàn giao · **Cập nhật:** 23/12/2026

Ở kiểu cài này, một máy chủ chỉ phục vụ **một doanh nghiệp**. Không có phần Agency, không tạo được doanh nghiệp thứ hai. Những việc
chủ máy chủ cần làm nằm ở **Cài đặt → Hệ thống**. Sau khi bàn giao, khách giữ mọi thứ: VPS, tên miền, dữ liệu, tài khoản và khóa.

Chỗ cần thay được viết `<như-thế-này>`. Việc vận hành chung (cập nhật, sự cố, khôi phục) xem [so-tay-van-hanh.md](so-tay-van-hanh.md).

## 1. Khách chuẩn bị

Khách tự đứng tên và tự trả tiền cho từng dịch vụ; người cài không mở hộ bằng tài khoản của mình.

- [ ] **VPS Linux** (Ubuntu 22.04/24.04), quyền root, đã cài Docker và Git, mở cổng 80 và 443.
- [ ] **Tên miền** cho app, ví dụ `app.<ten-mien>.vn`, có bản ghi `A` trỏ về IP của VPS.
- [ ] **Dịch vụ gửi email** (khuyên dùng Resend), tên miền gửi đã xác thực SPF và DKIM.
- [ ] **Kho lưu trữ S3** để cất bản sao lưu ngoài máy chủ. Không bắt buộc nhưng nên có.
- [ ] **Trình quản lý mật khẩu** của khách để cất khóa.
- [ ] Quyền vào VPS cho người cài: thêm **khóa SSH riêng** của người cài, không đưa mật khẩu root. Khóa này sẽ bị gỡ ở [mục 4](#4-thu-hồi-quyền-của-người-cài).

## 2. Cài đặt

Chọn một **phiên bản cố định** trong [danh sách phiên bản](https://github.com/tauhb/ai-funnel/tags), không cài theo `main`: `main`
thay đổi hằng ngày, còn phiên bản cố định thì khách nhận đúng bản đã được kiểm tra. Trên VPS, chạy với quyền root:

```bash
export GOHIGH_REF=<phien-ban>
curl -fsSL "https://raw.githubusercontent.com/tauhb/ai-funnel/$GOHIGH_REF/scripts/install.sh" | GOHIGH_SINGLE=1 bash
```

Trả lời các câu hỏi:

| Câu hỏi | Trả lời |
| --- | --- |
| Domain | `app.<ten-mien>.vn` |
| Admin e-mail | Email của **chủ doanh nghiệp**, không phải của người cài |
| Company name | Tên doanh nghiệp |
| Only for this one business …? | `y` |

**Kết quả đúng:** script in địa chỉ, email và mật khẩu tạm. Đăng nhập vào thẳng trang **Hôm nay**, không có mục Agency.
`https://app.<ten-mien>.vn/healthz?strict=1` trả về `ok`.

Bộ cài ghi hai dòng vào `/opt/gohigh/.env`: `PGHL_SINGLE_BUSINESS=1` và `GOHIGH_REF=<phien-ban>`. Nhờ dòng thứ hai, chạy lại bộ cài
vẫn giữ đúng phiên bản đó.

### Cấu hình trước khi giao

1. **Mail hệ thống:** **Cài đặt → Email và SMS gửi đi**, chọn Resend, dán API key, đặt địa chỉ gửi, bấm gửi thử. Sau đó vào
   **Cài đặt → Hệ thống → Thương hiệu và tên miền → Trang đăng nhập**, phần *Cách đăng nhập*, chọn doanh nghiệp ở mục
   *Gửi liên kết email qua*. Thử "Quên mật khẩu" và chắc chắn mail tới nơi.
2. **Thương hiệu:** tên, logo và màu ở **Cài đặt → Hệ thống → Thương hiệu và tên miền**.
3. **Sao lưu ngoài máy chủ:** làm theo [mục 3.2 của sổ tay](so-tay-van-hanh.md#32-sao-lưu-ra-ngoài-máy-chủ), dùng kho S3 của khách.
4. **Giám sát:** làm theo [mục 3.3 của sổ tay](so-tay-van-hanh.md#33-giám-sát), cảnh báo gửi về khách.

## 3. Khách nhận bàn giao

Khách tự làm, người cài ngồi cùng:

- [ ] Đăng nhập bằng mật khẩu tạm, rồi đổi ngay ở **Cài đặt → Đội ngũ → Tài khoản của tôi → Đổi mật khẩu**. Các thiết bị khác tự bị đăng xuất.
- [ ] Bật bảo mật hai lớp cũng ở trang đó và cất mã dự phòng.
- [ ] Xóa dòng `PGHL_ADMIN_PASSWORD` trong `/opt/gohigh/.env` (chỉ dùng cho lần khởi động đầu tiên).
- [ ] Cất vào trình quản lý mật khẩu: dòng `PGHL_SECRET` và dòng `PGHL_BACKUP_KEY` (nếu có) trong `/opt/gohigh/.env`. **Mất
      `PGHL_BACKUP_KEY` thì không mở được bản sao lưu.** Mất `PGHL_SECRET` thì khi chuyển máy chủ phải nhập lại mọi khóa kết nối.
- [ ] Mở **Cài đặt → Hệ thống → Sao lưu**, bấm **Tải xuống ngay** và thấy tệp về máy.
- [ ] Mời nhân viên ở **Cài đặt → Đội ngũ → Nhân viên và quyền**.

## 4. Thu hồi quyền của người cài

Làm sau cùng, khi khách đã tự đăng nhập được cả app lẫn VPS:

- [ ] **App:** trong **Cài đặt → Đội ngũ → Nhân viên và quyền** không còn tài khoản nào của người cài.
- [ ] **Khóa API:** ở **Cài đặt → Hệ thống → Dịch vụ và khóa kết nối → API & MCP** và **Công cụ AI**, xóa mọi khóa người cài đã tạo để thử.
- [ ] **VPS:** gỡ khóa SSH của người cài khỏi `/root/.ssh/authorized_keys`, đổi mật khẩu root nếu từng chia sẻ.
- [ ] **Dịch vụ ngoài** (tên miền, Resend, S3, Meta, Zalo): gỡ người cài khỏi danh sách thành viên. Khóa nào người cài đã nhìn thấy
      thì tạo khóa mới rồi dán lại.
- [ ] **Người cài** xóa mọi bản sao `.env`, mật khẩu tạm và bản sao lưu trên máy mình.

**Kết quả đúng:** người cài không còn vào được app, VPS hay dịch vụ nào. Từ lúc này người cài không xem được dữ liệu và cũng không hỗ
trợ được nếu khách chưa cấp lại quyền.

## 5. Cập nhật về sau

Khách tự quyết định khi nào cập nhật. **Chụp lại dữ liệu trước** theo [mục 6 của sổ tay](so-tay-van-hanh.md#6-cập-nhật-phiên-bản), rồi:

```bash
cd /opt/gohigh && GOHIGH_REF=<phien-ban-moi> bash scripts/install.sh
```

Phiên bản mới được ghi lại vào `.env`. Chạy `bash scripts/install.sh` không kèm `GOHIGH_REF` thì cài lại đúng phiên bản đang dùng.
Nếu lỗi: làm [Quay lại bản cũ](so-tay-van-hanh.md#quay-lại-bản-cũ) và sửa dòng `GOHIGH_REF` trong `.env` về phiên bản cũ.

## 6. Cần hỗ trợ lại

Khách tạo tài khoản tạm cho người hỗ trợ ở **Cài đặt → Đội ngũ → Nhân viên và quyền**, hoặc thêm khóa SSH của họ, rồi gỡ ngay khi xong việc. Mọi thao tác
trong app được ghi ở **Cài đặt → Hệ thống → Máy chủ và nhật ký → Nhật ký**.

AI Funnel là phần mềm mã nguồn mở theo giấy phép AGPL-3.0. Khách nhận bàn giao có quyền xem, sửa và chuyển cho người khác bảo trì;
mã nguồn ở mục **Mã nguồn mở · Giấy phép** trong menu tài khoản. Người cài giữ nguyên mục này.

## 7. Biên bản bàn giao

| Nội dung | Ghi nhận |
| --- | --- |
| Doanh nghiệp, địa chỉ app | |
| Phiên bản đã cài (`GOHIGH_REF`) | |
| Đã đổi mật khẩu, bật bảo mật hai lớp | |
| Đã cất `PGHL_SECRET` và `PGHL_BACKUP_KEY` | |
| Đã tải thử bản sao lưu | |
| Đã thu hồi quyền của người cài (app, VPS, dịch vụ ngoài) | |
| Ngày, người giao, người nhận | |
