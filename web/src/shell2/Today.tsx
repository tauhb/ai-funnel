import './shell2.css';
import { api } from '../api';
import { fmtMoney } from '../i18n';
import { Icon, type IconName } from '../icons';
import { BASE, navigate, useLoad } from '../ui';
import { INDUSTRIES } from '../../../server/services/industry-model';
import { channelOf, dayTitle, deltaPct, isFresh, waitLabel } from './today-model';

/**
 * "Hôm nay" of shell v2 (DE_XUAT_REVAMP_UX.md §6): one question – what needs me now?
 * Three blocks: what to handle (unanswered messages, then what is overdue, in one list), today's schedule, two figures.
 * A business where nothing has happened yet gets its industry's first steps instead of zeros. Data: GET /api/today.
 */

interface TodayData {
  can: { conversations: boolean; contacts: boolean; calendars: boolean; payments: boolean; tasks: boolean };
  today: string;
  timezone: string;
  now: string;
  waiting: { count: number; items: { id: string; contact_id: string; name: string; first: string; channel: string; text: string; minutes: number }[] };
  kpis: { appointments: { today: number; upcoming: number } | null; contacts: { last7: number; prev7: number } | null; revenue: { currency: string; last30: number; prev30: number } | null };
  todo: { kind: string; count: number; title: string; detail: string; to: string; action: string }[];
  schedule: { id: string; title: string; start_at: string; end_at: string; status: string; contact_id: string | null; name: string; staff: string }[];
}

const STATUS: Record<string, [string, 'ok' | 'wait' | 'bad' | 'none']> = {
  confirmed: ['Đã xác nhận', 'ok'],
  showed: ['Đã đến', 'ok'],
  noshow: ['Không đến', 'bad'],
  new: ['Chờ xác nhận', 'wait'],
  pending: ['Chờ xác nhận', 'wait'],
};

function A({ to, className, children, label }: { to: string; className?: string; children: React.ReactNode; label?: string }) {
  return (
    <a
      href={`${BASE}/${to}`}
      className={className}
      aria-label={label}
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

const TODO_ICON: Record<string, IconName> = { invoice: 'invoices', unowned: 'contacts', tasks: 'tasks' };

function Delta({ now, before, since }: { now: number; before: number; since: string }) {
  const d = deltaPct(now, before);
  if (d === null) return <small className="t2-sub">Chưa có số liệu {since} để so</small>;
  return (
    <small className="t2-sub">
      <span className={d > 0 ? 't2-good' : d < 0 ? 't2-bad' : ''}>
        {d > 0 ? '+' : ''}
        {d.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%
      </span>{' '}
      so với {since}
    </small>
  );
}

/** Shell v3: the two lists of the day on top of the classic dashboard. */
export function TodayLists({ permitted }: { permitted: (route: string) => boolean }) {
  return <Today permitted={permitted} bare />;
}

export function Today({ permitted, bare }: { permitted: (route: string) => boolean; bare?: boolean }) {
  const { data, loading } = useLoad<TodayData>(() => api.get('/api/today'), []);
  const ind = useLoad<{ industry: string | null }>(() => api.get('/api/industry'), []);
  if (loading && !data) return <div className="s2-today" aria-busy="true" />;
  if (!data) return null;
  const { can, waiting, kpis, todo, schedule } = data;
  const first = waiting.items[0];
  const clock = new Intl.DateTimeFormat('vi-VN', { timeZone: data.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fresh = isFresh(data);
  const steps = fresh ? (INDUSTRIES.find((i) => i.key === ind.data?.industry)?.tasks ?? []).filter((x) => permitted(x.to.split(/[/?]/)[0])) : [];
  const count = waiting.count + todo.length;

  return (
    <div className="s2-today">
      {!bare && <header className="t2-head">
        <div>
          <h1>Hôm nay</h1>
          <p>{dayTitle(data.today)}</p>
        </div>
        <div className="t2-acts">
          {can.calendars && (
            <A to="calendars" className="btn secondary">
              Đặt lịch
            </A>
          )}
          {first && (
            <A to={`conversations/${first.id}`} className="btn">
              Trả lời {first.first}
            </A>
          )}
        </div>
      </header>}

      <div className="td-grid">
        <section className="td-box" data-tour="dashboard-todo">
          <header>
            <h2>{steps.length ? 'Bắt đầu' : 'Cần xử lý'}</h2>
            {!!count && <span className="num">{count}</span>}
            {waiting.count > 4 && <A to="conversations">Xem cả {waiting.count} tin chờ</A>}
          </header>
          {count || steps.length ? (
            <ul className="t2-rows">
              {waiting.items.slice(0, 4).map((w) => {
                const [icon, label] = channelOf(w.channel);
                return (
                  <li key={w.id}>
                    <A to={`conversations/${w.id}`} className="t2-row">
                      <span className="t2-ch" title={label}>
                        <Icon name={icon as IconName} size={15} />
                      </span>
                      <span className="t2-t">
                        <b>{w.name}</b>
                        <small>{w.text || label}</small>
                      </span>
                      <span className={`t2-r num${w.minutes >= 15 ? ' t2-bad' : ''}`}>chờ {waitLabel(w.minutes)}</span>
                    </A>
                  </li>
                );
              })}
              {todo.map((x) => (
                <li key={x.kind}>
                  <A to={x.to} className="t2-row">
                    <span className="t2-ch">
                      <Icon name={TODO_ICON[x.kind] ?? 'tasks'} size={15} />
                    </span>
                    <span className="t2-t">
                      <b>{x.title}</b>
                      <small>{x.detail}</small>
                    </span>
                    <span className="td-act">
                      {x.action} <Icon name="move" size={14} />
                    </span>
                  </A>
                </li>
              ))}
              {steps.map((x) => (
                <li key={x.to}>
                  <A to={x.to} className="t2-row">
                    <span className="t2-t">
                      <b>{x.label}</b>
                    </span>
                    <span className="td-act">
                      <Icon name="move" size={14} />
                    </span>
                  </A>
                </li>
              ))}
            </ul>
          ) : (
            <p className="td-empty">Không có tin chờ trả lời hay việc quá hạn.</p>
          )}
        </section>

        <div className="td-side">
          {can.calendars && (
            <section className="td-box" data-tour="dashboard-next">
              <header>
                <h2>Lịch hôm nay</h2>
                {!!schedule.length && <span className="num">{schedule.length}</span>}
                <A to="calendars">Mở lịch</A>
              </header>
              {schedule.length ? (
                <ul className="t2-rows">
                  {schedule.slice(0, 8).map((a) => {
                    const [label, tone] = STATUS[a.status] ?? [a.status, 'none'];
                    return (
                      <li key={a.id} className={a.end_at < data.now ? 'td-past' : undefined}>
                        <A to={a.contact_id ? `contacts/${a.contact_id}` : 'calendars'} className="t2-row">
                          <span className="td-time num">{clock.format(new Date(a.start_at))}</span>
                          <span className="t2-t">
                            <b>{a.name || a.title}</b>
                            <small>{[a.name && a.title, a.staff].filter(Boolean).join(' · ')}</small>
                          </span>
                          <span className={`t2-st t2-r ${tone}`}>{label}</span>
                        </A>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="td-empty">Chưa có lịch hẹn.</p>
              )}
            </section>
          )}
          {!bare && !fresh && (kpis.contacts || kpis.revenue) && (
            <dl className="td-box td-figs" data-tour="dashboard-stats">
              {kpis.contacts && (
                <div data-tour="dashboard-leads">
                  <dt>Khách mới, 7 ngày</dt>
                  <dd className="num">{kpis.contacts.last7.toLocaleString('vi-VN')}</dd>
                  <Delta now={kpis.contacts.last7} before={kpis.contacts.prev7} since="tuần trước" />
                </div>
              )}
              {kpis.revenue && (
                <div>
                  <dt>Doanh thu, 30 ngày</dt>
                  <dd className="num">{fmtMoney(kpis.revenue.last30, kpis.revenue.currency, { maximumFractionDigits: 0 })}</dd>
                  <Delta now={kpis.revenue.last30} before={kpis.revenue.prev30} since="30 ngày trước" />
                </div>
              )}
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}
