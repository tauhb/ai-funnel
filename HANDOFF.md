# HANDOFF – AI Funnel

Bàn giao để làm tiếp trên máy khác mà không mất bối cảnh. Cập nhật: 11/12/2026.

## 1. Dự án là gì

**AI Funnel** là bản Việt hóa (fork) của HyperLevel (`BAISESYSTEMS/GoHyperLevel`, AGPL-3.0) – phần mềm kiểu GoHighLevel:
CRM, hộp tin nhắn đa kênh, phễu/website, workflow, khóa học, webinar, AI agent, bán sub-account cho doanh nghiệp. Mục tiêu:
**bán tại Việt Nam** dưới dạng agency tự host (một VPS, nhiều sub-account), giao diện tiếng Việt, VND, VietQR, Zalo.

- Repo công khai của fork: **https://github.com/tauhb/ai-funnel** (nhánh `main`, mỗi lần đẩy là một commit "snapshot").
- Upstream: `https://github.com/BAISESYSTEMS/GoHyperLevel.git` – **không bao giờ push lên upstream**.
- Stack: Node 22 + TypeScript, server tự viết (`server/`), SQLite, React + Vite (`web/`), vitest (~6.000 test).

## 2. Dựng lại trên máy mới

```bash
git clone https://github.com/tauhb/ai-funnel.git ai-funnel && cd ai-funnel
npm ci
npm run typecheck
```

Chạy bản demo (dữ liệu mẫu, chặn mọi kết nối ra ngoài):

```bash
unset PORT; PGHL_PORT=4700 PGHL_DEMO_MODE=1 PGHL_DATA_DIR=./data-demo PGHL_BASE_URL=http://localhost:5180 \
PGHL_TIMEZONE=Asia/Ho_Chi_Minh npx concurrently -k -n api,web "node --no-warnings --import tsx server/index.ts" \
"npx vite --port 5180 --strictPort"
```

Mở http://localhost:5180. Trong Claude Code desktop, tạo `.claude/launch.json` ở thư mục cha với cấu hình tên `aifunnel-demo` chạy
đúng lệnh trên (máy cũ đặt repo ở `research/GoHyperLevel`, lệnh có `cd research/GoHyperLevel &&` ở đầu). Sau khi sửa code server
phải dừng rồi chạy lại demo; web thì Vite tự nạp lại.

### Lưu ý về lịch sử git

Máy cũ làm trên nhánh `vi-localization` (có đầy đủ lịch sử, tách từ upstream) và đẩy lên `tauhb/ai-funnel` bằng commit snapshot
(chỉ cây thư mục, không mang lịch sử). Trên máy mới, cứ clone `tauhb/ai-funnel` rồi commit/push bình thường lên `main`. Tác giả
commit đẩy lên repo công khai dùng tên **Rainmaker Genius**, email `email@rmk.vn`:

```bash
git config user.name "Rainmaker Genius"; git config user.email "email@rmk.vn"
node scripts/oss-check.mjs      # bắt buộc chạy trước mỗi lần push – quét thông tin riêng tư
git push origin main
```

Muốn kéo cập nhật từ upstream: thêm remote `upstream`, `git fetch upstream`, rồi so sánh/cherry-pick – hai lịch sử không chung gốc
nên không merge thẳng được.

### Thứ KHÔNG nằm trong repo (chép tay nếu cần)

| Thứ | Ở máy cũ | Ghi chú |
| --- | --- | --- |
| Thư mục `research/` ngoài repo | `aifunnel/research/` | `compliance/bao-cao-tuan-thu-vn.md` (báo cáo tuân thủ VN), `revamp/` (đề xuất UX, prototype, ảnh 13 đợt revamp), logo, mẫu hồ sơ/builder |
| Trí nhớ của Claude | `~/.claude/projects/…aifunnel/memory/` | Nội dung chính đã chép vào [mục 6](#6-quy-ước-làm-việc) |
| `vite.trial.config.ts` | gốc repo, chưa commit | Cấu hình thử riêng – **không commit** |
| `data-demo/` | gốc repo | Tự tạo lại khi chạy demo |

## 3. Đã xong (tóm tắt theo mảng)

- **Việt hóa:** giao diện, email, SMS, trang công khai, lỗi server. Nguồn chuỗi là tiếng Đức, dịch ở đầu ra:
  `server/i18n/vi-server*.ts`, `web/src/i18n/legacy/vi-web.json` (chữ trong DOM), `web/src/i18n/{vi,en}/<ns>.ts` qua `useT(ns)`.
  `tests/i18n.test.ts` bắt chuỗi thô trong các namespace "complete" → dùng `t('chuỗi Đức')` + mục trong catalog vi/en.
- **Mặc định VN:** `vi`, VND, `Asia/Ho_Chi_Minh`, `+84`, VAT 10 %, VietQR, ẩn SEPA, thương hiệu "AI Funnel", logo mới.
- **Revamp UX (13 đợt):** khung mới "shell v2" là mặc định – menu 11 mục, màn **Hôm nay**, Agency có khung riêng, Cài đặt 6 nhóm
  dọc có tìm kiếm, chọn ngành ở màn chào mừng. Đề xuất gốc: `research/revamp/DE_XUAT_REVAMP_UX.md`.
- **Tuân thủ pháp lý VN:**
  - Đợt 1, 1b: đồng ý gửi dữ liệu cho AI nước ngoài (chọn cách **xin đồng ý** thay cho lớp ẩn danh PII), ghi chú "trợ lý AI" trên
    tin AI gửi khách, trang `/license` + link "Mã nguồn mở / Giấy phép", tắt push relay về upstream, đồng ý khi đăng ký.
  - Đợt 2 (#7–#13): audit log chỉ-ghi-thêm có chuỗi băm, file riêng tư có link ký 15 phút, khóa dữ liệu ngoài `data/`
    (`PGHL_DATA_KEY_FILE`), cổng tenant cho job nền, Cognee theo tenant, lọc PII trong log, cảnh báo truy vấn thiếu tenant,
    vai trò OWNER/ADMIN/MEMBER + quyền `export`/`bulk_send`. Tài liệu: `docs/tuan-thu-dot2-*.md`.
- **Bán sub-account thủ công** (không cần Stripe): agency tạo sub-account + tài khoản khách, gán gói có "Đã trả đến", tự chuyển
  quá hạn → tạm dừng, nút **Gia hạn**; khách tự quản lý nhân viên; **Quên mật khẩu** (link 30 phút). Test: `tests/sell-by-hand.test.ts`.
- **Hạn mức dung lượng:** mặc định 1 GB / sub-account (`PGHL_SAAS_STORAGE_MB`), cảnh báo 90 %/100 %, chặn tải lên khi đầy
  (`server/modules/storage-quota.ts`). **Video khóa học** chỉ nhúng link YouTube/Vimeo/Bunny (`PGHL_COURSE_VIDEO_UPLOAD=1` để bật lại).
- **Cài đặt/deploy:** `scripts/install.sh`, `docker-compose.yml`, `docs/deploy/*` trỏ về `tauhb/ai-funnel`, build image từ mã nguồn.
- **Kênh Zalo** (commit `e6e2ffc`, `22be201`):
  - `server/modules/zalo-oa.ts` – Zalo OA qua API chính thức: OAuth v4 + PKCE (`/oauth/zalo-oa/return`), tự gia hạn token, webhook
    `/hooks/zalo-oa/<loc>` kiểm chữ ký, gửi tin tư vấn (luật 7 ngày).
  - `server/modules/zalo-personal.ts` – Zalo cá nhân qua thư viện không chính thức `zca-js@2.4.0` (MIT): đăng nhập QR, phiên niêm
    phong, chỉ chat 1-1, giãn nhịp gửi, báo khi Zalo Web chiếm phiên; tắt toàn máy bằng `PGHL_ZALO_PERSONAL=0`.
  - Thẻ cài đặt ở *Cài đặt → Kênh khác*, bộ lọc hộp thư, bước workflow `zalo_send`/`zalo_oa_send`, lọc kênh ở trigger *Nhận tin
    nhắn*, kênh tự trả lời của AI Agent. Test: `tests/channels-zalo.test.ts` (12 test, giả lập thư viện và API).
- **Tài liệu tiếng Việt:** `docs/so-tay-van-hanh.md` (máy chủ), `docs/huong-dan-agency.md` (agency kinh doanh),
  `docs/huong-dan-sub-account.md` (khách dùng). Hướng dẫn kênh Zalo: `docs/channels.md#zalo-oa`, `#zalo`.

## 4. Đang dở / chưa xác minh

| Việc | Trạng thái | Cần làm |
| --- | --- | --- |
| Đẩy tài liệu | Commit `2580236` (sổ tay vận hành) và `6d1bcb9` (hướng dẫn Agency + sub-account), cùng file HANDOFF này **chưa đẩy** lên `tauhb/ai-funnel` lúc viết | Đẩy khi anh đồng ý |
| Zalo OA với tài khoản thật | Chưa thử | Tạo app trên developers.zalo.me, kết nối, nhắn thử. Tài liệu Zalo không ghi rõ định dạng header `X-ZEvent-Signature` (có `mac=` hay không, `timestamp` lấy ở đâu) – code chấp nhận cả hai, cần xác nhận bằng sự kiện thật |
| Zalo cá nhân với tài khoản thật | Chưa quét QR thật (demo chặn mạng). Thư viện sinh QR thật đã kiểm chứng ngoài demo | Quét QR bằng số bán hàng phụ, nhắn qua lại, thử mở Zalo Web để xem báo ngắt |
| Sổ tay vận hành | Lệnh cập nhật/quay lại/khôi phục chưa chạy trên VPS thật; tên volume giả định `gohigh_gohigh-data` | Chạy thử một lần trên VPS rồi sửa sổ tay |
| CI trên `tauhb/ai-funnel` | Chưa xem kết quả các lần đẩy gần nhất | Mở tab Actions |
| Đồng hồ đo dung lượng ở trang gói của khách | Chưa xem bằng mắt (demo không có gói) | Tạo gói thử, gán cho một sub-account, xem *Cài đặt → Gói đang dùng* |

## 5. Việc tiếp theo (đề xuất, theo thứ tự)

1. **Đẩy** các commit tài liệu + HANDOFF; xem CI xanh chưa.
2. **Triển khai VPS thật** theo `docs/so-tay-van-hanh.md` (gợi ý VPS VN dưới 1 triệu: Long Vân C4 ~501.500đ, BNIX 600–750k,
   Viettel T1.Base 05 799k), cấu hình mail hệ thống bằng Resend (sub-account "Hệ thống" + mục *Gửi liên kết email qua*), sao lưu S3.
3. **Thử Zalo OA và Zalo cá nhân với tài khoản thật** (mục 4), sửa chữ ký webhook nếu cần.
4. **Sửa các test docs đang đỏ** (có từ trước, không do Zalo):
   - các trang `docs/tuan-thu-dot2-*.md` chưa được link từ README;
   - biến `PGHL_AUDIT_*`, `PGHL_TENANT_GUARD`, `PGHL_DATA_KEY_FILE` … chưa có trong `.env.example` / `docs/self-hosting.md`;
   - một số route/sub-route chưa được tài liệu nhắc tên; `docs/workflow-actions.md` cần `npm run docs:gen`.
5. **Tuân thủ đợt 3 còn lại** (`research/compliance/bao-cao-tuan-thu-vn.md` §4): dọn thương hiệu (#14 – Android còn ~20 chuỗi
   "HyperLevel"/tiếng Đức, favicon, `gohyperlevel-app`, landing/`competitors.json`). **Không thêm header SPDX** (#15) – anh đã quyết.
   Văn bản pháp lý (điều khoản, chính sách bảo mật, DPA theo luật VN) **cần luật sư** (#5).
6. **AI theo gói cước:** đăng nhập bằng gói ChatGPT (SIWC chính thức) đã có nhưng **tắt khi `PGHL_HOSTED=1`** cho tới khi được
   OpenAI duyệt; Claude chỉ qua bridge cục bộ; Gemini chưa có. Gói cá nhân không bao giờ dùng cho trả lời tự động/workflow.
7. Có thể làm: ZNS (tin mẫu Zalo, thông báo giao dịch theo số điện thoại) – kênh riêng, khác tin tư vấn OA.

## 6. Quy ước làm việc

**Giao tiếp:** tiếng Việt có dấu, xưng "em" gọi "anh"; ngắn gọn, kết quả trước. Hỏi trước khi commit/push/xóa/gửi.

**Code và test**
- Chỉ chạy **typecheck + test liên quan** (`npx vitest run tests/<tên>.test.ts`); toàn bộ ~6.000 test tối đa một lần cuối đợt.
- Test vốn hỏng sẵn (bỏ qua): demo, docker, gaps-sites-marketing, mobile, office-engine, presence, races2, voice, xr-spatial, xss,
  security (ECONNRESET trên macOS), sec-w10-testimonials (EPIPE), bundle-budget, demo revenue, ai-subscriptions, easy-settings,
  ios-pwa, và 5 lỗi trong docs.test (mục 5.4).
- Không dùng prettier mặc định (dự án để dòng rất dài, ví dụ 240). Không thêm header SPDX.
- Thấy chữ tiếng Đức sót ở đâu thì **tự dịch luôn**, không hỏi.
- File được viết tiếng Việt trực tiếp (không qua catalog): `pages/Saas.tsx`, `pages/ChannelSettings.tsx`, `shell2/CourseBuilder.tsx`; các file khác
  dùng `t()`.
- Chỉ dừng server theo PID/cổng, không `killall node`.
- Route chung `/oauth/:provider/callback` (oauth-connect.ts) nuốt mọi `/oauth/<x>/callback` – callback mới phải đặt tên khác
  (vd. `/oauth/zalo-oa/return`).

**Giao diện:** màn phải thoáng – tối đa 3 khối, bảng ≤ 5 cột, một câu ngắn dưới tiêu đề, không khung gợi ý phụ. Qua inspector chưa
đủ: **tự chụp màn hình và xem** trước khi báo xong. Thiết kế mới dùng skill TasteSkill.

**Revamp/đợt lớn:** một phiên làm lần lượt các màn trên một nhánh, một server thử, test cuối đợt – không chạy song song nhiều phiên
(máy từng hết RAM).

**Tuân thủ VN – hai câu tự kiểm trước khi xong việc đụng API/DB/job nền/AI:**
1. Tenant A đoán được ID của tenant B thì có xem/sửa được không? (tenant chỉ lấy từ phiên ở server, mọi truy vấn lọc `location_id`)
2. Dữ liệu cá nhân có đi ra AI nước ngoài khi sub-account chưa đồng ý không? (`server/services/ai-transfer.ts`, `modules/ai-consent.ts`)

Thêm: secret bên thứ ba niêm phong AES-256-GCM (`saveAccount`/`sealSecret`), không log secret/PII, ghi audit log cho hành động
nhạy cảm (kết nối/ngắt kênh, xuất dữ liệu, đổi quyền, đổi gói), giữ LICENSE/NOTICE và link mã nguồn (AGPL §13).

## 7. Bản đồ code hay đụng

| Việc | Chỗ |
| --- | --- |
| Đăng ký module server | `server/modules/index.ts` |
| Khung kênh nhắn tin (lưu tài khoản, nhận/gửi tin, media) | `server/services/channel-kit.ts`; mẫu tham khảo `server/modules/telegram.ts` |
| Gửi tin chung | `POST /api/messages` (`server/modules/conversations.ts`) → `app.services.messageChannels[channel]` |
| AI Agent tự trả lời | `server/modules/agent-custom.ts` (`CHANNELS`) + `web/src/shell2/agents-model.ts` |
| Danh mục bước workflow | `server/services/wfx-catalog.ts`, `web/src/pages/Workflows.tsx` |
| Gói cước, giới hạn | `server/services/saas.ts` (`LIMITS`), `server/modules/saas.ts`, `web/src/pages/Saas.tsx` |
| Menu shell v2 | `web/src/shell2/nav2.ts`, cài đặt `web/src/shell2/settings-model.ts` |
| Thẻ cài đặt kênh | `web/src/pages/ChannelSettings.tsx` |
| Kiểm tài liệu | `scripts/check-docs.mjs` (đọc file đã có trong git – file mới phải `git add` trước khi test) |
