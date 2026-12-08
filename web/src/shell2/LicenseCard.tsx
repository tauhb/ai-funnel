import { api } from '../api';
import { Spinner, useLoad } from '../ui';
import './ai-consent.css';

/** Cài đặt → Nâng cao → Mã nguồn mở / Giấy phép: AGPL-3.0, attribution to HyperLevel and the link to the source (server/services/license-info.ts). */
export function LicenseCard() {
  const r = useLoad<{ license: string; source_url: string; company: string; upstream: { name: string; url: string } }>(() => api.get('/api/license'), []);
  const l = r.data;
  if (!l) return <Spinner />;
  return (
    <div className="aic">
      <section className="aic-card">
        <h3>Giấy phép {l.license}</h3>
        <p>
          Dựa trên{' '}
          <a href={l.upstream.url} target="_blank" rel="noopener">
            {l.upstream.name}
          </a>
          , đã sửa đổi bởi {l.company}.
        </p>
        <p>{l.source_url ? <>Mã nguồn của phiên bản đang chạy: <a href={l.source_url} target="_blank" rel="noopener">{l.source_url}</a></> : 'Chưa cấu hình địa chỉ kho mã nguồn (PGHL_SOURCE_URL).'}</p>
        <div className="row">
          <a className="btn secondary" href="/license" target="_blank" rel="noopener">
            Xem giấy phép đầy đủ
          </a>
        </div>
      </section>
    </div>
  );
}
