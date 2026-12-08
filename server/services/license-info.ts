import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * AI Funnel – AGPL-3.0 §13 (users of a network service must be offered the corresponding source) and §5(a) (a modified version says
 * so): where the source of this modified version is, who modified it, and the LICENSE / NOTICE texts for the /license page.
 *
 * - PGHL_SOURCE_URL: public repository with exactly the code this server runs (required for a sellable instance; startup warns).
 * - PGHL_COMPANY_NAME: the company that runs and modified the service ("[TÊN CÔNG TY]" until it is known).
 */

export const UPSTREAM = { name: 'HyperLevel', url: 'https://github.com/BAISESYSTEMS/GoHyperLevel', license: 'AGPL-3.0-only', copyright: 'Copyright (C) 2026 The HyperLevel contributors' };
export const COMPANY_PLACEHOLDER = '[TÊN CÔNG TY]';
/** Public repository of this modified version (overridable with PGHL_SOURCE_URL). */
export const DEFAULT_SOURCE_URL = 'https://github.com/tauhb/ai-funnel';
/** The company that runs and modified this version (overridable with PGHL_COMPANY_NAME). */
export const DEFAULT_COMPANY = 'Công ty TNHH Rainmaker Genius';

/** http(s) only – anything else would put a script into the page. */
export function sourceUrl(env: NodeJS.ProcessEnv = process.env): string {
  const v = String(env.PGHL_SOURCE_URL ?? '').trim();
  return /^https?:\/\/[^\s"'<>]+$/i.test(v) ? v : DEFAULT_SOURCE_URL;
}
export const companyName = (env: NodeJS.ProcessEnv = process.env): string => String(env.PGHL_COMPANY_NAME ?? '').trim().slice(0, 120) || DEFAULT_COMPANY;

/** LICENSE / NOTICE from the source tree, dist-server/ or the Docker image (Dockerfile copies both next to package.json). */
export function repoText(name: 'LICENSE' | 'NOTICE'): string {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const dir of [join(here, '../..'), join(here, '..'), join(here, '../../..'), process.cwd()]) {
    const file = join(dir, name);
    if (existsSync(file)) {
      try {
        return readFileSync(file, 'utf8');
      } catch {
        /* next */
      }
    }
  }
  return '';
}

export interface LicenseInfo {
  license: string;
  source_url: string;
  company: string;
  upstream: typeof UPSTREAM;
  page: string;
}
export const licenseInfo = (): LicenseInfo => ({ license: UPSTREAM.license, source_url: sourceUrl(), company: companyName(), upstream: UPSTREAM, page: '/license' });

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The public /license page in Vietnamese: licence, modification notice, attribution, source link, LICENSE and NOTICE in full. */
export function licensePage(o: { brand: string }): string {
  const src = sourceUrl();
  const company = companyName();
  const notice = repoText('NOTICE');
  const license = repoText('LICENSE');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mã nguồn mở và giấy phép – ${esc(o.brand)}</title>
<style>
:root{--bg:#f7f6f2;--panel:#fff;--text:#1f2a24;--muted:#5f6b64;--line:#e3e1d8;--brand:#2f6b4f}
@media (prefers-color-scheme:dark){:root{--bg:#141815;--panel:#1c211d;--text:#e8ece9;--muted:#9aa59e;--line:#2c332e;--brand:#7cc4a0}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:860px;margin:0 auto;padding:32px 16px 64px}h1{font-size:1.7em;margin:0 0 6px}h2{font-size:1.15em;margin:28px 0 8px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px 20px;margin:16px 0}
p{margin:6px 0}.muted{color:var(--muted)}a{color:var(--brand)}a.btn{display:inline-block;margin-top:8px;padding:10px 16px;border-radius:10px;background:var(--brand);color:var(--panel);text-decoration:none;font-weight:600}
pre{white-space:pre-wrap;word-break:break-word;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px;max-height:480px;overflow:auto}
details summary{cursor:pointer;font-weight:600;margin:10px 0}.warn{color:#a15c00}
</style></head><body><main>
<h1>Mã nguồn mở và giấy phép</h1>
<p class="muted">${esc(o.brand)} là phần mềm mã nguồn mở theo giấy phép GNU Affero General Public License phiên bản 3 (AGPL-3.0).</p>
<div class="card">
<h2>Mã nguồn của phiên bản đang chạy</h2>
${src ? `<p>Bạn có quyền nhận mã nguồn tương ứng của dịch vụ này (AGPL-3.0, điều 13). Mã nguồn công khai tại:</p><p><a class="btn" href="${esc(src)}" rel="noopener">Xem mã nguồn</a></p><p class="muted">${esc(src)}</p>` : `<p class="warn">Địa chỉ kho mã nguồn chưa được cấu hình (PGHL_SOURCE_URL). Hãy liên hệ nhà cung cấp dịch vụ để nhận mã nguồn tương ứng.</p>`}
</div>
<div class="card">
<h2>Ghi nhận và thông báo sửa đổi</h2>
<p>Dựa trên <a href="${esc(UPSTREAM.url)}" rel="noopener">${esc(UPSTREAM.name)}</a> (${esc(UPSTREAM.license)}), ${esc(UPSTREAM.copyright)}.</p>
<p>Đây là phiên bản đã được sửa đổi: Việt hóa, giao diện mới và các thay đổi để vận hành tại Việt Nam. Đã sửa đổi bởi ${esc(company)}, từ tháng 12/2026.</p>
<p>Bản quyền phần sửa đổi © 2026 ${esc(company)}. Giấy phép và thông báo bản quyền gốc được giữ nguyên.</p>
</div>
<h2>Thông báo (NOTICE)</h2>
<pre>${esc(notice || 'NOTICE không có trong bản cài đặt này.')}</pre>
<details><summary>Toàn văn giấy phép AGPL-3.0 (tiếng Anh)</summary><pre>${esc(license || 'Xem https://www.gnu.org/licenses/agpl-3.0.html')}</pre></details>
</main></body></html>`;
}
