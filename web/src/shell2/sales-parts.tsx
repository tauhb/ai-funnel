import { A } from './parts';
import { SALES_TABS, type SalesTab } from './sales-model';
import './pills.css';

/** The small bar over Báo giá and the other sales tabs (s2-pills in shell2.css). */
export function SalesTabs({ cur }: { cur: SalesTab }) {
  return (
    <nav className="s2-pills" aria-label="Bán hàng" data-tour="nav-sales">
      {SALES_TABS.map(([k, l, to]) => (
        <A key={k} to={to} current={k === cur}>
          {l}
        </A>
      ))}
    </nav>
  );
}
