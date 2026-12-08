import { useMemo, useState } from 'react';
import { api } from '../api';
import { lazyPages } from '../lazy';
import { act, ActionMenu, navigate, pressable, useLoad } from '../ui';
import { A, dayMonth } from './parts';
import { money, num, Pill, Search, SidePanel } from './shop-parts';
import './shop2.css';
import './kho-hang.css';

/**
 * Kho hàng of shell v2 (route inventory[/<tab>]), in the look of Sản phẩm & Đơn hàng. Three blocks: the figures (mặt hàng, sắp hết,
 * giá trị tồn), the small tabs, and the tab. Tồn kho is a five-column table (sản phẩm, tồn, sắp hết, giá vốn, vị trí) with chips
 * (sắp hết, hết hàng, each warehouse, ngừng dùng); a row opens the article in a side panel with the stock per warehouse, a quick
 * move (nhập / xuất / kiểm kê / chuyển kho) and its recent moves. Biến động, Đặt hàng, Kiểm kê, Kho, định giá and cài đặt reuse the
 * classic parts of pages/Inventory.tsx, loaded on demand; Nhà cung cấp groups the articles by supplier.
 */

const { ArticleModal, MovementModal, Movements, Orders, Counts, Valuation, Places, InvSettings } = lazyPages(
  () => import('../pages/Inventory'),
  'ArticleModal',
  'MovementModal',
  'Movements',
  'Orders',
  'Counts',
  'Valuation',
  'Places',
  'InvSettings',
);

type Tab = 'stock' | 'movements' | 'orders' | 'counts' | 'places' | 'suppliers' | 'valuation' | 'settings';
const TABS: [Tab, string][] = [
  ['stock', 'Tồn kho'],
  ['movements', 'Biến động'],
  ['orders', 'Đặt hàng'],
  ['counts', 'Kiểm kê'],
  ['places', 'Kho'],
  ['suppliers', 'Nhà cung cấp'],
];
const MORE: Record<string, string> = { valuation: 'Định giá tồn kho', settings: 'Cài đặt kho' };
const tabOf = (t?: string): Tab => (t && (TABS.some(([k]) => k === t) || t in MORE) ? (t as Tab) : 'stock');
const vnd = (cents: number) => money(cents, 'VND');
const qty = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
const MOVE: Record<string, string> = { receipt: 'Nhập kho', issue: 'Xuất kho', transfer_out: 'Chuyển đi', transfer_in: 'Chuyển đến', correction: 'Điều chỉnh', count: 'Chênh lệch kiểm kê' };

type Art = { id: string; sku: string; name: string; variant: string; ean: string; unit: string; qty: number; min_stock: number; reorder_qty: number; low: boolean; active: number; avg_cost_cents: number; value_cents: number; supplier_name: string; places: { place_id: string; place: string; qty: number }[] };
type Place = { id: string; name: string; code: string; active: number; is_default: number; articles?: number };

export function KhoHome({ tab }: { tab?: string }) {
  const t = tabOf(tab);
  const status = useLoad<any>(() => api.get('/api/inventory/status'), []);
  const places = useLoad<Place[]>(() => api.get('/api/inventory/places'), []);
  const articles = useLoad<Art[]>(() => api.get('/api/inventory/articles?all=1&limit=2000'), []);
  const [edit, setEdit] = useState<Partial<Art> | null>(null);
  const [move, setMove] = useState(false);
  const [supplier, setSupplier] = useState('');
  const st = status.data;
  const arts = articles.data ?? [];
  const pl = places.data ?? [];
  const refresh = () => (void status.reload(), void articles.reload(), void places.reload());
  const label = (k: Tab, l: string) => (k === 'orders' && st?.open_orders ? `${l} ${st.open_orders}` : k === 'counts' && st?.open_counts ? `${l} ${st.open_counts}` : l);
  const go = (k: Tab) => navigate(`inventory/${k}`);

  return (
    <div className="s2-today sp-page kh-page">
      <header className="t2-head">
        <div>
          <h1>Kho hàng</h1>
          <p>{st?.low ? <b>{num(st.low)} mặt hàng sắp hết, nên đặt thêm.</b> : 'Tồn kho, nhập xuất và đặt hàng nhà cung cấp.'}</p>
        </div>
        <div className="t2-acts">
          <button className="btn" data-tour="inv-new-article" onClick={() => setEdit({})}>
            + Mặt hàng
          </button>
          <ActionMenu label="Thêm thao tác">
            <button type="button" onClick={() => setMove(true)}>
              Ghi biến động
            </button>
            <button type="button" onClick={() => go('orders')}>
              Đặt hàng nhà cung cấp
            </button>
            <button type="button" onClick={() => go('counts')}>
              Kiểm kê
            </button>
            <button type="button" onClick={() => navigate('inventory/valuation')}>
              {MORE.valuation}
            </button>
            <button type="button" onClick={() => navigate('inventory/settings')}>
              {MORE.settings}
            </button>
            <A to="inventory?view=full">Màn kho cổ điển</A>
          </ActionMenu>
        </div>
      </header>

      <dl className="t2-kpis kh-kpis" data-tour="inv-stats">
        <div>
          <dt>Mặt hàng</dt>
          <dd className="num">{st ? num(st.articles) : '—'}</dd>
          <small className="kh-sub">trong {st ? num(st.places) : '—'} kho</small>
        </div>
        <div className="kh-click" {...pressable(() => navigate('inventory/stock?low=1'))} aria-label="Xem hàng sắp hết">
          <dt>Sắp hết</dt>
          <dd className={`num${st?.low ? ' kh-low' : ''}`}>{st ? num(st.low) : '—'}</dd>
          <small className="kh-sub">dưới mức tối thiểu</small>
        </div>
        <div>
          <dt>Giá trị tồn kho</dt>
          <dd className="num">{st ? vnd(st.value_cents) : '—'}</dd>
          <small className="kh-sub">theo giá vốn bình quân</small>
        </div>
      </dl>

      <div className="c2-bar sp-bar kh-bar">
        <div className="c2-tabs" role="tablist" aria-label="Phần kho hàng">
          {TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={t === k} onClick={() => (setSupplier(''), go(k))}>
              {label(k, l)}
            </button>
          ))}
          {t in MORE && (
            <button role="tab" aria-selected>
              {MORE[t]}
            </button>
          )}
        </div>
      </div>

      {t === 'stock' && (articles.data ? <Stock arts={arts} places={pl} supplier={supplier} onSupplier={setSupplier} onEdit={setEdit} onChange={refresh} /> : <div aria-busy="true" className="kh-wait" />)}
      {t === 'suppliers' && <Suppliers arts={arts} onPick={(s) => (setSupplier(s), go('stock'))} />}
      {t !== 'stock' && t !== 'suppliers' && (
        <div className="kh-classic">
          {t === 'movements' && <Movements articles={arts} places={pl} onChange={refresh} />}
          {t === 'orders' && <Orders articles={arts} places={pl} onChange={refresh} />}
          {t === 'counts' && <Counts places={pl} onChange={refresh} />}
          {t === 'places' && <Places places={pl} onChange={refresh} />}
          {t === 'valuation' && <Valuation />}
          {t === 'settings' && <InvSettings />}
        </div>
      )}

      {edit && <ArticleModal article={edit.id ? edit : undefined} articles={arts} places={pl} onClose={() => setEdit(null)} onDone={() => (setEdit(null), refresh())} />}
      {move && <MovementModal articles={arts} places={pl} initial={{}} onClose={() => setMove(false)} onDone={() => (setMove(false), refresh())} />}
    </div>
  );
}

// --- Tồn kho -------------------------------------------------------------------------------------------------------------------

type Chip = 'low' | 'out' | 'inactive' | `p:${string}`;

function Stock({ arts, places, supplier, onSupplier, onEdit, onChange }: { arts: Art[]; places: Place[]; supplier: string; onSupplier: (s: string) => void; onEdit: (a: Art) => void; onChange: () => void }) {
  const [q, setQ] = useState('');
  const [chips, setChips] = useState<Chip[]>(() => (new URLSearchParams(location.search).get('low') ? ['low'] : []));
  const [open, setOpen] = useState<string | null>(null);
  const on = (c: Chip) => chips.includes(c);
  const flip = (c: Chip) => setChips(on(c) ? chips.filter((x) => x !== c) : [...chips, c]);
  const placeChips = chips.filter((c) => c.startsWith('p:')).map((c) => c.slice(2));
  const needle = q.trim().toLowerCase();
  const rows = arts.filter(
    (a) =>
      (on('inactive') || a.active) &&
      (!on('low') || a.low) &&
      (!on('out') || a.qty <= 0) &&
      (!supplier || a.supplier_name === supplier) &&
      (!placeChips.length || a.places.some((p) => placeChips.includes(p.place_id) && p.qty)) &&
      (!needle || `${a.sku} ${a.name} ${a.ean} ${a.variant} ${a.supplier_name}`.toLowerCase().includes(needle)),
  );
  const n = useMemo(() => ({ low: arts.filter((a) => a.active && a.low).length, out: arts.filter((a) => a.active && a.qty <= 0).length, inactive: arts.filter((a) => !a.active).length }), [arts]);
  const active = places.filter((p) => p.active);
  const cur = open ? arts.find((a) => a.id === open) : undefined;

  return (
    <>
      <div className="sp-tools kh-tools">
        <Search value={q} onChange={setQ} placeholder="Tìm mã, tên, EAN, nhà cung cấp" />
        <div className="sp-chips kh-chips" role="group" aria-label="Lọc tồn kho">
          <button type="button" className="sp-chip kh-warn" aria-pressed={on('low')} onClick={() => flip('low')}>
            Sắp hết hàng <span className="num">{num(n.low)}</span>
          </button>
          {n.out > 0 && (
            <button type="button" className="sp-chip" aria-pressed={on('out')} onClick={() => flip('out')}>
              Hết hàng <span className="num">{num(n.out)}</span>
            </button>
          )}
          {active.length > 1 &&
            active.map((p) => (
              <button key={p.id} type="button" className="sp-chip" aria-pressed={on(`p:${p.id}`)} onClick={() => flip(`p:${p.id}`)}>
                {p.name}
              </button>
            ))}
          {n.inactive > 0 && (
            <button type="button" className="sp-chip" aria-pressed={on('inactive')} onClick={() => flip('inactive')}>
              Ngừng dùng
            </button>
          )}
          {supplier && (
            <button type="button" className="sp-chip" aria-pressed onClick={() => onSupplier('')} aria-label={`Bỏ lọc nhà cung cấp ${supplier}`}>
              {supplier} ✕
            </button>
          )}
        </div>
      </div>
      {rows.length ? (
        <table className="t2-table sp-table kh-table" data-tour="inv-stock-list">
          <thead>
            <tr>
              <th>Sản phẩm</th>
              <th className="r">Tồn</th>
              <th className="r sp-hm">Sắp hết</th>
              <th className="r sp-hm">Giá vốn</th>
              <th className="kh-pl">Vị trí</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className={a.active ? undefined : 'kh-off'} {...pressable(() => setOpen(a.id))} aria-label={`Mở ${a.name}`}>
                <td>
                  <span className="sp-who">
                    <b>
                      {a.name}
                      {a.variant && <span className="c2-muted"> · {a.variant}</span>}
                    </b>
                    <small>
                      <span className="kh-mono">{a.sku}</span>
                      {a.supplier_name ? ` · ${a.supplier_name}` : ''}
                    </small>
                  </span>
                </td>
                <td className="sp-money kh-qty">
                  {qty(a.qty)} <small>{a.unit}</small>
                  {a.low && (
                    <span className="kh-lowpill">
                      <Pill s={[a.qty <= 0 ? 'Hết hàng' : 'Sắp hết', 'bad']} />
                    </span>
                  )}
                </td>
                <td className="r num c2-muted sp-hm">{a.min_stock ? `dưới ${qty(a.min_stock)}` : '—'}</td>
                <td className="sp-money sp-hm">
                  {vnd(a.avg_cost_cents)}
                  <small className="kh-val">{vnd(a.value_cents)}</small>
                </td>
                <td className="kh-pl c2-muted">{a.places.filter((p) => p.qty).map((p) => p.place).join(', ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">
          {arts.length ? (
            'Không có mặt hàng nào khớp.'
          ) : (
            <>
              Chưa có mặt hàng nào.{' '}
              <button className="sp-link" onClick={() => onEdit({} as Art)}>
                Tạo mặt hàng đầu tiên
              </button>
            </>
          )}
        </p>
      )}
      {cur && <ArticlePanel a={cur} places={active} onClose={() => setOpen(null)} onEdit={() => onEdit(cur)} onChange={onChange} />}
    </>
  );
}

type Kind = 'receipt' | 'issue' | 'count' | 'transfer';
const KINDS: [Kind, string][] = [
  ['receipt', 'Nhập'],
  ['issue', 'Xuất'],
  ['count', 'Kiểm kê'],
  ['transfer', 'Chuyển kho'],
];

function ArticlePanel({ a, places, onClose, onEdit, onChange }: { a: Art; places: Place[]; onClose: () => void; onEdit: () => void; onChange: () => void }) {
  const moves = useLoad<any[]>(() => api.get(`/api/inventory/movements?article_id=${a.id}&limit=8`), [a.id, a.qty]);
  const def = places.find((p) => p.is_default)?.id ?? places[0]?.id ?? '';
  const [kind, setKind] = useState<Kind>('receipt');
  const [place, setPlace] = useState(a.places.find((p) => p.qty)?.place_id ?? def);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [cost, setCost] = useState('');
  const [note, setNote] = useState('');
  const atPlace = a.places.find((p) => p.place_id === place)?.qty ?? 0;
  const n = Number(amount.replace(',', '.'));
  const ok = amount.trim() !== '' && Number.isFinite(n) && (kind === 'count' ? n >= 0 : n > 0) && (kind !== 'transfer' || (to && to !== place));
  const save = async () => {
    if (!ok) return;
    const c = Number(cost.replace(/\D/g, ''));
    const done =
      kind === 'transfer'
        ? await act(() => api.post('/api/inventory/transfers', { article_id: a.id, from_place_id: place, to_place_id: to, qty: n, note }), 'Đã chuyển kho')
        : kind === 'count'
          ? n === atPlace
            ? (await act(async () => true, 'Khớp số đếm, không cần điều chỉnh'), true)
            : await act(() => api.post('/api/inventory/movements', { article_id: a.id, type: 'correction', place_id: place || undefined, qty: n - atPlace, note: note || 'Kiểm kê' }), 'Đã ghi chênh lệch kiểm kê')
          : await act(() => api.post('/api/inventory/movements', { article_id: a.id, type: kind, place_id: place || undefined, qty: n, unit_cost_cents: kind === 'receipt' && c ? c * 100 : undefined, note }), kind === 'receipt' ? 'Đã nhập kho' : 'Đã xuất kho');
    if (done) {
      setAmount('');
      setCost('');
      setNote('');
      onChange();
    }
  };

  return (
    <SidePanel
      label={a.name}
      onClose={onClose}
      head={
        <>
          <div className="c2-who">
            <h2>{a.name}</h2>
            <small>
              <span className="kh-mono">{a.sku}</span>
              {a.supplier_name ? ` · ${a.supplier_name}` : ''}
              {a.ean ? ` · EAN ${a.ean}` : ''}
            </small>
          </div>
          <ActionMenu label="Thao tác với mặt hàng">
            <button type="button" onClick={onEdit}>
              Sửa mặt hàng
            </button>
            <button type="button" onClick={() => navigate('inventory/orders')}>
              Đặt thêm hàng
            </button>
          </ActionMenu>
        </>
      }
    >
      <div className="sp-sum">
        <div className="sp-big">
          {qty(a.qty)} <small>{a.unit}</small>
        </div>
        <div className="sp-facts">
          {a.low && <Pill s={[a.qty <= 0 ? 'Hết hàng' : 'Sắp hết', 'bad']} />}
          {a.min_stock > 0 && <span>Tối thiểu {qty(a.min_stock)}</span>}
          {a.reorder_qty > 0 && <span>Đặt lại {qty(a.reorder_qty)}</span>}
          <span>Giá vốn {vnd(a.avg_cost_cents)}</span>
          <span>Giá trị {vnd(a.value_cents)}</span>
        </div>
      </div>

      {a.places.length > 0 && (
        <div className="sp-block">
          <h3>Theo kho</h3>
          <ul className="sp-lines">
            {a.places.map((p) => (
              <li key={p.place_id}>
                <span>{p.place}</span>
                <span className="num">
                  {qty(p.qty)} {a.unit}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="sp-block kh-move">
        <h3>Ghi biến động</h3>
        <div className="sp-chips" role="radiogroup" aria-label="Loại biến động">
          {KINDS.filter(([k]) => k !== 'transfer' || places.length > 1).map(([k, l]) => (
            <button key={k} type="button" role="radio" className="sp-chip" aria-checked={kind === k} aria-pressed={kind === k} onClick={() => setKind(k)}>
              {l}
            </button>
          ))}
        </div>
        <div className="sp-fields">
          <label>
            <span>{kind === 'count' ? `Số đếm thực tế (${a.unit})` : `Số lượng (${a.unit})`}</span>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={kind === 'count' ? qty(atPlace) : ''} />
          </label>
          {places.length > 0 && (
            <label>
              <span>{kind === 'transfer' ? 'Từ kho' : 'Kho'}</span>
              <select value={place} onChange={(e) => setPlace(e.target.value)}>
                {places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind === 'transfer' && (
            <label>
              <span>Đến kho</span>
              <select value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">Chọn kho</option>
                {places
                  .filter((p) => p.id !== place)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {kind === 'receipt' && (
            <label>
              <span>Giá nhập mỗi {a.unit} (₫)</span>
              <input inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value)} placeholder={qty(a.avg_cost_cents / 100)} />
            </label>
          )}
          <label className="sp-wide">
            <span>Ghi chú</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'issue' ? 'Ví dụ: xuất bán theo đơn số 1050' : ''} />
          </label>
        </div>
        {kind === 'count' && amount.trim() !== '' && ok && <p className="sp-note">Chênh lệch {n - atPlace > 0 ? '+' : ''}{qty(n - atPlace)} {a.unit} so với sổ.</p>}
        <div className="sp-acts">
          <button className="btn" disabled={!ok} onClick={() => void save()}>
            {kind === 'count' ? 'Ghi kiểm kê' : kind === 'transfer' ? 'Chuyển' : kind === 'receipt' ? 'Nhập kho' : 'Xuất kho'}
          </button>
        </div>
      </div>

      <div className="sp-block">
        <h3>Gần đây</h3>
        {moves.data?.length ? (
          <ul className="sp-lines">
            {moves.data.map((m) => (
              <li key={m.id}>
                <span>
                  {MOVE[m.type] ?? m.type}
                  <small>
                    {dayMonth(m.created_at)}
                    {m.place ? ` · ${m.place}` : ''}
                    {m.note ? ` · ${m.note}` : ''}
                  </small>
                </span>
                <span className={`num${m.qty < 0 ? ' kh-out' : ' kh-in'}`}>
                  {m.qty > 0 ? '+' : ''}
                  {qty(m.qty)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sp-note">{moves.data ? 'Chưa có biến động.' : ''}</p>
        )}
      </div>
    </SidePanel>
  );
}

// --- Nhà cung cấp ---------------------------------------------------------------------------------------------------------------

function Suppliers({ arts, onPick }: { arts: Art[]; onPick: (s: string) => void }) {
  const rows = useMemo(() => {
    const m = new Map<string, { name: string; items: number; low: number; value: number }>();
    for (const a of arts.filter((x) => x.active)) {
      const k = a.supplier_name || '';
      const r = m.get(k) ?? { name: k, items: 0, low: 0, value: 0 };
      r.items++;
      if (a.low) r.low++;
      r.value += a.value_cents;
      m.set(k, r);
    }
    return [...m.values()].sort((x, y) => y.low - x.low || y.value - x.value);
  }, [arts]);
  if (!rows.length) return <p className="t2-empty">Chưa có mặt hàng nào. Nhà cung cấp ghi trong từng mặt hàng sẽ hiện ở đây.</p>;
  return (
    <table className="t2-table sp-table kh-table kh-sup">
      <thead>
        <tr>
          <th>Nhà cung cấp</th>
          <th className="r">Mặt hàng</th>
          <th className="r sp-hm">Sắp hết</th>
          <th className="r">Giá trị tồn</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name || '-'} {...pressable(() => onPick(r.name))} aria-label={`Xem hàng của ${r.name || 'chưa ghi nhà cung cấp'}`}>
            <td>
              <span className="sp-who">
                <b>{r.name || <span className="c2-muted">Chưa ghi nhà cung cấp</span>}</b>
              </span>
            </td>
            <td className="r num">{num(r.items)}</td>
            <td className="r num sp-hm">{r.low ? <Pill s={[`${num(r.low)} sắp hết`, 'bad']} /> : <span className="c2-muted">—</span>}</td>
            <td className="sp-money">{vnd(r.value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
