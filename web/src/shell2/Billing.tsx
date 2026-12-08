import { useState } from 'react';
import { api } from '../api';
import { fmtMoney } from '../i18n';
import { act, BASE, navigate, useLoad } from '../ui';
import { deltaPct } from './today-model';

/**
 * Hóa đơn of shell v2 (research/revamp/aifunnel-prototype.html vSales, sub 3): who owes me money?
 * One sentence on the longest overdue invoice, three figures (to collect, overdue, paid in 30 days), then the open invoices by due
 * date with a reminder button, followed by the ones paid lately. Everything else (quotes, credit notes, subscriptions, filters):
 * `invoices?view=full`. Data: GET /api/billing/overview; the reminder re-sends the invoice (POST /api/invoices/:id/send).
 */

interface Row {
  id: string;
  number: string;
  title: string;
  name: string;
  contact_id: string | null;
  state: 'open' | 'paid';
  left_cents: number;
  total_cents: number;
  due_at?: string | null;
  paid_at?: string;
  days_late: number;
}
interface Overview {
  currency: string;
  open: { cents: number; count: number };
  overdue: { cents: number; count: number };
  paid: { last30: number; prev30: number };
  rows: Row[];
}

/** "16/12" (the day in the browser's time zone; a bare YYYY-MM-DD as that day). */
const day = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};

function A({ to, className, children }: { to: string; className?: string; children: React.ReactNode }) {
  return (
    <a
      href={`${BASE}/${to}`}
      className={className}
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

export function Billing() {
  const { data } = useLoad<Overview>(() => api.get('/api/billing/overview'), []);
  const [sent, setSent] = useState<Record<string, boolean>>({});
  if (!data) return <div className="s2-today" aria-busy="true" />;
  const m = (c: number) => fmtMoney(c, data.currency, { maximumFractionDigits: 0 });
  const worst = data.rows.filter((r) => r.state === 'open' && r.days_late > 0).sort((a, b) => b.days_late - a.days_late)[0];
  const d = deltaPct(data.paid.last30, data.paid.prev30);

  const create = async () => {
    const r = await act(() => api.post<{ id: string }>('/api/invoices', { kind: 'invoice', items: [{ name: 'Dịch vụ', qty: 1, price_cents: 0 }] }));
    if (r) navigate(`invoices/${r.id}`);
  };
  const remind = async (r: Row) => {
    if (await act(() => api.post(`/api/invoices/${r.id}/send`, {}), `Đã gửi lại ${r.number}`)) setSent((s) => ({ ...s, [r.id]: true }));
  };

  return (
    <div className="s2-today">
      <header className="t2-head">
        <div>
          <h1>Hóa đơn</h1>
          <p>
            {worst ? (
              <>
                <b>
                  {m(data.overdue.cents)} quá hạn
                </b>
                {data.overdue.count > 1 ? ` ở ${data.overdue.count} hóa đơn` : ''}, lâu nhất {worst.name} ({worst.days_late} ngày).
              </>
            ) : data.open.count ? (
              <>
                Không có hóa đơn quá hạn. <b>{m(data.open.cents)}</b> đang chờ thanh toán.
              </>
            ) : (
              'Không ai còn nợ tiền.'
            )}
          </p>
        </div>
        <div className="t2-acts">
          <A to="invoices?view=full" className="btn secondary">
            Báo giá & tất cả
          </A>
          <button className="btn" onClick={() => void create()}>
            Tạo hóa đơn
          </button>
        </div>
      </header>

      <dl className="t2-kpis">
        <div>
          <dt>Còn phải thu</dt>
          <dd className="num">{m(data.open.cents)}</dd>
          <small className="t2-sub">{data.open.count} hóa đơn</small>
        </div>
        <div>
          <dt>Quá hạn</dt>
          <dd className={`num${data.overdue.cents ? ' t2-bad' : ''}`}>{m(data.overdue.cents)}</dd>
          <small className="t2-sub">{data.overdue.count} hóa đơn</small>
        </div>
        <div>
          <dt>Đã thu, 30 ngày</dt>
          <dd className="num">{m(data.paid.last30)}</dd>
          <small className="t2-sub">
            {d === null ? (
              'chưa có 30 ngày trước để so'
            ) : (
              <>
                <span className={d > 0 ? 't2-good' : d < 0 ? 't2-bad' : ''}>
                  {d > 0 ? '+' : ''}
                  {d.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%
                </span>{' '}
                so với 30 ngày trước
              </>
            )}
          </small>
        </div>
      </dl>

      <section className="t2-sec">
        {data.rows.length ? (
          <table className="t2-table">
            <thead>
              <tr>
                <th>Khách</th>
                <th className="t2-hm">Nội dung</th>
                <th className="num">Còn lại</th>
                <th className="t2-hm">Hạn trả</th>
                <th>
                  <span className="sr-only">Việc cần làm</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <A to={`invoices/${r.id}`} className="b2-who">
                      <b>{r.name}</b>
                      <small className="num">{r.number}</small>
                    </A>
                  </td>
                  <td className="t2-hm b2-title">{r.title || '—'}</td>
                  <td className="num">{r.state === 'paid' ? <span className="c2-muted">0</span> : m(r.left_cents)}</td>
                  <td className={`t2-hm num b2-due${r.days_late ? ' t2-bad' : ''}${r.state === 'paid' ? ' c2-muted' : ''}`}>{r.state === 'paid' ? `Thu ${day(r.paid_at)}` : r.days_late ? `Quá ${r.days_late} ngày` : day(r.due_at)}</td>
                  <td className="b2-act">
                    {r.state === 'paid' ? (
                      <span className="t2-st ok">Đã thanh toán</span>
                    ) : sent[r.id] ? (
                      <span className="t2-st wait">Đã gửi nhắc</span>
                    ) : (
                      <button className="btn secondary small" onClick={() => void remind(r)}>
                        Gửi nhắc
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="t2-empty">Chưa có hóa đơn nào.</p>
        )}
      </section>
    </div>
  );
}
