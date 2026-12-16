import type { Subprocessor } from './ai-transfer.js';

/**
 * AI Funnel – the public list of sub-processors (mail delivery, AI providers abroad) (/legal/subprocessors), linked from the optional AI box at signup, the consent
 * screen and the one-time question. The rows come from the provider catalogue (services/ai-transfer.ts `subprocessors`), so a new provider
 * abroad appears here without editing this page. Same look as /license (services/license-info.ts).
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function subprocessorsPage(o: { brand: string; list: Subprocessor[]; integrations: string; email: string; emailSenders: { name: string; country: string }[]; version: string }): string {
  const lead = o.list.slice(0, 4);
  const rest = o.list.slice(4);
  const row = (s: { name: string; country: string }) => `<tr><td>${esc(s.name)}</td><td>${esc(s.country)}</td></tr>`;
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bên xử lý phụ – ${esc(o.brand)}</title>
<style>
:root{--bg:#f7f6f2;--panel:#fff;--text:#1f2a24;--muted:#5f6b64;--line:#e3e1d8;--brand:#2f6b4f}
@media (prefers-color-scheme:dark){:root{--bg:#141815;--panel:#1c211d;--text:#e8ece9;--muted:#9aa59e;--line:#2c332e;--brand:#7cc4a0}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:32px 16px 64px}h1{font-size:1.7em;margin:0 0 6px}h2{font-size:1.1em;margin:0 0 8px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px 20px;margin:16px 0}
p{margin:6px 0}.muted{color:var(--muted)}a{color:var(--brand)}
table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:8px 6px;border-bottom:1px solid var(--line)}th{color:var(--muted);font-weight:600;font-size:.9em}
tr:last-child td{border-bottom:0}details summary{cursor:pointer;font-weight:600;margin:4px 0 8px}
</style></head><body><main>
<h1>Bên xử lý phụ</h1>
<p class="muted">Các nhà cung cấp gửi email và nhà cung cấp AI mà ${esc(o.brand)} có thể chuyển dữ liệu tới để xử lý thay doanh nghiệp. Nhà cung cấp AI ở nước ngoài chỉ nhận dữ liệu khi doanh nghiệp đã đồng ý.</p>
<div class="card">
<h2>Gửi email</h2>
<p>${esc(o.email)}</p>
<table><thead><tr><th>Nhà cung cấp</th><th>Nơi xử lý</th></tr></thead><tbody>${o.emailSenders.map(row).join('')}</tbody></table>
</div>
<div class="card">
<h2>Nhà cung cấp AI chính</h2>
<table><thead><tr><th>Nhà cung cấp</th><th>Nơi xử lý</th></tr></thead><tbody>${lead.map(row).join('')}</tbody></table>
</div>
${
  rest.length
    ? `<div class="card"><details><summary>Các nhà cung cấp AI khác doanh nghiệp có thể chọn (${rest.length})</summary>
<table><thead><tr><th>Nhà cung cấp</th><th>Nơi xử lý</th></tr></thead><tbody>${rest.map(row).join('')}</tbody></table></details>
<p class="muted">Chỉ dùng khi doanh nghiệp tự chọn và kết nối nhà cung cấp đó.</p></div>`
    : ''
}
<div class="card">
<h2>Tích hợp do doanh nghiệp tự kết nối</h2>
<p>${esc(o.integrations)}</p>
</div>
<p class="muted">Phiên bản văn bản ${esc(o.version)} · Văn bản mẫu, chưa được luật sư xác nhận. · <a href="/license">Mã nguồn mở / Giấy phép</a></p>
</main></body></html>`;
}
