import { useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { Check, Field, Input, Modal, Select, Spinner, Textarea, act, useLoad } from '../ui';
import type { BoardFull, TemplateItem, TemplateReview } from './types';

const CATEGORIES: [string, string][] = [['vertrieb', 'Bán hàng'], ['service', 'Dịch vụ'], ['projekte', 'Dự án'], ['marketing', 'Marketing'], ['agentur', 'Agency'], ['sonstiges', 'Khác']];

export function ReviewList({ review }: { review: TemplateReview }) {
  return (
    <ul className="bd-review">
      {review.checks.map((c, i) => (
        <li key={i} className={c.level}>
          <Icon name={c.level === 'ok' ? 'ok' : c.level === 'warn' ? 'flag' : 'fail'} size={15} />
          <span>{c.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Saves the board as a template – only its configuration, never data – for this sub-account or the Marktplatz (admins). */
export function TemplateSave({ board, admin, onClose, onDone }: { board: BoardFull; admin: boolean; onClose: () => void; onDone: (t: TemplateItem) => void }) {
  const { data, error, loading } = useLoad(() => api.get<{ review: TemplateReview; stripped: string[]; widgets: number }>(`/api/board-templates/check?board_id=${board.id}`), [board.id]);
  const [name, setName] = useState(board.name);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('sonstiges');
  const [scope, setScope] = useState<'location' | 'marketplace'>('location');
  const [approve, setApprove] = useState(false);
  const [read, setRead] = useState(false);
  const market = scope === 'marketplace';
  const review = data?.review;
  const blocked = review?.verdict === 'fail' || (market && (!approve || (review?.verdict === 'warn' && !read)));
  return (
    <Modal
      title="Lưu làm mẫu"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Hủy
          </button>
          <button
            className="btn"
            disabled={!review || blocked || !name.trim()}
            onClick={async () => {
              const r = await act(() => api.post<TemplateItem>('/api/board-templates', { board_id: board.id, name, description, category, scope, ...(market ? { approve: true, accept_warnings: read } : {}) }), market ? 'Đã đăng lên Chợ ứng dụng' : 'Đã lưu mẫu');
              if (r) {
                onDone(r);
                onClose();
              }
            }}
          >
            {market ? 'Đăng' : 'Lưu'}
          </button>
        </>
      }
    >
      <p className="muted small">Mẫu chỉ gồm bố cục và cài đặt widget – không có liên hệ, số liệu hay thông tin đăng nhập.</p>
      <Field label="Tên">
        <Input value={name} onChange={setName} maxLength={80} />
      </Field>
      <Field label="Mô tả">
        <Textarea value={description} onChange={setDescription} maxLength={600} rows={3} placeholder="Bảng này dùng để làm gì?" />
      </Field>
      <Field label="Nhóm">
        <Select value={category} onChange={setCategory} options={CATEGORIES} />
      </Field>
      <div className="field">
        <span>Ai được dùng?</span>
        <div className="chips" role="radiogroup" aria-label="Ai được dùng?">
          <button type="button" role="radio" aria-checked={!market} className={`chip${!market ? ' on' : ''}`} onClick={() => setScope('location')}>
            Chỉ sub-account này
          </button>
          <button type="button" role="radio" aria-checked={market} className={`chip${market ? ' on' : ''}`} onClick={() => setScope('marketplace')} disabled={!admin} title={admin ? '' : 'Chỉ admin được làm'}>
            Đăng lên Chợ ứng dụng
          </button>
        </div>
      </div>
      <h4 className="bd-h4">Kiểm tra</h4>
      {loading && <Spinner />}
      {error && <p className="bd-error">{error}</p>}
      {review && <ReviewList review={review} />}
      {data && data.stripped.length > 0 && (
        <p className="muted small">
          Không kèm theo (thuộc sub-account này, người dùng mẫu sẽ tự chọn lại): {data.stripped.join(', ')}.
        </p>
      )}
      {market && review && (
        <div className="bd-consent">
          {review.verdict === 'warn' && <Check checked={read} onChange={setRead} label="Tôi đã đọc các lưu ý." />}
          <Check checked={approve} onChange={setApprove} label="Đăng mẫu này lên Chợ ứng dụng – mọi sub-account đều cài được." />
        </div>
      )}
    </Modal>
  );
}
