import { Suspense, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../api';
import { fmtMoney } from '../i18n';
import { defaultCurrency } from '../i18n/regional';
import { act, confirmAsk, Field, Input, Modal } from '../ui';
import { lazyPages } from '../lazy';
import { AssociationsPanel, DealProperties } from '../pages/ObjectKit';
import { PluginPanels } from '../werkstatt/PluginFrame';
import { A } from './parts';
import { splitVietName } from './customers-model';
import { avatarLetter, daysInStage, daysLate, STATUS_LABEL, type Deal, type Pipeline } from './deals-model';
import { stageTone } from './customer-table-model';

/**
 * The deal opened from the Cơ hội board or list (shell v2): a side panel like the customer's 360° panel. Everything is edited
 * where it is – name, value, currency, expected close, owner, stage (pills), won / lost (with the pipeline's reasons) / dropped –
 * and below: the deal's own properties, line items, quotes and call notes, plugin panels and linked companies.
 * Data: PATCH / DELETE /api/opportunities/:id; the parts below load their own.
 */

const { DealSales } = lazyPages(() => import('../pages/SalesDeal'), 'DealSales');
export const CURRENCIES = ['VND', 'USD', 'EUR', 'CHF', 'GBP'];
const OTHER = '__other';

export const money = (v: number | null | undefined, currency = defaultCurrency()) => fmtMoney((v || 0) * 100, currency || defaultCurrency(), { maximumFractionDigits: 0 });

/** A stage's pill: the pipeline's own colour when the stage has one, else the pale tone of its place (ct-p0 … ct-p5). */
export function StagePill({ name, index, color }: { name: string; index: number; color?: string | null }) {
  return color ? (
    <span className="ct-pill dl-own" style={{ '--stage': color } as React.CSSProperties}>
      {name}
    </span>
  ) : (
    <span className={`ct-pill ct-p${stageTone(index)}`}>{name}</span>
  );
}

export function Avatar({ name, small }: { name?: string | null; small?: boolean }) {
  return (
    <span className={`dl-av${small ? ' s' : ''}`} title={name || 'Chưa có người phụ trách'} aria-hidden="true">
      {name ? avatarLetter(name) : '–'}
    </span>
  );
}

/** Asks why a deal was lost: one of the pipeline's reasons, or a short text of one's own. */
export function LostReason({ pipeline, onPick, onClose }: { pipeline?: Pipeline | null; onPick: (reason: string) => void; onClose: () => void }) {
  const list = pipeline?.lost_reason_options ?? [];
  const [pick, setPick] = useState(list[0] ?? OTHER);
  const [text, setText] = useState('');
  const reason = pick === OTHER ? text.trim() : pick;
  return (
    <Modal
      title="Vì sao thua?"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn danger" disabled={!reason} onClick={() => onPick(reason)}>
            Đánh dấu thua
          </button>
        </>
      }
    >
      <div className="dl-reasons" role="radiogroup" aria-label="Lý do thua">
        {[...list, OTHER].map((r) => (
          <label key={r} className="ct-check">
            <input type="radio" name="lost" checked={pick === r} onChange={() => setPick(r)} /> {r === OTHER ? 'Lý do khác…' : r}
          </label>
        ))}
      </div>
      {pick === OTHER && <Input autoFocus value={text} onChange={setText} maxLength={200} placeholder="Ví dụ: khách chọn bên khác" aria-label="Lý do thua của riêng bạn" />}
    </Modal>
  );
}

export function DealPanel({ deal, pipelines, users, onClose, onChanged }: { deal: Deal; pipelines: Pipeline[]; users: { id: string; name: string }[]; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<Deal>(deal);
  const [locked, setLocked] = useState(false);
  const [asking, setAsking] = useState(false);
  const [editName, setEditName] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => setD(deal), [deal]);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal') && onClose();
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      back?.focus?.();
    };
  }, [onClose]);
  const pipe = pipelines.find((p) => p.id === d.pipeline_id);
  const cur = d.currency || defaultCurrency();
  const owner = users.find((u) => u.id === d.assigned_to);
  const today = new Date().toLocaleDateString('en-CA');
  const late = d.status === 'open' || !d.status ? daysLate(d, today) : 0;

  const save = async (patch: Partial<Deal>) => {
    const before = d;
    setD({ ...d, ...patch });
    const { stage_changed_at: _local, ...body } = patch;
    const r = await act(() => api.patch<Deal>(`/api/opportunities/${d.id}`, body));
    if (!r) setD(before);
    else onChanged();
  };
  const remove = async () => {
    if (!confirmAsk(`Xoá cơ hội “${d.name}”?`)) return;
    if (await act(() => api.del(`/api/opportunities/${d.id}`), 'Đã xoá cơ hội')) (onChanged(), onClose());
  };

  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel dl-panel" role="dialog" aria-modal="true" aria-label={`Cơ hội ${d.name}`} tabIndex={-1} ref={box}>
        <header className="c2-ph">
          <span className="c2-av" aria-hidden="true">
            {avatarLetter(d.contact_name)}
          </span>
          <div className="c2-who">
            {editName ? (
              <input
                className="dl-title-ed"
                autoFocus
                defaultValue={d.name}
                aria-label="Tên cơ hội"
                onBlur={(e) => (setEditName(false), e.target.value.trim() && e.target.value.trim() !== d.name && void save({ name: e.target.value.trim() }))}
                onKeyDown={(e) => (e.key === 'Enter' ? e.currentTarget.blur() : e.key === 'Escape' && setEditName(false))}
              />
            ) : (
              <h2>
                <button className="dl-title" onClick={() => setEditName(true)} title="Bấm để sửa tên">
                  {d.name || 'Cơ hội chưa có tên'}
                </button>
              </h2>
            )}
            <small>
              <A to={`contacts/${d.contact_id}`}>{d.contact_name || 'Khách chưa có tên'}</A>
              {d.phone ? <span className="num"> · {d.phone}</span> : null}
            </small>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>

        <section className="dl-sum">
          <div className="dl-big num">{money(d.value, cur)}</div>
          <div className="dl-facts">
            {d.status && d.status !== 'open' ? <span className={`dl-st ${d.status}`}>{STATUS_LABEL[d.status]}</span> : <span>{daysInStage(d)} ngày ở giai đoạn này</span>}
            {late > 0 && <span className="dl-late">Quá hạn chốt {late} ngày</span>}
            {d.status === 'lost' && d.lost_reason && <span>Lý do: {d.lost_reason}</span>}
          </div>
          {pipe && (
            <div className="dl-stages" role="group" aria-label={`Giai đoạn · ${pipe.name}`}>
              {pipe.stages.map((s, i) => (
                <button key={s.id} className="dl-stage" aria-label={s.name} aria-pressed={s.id === d.stage_id} onClick={() => s.id !== d.stage_id && void save({ stage_id: s.id, stage_changed_at: new Date().toISOString() })}>
                  <StagePill name={s.name} index={i} color={s.color} />
                </button>
              ))}
            </div>
          )}
          <div className="dl-outcome">
            {d.status && d.status !== 'open' ? (
              <button className="btn small secondary" onClick={() => void save({ status: 'open' })}>
                Mở lại
              </button>
            ) : (
              <>
                <button className="btn small dl-win" onClick={() => void save({ status: 'won' })}>
                  Thắng
                </button>
                <button className="btn small secondary" onClick={() => setAsking(true)}>
                  Thua
                </button>
                <button className="btn small ghost" onClick={() => void save({ status: 'abandoned' })}>
                  Bỏ dở
                </button>
              </>
            )}
          </div>
        </section>

        <section className="dl-fields">
          <label>
            <span>Giá trị</span>
            <input
              className="num"
              inputMode="numeric"
              defaultValue={d.value ? d.value.toLocaleString('vi-VN') : ''}
              key={`v${d.value}`}
              disabled={locked}
              title={locked ? 'Tính từ các dòng sản phẩm (tổng trước thuế)' : undefined}
              onBlur={(e) => {
                const v = Math.round(Number(e.target.value.replace(/[^\d]/g, '')) || 0);
                if (v !== d.value) void save({ value: v });
              }}
            />
          </label>
          <label>
            <span>Loại tiền</span>
            <select value={cur} onChange={(e) => void save({ currency: e.target.value })}>
              {[...new Set([...CURRENCIES, cur])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Ngày chốt dự kiến</span>
            <input type="date" value={d.expected_close_date?.slice(0, 10) ?? ''} onChange={(e) => void save({ expected_close_date: e.target.value || null })} />
          </label>
          <label>
            <span>Người phụ trách</span>
            <select value={d.assigned_to ?? ''} onChange={(e) => void save({ assigned_to: e.target.value || null })}>
              <option value="">Chưa có</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          {owner && <span className="dl-sr">Phụ trách: {owner.name}</span>}
        </section>

        <DealProperties oppId={d.id} />
        <details className="dl-more" data-tour="deal-lines deal-quote-new" open={locked || undefined}>
          <summary>Dòng sản phẩm, báo giá & ghi chú</summary>
          <Suspense fallback={<div className="hs-wait-s" aria-busy="true" />}>
            <DealSales deal={d} onLock={setLocked} />
          </Suspense>
        </details>
        <PluginPanels on="deal" entityId={d.id} />
        <AssociationsPanel type="opportunity" id={d.id} title="Công ty & liên kết" compact />

        <footer className="dl-pfoot">
          <button className="btn small ghost dl-del" onClick={() => void remove()}>
            Xoá cơ hội
          </button>
        </footer>
      </aside>
      {asking && <LostReason pipeline={pipe} onClose={() => setAsking(false)} onPick={(lost_reason) => (setAsking(false), void save({ status: 'lost', lost_reason }))} />}
    </>
  );
}

/** "+ Cơ hội": an existing customer (search) or a new one, what they want, value, stage and expected close. */
export function NewDeal({ pipeline, onClose, onDone }: { pipeline: Pipeline; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ id: string; name: string; phone?: string; email?: string }[]>([]);
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [f, setF] = useState({ customer: '', phone: '', email: '', name: '', value: '', stage: pipeline.stages[0]?.id ?? '', close: '' });
  useEffect(() => {
    if (picked || q.trim().length < 2) return setFound([]);
    const t = setTimeout(() => api.get<{ contacts: any[] }>(`/api/contacts?q=${encodeURIComponent(q.trim())}&limit=6`).then((r) => setFound(r.contacts)).catch(() => setFound([])), 200);
    return () => clearTimeout(t);
  }, [q, picked]);
  const ok = picked || f.customer.trim() || f.phone.trim() || f.email.trim();
  const save = async () => {
    const value = Math.round(Number(f.value.replace(/[^\d]/g, '')) || 0);
    const who = picked ? { contact_id: picked.id } : { contact: { ...splitVietName(f.customer || q), phone: f.phone.trim(), email: f.email.trim() } };
    const r = await act(
      () => api.post('/api/opportunities', { pipeline_id: pipeline.id, stage_id: f.stage, name: f.name.trim() || picked?.name || f.customer.trim() || q.trim(), value, currency: defaultCurrency(), expected_close_date: f.close || null, ...who }),
      'Đã thêm cơ hội',
    );
    if (r) onDone();
  };
  return (
    <Modal
      title="Cơ hội mới"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" onClick={() => void save()} disabled={!ok}>
            Thêm cơ hội
          </button>
        </>
      }
    >
      <Field label="Khách hàng" tour="opp-contact">
        {picked ? (
          <div className="dl-picked">
            <b>{picked.name}</b>
            <button className="btn small ghost" onClick={() => (setPicked(null), setQ(''))}>
              Chọn khách khác
            </button>
          </div>
        ) : (
          <>
            <Input autoFocus value={q} onChange={(v) => (setQ(v), setF({ ...f, customer: v }))} placeholder="Tìm khách hoặc gõ họ tên khách mới" aria-label="Khách hàng" />
            {found.length > 0 && (
              <div className="dl-found" role="listbox" aria-label="Khách có sẵn">
                {found.map((c) => (
                  <button key={c.id} role="option" aria-selected="false" onClick={() => setPicked({ id: c.id, name: c.name })}>
                    <b>{c.name}</b> <span className="ct-soft num">{c.phone || c.email}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </Field>
      {!picked && (
        <div className="grid2">
          <Field label="Số điện thoại">
            <Input value={f.phone} onChange={(v) => setF({ ...f, phone: v })} inputMode="tel" />
          </Field>
          <Field label="Email">
            <Input value={f.email} onChange={(v) => setF({ ...f, email: v })} type="email" />
          </Field>
        </div>
      )}
      <Field label="Khách quan tâm">
        <Input value={f.name} onChange={(v) => setF({ ...f, name: v })} placeholder="Liệu trình trị mụn 10 buổi" />
      </Field>
      <div className="grid2">
        <Field label="Giá trị (₫)" tour="opp-value">
          <Input value={f.value} onChange={(v) => setF({ ...f, value: v })} inputMode="numeric" placeholder="4.500.000" />
        </Field>
        <Field label="Giai đoạn" tour="opp-stage">
          <select value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value })} aria-label="Giai đoạn">
            {pipeline.stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Ngày chốt dự kiến" tour="opp-close-date">
        <Input type="date" value={f.close} onChange={(v) => setF({ ...f, close: v })} />
      </Field>
    </Modal>
  );
}
