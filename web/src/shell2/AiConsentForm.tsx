import { useState } from 'react';
import { api } from '../api';
import { Check, act } from '../ui';
import './ai-consent.css';

/**
 * The consent form for AI providers abroad (modules/ai-consent.ts), shared by Cài đặt → Trợ lý AI → Dữ liệu gửi đi (AiConsent.tsx)
 * and the one-time question at first login / on AI use (AiConsentPrompt.tsx). The legal text comes from the server (one versioned
 * constant, services/ai-transfer.ts); the box is never pre-ticked.
 */

export interface ConsentText {
  version: string;
  title: string;
  checkbox: string;
  intro: string;
  data: string[];
  purpose: string;
  withdraw: string;
  confirm: string;
  without: string;
  lawyer: string;
}
export interface ConsentState {
  allowed: boolean;
  decided: boolean;
  default_allowed: boolean;
  accepted_version: string;
  current_version: string;
  outdated: boolean;
  granted: { at: string; by: string; source: 'signup' | 'app'; version: string } | null;
  can_grant: boolean;
  cannot: null | 'operator' | 'no_settings' | 'not_member' | 'not_session';
  cannot_message: string;
  prompt: 'first' | 'version' | null;
  reask_due: boolean;
  text: ConsentText;
  providers: { provider: string; label: string; country: string }[];
  subprocessors_url: string;
  disclosure: { variant: number; own: string; options: string[] };
  log: { id: string; action: 'grant' | 'withdraw' | 'dp_terms'; text_version: string; at: string; user_name: string; source: string; providers: string[] }[];
}

const pad = (n: number) => String(n).padStart(2, '0');
export const day = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
export const dayTime = (iso: string) => {
  const d = new Date(iso);
  return `${day(iso)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function ConsentForm({ s, onGranted, onLater, compact }: { s: ConsentState; onGranted: (next: ConsentState) => void; onLater?: () => void; compact?: boolean }) {
  const t = s.text;
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const grant = async () => {
    setBusy(true);
    const out = await act(() => api.post<ConsentState>('/api/ai-consent/grant', { confirm: true, text_version: t.version }), 'Đã bật AI');
    setBusy(false);
    if (out) onGranted(out);
  };
  return (
    <div className={`aic-form${compact ? ' compact' : ''}`}>
      <p className="aic-lead">{t.intro}</p>
      <div className="aic-two">
        <div>
          <h4>Dữ liệu có thể được gửi</h4>
          <ul>
            {t.data.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
        <div>
          <h4>Nhà cung cấp và nơi xử lý</h4>
          <ul>
            {s.providers.map((p) => (
              <li key={p.provider}>
                {p.label} <span className="aic-country">{p.country}</span>
              </li>
            ))}
          </ul>
          <a className="aic-link" href={s.subprocessors_url} target="_blank" rel="noopener" aria-label="Danh sách bên xử lý phụ (mở trang mới)">
            Danh sách bên xử lý phụ
          </a>
        </div>
      </div>
      <p className="aic-small">
        <strong>Mục đích:</strong> {t.purpose}
      </p>
      <p className="aic-small">
        <strong>Rút lại:</strong> {t.withdraw}
      </p>
      <div className="aic-confirm">
        <Check checked={ok} onChange={setOk} label={t.confirm} aria="Xác nhận đồng ý gửi dữ liệu cho AI nước ngoài" />
      </div>
      <div className="aic-actions">
        <button className="btn pressable" disabled={!ok || busy} onClick={() => void grant()} aria-label="Đồng ý và bật AI">
          Đồng ý và bật AI
        </button>
        {onLater && (
          <button className="btn secondary pressable" onClick={onLater} aria-label="Để sau, AI nước ngoài vẫn tắt">
            Để sau
          </button>
        )}
        <span className="aic-ver">
          Phiên bản {t.version} · {t.lawyer}
        </span>
      </div>
    </div>
  );
}
