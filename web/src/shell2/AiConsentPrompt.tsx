import { useRef } from 'react';
import { api } from '../api';
import { Modal } from '../ui';
import { ConsentForm, type ConsentState } from './AiConsentForm';

/**
 * The one-time question about AI providers abroad (modules/ai-consent.ts), loaded lazily by the frame (Shell2.tsx):
 * - 'first': first login of someone who may grant, for a sub-account without consent (signup without the box, accounts the operator
 *   or agency created, sub-accounts created later, tenants from before this feature);
 * - 'version': the legal text changed – the earlier consent stays valid until this person answers;
 * - 'use': an AI feature was refused and the last "Để sau" is at least 7 days old.
 * "Để sau" (and ✕ / Esc) records the answer: foreign AI stays off and the question comes back only on AI use, at most once a week.
 */
export default function AiConsentPrompt({ mode, state, onDone }: { mode: 'first' | 'version' | 'use'; state: ConsentState; onDone: () => void }) {
  const done = useRef(false);
  const later = () => {
    if (done.current) return;
    done.current = true;
    void api.post('/api/ai-consent/later', {}).catch(() => undefined);
    onDone();
  };
  const title = mode === 'version' ? 'Văn bản đồng ý AI vừa được cập nhật' : mode === 'use' ? 'Tính năng này cần bật AI' : 'Bật AI cho doanh nghiệp?';
  return (
    <Modal title={title} onClose={later} wide className="aic-modal">
      {mode === 'version' ? (
        <p className="aic-note">Đồng ý trước đây vẫn có hiệu lực. Vui lòng đọc bản mới và xác nhận.</p>
      ) : (
        <p className="aic-note">{state.text.without}</p>
      )}
      <ConsentForm
        s={state}
        compact
        onGranted={() => {
          done.current = true;
          onDone();
        }}
        onLater={later}
      />
    </Modal>
  );
}
