import { useEffect, useState } from 'react';
import { api } from '../api';
import { Spinner, act, useLoad } from '../ui';
import type { ConsentState } from './AiConsentForm';
import './ai-consent.css';

/**
 * Cài đặt → Trợ lý AI → Câu giới thiệu: the sentence in front of the first automatic AI message of a conversation – a given one or the
 * business's own, which has to name the AI (server/services/ai-disclosure.ts ownDisclosureProblem has the last word).
 */

const OWN = -1;
/** "AI" as a word of its own; "ai" (who) does not count. */
const namesAi = (s: string) => /(?<![\p{L}\p{N}])(AI|[Tt]rí tuệ nhân tạo)(?![\p{L}\p{N}])/u.test(s);

export function AiIntro() {
  const r = useLoad<ConsentState>(() => api.get('/api/ai-consent'), []);
  const [d, setD] = useState<ConsentState['disclosure']>();
  const [variant, setVariant] = useState(0);
  const [own, setOwn] = useState('');
  const take = (x: ConsentState['disclosure']) => (setD(x), setVariant(x.variant), setOwn(x.own));
  useEffect(() => {
    if (r.data) take(r.data.disclosure);
  }, [r.data]);
  if (!d) return <Spinner />;
  const mine = variant === OWN;
  const text = mine ? own.trim() : d.options[variant];
  const ok = !mine || namesAi(text);
  const changed = variant !== d.variant || (mine && text !== d.own);
  const save = async () => {
    const out = await act(() => api.put<ConsentState>('/api/ai-consent/disclosure', mine ? { text } : { variant }), 'Đã lưu');
    if (out) take(out.disclosure);
  };
  return (
    <div className="aic">
      <p className="aic-hint">Câu này đứng đầu tin AI đầu tiên của mỗi cuộc trò chuyện. Chọn câu có sẵn hoặc viết theo giọng của bạn.</p>
      <div className="aic-variants" role="radiogroup" aria-label="Câu giới thiệu trợ lý AI">
        {d.options.map((o, i) => (
          <label key={o} className={`aic-variant${variant === i ? ' on' : ''}`}>
            <input type="radio" name="aic-variant" checked={variant === i} onChange={() => setVariant(i)} />
            <span>{o}</span>
          </label>
        ))}
        <div className={`aic-variant aic-own${mine ? ' on' : ''}`}>
          <input type="radio" name="aic-variant" checked={mine} onChange={() => setVariant(OWN)} aria-label="Tự viết câu giới thiệu" />
          <input type="text" value={own} maxLength={160} placeholder="Tự viết câu của bạn" aria-label="Câu của bạn" aria-describedby="aic-own-hint" aria-invalid={mine && !!text && !ok} onFocus={() => setVariant(OWN)} onChange={(e) => setOwn(e.target.value)} />
        </div>
      </div>
      <p id="aic-own-hint" className={`aic-hint${mine && text && !ok ? ' bad' : ''}`}>Câu tự viết cần có chữ “AI” để khách biết mình không nói với người.</p>
      <h3>Khách sẽ thấy</h3>
      <div className="aic-bubble" translate="no">
        <span>{text || '…'}</span>
        <span>Dạ mẫu này còn hàng ạ.</span>
      </div>
      <button className="btn" disabled={!changed || !text || !ok} onClick={() => void save()}>
        Lưu
      </button>
    </div>
  );
}
