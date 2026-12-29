import { useEffect, useState } from 'react';
import { api } from '../api';
import { Spinner, act, confirmAsk, useLoad } from '../ui';
import { ConsentForm, day, dayTime, type ConsentState } from './AiConsentForm';
import './ai-consent.css';

/**
 * Cài đặt → Trợ lý AI → Dữ liệu gửi đi (modules/ai-consent.ts): a status page – who agreed when (at signup or in the app), the
 * withdrawal, the consent form when there is no consent (or a new text version) and the history.
 * Only a person of the business with the area "settings" may grant or withdraw; everybody else reads why not.
 */

const ACTION: Record<string, string> = { grant: 'Đồng ý', withdraw: 'Rút lại', dp_terms: 'Điều khoản xử lý dữ liệu' };
const SOURCE: Record<string, string> = { signup: 'khi đăng ký', app: 'trong ứng dụng' };

export function AiConsent() {
  const r = useLoad<ConsentState>(() => api.get('/api/ai-consent'), []);
  const [s, setS] = useState<ConsentState>();
  useEffect(() => setS(r.data), [r.data]);
  if (!s) return <Spinner />;

  const withdraw = async () => {
    if (!confirmAsk('Rút lại đồng ý? AI ở nước ngoài sẽ bị chặn ngay.')) return;
    const out = await act(() => api.post<ConsentState>('/api/ai-consent/withdraw', {}), 'Đã rút lại');
    if (out) setS(out);
  };
  const g = s.granted;
  const status = s.allowed
    ? g
      ? `Đã đồng ý ngày ${day(g.at)}${g.by ? ` bởi ${g.by}` : ''} (${SOURCE[g.source] ?? SOURCE.app})`
      : 'Mặc định của máy chủ này: cho phép.'
    : 'Đang tắt – chỉ AI trong nước hoặc tự host được chạy.';
  const showForm = !s.allowed || s.outdated;

  return (
    <div className="aic">
      <section className={`aic-status${s.allowed ? ' on' : ''}`} aria-live="polite">
        <div>
          <strong>{s.allowed ? 'AI nước ngoài đang bật' : 'AI nước ngoài đang tắt'}</strong>
          <span>{status}</span>
          {s.outdated && <span>Có văn bản mới – đồng ý cũ vẫn có hiệu lực đến khi bạn xác nhận.</span>}
        </div>
        {s.allowed && s.decided && s.can_grant && (
          <button className="btn secondary pressable" onClick={() => void withdraw()} aria-label="Rút lại đồng ý gửi dữ liệu cho AI nước ngoài">
            Rút lại
          </button>
        )}
      </section>

      {showForm && (
        <section className="aic-card" aria-labelledby="aic-title">
          <h3 id="aic-title">{s.text.title}</h3>
          {s.can_grant ? <ConsentForm s={s} onGranted={setS} /> : <p className="aic-note">{s.cannot_message}</p>}
        </section>
      )}

      {s.log.length > 0 && (
        <details className="aic-log">
          <summary>Lịch sử ({s.log.length})</summary>
          <ul>
            {s.log.map((l) => (
              <li key={l.id}>
                <span>{dayTime(l.at)}</span> <strong>{ACTION[l.action] ?? l.action}</strong>
                {l.user_name ? ` · ${l.user_name}` : ''}
                {l.source ? ` · ${SOURCE[l.source] ?? l.source}` : ''} <span className="aic-ver">{l.text_version}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
