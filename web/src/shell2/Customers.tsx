import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../api';
import { fmtMoney } from '../i18n';
import { defaultCurrency } from '../i18n/regional';
import { Icon } from '../icons';
import { act, BASE, Field, Input, Modal, navigate, useLoad } from '../ui';
import { agoLabel, initial, splitVietName, STAGE_LABEL, STAGE_TONE, TABS, type Stage } from './customers-model';
import { CustomerBoard, CustomerTable, money, type TableData } from './CustomerTable';

/**
 * Khách hàng of shell v2 (research/revamp/aifunnel-prototype.html vContacts + drawer): one question – who are my customers and
 * where does each stand? Tabs by stage, a search, five columns; “Mở” opens the profile (Profile.tsx); the 360° panel below stays for the deals board.
 * The full list (smart lists, columns, bulk actions, import) stays one click away: `contacts?view=full`.
 * Data: GET /api/customers, GET /api/customers/:id (server/modules/customers.ts).
 */

interface Panel {
  id: string;
  name: string;
  first_name: string;
  phone: string;
  email: string;
  source: string;
  tags: string[];
  stage: Stage;
  owner: string;
  first_at: string;
  spent: { currency: string; cents: number } | null;
  conversation_id: string | null;
  open_deals: { count: number; value: number } | null;
  next_appointment: { id: string; title: string; start_at: string } | null;
  history: { type: string; summary: string; created_at: string }[];
}

const num = (n: number) => n.toLocaleString('vi-VN');

function A({ to, className, children, tour }: { to: string; className?: string; children: React.ReactNode; tour?: string }) {
  return (
    <a
      href={`${BASE}/${to}`}
      className={className}
      data-tour={tour}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

function StageDot({ stage }: { stage: Stage }) {
  return <span className={`t2-st ${STAGE_TONE[stage]}`}>{STAGE_LABEL[stage]}</span>;
}

export function CustomerPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { data } = useLoad<Panel>(() => api.get(`/api/customers/${id}`), [id]);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      back?.focus?.();
    };
  }, [onClose]);
  const clock = (iso: string) => new Date(iso).toLocaleString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel" role="dialog" aria-modal="true" aria-label="Hồ sơ khách hàng" tabIndex={-1} ref={box}>
        {!data ? (
          <div aria-busy="true" />
        ) : (
          <>
            <header className="c2-ph">
              <span className="c2-av" aria-hidden="true">
                {initial(data.first_name, data.name)}
              </span>
              <div className="c2-who">
                <h2>{data.name}</h2>
                <small className="num">{[data.phone, data.source].filter(Boolean).join(' · ') || data.email}</small>
              </div>
              <button className="icon-btn" onClick={onClose} aria-label="Đóng">
                <X size={18} />
              </button>
            </header>

            <div className="c2-quick">
              <A to={data.conversation_id ? `conversations/${data.conversation_id}` : `contacts/${data.id}`} className="btn small">
                Nhắn tin
              </A>
              {data.phone && (
                <a className="btn secondary small" href={`tel:${data.phone.replace(/\s+/g, '')}`}>
                  Gọi
                </a>
              )}
              <A to="calendars" className="btn secondary small">
                Đặt lịch
              </A>
              <button
                className="btn secondary small"
                onClick={async () => {
                  const r = await act(() => api.post<{ id: string }>('/api/invoices', { kind: 'invoice', contact_id: data.id, items: [{ name: 'Dịch vụ', qty: 1, price_cents: 0 }] }));
                  if (r) navigate(`invoices/${r.id}`);
                }}
              >
                Tạo hóa đơn
              </button>
            </div>

            <dl className="c2-kv">
              <dt>Giai đoạn</dt>
              <dd>
                <StageDot stage={data.stage} />
              </dd>
              <dt>Đã chi</dt>
              <dd className="num">{data.spent ? fmtMoney(data.spent.cents, data.spent.currency, { maximumFractionDigits: 0 }) : '—'}</dd>
              <dt>Đang mở</dt>
              <dd>{data.open_deals?.count ? `${data.open_deals.count} cơ hội · ${fmtMoney(data.open_deals.value * 100, defaultCurrency(), { maximumFractionDigits: 0 })}` : '—'}</dd>
              <dt>Lịch sắp tới</dt>
              <dd>{data.next_appointment ? `${clock(data.next_appointment.start_at)} · ${data.next_appointment.title}` : '—'}</dd>
              <dt>Phụ trách</dt>
              <dd>{data.owner || '—'}</dd>
              <dt>Lần đầu</dt>
              <dd className="num">{new Date(data.first_at).toLocaleDateString('vi-VN')}</dd>
            </dl>

            <section className="c2-hist">
              <h3>Gần đây</h3>
              {data.history.length ? (
                <ul>
                  {data.history.map((h, i) => (
                    <li key={i}>
                      <span>{h.summary}</span>
                      <small>{agoLabel(h.created_at)}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="t2-empty">Chưa có hoạt động nào.</p>
              )}
            </section>

            <A to={`contacts/${data.id}`} className="c2-full">
              Mở hồ sơ đầy đủ →
            </A>
          </>
        )}
      </aside>
    </>
  );
}

export function AddCustomer({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const [f, setF] = useState({ name: '', phone: '', email: '' });
  const save = async () => {
    const r = await act(() => api.post<{ id: string }>('/api/contacts', { ...splitVietName(f.name), phone: f.phone.trim(), email: f.email.trim() }), 'Đã thêm khách');
    if (r) onDone(r.id);
  };
  return (
    <Modal
      title="Thêm khách"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Hủy
          </button>
          <button className="btn" onClick={() => void save()} disabled={!f.name.trim() && !f.phone.trim() && !f.email.trim()}>
            Thêm khách
          </button>
        </>
      }
    >
      <Field label="Họ và tên" tour="contact-first_name">
        <Input autoFocus value={f.name} onChange={(v) => setF({ ...f, name: v })} placeholder="Nguyễn Thị Lan" />
      </Field>
      <Field label="Số điện thoại">
        <Input value={f.phone} onChange={(v) => setF({ ...f, phone: v })} inputMode="tel" placeholder="0908 114 562" />
      </Field>
      <Field label="Email" tour="contact-email">
        <Input value={f.email} onChange={(v) => setF({ ...f, email: v })} type="email" />
      </Field>
    </Modal>
  );
}

export function Customers() {
  const [view, setView] = useState<'all' | 'due' | 'mine'>('all');
  const [stage, setStage] = useState<'all' | Stage>('all');
  const [mode, setMode] = useState<'table' | 'board'>(() => (localStorage.getItem('aif.customers.mode') === 'board' ? 'board' : 'table'));
  const [sort, setSort] = useState('recent');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => (setQuery(q.trim()), setOffset(0)), 250);
    return () => clearTimeout(t);
  }, [q]);
  const board = mode === 'board';
  const { data } = useLoad<TableData>(
    () => api.get(`/api/customers/table?view=${view}&stage=${stage}&sort=${sort}&offset=${board ? 0 : offset}&limit=${board ? 200 : 50}&q=${encodeURIComponent(query)}`),
    [view, stage, sort, offset, query, n, board],
  );
  const reload = () => setN((x) => x + 1);
  // "Mở" opens the full profile (Profile.tsx); the quick panel stays for the deals board.
  const openProfile = (id: string) => navigate(`contacts/${id}`);
  const pick = (m: 'table' | 'board') => (setMode(m), localStorage.setItem('aif.customers.mode', m));
  const VIEWS: ['all' | 'due' | 'mine', string][] = [
    ['all', 'Tất cả'],
    ['due', 'Cần theo dõi hôm nay'],
    ['mine', 'Của tôi'],
  ];

  return (
    <div className="s2-today c2-page ct-page">
      <header className="t2-head">
        <div>
          <h1>Khách hàng</h1>
          <p>{data ? `${num(data.counts.all)} khách · ${num(data.counts.due)} cần theo dõi hôm nay` : ' '}</p>
        </div>
        <div className="t2-acts">
          <A to="contacts?view=full&import=1" className="btn secondary" tour="contacts-import">
            Nhập từ Excel
          </A>
          <button className="btn" data-tour="contacts-new" onClick={() => setAdding(true)}>
            Thêm khách
          </button>
        </div>
      </header>

      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Kiểu xem">
          {VIEWS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={view === k} onClick={() => (setView(k), setOffset(0))}>
              {label}
              {data && <span className="num">{num(data.counts[k])}</span>}
            </button>
          ))}
        </div>
        <div className="ct-tools">
          <div className="ct-seg" role="group" aria-label="Cách hiển thị">
            <button aria-pressed={!board} onClick={() => pick('table')}>
              Bảng
            </button>
            <button aria-pressed={board} onClick={() => pick('board')}>
              Bảng thẻ
            </button>
          </div>
          <select className="ct-sel" data-tour="contacts-tags" value={stage} onChange={(e) => (setStage(e.target.value as 'all' | Stage), setOffset(0))} aria-label="Lọc theo giai đoạn">
            {TABS.map(([k, label]) => (
              <option key={k} value={k}>
                {k === 'all' ? 'Mọi giai đoạn' : label}
              </option>
            ))}
          </select>
          {!board && (
            <select className="ct-sel" value={sort} onChange={(e) => (setSort(e.target.value), setOffset(0))} aria-label="Sắp xếp">
              <option value="recent">Gần đây nhất</option>
              <option value="follow">Theo dõi lại sớm nhất</option>
              <option value="-value">Giá trị: cao → thấp</option>
              <option value="value">Giá trị: thấp → cao</option>
            </select>
          )}
          <label className="c2-search" data-tour="contacts-search">
            <Icon name="search" size={15} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên, số điện thoại" aria-label="Tìm khách hàng" />
          </label>
        </div>
      </div>

      {data && data.rows.length === 0 ? (
        <p className="t2-empty">{query ? 'Không tìm thấy khách nào.' : view === 'due' ? 'Hôm nay không có ai cần theo dõi.' : 'Chưa có khách nào ở đây.'}</p>
      ) : !data ? (
        <div aria-busy="true" className="ct-wait" />
      ) : board ? (
        <CustomerBoard data={data} reload={reload} onOpen={openProfile} />
      ) : (
        <>
          <CustomerTable data={data} reload={reload} onOpen={openProfile} onAdd={() => setAdding(true)} />
          <div className="c2-pager ct-foot">
            <span className="ct-hint">Bấm vào ô để sửa ngay · “Mở” để xem hồ sơ</span>
            <span className="num">
              {data.total > data.page ? `${num(offset + 1)}–${num(Math.min(offset + data.page, data.total))} / ${num(data.total)}` : `${num(data.total)} khách`}
              {data.sum != null && ` · tổng dự kiến ${money(data.sum, data.currency)}`}
            </span>
            {data.total > data.page && (
              <>
                <button className="btn secondary small" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - data.page))}>
                  Trước
                </button>
                <button className="btn secondary small" disabled={offset + data.page >= data.total} onClick={() => setOffset(offset + data.page)}>
                  Sau
                </button>
              </>
            )}
          </div>
        </>
      )}

      <p className="c2-more" data-tour="contacts-health contacts-score">
        <A to="contacts?view=full">Danh sách nâng cao: chọn nhiều khách, xuất CSV, danh sách thông minh →</A>
      </p>

      {adding && (
        <AddCustomer
          onClose={() => setAdding(false)}
          onDone={(id) => {
            setAdding(false);
            openProfile(id);
          }}
        />
      )}
    </div>
  );
}
