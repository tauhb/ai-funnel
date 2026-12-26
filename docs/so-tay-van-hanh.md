# Sổ tay vận hành AI Funnel

**Dành cho:** agency tự chạy AI Funnel trên VPS của mình · **Người phụ trách:** quản trị viên agency
**Tần suất:** cài một lần, rồi theo lịch ở [mục 7](#7-việc-định-kỳ) · **Cập nhật:** 09/12/2026

Phần kinh doanh của agency: [huong-dan-agency.md](huong-dan-agency.md); khách dùng ra sao: [huong-dan-sub-account.md](huong-dan-sub-account.md).
Cài cho đúng một doanh nghiệp trên VPS của họ rồi bàn giao: [ban-giao-mot-doanh-nghiep.md](ban-giao-mot-doanh-nghiep.md).

Sổ tay này đi từ lúc thuê máy chủ đến lúc có khách dùng, kèm việc định kỳ và cách xử lý khi có sự cố. Lệnh nào cũng chạy được
nguyên văn; chỗ cần thay được viết `<như-thế-này>`. Tài liệu kỹ thuật đầy đủ (tiếng Anh) ở [self-hosting.md](self-hosting.md),
[backups.md](backups.md) và [incident-runbook.md](incident-runbook.md).

## 1. Chuẩn bị

- [ ] **VPS Linux** (Ubuntu 22.04/24.04), quyền root, cài sẵn Docker. Cho khoảng 200 sub-account: 4 vCPU, 8 GB RAM, SSD 100 GB
      trở lên (ví dụ Long Vân, BNIX, Viettel IDC – dưới 1 triệu đồng/tháng). Mỗi sub-account mặc định có 1 GB lưu trữ, nên 200
      sub-account dùng hết thì cần khoảng 200 GB – theo dõi ở [mục 7](#7-việc-định-kỳ).
- [ ] **Tên miền** cho app, ví dụ `app.<ten-mien>.vn`, có bản ghi `A` trỏ về IP của VPS (đặt TTL thấp, 300 giây).
- [ ] **Dịch vụ gửi email** cho mail hệ thống (đăng nhập, đặt lại mật khẩu, thông báo): khuyên dùng **Resend**, tên miền gửi đã xác
      thực SPF và DKIM.
- [ ] **Kho lưu trữ S3** cho sao lưu ngoài máy chủ (Backblaze B2, Cloudflare R2, Hetzner, MinIO …) – không bắt buộc nhưng nên có.
- [ ] Một **nơi cất giấu khóa** ngoài máy chủ (trình quản lý mật khẩu của agency): mật khẩu admin, `PGHL_SECRET`, khóa sao lưu.

## 2. Cài đặt lần đầu

### Bước 1: Chạy lệnh cài

```bash
curl -fsSL https://raw.githubusercontent.com/tauhb/ai-funnel/main/scripts/install.sh | bash
```

Script hỏi tên miền và email admin, tạo mật khẩu admin và `PGHL_SECRET`, ghi `/opt/gohigh/.env`, dựng image từ mã nguồn (vài
phút) và chạy AI Funnel cùng Caddy (HTTPS tự động).

**Kết quả đúng:** cuối cùng script in địa chỉ, email và mật khẩu admin.
**Nếu lỗi:** xem log bằng `cd /opt/gohigh && docker compose logs -f gohigh`; hay gặp nhất là DNS chưa trỏ về máy chủ (Caddy không lấy
được chứng chỉ) hoặc cổng 80/443 bị tường lửa chặn.

### Bước 2: Cất khóa

Chép mật khẩu admin và dòng `PGHL_SECRET` trong `/opt/gohigh/.env` vào nơi cất khóa. **Không bao giờ đổi `PGHL_SECRET` về sau** –
link hủy đăng ký, khảo sát và theo dõi cũ sẽ hỏng.

### Bước 3: Đăng nhập và kiểm tra

Mở `https://app.<ten-mien>.vn`, đăng nhập, rồi mở `https://app.<ten-mien>.vn/healthz?strict=1`.

**Kết quả đúng:** trang `healthz` trả về `ok`. Giao diện tiếng Việt, tiền tệ VND, múi giờ Việt Nam, đầu số `+84`, VAT 10 % là mặc
định – không cần đặt gì thêm.

## 3. Cấu hình ngay sau khi cài

### 3.1 Mail hệ thống (của agency)

Mail hệ thống gửi đi bằng cấu hình email của **một sub-account**; khách hàng thì tự kết nối email riêng để làm marketing
([mục 5](#5-kết-nối-kênh-cho-khách)).

1. Tạo một sub-account riêng cho agency, ví dụ "Hệ thống".
2. Trong sub-account đó: **Cài đặt → Email và SMS gửi đi** → chọn Resend → dán API key → địa chỉ gửi `no-reply@<ten-mien>.vn`.
   Bấm gửi thử.
3. Trong cài đặt đăng nhập của agency, mục **Gửi liên kết email qua**, chọn sub-account "Hệ thống".

**Kết quả đúng:** chức năng "Quên mật khẩu" gửi được mail thật. **Nếu không có mail:** khi chưa có nhà cung cấp, AI Funnel chỉ ghi
mail vào nhật ký chứ không gửi – kiểm tra lại bước 2 và bản ghi SPF/DKIM của tên miền.

### 3.2 Sao lưu ra ngoài máy chủ

AI Funnel tự sao lưu mỗi ngày vào `data/backups/` (giữ 14 bản) – nhưng bản đó nằm cùng ổ đĩa. Thêm vào `/opt/gohigh/.env`:

```bash
PGHL_BACKUP_S3_ENDPOINT=<https://dia-chi-s3>
PGHL_BACKUP_S3_BUCKET=<ten-bucket>
PGHL_BACKUP_S3_ACCESS_KEY=<access-key>
PGHL_BACKUP_S3_SECRET_KEY=<secret-key>
PGHL_BACKUP_KEY=<ket-qua-cua-lenh: openssl rand -hex 32>
```

Rồi `cd /opt/gohigh && docker compose --profile caddy up -d`. Từ đó: sao lưu mã hóa mỗi giờ (cơ sở dữ liệu và tệp tải lên), giữ
48 bản theo giờ / 14 theo ngày / 6 theo tháng, mỗi tháng tự thử khôi phục một lần.

**Cất `PGHL_BACKUP_KEY` ở nơi cất khóa** – mất khóa này là bản sao lưu vô dụng.

### 3.3 Giám sát

- Tạo một monitor HTTP (UptimeRobot, Better Stack hoặc Uptime Kuma) tới `https://app.<ten-mien>.vn/healthz?strict=1`, 5 phút một
  lần. Bản `strict` kiểm tra cả cơ sở dữ liệu, dung lượng đĩa, bộ lập lịch và tuổi của bản sao lưu.
- Trong app, mục **Vận hành: Sao lưu, Nhật ký, Sự cố** của agency: bật cảnh báo qua email/push/webhook, xem trạng thái sao lưu.

### 3.4 Bật tắt tính năng cho cả máy chủ

| Biến trong `.env` | Mặc định | Khi nào đổi |
| --- | --- | --- |
| `PGHL_SAAS_STORAGE_MB` | `1024` (1 GB mỗi sub-account) | Muốn hạn mức mặc định khác; `0` = không giới hạn |
| `PGHL_COURSE_VIDEO_UPLOAD` | tắt – bài học nhúng YouTube, Vimeo, Bunny | `1` nếu chấp nhận lưu video khóa học trên VPS (tốn đĩa và băng thông) |
| `PGHL_ZALO_PERSONAL` | bật | `0` nếu agency không muốn cho khách dùng Zalo cá nhân ([mục 5](#5-kết-nối-kênh-cho-khách)) |

Sau khi sửa `.env`: `cd /opt/gohigh && docker compose --profile caddy up -d`.

## 4. Tạo và bán sub-account

1. **Gói cước:** vào mục SaaS của agency, tạo gói với giới hạn (số khách hàng, email, dung lượng …). Ô *Dung lượng (MB)* để trống
   thì dùng mặc định 1024 MB. Khi vượt hạn mức: *chặn lại* hoặc *tính thêm tiền (Stripe)*.
2. **Tạo sub-account** cho khách, gắn gói, mời chủ doanh nghiệp vào bằng email (mail mời đi qua mail hệ thống ở 3.1).
3. Khi khách dùng 90 % và 100 % dung lượng, đội của sub-account đó nhận cảnh báo (email và push); agency theo dõi ở [mục 7](#7-việc-định-kỳ). Sub-account của chính agency không bị giới hạn. Ở 100 %, việc tải tệp lên bị chặn với thông
   báo tiếng Việt cho tới khi xóa bớt hoặc nâng gói.

## 5. Kết nối kênh cho khách

Mỗi sub-account tự kết nối kênh của mình ở **Cài đặt → Kênh liên lạc** và **Cài đặt → Kênh khác**. Khóa, token được mã hóa khi lưu
và không bao giờ hiện lại.

| Kênh | Khách cần chuẩn bị | Lưu ý vận hành |
| --- | --- | --- |
| Email marketing | Tài khoản Resend (hoặc Postmark, SES, Brevo, Mailgun) hay hộp thư Gmail/Outlook | Mỗi khách gửi bằng tên miền của họ, không dùng chung mail hệ thống |
| Facebook, Instagram, WhatsApp | Trang/tài khoản doanh nghiệp trên Meta | Xem [meta-channels.md](meta-channels.md) |
| **Zalo OA** | App trên developers.zalo.me liên kết OA: App ID, Secret Key, OA Secret Key | Dán Callback URL và Webhook URL hiện trên thẻ cài đặt vào app Zalo, bật các sự kiện "người dùng gửi tin", rồi bấm **Kết nối OA**. Chỉ trả lời được trong 7 ngày kể từ lần khách nhắn (miễn phí trong 48 giờ) |
| **Zalo cá nhân** | Điện thoại có Zalo, nên dùng số bán hàng riêng | Khách phải tích "đã hiểu rủi ro" rồi quét QR. **Không chính thức – Zalo có thể khóa tài khoản.** Mở Zalo Web/Zalo PC ở nơi khác sẽ làm mất kết nối; bấm **Kết nối lại** |
| Telegram | Bot từ @BotFather | Dán token, bấm đặt webhook |
| Live chat website | – | Gắn đoạn mã chat vào website |

Hướng dẫn chi tiết từng kênh: [channels.md](channels.md). Mọi kênh đổ về một hộp **Tin nhắn**, dùng được trong workflow
(trigger *Nhận tin nhắn* lọc theo kênh, các bước gửi tin) và cho AI Agent tự trả lời.

## 6. Cập nhật phiên bản

Nên làm ngoài giờ cao điểm (tối hoặc cuối tuần), mỗi tháng một lần hoặc khi có bản vá bảo mật.

### Bước 1: Chụp lại dữ liệu trước khi cập nhật

Cập nhật có thể nâng cấp cơ sở dữ liệu và không quay ngược được, nên chụp lại toàn bộ dữ liệu trước:

```bash
cd /opt/gohigh
docker volume ls | grep gohigh-data          # tên volume, thường là gohigh_gohigh-data
docker compose stop gohigh
docker run --rm -v gohigh_gohigh-data:/data -v /root:/bk alpine tar czf /bk/truoc-cap-nhat-$(date +%F).tgz -C /data .
docker compose start gohigh
```

**Kết quả đúng:** có tệp `/root/truoc-cap-nhat-<ngày>.tgz`. App ngừng khoảng một phút.

### Bước 2: Cập nhật

```bash
cd /opt/gohigh && bash scripts/install.sh
```

Script kéo mã mới, dựng lại image và khởi động lại. Nâng cấp cơ sở dữ liệu tự chạy khi khởi động.

**Kết quả đúng:** `https://app.<ten-mien>.vn/healthz?strict=1` trả về `ok`, đăng nhập được, mở thử Tin nhắn và một workflow.
**Nếu lỗi:** làm [Quay lại bản cũ](#quay-lại-bản-cũ).

### Quay lại bản cũ

```bash
cd /opt/gohigh
git fetch --depth 20 origin && git log --oneline -10       # chọn mã commit trước lần cập nhật
git checkout <ma-commit-cu>
docker compose stop gohigh
docker run --rm -v gohigh_gohigh-data:/data -v /root:/bk alpine sh -c 'find /data -mindepth 1 -delete && tar xzf /bk/truoc-cap-nhat-<ngay>.tgz -C /data'
docker compose --profile caddy up -d --build
```

Dữ liệu phát sinh giữa lúc chụp và lúc quay lại sẽ mất – báo khách nếu khoảng đó dài.

## 7. Việc định kỳ

| Khi nào | Việc | Bình thường trông thế nào |
| --- | --- | --- |
| Hằng ngày (tự động) | Monitor `healthz` | Không có cảnh báo |
| Hằng tuần | Mục *Vận hành* của agency: sao lưu gần nhất, lỗi gửi mail, lỗi kênh | Sao lưu dưới 1 giờ tuổi, không có lỗi lặp lại |
| Hằng tuần | Dung lượng đĩa: `df -h /` trên VPS | Còn trống trên 25 % |
| Hằng tháng | Kết quả tự thử khôi phục sao lưu (cảnh báo nếu hỏng) | Thành công |
| Hằng tháng | Cập nhật phiên bản ([mục 6](#6-cập-nhật-phiên-bản)) | `healthz` = `ok` sau cập nhật |
| Hằng tháng | Sub-account gần chạm hạn mức dung lượng, gói cước sắp hết hạn | Liên hệ khách trước khi bị chặn |
| Mỗi 3 tháng | Zalo OA của khách: OA không dùng 3 tháng thì token hết hạn, phải bấm **Kết nối OA** lại | Thẻ Zalo OA không báo lỗi token |
| Mỗi 6 tháng | Thử khôi phục bằng tay vào thư mục riêng ([mục 9](#9-khôi-phục-dữ-liệu)) | Có cơ sở dữ liệu kiểm tra được |

## 8. Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
| --- | --- | --- |
| Web không vào được, `healthz` không phản hồi | Container dừng, VPS hết RAM hoặc khởi động lại | `cd /opt/gohigh && docker compose ps`, rồi `docker compose --profile caddy up -d`; xem `docker compose logs --tail 200 gohigh` |
| Trình duyệt báo lỗi chứng chỉ | DNS sai hoặc cổng 80 bị chặn nên Caddy không gia hạn được | Kiểm tra bản ghi `A`, mở cổng 80/443, `docker compose logs caddy` |
| `healthz?strict=1` báo đĩa | Ổ gần đầy (tệp tải lên, sao lưu, log Docker) | `df -h`, `docker system prune` (xóa image cũ), giảm `PGHL_BACKUP_KEEP`, nâng ổ đĩa |
| `healthz?strict=1` báo sao lưu cũ | Sai khóa S3 hoặc bucket | Mục *Vận hành* xem lỗi, sửa `PGHL_BACKUP_S3_*` |
| Không ai nhận được mail đăng nhập/quên mật khẩu | Mail hệ thống chưa cấu hình hoặc tên miền chưa xác thực | Làm lại [3.1](#31-mail-hệ-thống-của-agency); kiểm tra nhật ký trên Resend |
| Khách báo "Zalo mất kết nối" | Mở Zalo Web/PC ở nơi khác, hoặc Zalo đã đăng xuất phiên | Khách bấm **Kết nối lại**; nếu báo phiên hết hạn thì quét QR lại |
| Zalo OA không nhận tin | Webhook chưa bật sự kiện, sai OA Secret Key, hoặc token hết hạn | Kiểm tra Webhook URL và sự kiện trên developers.zalo.me, nhập lại OA Secret Key, bấm **Kết nối lại OA** |
| Zalo OA gửi lỗi "quá 7 ngày" | Đúng quy định của Zalo | Chờ khách nhắn lại, hoặc dùng kênh khác |
| Khách không tải được tệp lên (báo đầy dung lượng) | Chạm hạn mức gói | Khách xóa bớt tệp, hoặc nâng gói / tăng *Dung lượng (MB)* |
| AI Agent không tự trả lời | Kênh chưa được chọn trong phần tự trả lời của agent, hoặc agent đang ở chế độ nháp | Mở agent, chọn kênh, chuyển sang gửi tự động |

## 9. Khôi phục dữ liệu

Khôi phục **không bao giờ đụng vào cơ sở dữ liệu đang chạy** – nó ghi một bản đã kiểm tra vào thư mục riêng:

```bash
cd /opt/gohigh
docker compose run --rm gohigh node dist-server/server/cli/backup-restore.js --list
docker compose run --rm gohigh node dist-server/server/cli/backup-restore.js latest --files --to /data/restore
```

Rồi dừng app, thay `pghl.db` và các thư mục tệp bằng bản trong `/data/restore`, khởi động lại, kiểm tra `healthz?strict=1` và mở
vài khách hàng. Khôi phục sang **máy chủ mới**: cài như [mục 2](#2-cài-đặt-lần-đầu) với cùng `.env` (lấy `PGHL_SECRET`,
`PGHL_BACKUP_*` từ nơi cất khóa), khôi phục, rồi trỏ DNS sang. Chi tiết: [backups.md](backups.md#restore).

## 10. Khi có rò rỉ dữ liệu

Theo Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân, agency phải báo cơ quan chuyên trách trong 72 giờ kể từ khi phát hiện. Làm theo
[incident-runbook.md](incident-runbook.md): khoanh vùng, đổi khóa (`rotate-secret`), xem nhật ký kiểm toán (audit log) để biết ai
đã truy cập gì, khôi phục nếu cần, báo khách bị ảnh hưởng.

## 11. Leo thang

| Tình huống | Liên hệ | Cách liên hệ |
| --- | --- | --- |
| App ngừng quá 30 phút, không tự xử lý được | Người phụ trách kỹ thuật của agency | Điện thoại |
| VPS hỏng phần cứng, mất mạng | Nhà cung cấp VPS | Ticket hỗ trợ của nhà cung cấp |
| Nghi rò rỉ dữ liệu | Chủ agency + người phụ trách kỹ thuật | Gọi ngay, rồi làm [mục 10](#10-khi-có-rò-rỉ-dữ-liệu) |
| Lỗi phần mềm lặp lại | Báo lỗi ở repo [tauhb/ai-funnel](https://github.com/tauhb/ai-funnel/issues) | GitHub Issues, kèm log (`docker compose logs --tail 200 gohigh`) |

Điền tên và số điện thoại thật vào bảng này sau khi in.

## 12. Nhật ký vận hành

| Ngày | Người làm | Việc | Ghi chú |
| --- | --- | --- | --- |
| | | | |
