import { useState } from 'react';
import { api } from '../api';
import { fmtMoney } from '../i18n';
import { lazyPages } from '../lazy';
import { act, confirmAsk, navigate, useLoad } from '../ui';
import { PageSuspense } from '../lazy';
import { A, dayMonth, Head, St } from './parts';
import { methodLabel, QUOTE_STATE, quoteToChase, type QuoteRow } from './selling-model';
import '../pages/sales.css';

/**
 * Bán hàng of shell v2 (research/revamp/aifunnel-prototype.html vSales): Báo giá, Thanh toán. Đơn hàng and Sản phẩm & dịch vụ
 * live in OrdersBoard.tsx and ProductsBoard.tsx.
 * Each is one sentence, at most three figures and one table. Editing happens in the app's own editors (quote, invoice, order).
 * The classic pages: sales/angebote, shop?view=full, products?view=full.
 */

const { QuoteEditor, DealPicker } = lazyPages(() => import('../pages/SalesQuotes'), 'QuoteEditor', 'DealPicker');

const money = (c: number, cur: string) => fmtMoney(c, cur, cur === 'VND' ? { maximumFractionDigits: 0 } : {});
const num = (n: number) => n.toLocaleString('vi-VN');

// --- Báo giá ---------------------------------------------------------------------------------------------------------

interface Quotes {
  today: string;
  rows: QuoteRow[];
  last30: { sent: number; viewed: number; accepted: number };
}

export function QuotesPage() {
  const { data, reload } = useLoad<Quotes>(() => api.get('/api/selling/quotes'), []);
  const [open, setOpen] = useState<string | null>(() => new URLSearchParams(location.search).get('quote'));
  const [pick, setPick] = useState(false);
  if (!data) return <div className="s2-today" aria-busy="true" />;
  const chase = quoteToChase(data.rows);
  const { sent, viewed, accepted } = data.last30;
  const share = (n: number) => (sent ? `${((n / sent) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}% số đã gửi` : 'trong 30 ngày');
  return (
    <div className="s2-today">
      <Head
        title="Báo giá"
        actions={
          <>
            {chase?.row.contact_id && (
              <A to={`contacts/${chase.row.contact_id}`} className="btn secondary">
                Mở hồ sơ khách
              </A>
            )}
            <button className="btn" onClick={() => setPick(true)}>
              Tạo báo giá
            </button>
          </>
        }
      >
        {!chase ? (
          data.rows.length ? 'Không có báo giá nào chờ khách trả lời.' : 'Gửi khách một trang báo giá để xem, chọn và đồng ý.'
        ) : chase.viewed ? (
          <>
            <b>{chase.row.name} đã xem báo giá</b>, chưa trả lời.
          </>
        ) : (
          <>
            <b>{chase.row.name} chưa trả lời</b> báo giá gửi ngày {dayMonth(chase.row.at)}.
          </>
        )}
      </Head>

      <dl className="t2-kpis">
        <div>
          <dt>Đã gửi, 30 ngày</dt>
          <dd className="num">{num(sent)}</dd>
        </div>
        <div>
          <dt>Khách đã xem</dt>
          <dd className="num">{num(viewed)}</dd>
          <small className="t2-sub">{share(viewed)}</small>
        </div>
        <div>
          <dt>Đã chấp nhận</dt>
          <dd className="num">{num(accepted)}</dd>
          <small className="t2-sub">{share(accepted)}</small>
        </div>
      </dl>

      <section className="t2-sec">
        {data.rows.length ? (
          <table className="t2-table sl-table">
            <thead>
              <tr>
                <th>Khách</th>
                <th className="t2-hm">Nội dung</th>
                <th className="num">Giá trị</th>
                <th className="t2-hm">Hiệu lực đến</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <button className="sl-open b2-who" onClick={() => (r.kind === 'quote' ? setOpen(r.id) : navigate(`invoices/${r.id}`))}>
                      <b>{r.name}</b>
                      <small className="num">{r.number || 'Chưa có số'}</small>
                    </button>
                  </td>
                  <td className="t2-hm b2-title">{r.title || '—'}</td>
                  <td className="num">{money(r.total_cents, r.currency)}</td>
                  <td className="t2-hm c2-muted">{dayMonth(r.valid_until)}</td>
                  <td>
                    <St s={QUOTE_STATE[r.status] ?? [r.status, '']} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="t2-empty">Chưa có báo giá nào.</p>
        )}
      </section>
      <PageSuspense>
        {pick && <DealPicker onClose={() => setPick(false)} onPicked={(id: string) => (setPick(false), reload(), setOpen(id))} />}
        {open && <QuoteEditor id={open} onClose={() => setOpen(null)} onChanged={reload} />}
      </PageSuspense>
    </div>
  );
}

// --- Thanh toán ------------------------------------------------------------------------------------------------------

interface Payments {
  currency: string;
  last7: number;
  bank: string | null;
  waiting: { id: string; name: string; at: string; amount_cents: number; short_cents: number | null; currency: string; ref: string; invoice_id: string | null; code: string }[];
  paid: { id: string; name: string; at: string; amount_cents: number; currency: string; number: string; invoice_id: string; method: string; auto: boolean }[];
}

export function PaymentsPage() {
  const { data, reload } = useLoad<Payments>(() => api.get('/api/billing/payments'), []);
  if (!data) return <div className="s2-today" aria-busy="true" />;
  const short = data.waiting.filter((w) => w.short_cents !== null);
  const confirm = async (w: Payments['waiting'][number]) => {
    const part = w.short_cents !== null ? ` Khách mới chuyển ${money(w.short_cents, w.currency)}.` : '';
    if (!confirmAsk(`Tài khoản đã nhận đủ ${money(w.amount_cents, w.currency)} từ ${w.name}?${part}`)) return;
    if (await act(() => api.post(`/api/pay/vietqr/sessions/${w.id}/confirm`, {}), 'Đã xác nhận')) reload();
  };
  return (
    <div className="s2-today">
      <Head
        title="Thanh toán"
        actions={
          <A to="payment-plans" className="btn secondary">
            Trả góp
          </A>
        }
      >
        {short.length ? (
          <>
            <b>{short.length} khoản chuyển thiếu</b> cần kiểm tra.
          </>
        ) : data.waiting.length ? (
          <>
            <b>{data.waiting.length} khoản chờ tiền về.</b> Khoản có đúng mã tự khớp khi đã nối SePay.
          </>
        ) : (
          <>
            7 ngày qua thu <b>{money(data.last7, data.currency)}</b>.
          </>
        )}{' '}
        {data.bank ? null : (
          <A to="settings/payments" className="sl-link">
            Thêm tài khoản nhận VietQR
          </A>
        )}
      </Head>
      {data.waiting.length > 0 && (
        <section className="t2-sec">
          <div className="t2-sech">
            <h2>Chờ xác nhận</h2>
          </div>
          <ul className="t2-rows">
            {data.waiting.map((w) => (
              <li key={w.id} className="t2-row">
                <span className="t2-t">
                  <b>{w.name}</b>
                  <small>
                    {w.short_cents !== null ? `Mới nhận ${money(w.short_cents, w.currency)}, thiếu ${money(w.amount_cents - w.short_cents, w.currency)}` : `Mở mã QR ngày ${dayMonth(w.at)}`}
                    {w.ref ? ` · ${w.ref}` : ''}
                  </small>
                </span>
                <span className="num">{money(w.amount_cents, w.currency)}</span>
                <button className="btn secondary small" onClick={() => void confirm(w)}>
                  Đã nhận tiền
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="t2-sec">
        {data.waiting.length > 0 && (
          <div className="t2-sech">
            <h2>Đã nhận</h2>
          </div>
        )}
        {data.paid.length ? (
          <table className="t2-table sl-table">
            <thead>
              <tr>
                <th>Người trả</th>
                <th className="num">Số tiền</th>
                <th className="t2-hm">Cho hóa đơn</th>
                <th>Cách trả</th>
              </tr>
            </thead>
            <tbody>
              {data.paid.map((p) => (
                <tr key={p.id}>
                  <td>
                    <A to={`invoices/${p.invoice_id}`} className="b2-who">
                      <b>{p.name}</b>
                      <small className="num">{dayMonth(p.at)}</small>
                    </A>
                  </td>
                  <td className="num">{money(p.amount_cents, p.currency)}</td>
                  <td className="t2-hm c2-muted">{p.number}</td>
                  <td>
                    <St s={[methodLabel(p.method, p.auto) + (p.auto ? ', tự khớp' : ''), p.auto ? 'ok' : '']} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="t2-empty">Chưa nhận khoản nào.</p>
        )}
      </section>
    </div>
  );
}
