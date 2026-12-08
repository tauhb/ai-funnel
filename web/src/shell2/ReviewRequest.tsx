import { Check, Mail, MessageSquare, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { act, Modal, pressable, Select, Spinner } from '../ui';
import { useTags } from '../tags';
import { initials } from './profile-model';
import { skipWord } from './reviews-model';

type Who = { id: string; name: string; email?: string; phone?: string };
const STEPS = ['Gửi cho ai', 'Kênh', 'Xem trước'] as const;


/**
 * "Xin đánh giá": customers or a tag → email or SMS → preview → send. One customer at a time goes through
 * /api/reviews/request, a tag through /api/reviews/request/bulk (which skips people asked recently or without consent).
 */
export function RequestFlow({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const tags = useTags();
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<'people' | 'tag'>('people');
  const [picked, setPicked] = useState<Who[]>([]);
  const [tag, setTag] = useState('');
  const [channel, setChannel] = useState<'email' | 'sms'>('email');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Who[]>([]);
  const [preview, setPreview] = useState<{ subject: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ sent: number; skipped: { reason: string; name?: string }[] } | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    const t = setTimeout(() => void api.get<any>(`/api/contacts?q=${encodeURIComponent(q.trim())}&limit=8`).then((r) => setFound(r.contacts ?? []), () => setFound([])), 200);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (step !== 2) return;
    setPreview(null);
    void api.post<any>('/api/reviews/preview', { contact_id: mode === 'people' ? (picked[0]?.id ?? '') : '' }).then(setPreview, () => setPreview({ subject: '', body: '' }));
  }, [step, mode, picked]);

  const has = (c: Who) => picked.some((p) => p.id === c.id);
  const toggle = (c: Who) => setPicked(has(c) ? picked.filter((p) => p.id !== c.id) : [...picked, c]);
  const ready = mode === 'people' ? picked.length > 0 : !!tag;
  const send = async () => {
    setBusy(true);
    const r = await act(() => api.post<any>('/api/reviews/request/bulk', mode === 'tag' ? { tag, channel } : { contact_ids: picked.map((c) => c.id), channel }));
    setBusy(false);
    if (!r) return;
    const nameOf = new Map(picked.map((c) => [c.id, c.name]));
    setResult({ sent: r.sent, skipped: (r.skipped ?? []).map((x: any) => ({ name: nameOf.get(x.contact_id), reason: skipWord(x.reason) })) });
    onSent();
  };

  const footer = result ? (
    <button type="button" className="btn" onClick={onClose}>
      Xong
    </button>
  ) : (
    <>
      {step > 0 && (
        <button type="button" className="btn secondary" onClick={() => setStep(step - 1)}>
          Quay lại
        </button>
      )}
      {step < 2 ? (
        <button type="button" className="btn" disabled={!ready} onClick={() => setStep(step + 1)}>
          Tiếp
        </button>
      ) : (
        <button type="button" className="btn" disabled={busy || !preview} onClick={send}>
          {busy ? 'Đang gửi…' : mode === 'people' ? `Gửi ${picked.length} yêu cầu` : `Gửi cho thẻ “${tag}”`}
        </button>
      )}
    </>
  );

  return (
    <Modal title="Xin đánh giá" onClose={onClose} className="rv2-ask" footer={footer}>
      {!result && (
        <ol className="rv2-steps" aria-label="Các bước">
          {STEPS.map((s, i) => (
            <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
              <span>{i < step ? <Check size={12} aria-hidden /> : i + 1}</span> {s}
            </li>
          ))}
        </ol>
      )}

      {result ? (
        <div className="rv2-done">
          <p className="rv2-big">Đã gửi {result.sent} yêu cầu</p>
          {result.skipped.length > 0 && (
            <>
              <p className="rv2-muted">Bỏ qua {result.skipped.length}:</p>
              <ul>
                {result.skipped.slice(0, 8).map((s, i) => (
                  <li key={i}>
                    {s.name ? `${s.name}: ` : ''}
                    {s.reason}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : step === 0 ? (
        <div className="rv2-who-step">
          <div className="rv2-seg" role="radiogroup" aria-label="Chọn theo">
            <button type="button" role="radio" aria-checked={mode === 'people'} onClick={() => setMode('people')}>
              Chọn khách
            </button>
            <button type="button" role="radio" aria-checked={mode === 'tag'} onClick={() => setMode('tag')}>
              Theo thẻ
            </button>
          </div>
          {mode === 'people' ? (
            <>
              {picked.length > 0 && (
                <div className="rv2-picked">
                  {picked.map((c) => (
                    <span key={c.id} className="rv2-pick">
                      {c.name}
                      <button type="button" aria-label={`Bỏ ${c.name}`} onClick={() => toggle(c)}>
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <input className="rv2-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên, email, số điện thoại…" aria-label="Tìm khách" autoFocus />
              <div className="rv2-found">
                {found.map((c) => (
                  <div key={c.id} className={`rv2-found-row${has(c) ? ' on' : ''}`} role="checkbox" aria-checked={has(c)} {...pressable(() => toggle(c))}>
                    <span className="rv2-av sm" aria-hidden>
                      {initials(c.name)}
                    </span>
                    <span className="rv2-found-name">
                      {c.name}
                      <small className="rv2-muted">{c.email || c.phone}</small>
                    </span>
                    {has(c) && <Check size={16} aria-hidden />}
                  </div>
                ))}
                {q.trim().length >= 2 && !found.length && <p className="rv2-muted">Không tìm thấy khách.</p>}
              </div>
            </>
          ) : (
            <label className="rv2-field">
              <span>Mọi khách có thẻ</span>
              <Select value={tag} onChange={setTag} placeholder="Chọn thẻ…" aria="Thẻ" options={tags.map((t) => [t, t] as [string, string])} />
              <small className="rv2-muted">Người đã được hỏi gần đây hoặc không đồng ý nhận tin sẽ được bỏ qua.</small>
            </label>
          )}
        </div>
      ) : step === 1 ? (
        <div className="rv2-channels" role="radiogroup" aria-label="Kênh gửi">
          {(
            [
              ['email', 'Email', 'Có tiêu đề và liên kết đánh giá', Mail],
              ['sms', 'SMS', 'Tin ngắn kèm liên kết', MessageSquare],
            ] as const
          ).map(([id, label, sub, Ic]) => (
            <div key={id} className={`rv2-channel${channel === id ? ' on' : ''}`} role="radio" aria-checked={channel === id} {...pressable(() => setChannel(id))}>
              <Ic size={20} aria-hidden />
              <span>
                <strong>{label}</strong>
                <small className="rv2-muted">{sub}</small>
              </span>
            </div>
          ))}
        </div>
      ) : !preview ? (
        <Spinner />
      ) : (
        <div className="rv2-preview">
          <p className="rv2-muted">
            {mode === 'people' ? (picked.length === 1 ? `Gửi cho ${picked[0].name}` : `Gửi cho ${picked[0]?.name} và ${picked.length - 1} người khác`) : `Gửi cho mọi khách có thẻ “${tag}”`} qua {channel === 'sms' ? 'SMS' : 'email'}
          </p>
          <div className="rv2-bubble">
            {channel === 'email' && preview.subject && <strong>{preview.subject}</strong>}
            <p>{preview.body}</p>
          </div>
          <small className="rv2-muted">Khách chấm cao được chuyển tới trang đánh giá công khai, phản hồi thấp giữ nội bộ.</small>
        </div>
      )}
    </Modal>
  );
}
