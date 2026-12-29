import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { defaultCurrency } from '../i18n/regional';
import { act, ActionMenu, Check, confirmAsk, Field, Input, Modal, pressable, Textarea, toast, useLoad } from '../ui';
import { ProductBuyLink, useProductLinks } from '../pages/Stripe';
import { A } from './parts';
import { Chips, FilterButton, money, num, Pill, Search, SidePanel } from './shop-parts';
import {
  centsText,
  filterProducts,
  NO_PRODUCT_FILTER,
  parseImport,
  parsePrice,
  PRODUCT_STATE,
  productFilterCount,
  productState,
  TYPE_LABEL,
  typeText,
  type ProductFilter,
  type ProductRow,
  type ProductState,
  type ProductType,
} from './shop-model';
import './shop2.css';

/**
 * Sản phẩm & dịch vụ of shell v2: one sentence, search, "Lọc" and "+ Sản phẩm", a table of five columns (picture and name, type,
 * price, stock, status) that turns into cards on the phone. A row opens the product in a side panel (like the deal panel):
 * price and interval up top; the online store (published, kind, pictures, collections, variants), the buy link and tax below,
 * folded. Collections and a paste-import sit in "⋯". Data: GET /api/billing/products?all=1, /api/products, /api/store/products,
 * /api/store/collections. The classic page stays under products?view=full.
 */

interface Collection {
  id: string;
  name: string;
  slug: string;
  description: string;
}
interface Variant {
  article_id: string;
  label: string;
  sku: string;
  stock: number | null;
  net_cents: number;
}
interface StoreProduct {
  id: string;
  slug: string;
  published: boolean;
  kind: 'physical' | 'digital' | 'gift_card';
  images: string[];
  weight_g: number;
  collection_ids: string[];
  variant_prices: Record<string, number>;
  position: number;
  allow_backorder: boolean;
  variants: Variant[];
  net_cents: number;
  sku: string;
}

const CURRENCIES = ['VND', 'USD', 'EUR'];
const TYPES: [ProductType, string][] = (['physical', 'digital', 'gift_card', 'service', 'recurring'] as const).map((k) => [k, TYPE_LABEL[k]]);
const STATES: [ProductState, string][] = (Object.keys(PRODUCT_STATE) as ProductState[]).map((k) => [k, PRODUCT_STATE[k][0]]);

export function ProductsPage() {
  const list = useLoad<{ products: ProductRow[] }>(() => api.get('/api/billing/products?all=1'), []);
  const cols = useLoad<Collection[]>(() => api.get('/api/store/collections'), []);
  const [f, setF] = useState<ProductFilter>(NO_PRODUCT_FILTER);
  const [open, setOpen] = useState<ProductRow | 'new' | null>(null);
  const [dialog, setDialog] = useState<'collections' | 'import' | null>(null);
  const rows = list.data?.products ?? [];
  const shown = useMemo(() => filterProducts(rows, f), [rows, f]);
  if (!list.data) return <div className="s2-today" aria-busy="true" />;
  const live = rows.filter((p) => p.active);
  const low = live.filter((p) => p.low || (p.stock !== null && p.stock <= 0 && !p.allow_backorder));
  const best = live.reduce<ProductRow | null>((a, p) => (p.sold30 > (a?.sold30 ?? 0) ? p : a), null);
  const nFilter = productFilterCount(f);
  const reload = () => (list.reload(), cols.reload());

  return (
    <div className="s2-today sp-page">
      <header className="t2-head">
        <div>
          <h1>Sản phẩm & dịch vụ</h1>
          <p>
            {low.length === 1 ? (
              <>
                <b>{low[0].name}</b> còn {num(Math.max(low[0].stock ?? 0, 0))}.
              </>
            ) : low.length ? (
              <>
                <b>{low.length} mặt hàng sắp hết</b>, ít nhất là {[...low].sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0))[0].name}.
              </>
            ) : best ? (
              <>
                Bán chạy nhất 30 ngày: <b>{best.name}</b>.
              </>
            ) : (
              'Giá ở đây dùng cho báo giá, hóa đơn và cửa hàng.'
            )}
          </p>
        </div>
        <div className="t2-acts">
          <ActionMenu label="Thêm thao tác">
            <button type="button" onClick={() => setDialog('collections')}>
              Bộ sưu tập
            </button>
            <button type="button" onClick={() => setDialog('import')}>
              Nhập nhiều sản phẩm
            </button>
            <A to="inventory">Kho & tồn kho</A>
            <A to="shop/products?view=full">Cửa hàng (màn cổ điển)</A>
            <A to="products?view=full">Màn sản phẩm cổ điển</A>
          </ActionMenu>
          <button className="btn" data-tour="products-new" onClick={() => setOpen('new')}>
            <Icon name="plus" size={15} /> Sản phẩm
          </button>
        </div>
      </header>

      <div className="sp-tools">
        <Search value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Tìm sản phẩm" />
        <FilterButton count={nFilter} onClear={() => setF({ ...NO_PRODUCT_FILTER, q: f.q })}>
          <Chips label="Loại" items={TYPES} value={f.types} onChange={(types) => setF({ ...f, types })} />
          <Chips label="Trạng thái" items={STATES} value={f.states} onChange={(states) => setF({ ...f, states })} />
          {(cols.data ?? []).length > 0 && <Chips label="Bộ sưu tập" items={(cols.data ?? []).map((c) => [c.id, c.name] as [string, string])} value={f.collections} onChange={(collections) => setF({ ...f, collections })} />}
        </FilterButton>
      </div>

      {shown.length ? (
        <table className="t2-table sp-table">
          <thead>
            <tr>
              <th>Sản phẩm</th>
              <th className="sp-hm">Loại</th>
              <th className="r">Giá</th>
              <th className="r sp-hm">Tồn kho</th>
              <th className="sp-sth">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const st = productState(p);
              return (
                <tr key={p.id} {...pressable(() => setOpen(p))} aria-label={`Mở ${p.name}`}>
                  <td className="sp-name">
                    <Thumb src={p.image} name={p.name} />
                    <span className="sp-who">
                      <b>{p.name}</b>
                      <small className="sp-pt">{typeText(p)}</small>
                      {p.description && <small className="sp-ph">{p.description}</small>}
                    </span>
                  </td>
                  <td className="sp-hm c2-muted">{typeText(p)}</td>
                  <td className="sp-money">
                    {money(p.price_cents, p.currency)}
                    {p.recurring && <small>/{p.recurring === 'month' ? 'tháng' : 'năm'}</small>}
                  </td>
                  <td className={`r num sp-hm${st === 'out' || st === 'low' ? ' t2-bad' : ''}`}>{p.stock === null ? <span className="c2-muted">—</span> : num(p.stock)}</td>
                  <td className="sp-stc">
                    <Pill s={PRODUCT_STATE[st]} />
                    {p.stock !== null && <span className="sp-pt num"> · còn {num(p.stock)}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">
          {rows.length ? (
            'Không có sản phẩm nào khớp.'
          ) : (
            <>
              Chưa có sản phẩm nào.{' '}
              <button className="btn small secondary" onClick={() => setOpen('new')}>
                Thêm sản phẩm đầu tiên
              </button>
            </>
          )}
        </p>
      )}
      {!f.states.length && rows.some((p) => !p.active) && (
        <p className="sp-foot">
          <button className="sp-link" onClick={() => setF({ ...f, states: ['off'] })}>
            {num(rows.filter((p) => !p.active).length)} sản phẩm ngừng bán
          </button>
        </p>
      )}

      {open && <ProductPanel row={open === 'new' ? null : open} collections={cols.data ?? []} onClose={() => setOpen(null)} onChanged={reload} onCreated={(p) => setOpen(p)} />}
      {dialog === 'collections' && <CollectionsModal list={cols.data ?? []} onClose={() => setDialog(null)} onChanged={cols.reload} />}
      {dialog === 'import' && <ImportModal onClose={() => setDialog(null)} onDone={() => (setDialog(null), list.reload())} />}
    </div>
  );
}

function Thumb({ src, name }: { src?: string | null; name: string }) {
  const [bad, setBad] = useState(false);
  return src && !bad ? <img className="sp-thumb" src={src} alt="" loading="lazy" onError={() => setBad(true)} /> : <span className="sp-thumb sp-letter" aria-hidden="true">{name.trim()[0]?.toUpperCase() ?? '?'}</span>;
}

// --- the panel ---------------------------------------------------------------------------------------------------------

interface Draft {
  name: string;
  description: string;
  price: string;
  currency: string;
  recurring: string;
  tax_rate: string;
  payment_link: string;
  type: 'service' | 'physical' | 'digital' | 'gift_card';
}
interface StoreDraft {
  published: boolean;
  slug: string;
  images: string;
  weight_g: string;
  position: string;
  allow_backorder: boolean;
  collection_ids: string[];
  prices: Record<string, string>;
}

function ProductPanel({ row, collections, onClose, onChanged, onCreated }: { row: ProductRow | null; collections: Collection[]; onClose: () => void; onChanged: () => void; onCreated: (p: ProductRow) => void }) {
  const store = useLoad<StoreProduct[]>(() => (row ? api.get('/api/store/products') : Promise.resolve([])), [row?.id]);
  const entry = row ? store.data?.find((s) => s.id === row.id) : undefined;
  const links = useProductLinks();
  const fresh = (): Draft => ({
    name: row?.name ?? '',
    description: row?.description ?? '',
    price: row ? centsText(row.price_cents, row.currency) : '',
    currency: row?.currency ?? defaultCurrency(),
    recurring: row?.recurring ?? '',
    tax_rate: row?.tax_rate === null || row?.tax_rate === undefined ? '' : String(row.tax_rate),
    payment_link: row?.payment_link ?? '',
    type: row?.in_store && row.kind ? row.kind : row && row.stock !== null ? 'physical' : row ? 'service' : 'physical',
  });
  const [d, setD] = useState<Draft>(fresh);
  const [s, setS] = useState<StoreDraft | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setD(fresh()), [row?.id]);
  useEffect(() => {
    if (row && !store.data) return;
    setS({
      published: entry?.published ?? !row,
      slug: entry?.slug ?? '',
      images: (entry?.images ?? []).join('\n'),
      weight_g: String(entry?.weight_g ?? 0),
      position: String(entry?.position ?? 0),
      allow_backorder: entry?.allow_backorder ?? false,
      collection_ids: entry?.collection_ids ?? [],
      prices: Object.fromEntries(Object.entries(entry?.variant_prices ?? {}).map(([k, v]) => [k, centsText(v, d.currency)])),
    });
  }, [store.data, row?.id]);

  const price = parsePrice(d.price, d.currency);
  const set = (patch: Partial<Draft>) => setD({ ...d, ...patch });
  const setStore = (patch: Partial<StoreDraft>) => s && setS({ ...s, ...patch });
  const online = d.type !== 'service';
  const kinds: [Draft['type'], string][] = [
    ...(row?.in_store ? [] : [['service', 'Dịch vụ (không bán online)'] as [Draft['type'], string]]),
    ['physical', 'Hàng hóa (có giao hàng)'],
    ['digital', 'Sản phẩm số (không giao)'],
    ['gift_card', 'Thẻ quà tặng'],
  ];

  const save = async () => {
    if (price === null || !d.name.trim() || busy) return;
    setBusy(true);
    const body = { name: d.name.trim(), description: d.description, price_cents: price, currency: d.currency, recurring: d.recurring, tax_rate: d.tax_rate.trim().replace(',', '.'), payment_link: d.payment_link.trim() };
    const saved = await act(() => (row ? api.patch<ProductRow>(`/api/products/${row.id}`, body) : api.post<ProductRow>('/api/products', body)));
    if (saved && (online || row?.in_store) && s) {
      const variant_prices = Object.fromEntries(
        Object.entries(s.prices)
          .map(([k, v]) => [k, v.trim() ? parsePrice(v, d.currency) : null])
          .filter(([, v]) => v !== null),
      );
      await act(() =>
        api.put(`/api/store/products/${saved.id}`, {
          published: s.published && !d.recurring && online,
          kind: online ? d.type : (entry?.kind ?? 'physical'),
          ...(s.slug.trim() ? { slug: s.slug.trim() } : {}),
          images: s.images.split('\n').map((x) => x.trim()).filter(Boolean),
          weight_g: Number(s.weight_g) || 0,
          position: Number(s.position) || 0,
          allow_backorder: s.allow_backorder,
          collection_ids: s.collection_ids,
          variant_prices,
        }),
      );
    }
    setBusy(false);
    if (!saved) return;
    onChanged();
    if (row) {
      store.reload();
      onClose();
    } else {
      onCreated({ ...(saved as ProductRow), sold30: 0, stock: null, low: false, active: true, ...(online ? { in_store: true, kind: d.type as ProductRow['kind'], published: !!s?.published && !d.recurring } : {}) });
    }
  };
  const toggle = async () => {
    if (!row) return;
    if (await act(() => api.patch(`/api/products/${row.id}`, { active: !row.active }), row.active ? 'Đã ngừng bán' : 'Đã mở bán lại')) (onChanged(), onClose());
  };
  const remove = async () => {
    if (!row || !confirmAsk(`Xóa “${row.name}”? Hóa đơn và đơn hàng cũ không đổi.`)) return;
    if (await act(() => api.del(`/api/products/${row.id}`), 'Đã xóa')) (onChanged(), onClose());
  };
  const st = row ? productState(row) : null;
  const pics = s?.images.split('\n').map((x) => x.trim()).filter(Boolean) ?? [];

  return (
    <SidePanel
      label={row ? `Sản phẩm ${row.name}` : 'Sản phẩm mới'}
      onClose={onClose}
      head={
        <>
          <Thumb src={pics[0] ?? row?.image} name={d.name || '+'} />
          <div className="c2-who">
            <input className="sp-title" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Tên sản phẩm, dịch vụ" aria-label="Tên" autoFocus={!row} maxLength={200} />
            <small>{row ? `${typeText(row)} · đã bán ${num(row.sold30)} trong 30 ngày` : 'Sản phẩm mới'}</small>
          </div>
        </>
      }
      foot={
        <>
          {row && (
            <>
              <button className="btn small ghost sp-del" onClick={() => void remove()}>
                Xóa
              </button>
              <button className="btn small ghost" onClick={() => void toggle()}>
                {row.active ? 'Ngừng bán' : 'Mở bán lại'}
              </button>
            </>
          )}
          <span className="sp-grow" />
          <button className="btn secondary" onClick={onClose}>
            Hủy
          </button>
          <button className="btn" disabled={!d.name.trim() || price === null || busy} onClick={() => void save()}>
            {row ? 'Lưu' : 'Thêm sản phẩm'}
          </button>
        </>
      }
    >
      {row && st && (
        <section className="sp-sum">
          <div className="sp-big num">
            {money(row.price_cents, row.currency)}
            {row.recurring && <small> / {row.recurring === 'month' ? 'tháng' : 'năm'}</small>}
          </div>
          <div className="sp-facts">
            <Pill s={PRODUCT_STATE[st]} />
            {row.stock !== null && <span className="num">Tồn kho {num(row.stock)}</span>}
            {row.in_store && <span>{row.published ? 'Đang hiện trên cửa hàng' : 'Không hiện trên cửa hàng'}</span>}
          </div>
        </section>
      )}

      <section className="sp-fields">
        <label data-tour="product-price">
          <span>Giá ({d.currency === 'VND' ? '₫' : d.currency})</span>
          <input className={`num${d.price && price === null ? ' bad' : ''}`} inputMode="decimal" value={d.price} onChange={(e) => set({ price: e.target.value })} placeholder={d.currency === 'VND' ? '450.000' : '12,50'} />
        </label>
        <label data-tour="product-interval">
          <span>Thu tiền</span>
          <select value={d.recurring} onChange={(e) => set({ recurring: e.target.value })}>
            <option value="">Một lần</option>
            <option value="month">Hằng tháng</option>
            <option value="year">Hằng năm</option>
          </select>
        </label>
        <label className="sp-wide">
          <span>Loại</span>
          <select value={d.type} onChange={(e) => set({ type: e.target.value as Draft['type'] })}>
            {kinds.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="sp-wide">
          <span>Mô tả</span>
          <textarea rows={2} value={d.description} onChange={(e) => set({ description: e.target.value })} maxLength={5000} />
        </label>
      </section>
      {d.type === 'gift_card' && <p className="sp-note">Mỗi thẻ bán ra tạo một mã quà tặng bằng đúng giá; thuế tính khi khách dùng thẻ.</p>}

      {online && s && (
        <details className="sp-more" open={!row || undefined}>
          <summary>Cửa hàng online</summary>
          <div className="sp-more-in">
            {d.recurring ? (
              <p className="sp-note">Sản phẩm định kỳ chỉ bán qua link mua (Stripe), không vào giỏ hàng.</p>
            ) : (
              <Check checked={s.published} onChange={(published) => setStore({ published })} label="Hiện trên cửa hàng" />
            )}
            <Field label="Ảnh (mỗi dòng một địa chỉ https:// hoặc /uploads/…)">
              <Textarea value={s.images} onChange={(images) => setStore({ images })} rows={2} spellCheck={false} />
            </Field>
            {pics.length > 0 && (
              <div className="sp-pics">
                {pics.slice(0, 6).map((p) => (
                  <img key={p} src={p} alt="" loading="lazy" />
                ))}
              </div>
            )}
            {collections.length > 0 && (
              <fieldset className="sp-fsec">
                <legend>Bộ sưu tập</legend>
                <div className="sp-chips">
                  {collections.map((c) => {
                    const on = s.collection_ids.includes(c.id);
                    return (
                      <button key={c.id} type="button" className="sp-chip" aria-pressed={on} onClick={() => setStore({ collection_ids: on ? s.collection_ids.filter((x) => x !== c.id) : [...s.collection_ids, c.id] })}>
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {entry && entry.variants.length > 0 ? (
              <div className="sp-vars">
                <span className="sp-cap">Biến thể (từ Kho) · giá riêng, để trống là giá sản phẩm</span>
                {entry.variants.map((v) => (
                  <div key={v.article_id} className="sp-var">
                    <span>
                      <b>{v.label}</b>
                      <small>
                        {v.sku}
                        {v.stock === null ? '' : ` · còn ${num(v.stock)}`}
                      </small>
                    </span>
                    <input className="num" inputMode="decimal" value={s.prices[v.article_id] ?? ''} placeholder={centsText(entry.net_cents, d.currency)} aria-label={`Giá ${v.label}`} onChange={(e) => setStore({ prices: { ...s.prices, [v.article_id]: e.target.value } })} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="sp-note">
                Biến thể (màu, cỡ…) và tồn kho tạo ở <A to="inventory">Kho & tồn kho</A>: gắn một mặt hàng kho với sản phẩm này.
              </p>
            )}
            <div className="sp-fields">
              <label>
                <span>Cân nặng (gram)</span>
                <input className="num" type="number" min={0} value={s.weight_g} onChange={(e) => setStore({ weight_g: e.target.value })} />
              </label>
              <label>
                <span>Thứ tự hiển thị</span>
                <input className="num" type="number" value={s.position} onChange={(e) => setStore({ position: e.target.value })} />
              </label>
              <label className="sp-wide">
                <span>Đường dẫn trang sản phẩm</span>
                <input value={s.slug} onChange={(e) => setStore({ slug: e.target.value })} placeholder="serum-vitamin-c" spellCheck={false} />
              </label>
            </div>
            <Check checked={s.allow_backorder} onChange={(allow_backorder) => setStore({ allow_backorder })} label="Vẫn bán khi hết hàng" />
          </div>
        </details>
      )}

      <details className="sp-more">
        <summary data-tour-holds={row && links.connected ? 'buy-link' : undefined}>Thuế, loại tiền & link mua</summary>
        <div className="sp-more-in">
          <div className="sp-fields">
            <label>
              <span>Thuế GTGT %</span>
              <input className="num" inputMode="decimal" value={d.tax_rate} onChange={(e) => set({ tax_rate: e.target.value })} placeholder="Theo cài đặt" />
            </label>
            <label>
              <span>Loại tiền</span>
              <select value={d.currency} onChange={(e) => set({ currency: e.target.value })}>
                {[...new Set([...CURRENCIES, d.currency])].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="sp-wide">
              <span>Link thanh toán ngoài (tùy chọn)</span>
              <input value={d.payment_link} onChange={(e) => set({ payment_link: e.target.value })} placeholder="https://…" spellCheck={false} />
            </label>
          </div>
          {row && links.connected && (
            <div className="sp-buy">
              <span className="sp-cap">Link mua qua Stripe</span>
              <ProductBuyLink product={row} links={links} />
            </div>
          )}
        </div>
      </details>
    </SidePanel>
  );
}

// --- collections and import --------------------------------------------------------------------------------------------

function CollectionsModal({ list, onClose, onChanged }: { list: Collection[]; onClose: () => void; onChanged: () => void }) {
  const [name, setName] = useState('');
  const [edit, setEdit] = useState<Collection | null>(null);
  const add = async () => {
    if (name.trim() && (await act(() => api.post('/api/store/collections', { name: name.trim() }), 'Đã tạo bộ sưu tập'))) (setName(''), onChanged());
  };
  const save = async () => {
    if (edit && (await act(() => api.patch(`/api/store/collections/${edit.id}`, { name: edit.name, slug: edit.slug, description: edit.description }), 'Đã lưu'))) (setEdit(null), onChanged());
  };
  const remove = async (c: Collection) => {
    if (confirmAsk(`Xóa bộ sưu tập “${c.name}”? Sản phẩm vẫn giữ nguyên.`) && (await act(() => api.del(`/api/store/collections/${c.id}`), 'Đã xóa'))) onChanged();
  };
  if (edit)
    return (
      <Modal
        title="Sửa bộ sưu tập"
        onClose={() => setEdit(null)}
        footer={
          <button className="btn" onClick={() => void save()} disabled={!edit.name.trim()}>
            Lưu
          </button>
        }
      >
        <Field label="Tên">
          <Input value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} autoFocus />
        </Field>
        <Field label="Đường dẫn (cho khối “Danh sách sản phẩm”)">
          <Input value={edit.slug} onChange={(v) => setEdit({ ...edit, slug: v })} spellCheck={false} />
        </Field>
        <Field label="Mô tả">
          <Textarea value={edit.description} onChange={(v) => setEdit({ ...edit, description: v })} rows={3} />
        </Field>
      </Modal>
    );
  return (
    <Modal title="Bộ sưu tập" onClose={onClose}>
      <div className="sp-addrow">
        <Input value={name} onChange={setName} placeholder="Bộ sưu tập mới, ví dụ: Chăm sóc da" aria-label="Tên bộ sưu tập" onKeyDown={(e) => e.key === 'Enter' && void add()} />
        <button className="btn" onClick={() => void add()} disabled={!name.trim()}>
          Tạo
        </button>
      </div>
      {list.length ? (
        <ul className="sp-list">
          {list.map((c) => (
            <li key={c.id}>
              <span>
                <b>{c.name}</b>
                <small>{c.slug}</small>
              </span>
              <button className="btn small secondary" onClick={() => setEdit(c)}>
                Sửa
              </button>
              <button className="btn small ghost" onClick={() => void remove(c)}>
                Xóa
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sp-note">Bộ sưu tập nhóm sản phẩm trên cửa hàng – khối “Danh sách sản phẩm” hiện một bộ hoặc tất cả.</p>
      )}
    </Modal>
  );
}

function ImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const cur = defaultCurrency();
  const { rows, bad } = parseImport(text, cur);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    let ok = 0;
    for (const r of rows) if (await act(() => api.post('/api/products', { ...r, currency: cur }))) ok++;
    setBusy(false);
    if (ok) toast(`Đã thêm ${num(ok)} sản phẩm`);
    onDone();
  };
  return (
    <Modal
      title="Nhập nhiều sản phẩm"
      onClose={onClose}
      footer={
        <button className="btn" disabled={!rows.length || bad.length > 0 || busy} onClick={() => void run()}>
          {rows.length ? `Thêm ${num(rows.length)} sản phẩm` : 'Thêm'}
        </button>
      }
    >
      <Field label="Mỗi dòng: tên; giá (dán thẳng từ bảng tính)">
        <Textarea value={text} onChange={setText} rows={8} placeholder={'Serum Vitamin C 20%; 450.000\nKem chống nắng SPF50+; 320.000'} />
      </Field>
      {bad.length > 0 && <p className="sp-note t2-bad">Dòng {bad.join(', ')} chưa đọc được giá.</p>}
    </Modal>
  );
}
