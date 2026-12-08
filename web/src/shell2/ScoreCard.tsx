import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../api';
import { act, useLoad } from '../ui';
import { A } from './parts';
import { breakdownLabel, ddmm, num, signed, toneOf, vi, type Model, type Threshold } from './scoring-model';
import './scoring.css';

/**
 * The customer's score on the contact profile (Profile.tsx): a calm chip in the head and a small block in the "Dịch vụ" section with
 * the points per rule, a recalculation and the history. Shows nothing while no scoring model exists. API /api/lead-scoring/contacts/:id.
 */

type Score = { model_id: string; model_name: string; is_primary: boolean; score: number; label: string; thresholds: Threshold[]; breakdown: { rule: string; label: string; points: number; count?: number }[] };
type Hist = { id: string; score: number; previous: number | null; reason: string; created_at: string; model_name: string };
type Data = { scores: Score[]; history: Hist[] };

const useScore = (id: string) => useLoad<Data>(() => api.get(`/api/lead-scoring/contacts/${id}`), [id]);

/** "Điểm 82 · Nóng" next to the source and the creation date; a click opens the block. */
export function ScoreChip({ contactId, onOpen }: { contactId: string; onOpen: () => void }) {
  const s = useScore(contactId);
  const p = s.data?.scores[0];
  if (!p) return null;
  return (
    <button type="button" className={`sc-chip ${toneOf(p.label, p.thresholds)}`} onClick={onOpen} aria-label={`Điểm khách ${p.score}${p.label ? `, hạng ${p.label}` : ''} – xem chi tiết`}>
      <i aria-hidden="true" />
      Điểm {num(p.score)}
      {p.label ? ` · ${p.label}` : ''}
    </button>
  );
}

export function ContactScore({ contactId }: { contactId: string }) {
  const s = useScore(contactId);
  const models = useLoad<Model[]>(() => api.get('/api/lead-scoring/models'), []);
  const [open, setOpen] = useState(false);
  if (!s.data?.scores.length) return null;
  const many = s.data.scores.length > 1;
  return (
    <section className="sc-card" id="hs-score" aria-label="Điểm khách" data-tour="contact-lead-score">
      <header className="sc-card-h">
        <h3>Điểm khách</h3>
        <button type="button" className="icon-btn" aria-label="Tính lại điểm của khách này" title="Tính lại" onClick={() => void act(() => api.post<Data>(`/api/lead-scoring/contacts/${contactId}/recalculate`), 'Đã tính lại điểm').then((r) => r && s.setData(r))}>
          <RefreshCw size={15} />
        </button>
      </header>
      {s.data.scores.map((sc) => {
        const model = models.data?.find((m) => m.id === sc.model_id);
        return (
          <div key={sc.model_id} className="sc-card-m">
            <p className="sc-big">
              <b>{num(sc.score)}</b>
              <span className={`sc-pill ${toneOf(sc.label, sc.thresholds)}`}>{sc.label || 'Lạnh'}</span>
              {many && <small>{sc.model_name}</small>}
            </p>
            {sc.breakdown.length ? (
              <ul className="sc-bd">
                {sc.breakdown.map((b) => (
                  <li key={b.rule}>
                    <span>
                      {breakdownLabel(b, model)}
                      {b.count ? <small> ×{num(b.count)}</small> : null}
                    </span>
                    <b className={b.points < 0 ? 'sc-neg' : 'sc-pos'}>{signed(b.points)}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sc-hint">Chưa có điểm.</p>
            )}
          </div>
        );
      })}
      {s.data.history.length > 0 && (
        <details className="sc-fold" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
          <summary>Lịch sử ({num(s.data.history.length)})</summary>
          {open && (
            <ul className="sc-bd sc-hist">
              {s.data.history.slice(0, 20).map((h) => {
                const d = h.score - (h.previous ?? 0);
                return (
                  <li key={h.id}>
                    <span>
                      <small className="num">{ddmm(h.created_at)}</small> {vi(h.reason)}
                    </span>
                    <span className="sc-hv">
                      <b className={d < 0 ? 'sc-neg' : 'sc-pos'}>{d > 0 ? `▲ ${num(d)}` : `▼ ${num(-d)}`}</b> {num(h.score)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </details>
      )}
      <A to="lead-scoring" className="sc-more">
        Quy tắc chấm điểm
      </A>
    </section>
  );
}
