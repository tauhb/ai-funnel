import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { Later, lazyPages, PageSuspense } from '../lazy';
import { act, ActionMenu, BASE, navigate, useLoad } from '../ui';
import { StripeStatusBadge, useStripePayments } from '../pages/Stripe';
import { dayMonth } from './parts';
import { SalesTabs } from './sales-parts';
import { InvoiceSettingsButton, money } from './DocParts';
import { countTabs, INVOICE_TABS, invoiceState, invoiceTab, QUOTE_STATE, QUOTE_TABS, quoteTab, type InvoiceTab, type QuoteTab } from './doc-model';
import type { QuoteRow } from './selling-model';
import { quoteToChase } from './selling-model';
import { deltaPct } from './today-model';
import './doc-composer.css';

/**
 * The lists of Báo giá (sales/quotes) and Hóa đơn (invoices) in the new frame: one sentence, status tabs with counts, five
 * columns (Số, Khách hàng, Số tiền, Trạng thái, Ngày) and "+ Tạo". A row opens its composer (QuoteComposer, InvoiceComposer).
 * The classic pages stay under sales/angebote and invoices?view=full.
 */

const { DealPicker } = lazyPages(() => import('../pages/SalesQuotes'), 'DealPicker');
const { QuoteApprovalInbox } = lazyPages(() => import('../pages/QuoteApproval'), 'QuoteApprovalInbox');

const num = (n: number) => n.toLocaleString('vi-VN');

function Tabs<K extends string>({ tabs, value, onChange, counts, label }: { tabs: [K, string][]; value: K; onChange: (k: K) => void; counts: Partial<Record<K, number>>; label: string }) {
  return (
    <div className="c2-tabs" role="tablist" aria-label={label}>
      {tabs.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}>
          {l}
          <span className="num">{num(counts[k] ?? 0)}</span>
        </button>
      ))}
    </div>
  );
}

/** "+ Tạo" with a choice of what to make. */
function NewMenu({ items, tour }: { tour?: string; items: { label: string; text: string; run: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off);
    window.addEventListener('keydown', esc);
    return () => (document.removeEventListener('mousedown', off), window.removeEventListener('keydown', esc));
  }, [open]);
  return (
    <div className="dl-new" ref={ref}>
      <button className="btn" data-tour={tour} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="plus" size={15} /> Tạo
      </button>
      {open && (
        <div className="dl-pop" role="menu">
          {items.map((x) => (
            <button key={x.label} role="menuitem" onClick={() => (setOpen(false), x.run())}>
              <b>{x.label}</b>
              <small>{x.text}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const open = (to: string) => ({
  tabIndex: 0,
  onClick: (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey) return void window.open(`${BASE}/${to}`, '_blank');
    navigate(to);
  },
  onKeyDown: (e: React.KeyboardEvent) => e.key === 'Enter' && navigate(to),
});

// --- Báo giá -----------------------------------------------------------------------------------------------------------

interface Quotes {
  today: string;
  rows: QuoteRow[];
  last30: { sent: number; viewed: number; accepted: number };
}

export function QuoteList() {
  const { data, reload } = useLoad<Quotes>(() => api.get('/api/selling/quotes'), []);
  const [tab, setTab] = useState<QuoteTab>('all');
  const [pick, setPick] = useState(false);
  // older links: sales/quotes?quote=<id>
  useEffect(() => {
    const old = new URLSearchParams(location.search).get('quote');
    if (old) navigate(`sales/quotes/${old}`);
  }, []);
  if (!data) return <div className="s2-today" aria-busy="true" />;
  const chase = quoteToChase(data.rows);
  const counts = countTabs(data.rows, (r) => quoteTab(r.status));
  const rows = tab === 'all' ? data.rows : data.rows.filter((r) => quoteTab(r.status) === tab);
  const quick = async () => {
    const r = await act(() => api.post<{ id: string }>('/api/invoices', { kind: 'estimate', items: [{ name: 'Dịch vụ', qty: 1, price_cents: 0 }] }));
    if (r) navigate(`invoices/${r.id}`);
  };
  const { sent, viewed, accepted } = data.last30;
  return (
    <div className="s2-today">
      <SalesTabs cur="quotes" />
      <header className="t2-head">
        <div>
          <h1>Báo giá</h1>
          <p>
            {!chase ? (
              data.rows.length ? 'Không có báo giá nào chờ khách trả lời.' : 'Gửi khách một trang báo giá để xem, chọn và ký.'
            ) : chase.viewed ? (
              <>
                <b>{chase.row.name} đã xem báo giá</b>, chưa trả lời.
              </>
            ) : (
              <>
                <b>{chase.row.name} chưa trả lời</b> báo giá gửi ngày {dayMonth(chase.row.at)}.
              </>
            )}
          </p>
          {sent > 0 && (
            <p className="dl-sub">
              30 ngày qua: <b>{num(sent)}</b> đã gửi · <b>{num(viewed)}</b> khách đã xem · <b>{num(accepted)}</b> chấp nhận
            </p>
          )}
        </div>
        <div className="t2-acts dl-acts">
          {chase?.row.contact_id && (
            <a href={`${BASE}/contacts/${chase.row.contact_id}`} className="btn secondary" onClick={(e) => (e.preventDefault(), navigate(`contacts/${chase.row.contact_id}`))}>
              Mở hồ sơ khách
            </a>
          )}
          <NewMenu
            tour="quote-new"
            items={[
              { label: 'Báo giá từ cơ hội', text: 'Có phương án, đặt cọc và ký điện tử', run: () => setPick(true) },
              { label: 'Báo giá nhanh', text: 'Chỉ khách và các mục, chuyển thành hóa đơn bằng một nút', run: () => void quick() },
            ]}
          />
        </div>
      </header>

      <div className="dl-approvals">
        <Later>
          <QuoteApprovalInbox onOpen={(id) => navigate(`sales/quotes/${id}`)} />
        </Later>
      </div>

      <div className="c2-bar">
        <Tabs tabs={QUOTE_TABS} value={tab} onChange={setTab} counts={counts} label="Lọc theo trạng thái" />
      </div>
      {rows.length ? (
        <table className="t2-table dl-table" data-tour="quote-list">
          <thead>
            <tr>
              <th>Số</th>
              <th>Khách hàng</th>
              <th className="r">Số tiền</th>
              <th className="dl-hs">Trạng thái</th>
              <th className="dl-hm">Ngày</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} {...open(r.kind === 'quote' ? `sales/quotes/${r.id}` : `invoices/${r.id}`)}>
                <td>
                  <span className={`dl-num${r.number ? '' : ' draft'}`}>{r.number || 'Nháp'}</span>
                </td>
                <td>
                  <div className="dl-who">
                    <b>{r.name}</b>
                    <small>
                      {r.title || '—'}
                      {(r.revision ?? 1) > 1 ? ` · phiên bản ${r.revision}` : ''}
                    </small>
                  </div>
                </td>
                <td className="dl-money">
                  {money(r.total_cents, r.currency)}
                  <span className={`dl-ph t2-st ${(QUOTE_STATE[r.status] ?? ['', ''])[1]}`}>{(QUOTE_STATE[r.status] ?? [r.status])[0]}</span>
                </td>
                <td className="dl-hs">
                  <span className={`t2-st ${(QUOTE_STATE[r.status] ?? ['', ''])[1]}`}>{(QUOTE_STATE[r.status] ?? [r.status])[0]}</span>
                  {r.paid && (
                    <span className="dl-flags dl-hm">
                      <span className="dl-flag">Đã thanh toán</span>
                    </span>
                  )}
                </td>
                <td className="dl-hm c2-muted num">{dayMonth(r.at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty" data-tour="quote-list">{data.rows.length ? 'Không có báo giá nào ở mục này.' : 'Chưa có báo giá nào.'}</p>
      )}
      <PageSuspense>{pick && <DealPicker onClose={() => setPick(false)} onPicked={(id: string) => (setPick(false), reload(), navigate(`sales/quotes/${id}`))} />}</PageSuspense>
    </div>
  );
}

// --- Hóa đơn -----------------------------------------------------------------------------------------------------------

interface Overview {
  currency: string;
  open: { cents: number; count: number };
  overdue: { cents: number; count: number };
  paid: { last30: number; prev30: number };
  rows: { name: string; state: string; days_late: number }[];
}
type Kind = 'invoice' | 'credit_note' | 'subscriptions';
const KINDS: [Kind, string][] = [
  ['invoice', 'Hóa đơn'],
  ['credit_note', 'Phiếu điều chỉnh'],
  ['subscriptions', 'Định kỳ'],
];
const INTERVAL: Record<string, string> = { week: 'Hằng tuần', month: 'Hằng tháng', quarter: 'Hằng quý', year: 'Hằng năm' };
const PER_MONTH: Record<string, number> = { week: 52 / 12, month: 1, quarter: 1 / 3, year: 1 / 12 };
const BOOKS: Record<string, string> = { norman: 'Norman', lexware: 'Lexware', sevdesk: 'sevDesk' };

export function InvoiceList() {
  const [kind, setKind] = useState<Kind>(() => (new URLSearchParams(location.search).get('kind') as Kind) || 'invoice');
  const [tab, setTab] = useState<InvoiceTab>('all');
  const ov = useLoad<Overview>(() => api.get('/api/billing/overview'), []);
  const list = useLoad<any[]>(() => (kind === 'subscriptions' ? api.get('/api/subscriptions') : api.get(`/api/invoices?kind=${kind}`)), [kind]);
  const links = useLoad(() => api.get<any[]>('/api/invoice-links').catch(() => []), []);
  const linkOf = Object.fromEntries((links.data ?? []).map((l) => [l.invoice_id, l]));
  const stripe = useStripePayments();
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const all = list.data ?? [];
  const isInv = kind === 'invoice';
  const counts = isInv ? countTabs(all, invoiceTab) : { all: all.length };
  const rows = !isInv || tab === 'all' ? all : all.filter((r) => invoiceTab(r) === tab);
  const create = async () => {
    const r = await act(() => api.post<{ id: string }>('/api/invoices', { kind: 'invoice', items: [{ name: 'Dịch vụ', qty: 1, price_cents: 0 }] }));
    if (r) navigate(`invoices/${r.id}`);
  };
  const remind = async (r: any) => {
    if (await act(() => api.post(`/api/invoices/${r.id}/send`, {}), `Đã gửi nhắc ${r.number}`)) setSent((s) => ({ ...s, [r.id]: true }));
  };
  const o = ov.data;
  const m = (c: number) => money(c, o?.currency ?? 'VND');
  const worst = o?.rows.filter((r) => r.state === 'open' && r.days_late > 0).sort((a, b) => b.days_late - a.days_late)[0];
  const d = o ? deltaPct(o.paid.last30, o.paid.prev30) : null;
  const mrr = kind === 'subscriptions' ? all.filter((s) => s.recurring?.active).reduce((a, s) => a + s.total_cents * (PER_MONTH[s.recurring.interval] ?? 1), 0) : 0;

  return (
    <div className="s2-today">
      <header className="t2-head">
        <div>
          <h1>Hóa đơn</h1>
          <p>
            {!o ? (
              '…'
            ) : worst ? (
              <>
                <b>{m(o.overdue.cents)} quá hạn</b>
                {o.overdue.count > 1 ? ` ở ${o.overdue.count} hóa đơn` : ''}, lâu nhất {worst.name} ({worst.days_late} ngày).
              </>
            ) : o.open.count ? (
              <>
                Không có hóa đơn quá hạn. <b>{m(o.open.cents)}</b> đang chờ thanh toán.
              </>
            ) : (
              'Không ai còn nợ tiền.'
            )}
          </p>
          {o && (
            <p className="dl-sub">
              Còn phải thu <b>{m(o.open.cents)}</b> · đã thu 30 ngày <b>{m(o.paid.last30)}</b>
              {d !== null && (
                <span className={d > 0 ? 't2-good' : d < 0 ? 't2-bad' : ''}>
                  {' '}
                  ({d > 0 ? '+' : ''}
                  {d.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%)
                </span>
              )}
            </p>
          )}
        </div>
        <div className="t2-acts dl-acts">
          <StripeStatusBadge />
          <InvoiceSettingsButton />
          <button className="btn" data-tour="invoices-new" onClick={() => void create()}>
            <Icon name="plus" size={15} /> Tạo hóa đơn
          </button>
        </div>
      </header>

      <div className="c2-bar">
        {isInv ? <Tabs tabs={INVOICE_TABS} value={tab} onChange={setTab} counts={counts} label="Lọc theo trạng thái" /> : <div className="c2-tabs" />}
        <div className="dl-tools" data-tour="tab-estimate tab-subscriptions">
          <select className="dl-sel" value={kind} aria-label="Loại chứng từ" onChange={(e) => (setKind(e.target.value as Kind), setTab('all'))}>
            {KINDS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <ActionMenu label="Thêm">
            <a href={`${BASE}/invoices/payments`} onClick={(e) => (e.preventDefault(), navigate('invoices/payments'))}>
              Thanh toán đã nhận
            </a>
            <a href={`${BASE}/sales/quotes`} onClick={(e) => (e.preventDefault(), navigate('sales/quotes'))}>
              Báo giá
            </a>
            <a href={`${BASE}/invoices?view=full`} onClick={(e) => (e.preventDefault(), navigate('invoices?view=full'))}>
              Màn hóa đơn cổ điển
            </a>
          </ActionMenu>
        </div>
      </div>

      {list.loading && !list.data ? (
        <div aria-busy="true" />
      ) : kind === 'subscriptions' ? (
        all.length ? (
          <>
            <p className="dl-sub">
              Doanh thu định kỳ: <b>{m(mrr)}</b> / tháng
            </p>
            <table className="t2-table dl-table">
              <thead>
                <tr>
                  <th>Khách hàng</th>
                  <th className="dl-hm">Dịch vụ</th>
                  <th className="r">Số tiền</th>
                  <th>Chu kỳ</th>
                  <th className="dl-hm">Lần sau</th>
                </tr>
              </thead>
              <tbody>
                {all.map((s) => (
                  <tr key={s.id} {...open(`invoices/${s.id}`)}>
                    <td>
                      <div className="dl-who">
                        <b>{s.company || s.name || 'Khách lẻ'}</b>
                        <small>{s.issued} hóa đơn đã lập</small>
                      </div>
                    </td>
                    <td className="dl-hm">{s.title || s.number}</td>
                    <td className="dl-money">{money(s.total_cents, s.currency)}</td>
                    <td>{INTERVAL[s.recurring.interval] ?? s.recurring.interval}</td>
                    <td className="dl-hm num">{s.recurring.active ? dayMonth(s.recurring.next_at) : <span className="t2-st">Đã dừng</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p className="t2-empty">Chưa có hóa đơn định kỳ. Mở một hóa đơn, ở bước “Điều khoản & thanh toán” chọn “Lập lại định kỳ”.</p>
        )
      ) : rows.length ? (
        <table className="t2-table dl-table" data-tour="invoices-list">
          <thead>
            <tr>
              <th>Số</th>
              <th>Khách hàng</th>
              <th className="r">Số tiền</th>
              <th className="dl-hs">Trạng thái</th>
              <th className="dl-hm">Ngày</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => {
              const [label, tone] = invoiceState(i);
              const book = linkOf[i.id];
              const pay = stripe[i.id];
              const owes = i.kind === 'invoice' && (i.state === 'open' || i.state === 'partially_paid') && i.contact_id;
              return (
                <tr key={i.id} {...open(`invoices/${i.id}`)}>
                  <td>
                    <span className={`dl-num${i.number ? '' : ' draft'}`} title={book ? `${BOOKS[book.provider] ?? 'Kế toán'} ${book.number}` : undefined}>
                      {i.number || 'Nháp'}
                    </span>
                  </td>
                  <td>
                    <div className="dl-who">
                      <b>{i.contact_id ? i.name : 'Chưa chọn khách'}</b>
                      <small>{i.title || '—'}</small>
                    </div>
                  </td>
                  <td className="dl-money">
                    {money(i.total_cents, i.currency)}
                    {i.state === 'partially_paid' && <small>còn {money(i.open_cents, i.currency)}</small>}
                    <span className={`dl-ph t2-st ${tone}`}>{label}</span>
                  </td>
                  <td className="dl-hs">
                    <span className={`t2-st ${tone}`}>{label}</span>
                    {(i.recurring?.active || pay || book) && (
                      <span className="dl-flags dl-hm">
                        {i.recurring?.active && <span className="dl-flag">Định kỳ</span>}
                        {pay && <span className="dl-flag">{pay.status === 'paid' ? 'Qua Stripe' : pay.status === 'pending' ? 'Stripe đang xử lý' : 'Stripe lỗi'}</span>}
                        {book && <span className="dl-flag">{BOOKS[book.provider] ?? 'Kế toán'}</span>}
                      </span>
                    )}
                  </td>
                  <td className="dl-hm dl-when">
                    <span className="c2-muted num">{dayMonth(i.issued_at)}</span>
                    {owes &&
                      (sent[i.id] ? (
                        <span className="t2-st wait">Đã nhắc</span>
                      ) : (
                        <button className="btn secondary small" onClick={(e) => (e.stopPropagation(), void remind(i))}>
                          Gửi nhắc
                        </button>
                      ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">{all.length ? 'Không có hóa đơn nào ở mục này.' : kind === 'credit_note' ? 'Chưa có phiếu điều chỉnh. Phiếu được lập từ một hóa đơn đã chốt.' : 'Chưa có hóa đơn nào.'}</p>
      )}
    </div>
  );
}
