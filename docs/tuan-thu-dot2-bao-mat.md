# Tuân thủ đợt 2: bảo mật và nhật ký

Các thay đổi theo `research/compliance/bao-cao-tuan-thu-vn.md` (Mục 3). Mỗi mục ghi: làm gì, biến môi trường, cách kiểm tra.

## #7. Nhật ký kiểm toán chỉ-ghi-thêm

- Trigger SQLite trên `audit_log` chặn mọi `UPDATE` và `DELETE`. Dòng mới bắt buộc có `hash`, nghĩa là phải ghi qua `writeAudit`.
- Chuỗi băm: mỗi dòng có `prev_hash` và `hash = sha256(prev_hash + nội dung)`. Hai trường chứa dữ liệu cá nhân (`actor`, `summary`) chỉ đi vào chuỗi qua `pii_hash`.
- Kiểm tra chuỗi: `GET /api/admin/audit/verify` (chỉ admin), hoặc gọi hàm `verifyAuditChain`. Kết quả cho biết số dòng đã kiểm, số dòng cũ (có từ trước khi có chuỗi), số dòng đã che, và dòng hỏng đầu tiên nếu có.
- Xóa dữ liệu cá nhân (theo yêu cầu, xóa tenant cloud, xóa người dùng): dòng log được giữ nguyên. Riêng `actor`/`summary` được thay bằng dấu xóa `[gelöscht]`, hiển thị là `[đã xóa]`. Trigger chỉ cho phép đúng thay đổi này, và chuỗi băm vẫn hợp lệ.
  - Vì sao chọn cách này: đây là cách đơn giản nhất đáp ứng được cả hai yêu cầu. Quyền xóa dữ liệu cá nhân không bị cản, vì tên và email biến mất khỏi log. Bằng chứng kiểm toán vẫn còn, vì có hành động, thời điểm, ID, IP và mã băm. Các cột `user_id`, `ip`, `entity_id` vẫn được giữ, coi là dữ liệu bảo mật có thời hạn lưu. **Cần luật sư hoặc chuyên gia ATTT xác nhận.**
- Hạn lưu: `PGHL_AUDIT_RETENTION_DAYS`. Mặc định là 0, tức giữ mãi và không tự xóa. Nếu đặt giá trị, mỗi ngày job sẽ xóa các dòng cũ hơn hạn qua cổng `audit_gate`, rồi tự ghi một dòng `audit.prune` kèm số dòng đã xóa và neo chuỗi mới.
- Bản sao ngoài DB: `PGHL_AUDIT_EXPORT_PATH=/đường/dẫn/audit.jsonl`. Mỗi dòng log được ghi thêm vào tệp JSONL, nên để trên ổ chỉ-ghi-thêm hoặc WORM. Bản sao **không chứa** `actor`/`summary`, chỉ có ID, hành động, IP và mã băm, nên việc xóa dữ liệu cá nhân không cần sửa tệp này.
- Chế độ demo: lệnh reset demo được phép làm trống log, cũng qua cổng `audit_gate`.

## #9. Khóa mã hóa dữ liệu

- Thứ tự đọc khóa: `PGHL_DATA_KEY`, rồi `PGHL_DATA_KEY_FILE` (tệp gắn từ secret manager, nằm ngoài `data/`), rồi `data/data.key` (để tương thích với bản cũ). Nếu đã đặt `PGHL_DATA_KEY_FILE` mà không đọc được tệp, máy chủ dừng khởi động.
- Với bản bán (cloud hoặc `PGHL_PRODUCTION=1`), khi khởi động sẽ có cảnh báo nếu khóa nằm trong thư mục dữ liệu hoặc chưa có khóa riêng.
- Danh sách khóa trong settings được tự niêm phong và che khi trả về, nay thêm: `api_key`, `apiSecret`/`api_secret`, `accessToken`/`access_token`, `refreshToken`/`refresh_token`, `clientSecret`/`client_secret`, `privateKey`/`private_key`, `secretKey`/`secret_key`, `webhookSecret`/`webhook_secret`, `auth_token`.

## #12. Cổng `tenantActive` cho job nền

- `server/services/tenant-gate.ts` có hai hàm: `tenantActive(app, locationId)` và `inactiveLocations(app)`. Ở chế độ cloud, job bỏ qua tenant khi gặp một trong các trường hợp sau:
  - tenant đã xóa (`deleted_at`);
  - hết hạn hoặc chỉ-đọc (`read_only_since`);
  - đã quá ngày xóa (`deletion_at`);
  - bị khóa vì lạm dụng (`cloud_abuse_flags.suspended_at`).
- Ngoài chế độ cloud, cổng không làm gì.
- Hiện đã áp dụng cho job gửi chiến dịch, workflow và hàng đợi đăng mạng xã hội. Job nào gửi ra ngoài thay mặt khách thì nên dùng cổng này.

## #13. Cognee trong production

- Ở chế độ cloud hoặc khi `PGHL_PRODUCTION=1`, Cognee chỉ được dùng khi có ít nhất một trong hai điều kiện:
  - `PGHL_COGNEE_ACCESS_CONTROL=1`, nghĩa là đã xác nhận máy chủ Cognee bật `ENABLE_BACKEND_ACCESS_CONTROL=true`;
  - sub-account có tài khoản Cognee riêng.
- Nếu thiếu cả hai, sub-account được coi là chưa cấu hình Cognee, và log ghi rõ lý do một lần.

## #16. Lọc dữ liệu nhạy cảm trong log lỗi

- `server/core/log-scrub.ts` (`scrub`, `scrubError`, `logError`) ẩn các loại dữ liệu sau:
  - email;
  - SĐT Việt Nam và quốc tế;
  - Bearer/Basic token và JWT;
  - khóa Stripe, OpenAI, Anthropic, GitHub, Slack, Google;
  - các cặp `password=`/`token=`/`api_key=` …;
  - chuỗi hex hoặc base64 dài.
- Đã áp dụng cho: lỗi 500 (kèm request id), job nền, `afterWrite`/`afterRead`, upgrade, `unhandledRejection`, cảnh báo lỗi upstream và phiếu lỗi máy chủ (feedback-capture).

## #17. Cảnh báo kiểu RLS (dev/staging)

- Bật bằng `PGHL_TENANT_GUARD=1`. Cảnh báo luôn tắt khi `PGHL_PRODUCTION=1`.
- Mỗi câu SQL mới được kiểm tra một lần khi prepare. Nếu câu đó chạm bảng có cột `location_id` mà không lọc theo `location_id`, log sẽ có một dòng `[tenant-guard]` kèm dòng code gọi.
- Truy vấn cố ý chạy trên mọi tenant (job nền, công cụ của nhà vận hành) thì thêm chú thích `/* all-tenants */` vào SQL.

## Biến môi trường mới

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PGHL_AUDIT_RETENTION_DAYS` | 0 (giữ mãi) | Hạn lưu nhật ký kiểm toán, tính bằng ngày |
| `PGHL_AUDIT_EXPORT_PATH` | trống | Tệp JSONL chỉ-ghi-thêm, chứa bản sao nhật ký |
| `PGHL_DATA_KEY_FILE` | trống | Tệp chứa khóa dữ liệu (64 ký tự hex), đặt ngoài `data/` |
| `PGHL_COGNEE_ACCESS_CONTROL` | trống | `1` = máy chủ Cognee đã bật kiểm soát truy cập |
| `PGHL_TENANT_GUARD` | trống | `1` = cảnh báo truy vấn thiếu `location_id` (không áp dụng cho production) |

## Kiểm thử

`tests/audit-append-only.test.ts`, `tests/tenant-gate.test.ts`, `tests/log-scrub.test.ts`, `tests/tenant-guard.test.ts`.
