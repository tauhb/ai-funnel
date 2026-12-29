import { api } from '../api';
import { fmtMoney } from '../i18n';
import { useSession } from '../session';
import { BASE, navigate, useLoad } from '../ui';
import { deltaPct } from './today-model';

/**
 * Tổng quan Agency of shell v2 (research/revamp/aifunnel-prototype.html a-home): which of my businesses needs me?
 * One sentence, three figures, the businesses that need attention next to all of them. A click works in that business.
 * Data: GET /api/agency/home (server/modules/agency-home.ts). The project cards: `agency/projects?view=full`.
 */

type Kind = 'unpaid' | 'paused' | 'trial' | 'waiting' | 'idle';
export interface Business {
  id: string;
  name: string;
  line: string;
  issue: { kind: Kind; rank: number; text: string } | null;
}
interface Home {
  total: number;
  active: number;
  mrr: { currency: string; cents: number } | null;
  contacts: { last7: number; prev7: number };
  businesses: Business[];
}

const STATE: Record<Kind, [string, 'bad' | 'wait']> = {
  unpaid: ['Chưa trả tiền gói', 'bad'],
  trial: ['Sắp hết dùng thử', 'bad'],
  paused: ['Tạm dừng', 'bad'],
  waiting: ['Khách chờ lâu', 'wait'],
  idle: ['Ít dùng', 'wait'],
};
/** The state of a business as a label and a tone. */
export const healthOf = (b: Pick<Business, 'issue'>): readonly [string, string] => (b.issue ? STATE[b.issue.kind] : ['Dùng đều', 'ok']);
const ACTION: Record<Kind, string> = { unpaid: 'Xem gói', trial: 'Xem gói', paused: 'Xem gói', waiting: 'Trả lời khách', idle: 'Vào làm việc' };
/** Six marks turned around the theme's accent (Cài đặt → Giao diện), so every look keeps them in tune. */
const HUES = [0, 60, 120, 180, 240, 300].map((h) => `oklch(from var(--brand) 0.52 0.12 calc(h + ${h}))`);

export function Mark({ name, i }: { name: string; i: number }) {
  const letters = name.split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase();
  return (
    <span className="ah-mark" style={{ background: HUES[i % HUES.length] }} aria-hidden="true">
      {letters}
    </span>
  );
}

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

export function AgencyHome() {
  const session = useSession();
  const { data } = useLoad<Home>(() => api.get('/api/agency/home'), []);
  if (!data) return <div className="s2-today" aria-busy="true" />;
  const order = new Map(data.businesses.map((b, i) => [b.id, i]));
  const need = data.businesses.filter((b) => b.issue).sort((a, b) => a.issue!.rank - b.issue!.rank);
  const d = deltaPct(data.contacts.last7, data.contacts.prev7);
  const enter = (b: Business, page = 'dashboard') => session.switchLocation(b.id, page);
  const fix = (b: Business) => (b.issue!.kind === 'waiting' ? enter(b, 'conversations') : b.issue!.kind === 'idle' ? enter(b) : navigate('agency/saas'));

  return (
    <div className="s2-today">
      <header className="t2-head">
        <div>
          <h1>Tổng quan</h1>
          <p>
            {need.length ? (
              <>
                <b>{need.length} doanh nghiệp cần chú ý</b>, gấp nhất là {need[0].name}.
              </>
            ) : data.total ? (
              'Mọi doanh nghiệp đều ổn.'
            ) : (
              'Chưa có doanh nghiệp nào.'
            )}
          </p>
        </div>
        <div className="t2-acts">
          <A to="agency/clients?new=1" className="btn">
            Thêm doanh nghiệp
          </A>
        </div>
      </header>

      <dl className="t2-kpis">
        <div>
          <dt>Doanh nghiệp đang dùng</dt>
          <dd className="num">
            {data.active}
            <small className="ah-of"> / {data.total}</small>
          </dd>
          <small className="t2-sub">có người làm việc trong 7 ngày</small>
        </div>
        <div>
          <dt>Doanh thu định kỳ</dt>
          {data.mrr ? (
            <>
              <dd className="num">{fmtMoney(data.mrr.cents, data.mrr.currency, { maximumFractionDigits: 0 })}</dd>
              <small className="t2-sub">mỗi tháng</small>
            </>
          ) : (
            <>
              <dd className="num m2-none">—</dd>
              <small className="t2-sub">
                <A to="agency/saas">Tạo gói bán cho khách</A>
              </small>
            </>
          )}
        </div>
        <div>
          <dt>Khách mới ở các doanh nghiệp</dt>
          <dd className="num">{data.contacts.last7.toLocaleString('vi-VN')}</dd>
          <small className="t2-sub">
            {d === null ? (
              '7 ngày qua'
            ) : (
              <>
                <span className={d > 0 ? 't2-good' : d < 0 ? 't2-bad' : ''}>
                  {d > 0 ? '+' : ''}
                  {d.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%
                </span>{' '}
                so với tuần trước
              </>
            )}
          </small>
        </div>
      </dl>

      <div className="t2-cols">
        <section className="t2-sec">
          <div className="t2-sech">
            <h2>Cần chú ý</h2>
          </div>
          {need.length ? (
            <ul className="t2-rows">
              {need.slice(0, 5).map((b) => (
                <li key={b.id} className="t2-row">
                  <Mark name={b.name} i={order.get(b.id)!} />
                  <span className="t2-t">
                    <b>{b.name}</b>
                    <small>{b.issue!.text}</small>
                  </span>
                  <button className="btn secondary small" onClick={() => fix(b)}>
                    {ACTION[b.issue!.kind]}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="t2-empty">Không có gì cần xử lý.</p>
          )}
        </section>
        <section className="t2-sec" data-tour="agency-projects">
          <div className="t2-sech">
            <h2>Doanh nghiệp</h2>
            <A to="agency/clients">Xem bảng</A>
          </div>
          {data.businesses.length ? (
            <ul className="t2-rows">
              {data.businesses.slice(0, 8).map((b, i) => {
                const [label, tone] = healthOf(b);
                return (
                  <li key={b.id}>
                    <button className="t2-row ah-enter" onClick={() => enter(b)} aria-label={`Vào làm việc: ${b.name}`}>
                      <Mark name={b.name} i={i} />
                      <span className="t2-t">
                        <b>{b.name}</b>
                        {b.line && <small>{b.line}</small>}
                      </span>
                      <span className={`t2-st ${tone}`}>{label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="t2-empty">
              <A to="agency/clients?new=1">Thêm doanh nghiệp đầu tiên</A>.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
