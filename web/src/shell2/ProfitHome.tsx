import { Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
import { localYmd } from '../format';
import { MoreHorizontal, X } from 'lucide-react';
import { api, currentLocation } from '../api';
import { Modal, pressable, useLoad } from '../ui';
import { can, useSession } from '../session';
import { lazyPages } from '../lazy';
import { Pop } from './DealTable';
import { A } from './parts';
import { TrendChart } from './ReportParts';
import { BUDGET_TEXT, ddmm, hText, monthsOf, pctText, periodRange, vnd, type Period } from './time-model';
import './deals.css';
import './projects.css';
import './reports.css';
import './time-profit.css';
// The project's budget window of the former page, loaded only when opened.
const { PmBudgetStrip } = lazyPages(() => import('../pages/PmBudget'), 'PmBudgetStrip');

/**
 * Lợi nhuận dự án of shell v2 (`profit`, an `also` of Bán hàng): does each project earn money?
 * Four key numbers (doanh thu, chi phí, lợi nhuận, biên), then a five-column table of projects (or customers) that opens a side
 * panel with the breakdown – invoiced and open revenue, hours × cost rate, external costs, budget – and a chart of revenue per
 * month (ReportParts). The period and "theo dự án / theo khách" sit in one line; CSV, budgets, retainers and cost rates sit in ⋯
 * (the last three open the former page's tabs `profit/budgets|retainer|kosten`). Only managers see margins, as before.
 * `?project=<id>` (from the project board) opens that project's panel. On a phone the numbers stack and projects become cards.
 * Data: GET /api/pm/billing/profitability (and …/export.csv), per month for the panel's chart.
 */

interface Row {
  key: string;
  label: string;
  color?: string;
  project_id?: string | null;
  hours: number;
  billable_hours: number;
  revenue_invoiced_cents: number;
  revenue_unbilled_cents: number;
  revenue_retainer_open_hours: number;
  revenue_cents: number;
  time_cost_cents: number;
  external_cost_cents: number;
  cost_cents: number;
  margin_cents: number;
  margin_percent: number | null;
  missing_cost_rate: boolean;
  budget_state?: string;
}
type Totals = Omit<Row, 'key' | 'label'>;
interface Report {
  rows: Row[];
  totals: Totals;
}

const PERIODS: [Period, string][] = [
  ['year', 'Năm nay'],
  ['quarter', 'Quý này'],
  ['month', 'Tháng này'],
  ['custom', 'Tuỳ chọn'],
];
const neg = (c: number) => (c < 0 ? ' pf-neg' : '');

export function ProfitHome() {
  const session = useSession();
  const manager = can(session, 'settings');
  const payments = can(session, 'payments');
  const today = localYmd();
  const [group, setGroup] = useState<'project' | 'client'>('project');
  const [period, setPeriod] = useState<Period>('year');
  const [custom, setCustom] = useState({
    from: `${today.slice(0, 4)}-01-01`,
    to: today,
  });
  const range = periodRange(period, today, custom);
  const qs = new URLSearchParams({
    group,
    from: range.from,
    to: range.to,
  }).toString();
  const r = useLoad(() => (manager ? api.get<Report>(`/api/pm/billing/profitability?${qs}`) : Promise.resolve(null)), [qs, manager]);
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState<string | null>(() => new URLSearchParams(location.search).get('project'));
  const csv = `/api/pm/billing/profitability/export.csv?${qs}&locationId=${encodeURIComponent(currentLocation())}`;
  const rows = r.data?.rows ?? [];
  const row = open ? rows.find((x) => (group === 'project' ? x.project_id === open : x.key === open)) : undefined;
  const pick = (x: Row) => {
    const id = group === 'project' ? (x.project_id ?? x.key) : x.key;
    setOpen(id);
    const q = new URLSearchParams(location.search);
    if (group === 'project' && x.project_id) q.set('project', x.project_id);
    history.replaceState(history.state, '', location.pathname + (q.toString() ? `?${q}` : ''));
  };
  const close = () => {
    setOpen(null);
    const q = new URLSearchParams(location.search);
    q.delete('project');
    history.replaceState(history.state, '', location.pathname + (q.toString() ? `?${q}` : ''));
  };

  const more = (
    <span className="ct-rel">
      <button className="btn secondary dl-ico" data-tour-holds={menu ? undefined : 'jc-tab-budgets jc-tab-retainer'} aria-label="Thêm thao tác lợi nhuận" aria-expanded={menu} onClick={() => setMenu(!menu)}>
        <MoreHorizontal size={16} />
      </button>
      {menu && (
        <Pop right onClose={() => setMenu(false)}>
          {manager && (
            <a role="menuitem" className="dl-mi" href={csv}>
              Xuất CSV
            </a>
          )}
          <A to="profit/budgets" className="dl-mi" tour="jc-tab-budgets">
            Ngân sách dự án
          </A>
          <A to="profit/retainer" className="dl-mi" tour="jc-tab-retainer">
            Retainer (gói giờ tháng)
          </A>
          <A to="profit/kosten" className="dl-mi">
            Giá vốn giờ & chi phí ngoài
          </A>
          <div className="pj-sep" role="separator" />
          {payments && (
            <A to="time/billing" className="dl-mi">
              Lập hoá đơn từ giờ
            </A>
          )}
          <A to="time" className="dl-mi">
            Chấm công
          </A>
          <A to="profit?view=full" className="dl-mi">
            Trang đầy đủ
          </A>
        </Pop>
      )}
    </span>
  );

  if (!manager)
    return (
      <div className="s2-today pf-page">
        <header className="t2-head">
          <div>
            <h1>Lợi nhuận dự án</h1>
            <p>Doanh thu, chi phí và biên lợi nhuận chỉ quản lý xem được.</p>
          </div>
          <div className="t2-acts">{more}</div>
        </header>
        <div className="pf-links">
          <A to="profit/budgets" className="btn secondary">
            Ngân sách dự án
          </A>
          <A to="profit/retainer" className="btn secondary">
            Retainer
          </A>
          <A to="profit/kosten" className="btn secondary">
            Chi phí ngoài
          </A>
        </div>
      </div>
    );

  const tot = r.data?.totals;
  return (
    <div className="s2-today pf-page">
      <header className="t2-head">
        <div>
          <h1>Lợi nhuận dự án</h1>
          <p>
            <span className="num">
              {ddmm(range.from)}/{range.from.slice(0, 4)} – {ddmm(range.to)}/{range.to.slice(0, 4)}
            </span>
            {r.data ? (
              <>
                {' · '}
                <b className="num">{rows.length}</b> {group === 'project' ? 'dự án' : 'khách hàng'}
              </>
            ) : null}
          </p>
        </div>
        <div className="t2-acts">{more}</div>
      </header>

      <div className="ct-tools pf-tools">
        <div className="ct-seg" role="group" aria-label="Nhóm theo">
          <button aria-pressed={group === 'project'} onClick={() => (setGroup('project'), close())}>
            Theo dự án
          </button>
          <button aria-pressed={group === 'client'} onClick={() => (setGroup('client'), close())}>
            Theo khách
          </button>
        </div>
        <div className="ct-seg" role="group" aria-label="Khoảng thời gian">
          {PERIODS.map(([k, l]) => (
            <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>
              {l}
            </button>
          ))}
        </div>
        {period === 'custom' && (
          <span className="pf-dates">
            <input type="date" value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} aria-label="Từ ngày" />
            <span aria-hidden="true">–</span>
            <input type="date" value={custom.to} min={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} aria-label="Đến ngày" />
          </span>
        )}
      </div>

      {!tot ? (
        r.error ? (
          <p className="t2-empty">{r.error}</p>
        ) : (
          <div className="ct-wait" aria-busy="true" />
        )
      ) : (
        <>
          <div className="pf-kpis" role="list" aria-label="Số liệu chính">
            <div className="pf-kpi" role="listitem">
              <span>Doanh thu</span>
              <b className="num">{vnd(tot.revenue_cents)}</b>
              <small>{vnd(tot.revenue_invoiced_cents)} đã xuất hoá đơn</small>
            </div>
            <div className="pf-kpi" role="listitem">
              <span>Chi phí</span>
              <b className="num">{vnd(tot.cost_cents)}</b>
              <small>{tot.external_cost_cents ? `${vnd(tot.external_cost_cents)} chi phí ngoài` : 'giờ làm × giá vốn'}</small>
            </div>
            <div className="pf-kpi" role="listitem">
              <span>Lợi nhuận</span>
              <b className={`num${neg(tot.margin_cents)}`}>{vnd(tot.margin_cents)}</b>
              <small>{hText(tot.hours)} đã làm</small>
            </div>
            <div className="pf-kpi" role="listitem">
              <span>Biên lợi nhuận</span>
              <b className={`num${neg(tot.margin_percent ?? 0)}`}>{pctText(tot.margin_percent)}</b>
              <small>trên doanh thu</small>
            </div>
          </div>
          {tot.missing_cost_rate && (
            <p className="pf-warn">
              Có người chưa có giá vốn giờ – giờ của họ đang tính chi phí 0 ₫. <A to="profit/kosten">Đặt giá vốn</A>
            </p>
          )}

          {!rows.length ? (
            <p className="t2-empty">Trong khoảng này chưa có giờ, chi phí hay hoá đơn retainer.</p>
          ) : (
            <>
              <div className="pf-box">
                <table className="pf-table">
                  <thead>
                    <tr>
                      <th scope="col">{group === 'client' ? 'Khách hàng' : 'Dự án'}</th>
                      <th scope="col" className="r">
                        Doanh thu
                      </th>
                      <th scope="col" className="r">
                        Chi phí
                      </th>
                      <th scope="col" className="r">
                        Lợi nhuận
                      </th>
                      <th scope="col" className="r">
                        Biên
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((x) => (
                      <tr key={x.key} {...pressable(() => pick(x))}>
                        <td>
                          <span className="pf-name">
                            {x.color && <i className="pj-pdot" style={{ '--pc': x.color } as CSSProperties} aria-hidden="true" />}
                            <b>{x.label}</b>
                          </span>
                          <RowFlags x={x} />
                        </td>
                        <td className="r num">{vnd(x.revenue_cents)}</td>
                        <td className="r num">{vnd(x.cost_cents)}</td>
                        <td className={`r num${neg(x.margin_cents)}`}>{vnd(x.margin_cents)}</td>
                        <td className="r">
                          <Margin p={x.margin_percent} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="pf-cards" aria-label={group === 'client' ? 'Khách hàng' : 'Dự án'}>
                {rows.map((x) => (
                  <li key={x.key} className="pf-card" {...pressable(() => pick(x))}>
                    <span className="pf-name">
                      {x.color && <i className="pj-pdot" style={{ '--pc': x.color } as CSSProperties} aria-hidden="true" />}
                      <b>{x.label}</b>
                      <Margin p={x.margin_percent} />
                    </span>
                    <span className="pf-cline">
                      <span>Doanh thu</span>
                      <b className="num">{vnd(x.revenue_cents)}</b>
                    </span>
                    <span className="pf-cline">
                      <span>Lợi nhuận</span>
                      <b className={`num${neg(x.margin_cents)}`}>{vnd(x.margin_cents)}</b>
                    </span>
                    <RowFlags x={x} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {row && <ProfitPanel row={row} group={group} range={range} onClose={close} />}
    </div>
  );
}

function Margin({ p }: { p: number | null }) {
  const v = p ?? 0;
  return <span className={`pf-margin${p === null ? '' : v < 0 ? ' bad' : v < 20 ? ' low' : ' ok'}`}>{pctText(p)}</span>;
}

function RowFlags({ x }: { x: Row }) {
  const b = x.budget_state ? BUDGET_TEXT[x.budget_state] : undefined;
  if (!b && !x.revenue_retainer_open_hours && !x.missing_cost_rate) return null;
  return (
    <span className="pf-flags">
      {b && <span className={`t2-st ${b[1]}`}>{b[0]}</span>}
      {x.revenue_retainer_open_hours > 0 && <span>{hText(x.revenue_retainer_open_hours)} trong retainer đang chạy</span>}
      {x.missing_cost_rate && <span>Thiếu giá vốn giờ</span>}
    </span>
  );
}

function ProfitPanel({ row: x, group, range, onClose }: { row: Row; group: 'project' | 'client'; range: { from: string; to: string }; onClose: () => void }) {
  const box = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState(false);
  const [budget, setBudget] = useState(false);
  const pid = group === 'project' ? (x.project_id ?? null) : null;
  const months = monthsOf(range.from, range.to);
  const trend = useLoad(
    () =>
      pid
        ? Promise.all(months.map((m) => api.get<Report>(`/api/pm/billing/profitability?group=project&project_id=${pid}&from=${m.from}&to=${m.to}`).then((r) => r.totals.revenue_cents / 100)))
        : Promise.resolve(null),
    [pid, range.from, range.to],
  );
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal') && onClose();
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('keydown', key), back?.focus?.());
  }, [onClose]);
  const b = x.budget_state ? BUDGET_TEXT[x.budget_state] : undefined;
  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel pf-panel" role="dialog" aria-modal="true" aria-label={x.label} tabIndex={-1} ref={box}>
        <header className="c2-ph">
          {x.color && <i className="pj-pdot tm-bigdot" style={{ '--pc': x.color } as CSSProperties} aria-hidden="true" />}
          <div className="c2-who">
            <h2>{x.label}</h2>
            <small>
              {hText(x.hours)} đã làm{x.billable_hours !== x.hours ? ` · ${hText(x.billable_hours)} tính phí` : ''}
              {b ? (
                <>
                  {' · '}
                  <span className={`t2-st ${b[1]}`}>{b[0]}</span>
                </>
              ) : null}
            </small>
          </div>
          {pid && (
            <span className="ct-rel">
              <button className="icon-btn" aria-label="Thêm thao tác với dự án" aria-expanded={menu} onClick={() => setMenu(!menu)}>
                <MoreHorizontal size={18} />
              </button>
              {menu && (
                <Pop right onClose={() => setMenu(false)}>
                  <A to={`pm/${pid}`} className="dl-mi">
                    Mở dự án
                  </A>
                  <A to={`time?project=${pid}`} className="dl-mi">
                    Chấm công của dự án
                  </A>
                  <button role="menuitem" onClick={() => (setMenu(false), setBudget(true))}>
                    Ngân sách & chi phí
                  </button>
                </Pop>
              )}
            </span>
          )}
          <button className="icon-btn" aria-label="Đóng" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="pf-big">
          <span className="pf-lbl">Lợi nhuận</span>
          <b className={`num${neg(x.margin_cents)}`}>{vnd(x.margin_cents)}</b>
          <Margin p={x.margin_percent} />
        </div>

        <dl className="pf-break">
          <dt>Doanh thu</dt>
          <dd className="num">
            <b>{vnd(x.revenue_cents)}</b>
          </dd>
          <dt className="sub">Đã xuất hoá đơn</dt>
          <dd className="sub num">{vnd(x.revenue_invoiced_cents)}</dd>
          <dt className="sub">Chưa xuất hoá đơn</dt>
          <dd className="sub num">{vnd(x.revenue_unbilled_cents)}</dd>
          {x.revenue_retainer_open_hours > 0 && (
            <>
              <dt className="sub">Trong retainer đang chạy</dt>
              <dd className="sub num">{hText(x.revenue_retainer_open_hours)}</dd>
            </>
          )}
          <dt>Chi phí</dt>
          <dd className="num">
            <b>{vnd(x.cost_cents)}</b>
          </dd>
          <dt className="sub">Giờ làm × giá vốn</dt>
          <dd className="sub num">{vnd(x.time_cost_cents)}</dd>
          <dt className="sub">Chi phí ngoài</dt>
          <dd className="sub num">{vnd(x.external_cost_cents)}</dd>
        </dl>
        {x.missing_cost_rate && (
          <p className="pf-warn">
            Thiếu giá vốn giờ của một số người. <A to="profit/kosten">Đặt giá vốn</A>
          </p>
        )}

        {pid && (
          <section className="pf-chart">
            <h3>Doanh thu theo tháng</h3>
            {trend.data ? <TrendChart keys={months.map((m) => m.key)} values={trend.data} fmt="money" label="Doanh thu theo tháng" /> : <div className="ct-wait" aria-busy="true" />}
          </section>
        )}

        <details className="pf-how">
          <summary>Cách tính</summary>
          <p>
            Doanh thu = giờ đã xuất hoá đơn (theo đơn giá đã tính) + hoá đơn retainer + giờ tính phí chưa xuất hoá đơn theo đơn giá hiện tại. Chi phí = số giờ × giá vốn giờ + chi phí ngoài. Hoá đơn đã
            huỷ không tính.
          </p>
        </details>

        {budget && pid && (
          <Modal title="Ngân sách & chi phí" onClose={() => setBudget(false)} wide>
            <Suspense fallback={<div className="ct-wait" aria-busy="true" />}>
              <PmBudgetStrip projectId={pid} />
            </Suspense>
          </Modal>
        )}
      </aside>
    </>
  );
}
