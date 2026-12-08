import { api } from '../api';
import { fmtMoney } from '../i18n';
import { BASE, navigate, useLoad } from '../ui';
import { deltaPct } from './today-model';

/**
 * Marketing of shell v2 (research/revamp/aifunnel-prototype.html vMarketing): where do my new customers come from, what does it
 * cost, what is running? One sentence, three figures, then new customers by source next to what is running now.
 * The detailed source analysis (first / last touch, funnels, UTM) stays one click away: `attribution?view=full`.
 * Data: GET /api/marketing/overview (server/modules/marketing-overview.ts).
 */

interface Overview {
  contacts: { last7: number; prev7: number };
  bookings: { last7: number; prev7: number };
  ads: { connected: boolean; currency: string; spend7: number; leads7: number };
  sources: { source: string; contacts: number; booked: number; bought: number }[];
  running: { kind: string; title: string; detail: string; to: string }[];
}

const num = (n: number) => n.toLocaleString('vi-VN');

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

function Delta({ now, before, unit }: { now: number; before: number; unit: string }) {
  const d = deltaPct(now, before);
  if (d === null) return <small className="t2-sub">{unit}</small>;
  return (
    <small className="t2-sub">
      <span className={d > 0 ? 't2-good' : d < 0 ? 't2-bad' : ''}>
        {d > 0 ? '+' : ''}
        {d.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%
      </span>{' '}
      {unit}
    </small>
  );
}

export function Marketing() {
  const { data } = useLoad<Overview>(() => api.get('/api/marketing/overview'), []);
  if (!data) return <div className="s2-today" aria-busy="true" />;
  const top = data.sources[0];
  const money = (c: number) => fmtMoney(c, data.ads.currency, { maximumFractionDigits: 0 });
  const perLead = data.ads.leads7 ? Math.round(data.ads.spend7 / data.ads.leads7) : 0;

  return (
    <div className="s2-today">
      <header className="t2-head">
        <div>
          <h1>Marketing</h1>
          <p>
            {data.contacts.last7 ? (
              <>
                <b>{num(data.contacts.last7)} khách mới</b> trong 7 ngày
                {top ? `, nhiều nhất từ ${top.source}` : ''}
                {data.ads.spend7 ? `. Quảng cáo đã chi ${money(data.ads.spend7)}.` : '.'}
              </>
            ) : (
              'Tuần này chưa có khách mới. Một chiến dịch hoặc bài đăng sẽ giúp.'
            )}
          </p>
        </div>
        <div className="t2-acts">
          <A to="ads" className="btn secondary">
            Quảng cáo
          </A>
          <A to="campaigns" className="btn">
            Tạo chiến dịch
          </A>
        </div>
      </header>

      <dl className="t2-kpis">
        <div>
          <dt>Khách mới, 7 ngày</dt>
          <dd className="num">{num(data.contacts.last7)}</dd>
          <Delta now={data.contacts.last7} before={data.contacts.prev7} unit="so với tuần trước" />
        </div>
        <div>
          <dt>Lịch hẹn mới, 7 ngày</dt>
          <dd className="num">{num(data.bookings.last7)}</dd>
          <Delta now={data.bookings.last7} before={data.bookings.prev7} unit="so với tuần trước" />
        </div>
        <div>
          <dt>Chi quảng cáo, 7 ngày</dt>
          {data.ads.connected ? (
            <>
              <dd className="num">{money(data.ads.spend7)}</dd>
              <small className="t2-sub">{data.ads.leads7 ? `${money(perLead)} mỗi khách · ${num(data.ads.leads7)} khách` : 'chưa có khách từ quảng cáo'}</small>
            </>
          ) : (
            <>
              <dd className="num m2-none">—</dd>
              <small className="t2-sub">
                <A to="ads">Kết nối Facebook, Google, TikTok</A>
              </small>
            </>
          )}
        </div>
      </dl>

      <div className="t2-cols">
        <section className="t2-sec">
          <div className="t2-sech">
            <h2>Khách mới theo nguồn, 30 ngày</h2>
            <A to="attribution?view=full">Phân tích chi tiết</A>
          </div>
          {data.sources.length ? (
            <table className="t2-table">
              <thead>
                <tr>
                  <th>Nguồn</th>
                  <th className="num m2-n">Khách mới</th>
                  <th className="num m2-n">Đặt lịch</th>
                  <th className="num m2-n">Đã mua</th>
                </tr>
              </thead>
              <tbody>
                {data.sources.map((s) => (
                  <tr key={s.source}>
                    <td>{s.source}</td>
                    <td className="num m2-n">{num(s.contacts)}</td>
                    <td className="num m2-n">{num(s.booked)}</td>
                    <td className="num m2-n">{num(s.bought)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="t2-empty">Chưa có khách mới trong 30 ngày.</p>
          )}
        </section>

        <section className="t2-sec">
          <div className="t2-sech">
            <h2>Đang chạy</h2>
            <A to="apps">Thêm công cụ</A>
          </div>
          {data.running.length ? (
            <ul className="t2-rows">
              {data.running.map((r, i) => (
                <li key={i}>
                  <A to={r.to} className="t2-row">
                    <span className="t2-t">
                      <b>{r.title}</b>
                      <small>{r.detail}</small>
                    </span>
                  </A>
                </li>
              ))}
            </ul>
          ) : (
            <p className="t2-empty">
              Chưa có gì đang chạy. <A to="campaigns">Lên lịch một chiến dịch</A> hoặc <A to="social">một bài đăng</A>.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
