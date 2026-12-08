import '../shell2/shell2.css';
import { api } from '../api';
import { TABS, type Stage } from '../shell2/customers-model';
import { useLoad } from '../ui';

export { CustomerPanel } from '../shell2/Customers';

/** Where each customer stands, as tabs above the classic list (filters, smart lists, columns and bulk actions stay). */
export function StageTabs({ value, onChange, total }: { value: string; onChange: (s: string) => void; total?: number }) {
  const { data } = useLoad<{ counts: Record<'all' | Stage, number> }>(() => api.get('/api/customers?stage=all'), [total]);
  return (
    <div className="c2-tabs ngoc-stages" role="tablist" aria-label="Giai đoạn">
      {TABS.map(([k, label]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)}>
          {label}
          {data && <span className="num">{data.counts[k].toLocaleString('vi-VN')}</span>}
        </button>
      ))}
    </div>
  );
}
