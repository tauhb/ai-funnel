import { api } from '../api';
import { useLoad } from '../ui';
import { money } from './DealPanel';

/**
 * Dự báo of Cơ hội (shell v2): the weighted forecast per expected close month (modules/deal-forecast.ts) and the four things that
 * make it unreliable – overdue, no close date, 14 days without activity, no owner. Follows the pipeline picker ('' = all).
 */

interface Card {
  count: number;
  value: number;
  deals: { id: string; name: string; value: number }[];
}
interface Forecast {
  open: { count: number; value: number; weighted: number };
  months: { month: string; count: number; value: number; weighted: number }[];
  later: { count: number; value: number; weighted: number };
  risks: { no_close_date: Card; overdue: Card; stale: Card; no_owner: Card };
}

const RISKS: [keyof Forecast['risks'], string][] = [
  ['overdue', 'Quá hạn chốt'],
  ['no_close_date', 'Chưa có ngày chốt'],
  ['stale', '14 ngày không hoạt động'],
  ['no_owner', 'Chưa có người phụ trách'],
];

export function DealOutlook({ pipelineId, onOpen }: { pipelineId: string; onOpen: (id: string) => void }) {
  const f = useLoad(() => api.get<Forecast>(`/api/deal-forecast?months=6${pipelineId ? `&pipeline_id=${encodeURIComponent(pipelineId)}` : ''}`), [pipelineId]).data;
  if (!f) return <div className="ct-wait" aria-busy="true" />;
  const max = Math.max(1, ...f.months.map((m) => m.value));
  const month = (ym: string) => `T${Number(ym.slice(5, 7))}/${ym.slice(2, 4)}`;
  return (
    <div className="dl-fc">
      <div className="dl-kpis">
        <div>
          <span>Đang mở</span>
          <b className="num">{f.open.count.toLocaleString('vi-VN')}</b>
        </div>
        <div>
          <span>Tổng giá trị</span>
          <b className="num">{money(f.open.value)}</b>
        </div>
        <div>
          <span>Dự báo có trọng số</span>
          <b className="num">{money(f.open.weighted)}</b>
        </div>
      </div>

      <section className="dl-months" aria-label="Dự báo theo tháng chốt">
        {f.months.map((m) => (
          <div key={m.month} className="dl-month" title={`${m.count} cơ hội · ${money(m.value)} · có trọng số ${money(m.weighted)}`}>
            <div className="dl-bar" aria-hidden="true">
              <span className="all" style={{ height: `${(m.value / max) * 100}%` }} />
              <span className="w" style={{ height: `${(m.weighted / max) * 100}%` }} />
            </div>
            <b className="num">{money(m.weighted)}</b>
            <span className="ct-soft num">
              {month(m.month)} · {m.count}
            </span>
          </div>
        ))}
        <p className="dl-legend ct-soft">
          <i className="all" /> tổng giá trị <i className="w" /> có trọng số theo xác suất giai đoạn · quá hạn tính vào tháng này · sau đó: {money(f.later.value)}
        </p>
      </section>

      <section className="dl-risks" aria-label="Rủi ro">
        {RISKS.map(([k, label]) => {
          const c = f.risks[k];
          return (
            <div key={k} className={`dl-risk${c.count ? ' warn' : ''}`}>
              <span>{label}</span>
              <b className="num">{c.count}</b> <span className="ct-soft num">{money(c.value)}</span>
              {c.deals.length > 0 && (
                <div className="dl-rnames">
                  {c.deals.slice(0, 3).map((d) => (
                    <button key={d.id} onClick={() => onOpen(d.id)}>
                      {d.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
