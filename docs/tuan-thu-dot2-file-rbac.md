# Tuân thủ đợt 2: file riêng tư (#8) và phân quyền OWNER/ADMIN/MEMBER (#11)

Tham chiếu: báo cáo tuân thủ, mục 1.4b, 3.3 và bảng đợt 2.

## #8 — File riêng tư

**Mô hình.** Bảng `uploads` (thư viện media) có thêm cột `visibility`:

- `public` (mặc định, giữ nguyên như cũ): ảnh dùng trong phễu, website, email. Link `/uploads/<file>` vĩnh viễn, `cache-control: public`.
- `private`: tài liệu, file đính kèm bản ghi. Chỉ trả về khi:
  - người hỏi đã đăng nhập (cookie phiên) và có quyền vào tài khoản con của file, hoặc gửi khóa API của đúng tài khoản con đó; hoặc
  - link có token HMAC ngắn hạn `?t=<hết hạn>.<chữ ký>`, sống **15 phút** (`server/core/private-files.ts`).
  - Header luôn là `cache-control: private, no-store`, `referrer-policy: no-referrer`.

**Mã trả về.** Không đăng nhập, không token → 401. Đăng nhập của tenant khác → 404 (không lộ là file có tồn tại). Token hết hạn hoặc sai → 403.

**File nào thành riêng tư.**

| Nguồn | Cách |
|---|---|
| Trường kiểu "file" của bản ghi (object-schema) | Server tự đặt `private` khi file được gắn vào bản ghi |
| File tải về của bài học (khóa học) | Server tự đặt `private` khi lưu bài học; cổng thành viên vẫn phục vụ sau khi kiểm tra đăng nhập |
| Tài liệu trong Wiki (PDF, Office, CSV, ZIP) | `private` ngay khi tải lên; ảnh Wiki vẫn `public` |
| `POST /api/uploads` | Nhận `visibility: 'private'`; màn ObjectKit gửi sẵn |
| `PATCH /api/uploads/:id` | Đổi `visibility` của một file có sẵn |

**Link đã ký khi trả bản ghi.** Bộ lọc kết quả (core.ts) tìm các khóa `url` trỏ tới `/uploads/<file>` trong mọi câu trả lời GET của tài khoản con; nếu file là `private` thì gắn thêm `?t=…`. Màn hình trong app vẫn mở được link gốc nhờ cookie.

**Đóng các đường phụ.** `/uploads-opt/:w/:file` (ảnh thu nhỏ) và icon PWA không phục vụ file `private`. Bản sao nội dung giữa tài khoản con giữ nguyên `visibility`.

**Các kho file riêng khác** (tài liệu liên hệ, file form, chat nội bộ, đính kèm task, chứng từ kế toán, file agent, góp ý) vốn đã đi qua route có xác thực; nay header đổi từ `private, max-age=…` sang `private, no-store`.

**Migration.** `core` `006-upload-visibility`: `ALTER TABLE uploads ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'`. File cũ giữ `public` để link trong phễu/email không gãy. File đính kèm bản ghi và file bài học cũ sẽ chuyển sang `private` khi bản ghi/bài học được lưu lại; muốn chuyển ngay thì dùng `PATCH /api/uploads/:id`.

**Giới hạn đã biết.** Trang Wiki chia sẻ công khai có link tới tài liệu (không phải ảnh) sẽ yêu cầu đăng nhập.

## #11 — OWNER / ADMIN / MEMBER

**Ánh xạ** (giữ mô hình nội bộ, `server/core/permissions.ts` → `tenantRole()`):

| Vai trò | Điều kiện | Nhãn tiếng Việt |
|---|---|---|
| OWNER | `cloud_members.role = 'owner'`, hoặc `users.role = 'admin'` (quản trị instance) | Chủ sở hữu |
| ADMIN | thành viên có mọi khu vực (`permissions = null`) hoặc có khu vực `settings` | Quản trị viên |
| MEMBER | thành viên có danh sách khu vực thu hẹp, không có `settings` | Thành viên |

**Quyền riêng** (`CAPABILITIES`), lưu chung danh sách `users.permissions`:

- `export`: mọi file CSV/Excel dưới `/api/…`, `/api/sheets/export`, xuất dữ liệu cá nhân của liên hệ (`privacy-export`, `consent/export.pdf`), xuất cộng đồng, DATEV/kế toán VN.
- `bulk_send`: gửi/gửi lại/chọn thắng A/B của chiến dịch (email, SMS, WhatsApp), broadcast cộng đồng, yêu cầu đánh giá hàng loạt, gửi khảo sát NPS.

OWNER và ADMIN luôn có. MEMBER chỉ có khi được cấp. Kiểm tra ở server bằng guard trong `server/modules/agency.ts` (`capabilityFor()` + `hasCapability()`), trả 403 "Keine Berechtigung für …" (đã dịch vi/en). Khóa API không gắn người dùng vẫn có quyền như cả tài khoản con (như trước).

**Lời mời mặc định là MEMBER.**

- Cloud (`POST /api/cloud/team`): mặc định mọi khu vực trừ `settings` và `personal`, không có `export`/`bulk_send`. Gửi `role: 'admin'` để mời ADMIN. `PATCH /api/cloud/team/:id` nhận `role: 'admin' | 'member'`.
- Màn "Nhân viên và quyền" (shell v2) và tab Team cổ điển: người mới bắt đầu với danh sách khu vực của MEMBER. API `POST /api/users` giữ nguyên hành vi cũ để tương thích.

**Giao diện.** `userOut` và danh sách team cloud trả thêm `tenant_role`. Tab Team cổ điển và màn Cloud Team hiện nhãn qua `t('Inhaber:in' | 'Admin' | 'Mitglied')` (bản dịch ở `web/src/i18n/vi|en/settings.ts`). Shell v2 dùng `ROLE_VI`. Có thêm công tắc "Xuất dữ liệu" và "Gửi hàng loạt" cho MEMBER.

## Test

`tests/private-files-rbac.test.ts`: file riêng tư không đăng nhập → 401, tenant khác → 404, token hết hạn → 403, link ký → 200, ảnh công khai giữ nguyên; MEMBER export → 403, MEMBER bulk send → 403, MEMBER được cấp export → 200, ADMIN/OWNER export → 200.
