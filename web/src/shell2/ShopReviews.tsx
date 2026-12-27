import { useState } from 'react';
import { api } from '../api';
import { act, Textarea, useLoad } from '../ui';
import { Pill } from './shop-parts';

/** Cửa hàng v2 → Đánh giá: what buyers wrote; the shop answers, and hides a review only for a reason from the list. */

interface Review {
  id: string;
  product_name: string;
  order_number: string;
  name: string;
  variant: string;
  rating: number;
  body: string;
  images: string[];
  reply: string;
  hidden_reason: string;
  hidden_label: string;
  created_at: string;
}

export function ShopReviews() {
  const { data, reload } = useLoad<{ reasons: [string, string][]; reviews: Review[] }>(() => api.get('/api/store/reviews'), []);
  const [only, setOnly] = useState<'' | 'open' | 'hidden'>('');
  if (!data) return <div aria-busy="true" />;
  const rows = data.reviews.filter((r) => (only === 'open' ? !r.reply && !r.hidden_reason : only === 'hidden' ? !!r.hidden_reason : true));
  return (
    <>
      <div className="sp-chips ss-rvf" role="group" aria-label="Lọc đánh giá">
        {([['', 'Tất cả'], ['open', 'Chưa trả lời'], ['hidden', 'Đang ẩn']] as const).map(([k, l]) => (
          <button key={k} type="button" className="sp-chip" aria-pressed={only === k} onClick={() => setOnly(k)}>
            {l}
          </button>
        ))}
      </div>
      {!rows.length ? (
        <p className="t2-empty">{data.reviews.length ? 'Không có đánh giá nào.' : 'Chưa có đánh giá. Người mua viết được ở trang xem đơn, sau khi đơn đã giao.'}</p>
      ) : (
        <div className="ss-settings">
          {rows.map((r) => (
            <One key={r.id + r.hidden_reason + r.reply} r={r} reasons={data.reasons} reload={reload} />
          ))}
        </div>
      )}
    </>
  );
}

function One({ r, reasons, reload }: { r: Review; reasons: [string, string][]; reload: () => void }) {
  const [reply, setReply] = useState(r.reply);
  const save = async (body: Record<string, string>, ok: string) => (await act(() => api.patch(`/api/store/reviews/${r.id}`, body), ok)) && reload();
  return (
    <article className="ss-card">
      <h2>
        {r.rating}/5 · {r.product_name}
      </h2>
      <p className="c2-muted">
        {r.name}, đơn {r.order_number}, {new Date(r.created_at).toLocaleDateString('vi-VN')}
        {r.variant ? `, loại ${r.variant}` : ''}
      </p>
      {r.hidden_reason && (
        <p>
          <Pill s={[`Đang ẩn: ${r.hidden_label}`, 'bad']} />
        </p>
      )}
      {r.body && <p className="ss-rvb">{r.body}</p>}
      {r.images.length > 0 && (
        <div className="sp-chips">
          {r.images.map((src) => (
            <a key={src} href={src} target="_blank" rel="noopener noreferrer">
              <img className="ss-rvi" src={src} alt={`Ảnh của ${r.name}`} />
            </a>
          ))}
        </div>
      )}
      <label className="ss-f">
        <span>Trả lời công khai</span>
        <Textarea value={reply} onChange={setReply} rows={2} />
      </label>
      <div className="sp-chips">
        <button className="btn" disabled={reply === r.reply} onClick={() => void save({ reply }, 'Đã trả lời')}>
          Lưu trả lời
        </button>
        {r.hidden_reason ? (
          <button className="btn ghost" onClick={() => void save({ hidden_reason: '' }, 'Đã hiện lại')}>
            Hiện lại
          </button>
        ) : (
          <select value="" aria-label="Ẩn đánh giá vì" onChange={(e) => e.target.value && void save({ hidden_reason: e.target.value }, 'Đã ẩn')}>
            <option value="">Ẩn vì…</option>
            {reasons.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        )}
      </div>
    </article>
  );
}
