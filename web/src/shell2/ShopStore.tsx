import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { act, ActionMenu, Check, confirmAsk, Copy, Input, navigate, pressable, Textarea, useLoad } from '../ui';
import { Fold } from './Fold';
import { A } from './parts';
import { amountIn, amountOut, countryName, fold, STORE_KIND, type ShopTab } from './shop-model';
import { money, num, Pill, Search, ShopTabs, SidePanel } from './shop-parts';
import { ShopCoupons } from './ShopCoupons';
import { ShopReviews } from './ShopReviews';
import { GhnCard, ShopShipping } from './ShopShipping';
import { ShopSite, UploadButton } from './ShopSite';
import './shop2.css';
import './shop-store.css';

/**
 * Cửa hàng v2 – the tabs beside Đơn hàng (route shop/<tab>): what is on the store, the collections, and the store's settings
 * (on/off, delivery countries, shipping, orders). Same API and fields as the classic tabs (pages/Shop.tsx, ?view=full).
 */

interface Variant {
  article_id: string;
  label: string;
  sku: string;
  stock: number | null;
}
interface StoreProduct {
  id: string;
  name: string;
  kind: string;
  net_cents: number;
  currency: string;
  recurring?: string | null;
  published: boolean;
  slug: string;
  images: string[];
  weight_g: number;
  collection_ids: string[];
  position: number;
  allow_backorder: boolean;
  variants: Variant[];
  variant_prices: Record<string, number>;
  stock: number | null;
  compare_cents: number;
  brand: string;
  label: { name: string; value: string }[];
  seo_title: string;
  seo_description: string;
}
interface Collection {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
}
interface Settings {
  site_id: string;
  site_url: string;
  enabled: boolean;
  name: string;
  slug: string;
  countries: string[];
  shipping: { id: string; name: string; type: 'flat' | 'weight'; price_cents: number; tiers: { up_to_g: number; price_cents: number }[]; countries: string[]; provinces: string[]; free_over_cents: number; delivery: string }[];
  cod_enabled: boolean;
  cod_max_cents: number;
  provinces: [string, string][];
  order_prefix: string;
  terms_required: boolean;
  abandon_minutes: number;
  gift_valid_months: number;
  notify_email: string;
  checkout_note: string;
  checkout_url: string;
  currency: string;
  providers: string[];
  country_names: Record<string, string>;
  stats: { to_ship: number; paid: number; revenue_cents: number };
  [k: string]: unknown;
}

export function ShopStore({ tab }: { tab: Exclude<ShopTab, 'orders'> }) {
  const set = useLoad<Settings>(() => api.get('/api/store/settings'), []);
  const s = set.data;
  return (
    <div className="s2-today sp-page ss-page">
      <ShopTabs cur={tab} />
      <header className="t2-head">
        <div>
          <h1>{tab === 'products' ? 'Trên cửa hàng' : tab === 'collections' ? 'Bộ sưu tập' : tab === 'coupons' ? 'Mã giảm giá' : tab === 'reviews' ? 'Đánh giá của người mua' : tab === 'shipping' ? 'Giao hàng và tiền thu hộ' : tab === 'site' ? 'Website cửa hàng' : 'Thiết lập cửa hàng'}</h1>
          <p>
            {tab === 'products' ? 'Chọn sản phẩm bày bán và cách hiện trên trang.' : tab === 'collections' ? 'Gom sản phẩm thành nhóm cho khối “Danh sách sản phẩm”.' : tab === 'coupons' ? 'Khách nhập mã ở trang thanh toán của cửa hàng.' : tab === 'reviews' ? 'Chỉ người đã nhận hàng viết được.' : tab === 'shipping' ? 'Vận đơn GHN từ lúc tạo tới khi tiền COD về.' : tab === 'site' ? 'Giao diện, thông tin người bán và chính sách.' : 'Bật cửa hàng, nơi giao, phí giao và đơn hàng.'}
            {s && !s.enabled && tab !== 'settings' && (
              <>
                {' '}
                <A to="shop/settings" className="sp-link">
                  Cửa hàng đang tắt – bật lên
                </A>
              </>
            )}
          </p>
        </div>
        <div className="t2-acts">
          {s?.enabled && <Copy text={s.checkout_url} label="Link thanh toán" />}
          <ActionMenu label="Thêm thao tác">
            <A to="products">Sản phẩm & dịch vụ</A>
            <A to="gift-cards">Thẻ quà tặng</A>
            <A to="settings/stripe">Cổng thanh toán</A>
            <A to={`shop/${tab}?view=full`}>Bản đầy đủ</A>
          </ActionMenu>
        </div>
      </header>
      {tab === 'products' && <Products />}
      {tab === 'collections' && <Collections />}
      {tab === 'coupons' && (s ? <ShopCoupons currency={s.currency} /> : <div aria-busy="true" />)}
      {tab === 'reviews' && <ShopReviews />}
      {tab === 'shipping' && <ShopShipping />}
      {tab === 'site' && (s ? <ShopSite siteId={s.site_id} siteUrl={s.site_url} name={s.name} onSaved={set.reload} /> : <div aria-busy="true" />)}
      {tab === 'settings' && (s ? <StoreSettings key={String(s.name) + s.enabled} s={s} onSaved={set.reload} /> : <div aria-busy="true" />)}
    </div>
  );
}

// --- on the store ---------------------------------------------------------------------------------------------------------------

function Products() {
  const list = useLoad<StoreProduct[]>(() => api.get('/api/store/products'), []);
  const cols = useLoad<Collection[]>(() => api.get('/api/store/collections'), []);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<StoreProduct | null>(null);
  const publish = async (p: StoreProduct, v: boolean) => (await act(() => api.put(`/api/store/products/${p.id}`, { published: v }), v ? 'Đã đưa lên cửa hàng' : 'Đã gỡ khỏi cửa hàng')) && list.reload();
  if (!list.data) return <div aria-busy="true" />;
  const rows = list.data;
  if (!rows.length)
    return (
      <p className="t2-empty">
        Chưa có sản phẩm. <A to="products">Tạo sản phẩm</A> rồi đưa lên cửa hàng ở đây.
      </p>
    );
  const k = fold(q.trim());
  const shown = rows.filter((p) => !k || fold(p.name).includes(k));
  const on = rows.filter((p) => p.published).length;
  return (
    <>
      <div className="sp-tools ss-tools">
        <span className="c2-muted">
          <b className="num">{num(on)}</b>/{num(rows.length)} đang bày bán
        </span>
        <Search value={q} onChange={setQ} placeholder="Tìm sản phẩm" />
      </div>
      <table className="t2-table sp-table">
        <thead>
          <tr>
            <th>Sản phẩm</th>
            <th className="sp-hm">Loại</th>
            <th className="r">Giá</th>
            <th className="r sp-hm">Tồn kho</th>
            <th className="sp-sth">Trên cửa hàng</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((p) => (
            <tr key={p.id} {...(p.recurring ? {} : pressable(() => setOpen(p)))} aria-label={p.recurring ? undefined : `Mở ${p.name}`}>
              <td className="sp-name">
                <span className="sp-who">
                  <b>{p.name}</b>
                  <small className="sp-pt">{STORE_KIND[p.kind] ?? p.kind}</small>
                </span>
              </td>
              <td className="sp-hm c2-muted">{STORE_KIND[p.kind] ?? p.kind}</td>
              <td className="sp-money">{money(p.net_cents, p.currency)}</td>
              <td className="r num sp-hm">{p.variants.length ? `${p.variants.length} loại` : p.stock === null ? <span className="c2-muted">—</span> : num(p.stock)}</td>
              <td className="sp-stc" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                {p.recurring ? <Pill s={['Gói định kỳ – chỉ link mua', 'wait']} /> : <Check checked={p.published} onChange={(v) => void publish(p, v)} label="" aria={`Bày bán ${p.name}`} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!shown.length && <p className="t2-empty">Không có sản phẩm khớp.</p>}
      {open && <ProductPanel key={open.id} p={open} collections={cols.data ?? []} onClose={() => setOpen(null)} onSaved={() => (setOpen(null), list.reload())} />}
    </>
  );
}

function ProductPanel({ p, collections, onClose, onSaved }: { p: StoreProduct; collections: Collection[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ published: p.published, slug: p.slug, kind: p.kind, images: (p.images ?? []).join('\n'), weight_g: String(p.weight_g ?? 0), collection_ids: p.collection_ids ?? [], position: String(p.position ?? 0), allow_backorder: p.allow_backorder, compare: p.compare_cents ? amountIn(p.compare_cents, p.currency) : '', brand: p.brand ?? '', seo_title: p.seo_title ?? '', seo_description: p.seo_description ?? '' });
  const [label, setLabel] = useState(p.label?.length ? p.label : [{ name: 'Xuất xứ', value: '' }]);
  const [prices, setPrices] = useState<Record<string, string>>(Object.fromEntries(Object.entries(p.variant_prices ?? {}).map(([k, v]) => [k, amountIn(v, p.currency)])));
  const toggle = (id: string) => setF({ ...f, collection_ids: f.collection_ids.includes(id) ? f.collection_ids.filter((x) => x !== id) : [...f.collection_ids, id] });
  const save = async () => {
    const variant_prices = Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, amountOut(v)]).filter(([, v]) => v !== null));
    const body = { ...f, images: f.images.split('\n').map((x) => x.trim()).filter(Boolean), weight_g: Number(f.weight_g) || 0, position: Number(f.position) || 0, variant_prices, compare_cents: amountOut(f.compare) ?? 0, label: label.filter((x) => x.name.trim() && x.value.trim()) };
    if (await act(() => api.put(`/api/store/products/${p.id}`, body), 'Đã lưu sản phẩm')) onSaved();
  };
  return (
    <SidePanel
      label={p.name}
      onClose={onClose}
      head={
        <div>
          <h2>{p.name}</h2>
          <p className="c2-muted">{money(p.net_cents, p.currency)}</p>
        </div>
      }
      foot={
        <>
          <A to="products" className="btn ghost">
            Sửa giá, mô tả
          </A>
          <span className="sp-grow" />
          <button className="btn" onClick={() => void save()}>
            Lưu
          </button>
        </>
      }
    >
      <Check checked={f.published} onChange={(v) => setF({ ...f, published: v })} label="Bày bán trên cửa hàng" />
      <div className="sp-fields">
        <label>
          <span>Loại</span>
          <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            {Object.entries(STORE_KIND).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Đường dẫn trang sản phẩm</span>
          <Input value={f.slug} onChange={(slug) => setF({ ...f, slug })} spellCheck={false} />
        </label>
        <label>
          <span>Giá gốc khách từng thấy (để trống: không giảm)</span>
          <Input value={f.compare} onChange={(compare) => setF({ ...f, compare })} inputMode="decimal" />
        </label>
        <label>
          <span>Thương hiệu</span>
          <Input value={f.brand} onChange={(brand) => setF({ ...f, brand })} />
        </label>
        {collections.length > 0 && (
          <div className="sp-wide">
            <span className="sp-cap">Bộ sưu tập</span>
            <div className="sp-chips">
              {collections.map((c) => (
                <button type="button" key={c.id} className="sp-chip" aria-pressed={f.collection_ids.includes(c.id)} onClick={() => toggle(c.id)}>
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {p.variants.length > 0 ? (
        <div className="ss-vars">
          <span className="sp-cap">Giá theo loại (để trống = giá sản phẩm)</span>
          {p.variants.map((v) => (
            <label key={v.article_id} className="ss-var">
              <span>
                <b>{v.label}</b>
                <small>{v.stock === null ? 'Không theo dõi tồn kho' : `Còn ${num(v.stock)}`}</small>
              </span>
              <Input value={prices[v.article_id] ?? ''} onChange={(x) => setPrices({ ...prices, [v.article_id]: x })} placeholder={amountIn(p.net_cents, p.currency)} aria-label={`Giá ${v.label}`} inputMode="decimal" />
            </label>
          ))}
        </div>
      ) : (
        <p className="sp-note">Loại (size, màu…) và tồn kho tạo ở Kho hàng: nối một mặt hàng với sản phẩm này.</p>
      )}
      <div className="ss-vars">
        <span className="sp-cap">Thông tin trên nhãn hàng (xuất xứ, thành phần, khối lượng, người sản xuất…)</span>
        {label.map((x, i) => (
          <div className="ss-label" key={i}>
            <Input value={x.name} onChange={(name) => setLabel(label.map((y, j) => (j === i ? { ...y, name } : y)))} aria-label="Mục" placeholder="Mục" />
            <Textarea value={x.value} onChange={(value) => setLabel(label.map((y, j) => (j === i ? { ...y, value } : y)))} aria-label={x.name || 'Nội dung'} rows={1} />
            <button type="button" className="icon-btn" aria-label={`Bỏ ${x.name || 'mục'}`} onClick={() => setLabel(label.filter((_, j) => j !== i))}>
              <Icon name="trash" size={14} />
            </button>
          </div>
        ))}
        <button type="button" className="btn small ghost ss-plus" onClick={() => setLabel([...label, { name: ['Thành phần', 'Khối lượng', 'Người chịu trách nhiệm', 'Hướng dẫn sử dụng'].find((n) => !label.some((y) => y.name === n)) ?? '', value: '' }])}>
          + Thêm mục
        </button>
      </div>
      <Fold id="shop-product-more" label="Ảnh, cân nặng, thứ tự" values={[f.images, Number(f.weight_g) ? f.weight_g : '', Number(f.position) ? f.position : '']}>
        <div className="sp-fields">
          <label className="sp-wide">
            <span>Ảnh (mỗi dòng một địa chỉ, https:// hoặc /uploads/…)</span>
            <Textarea value={f.images} onChange={(images) => setF({ ...f, images })} rows={3} />
          </label>
          <div className="sp-wide">
            <UploadButton onUrl={(url) => setF((x) => ({ ...x, images: [x.images.trim(), url].filter(Boolean).join('\n') }))} />
          </div>
          <label>
            <span>Cân nặng (gram)</span>
            <Input type="number" min={0} value={f.weight_g} onChange={(weight_g) => setF({ ...f, weight_g })} />
          </label>
          <label>
            <span>Thứ tự</span>
            <Input type="number" value={f.position} onChange={(position) => setF({ ...f, position })} />
          </label>
        </div>
        <Check checked={f.allow_backorder} onChange={(v) => setF({ ...f, allow_backorder: v })} label="Vẫn bán khi hết hàng" />
      </Fold>
      <Fold id="shop-product-seo" label="Hiện trên Google" values={[f.seo_title, f.seo_description]}>
        <div className="sp-fields">
          <label className="sp-wide">
            <span>Tiêu đề (để trống: tên sản phẩm)</span>
            <Input value={f.seo_title} onChange={(seo_title) => setF({ ...f, seo_title })} maxLength={120} />
          </label>
          <label className="sp-wide">
            <span>Mô tả ngắn (để trống: đầu phần mô tả)</span>
            <Textarea value={f.seo_description} onChange={(seo_description) => setF({ ...f, seo_description })} rows={2} />
          </label>
        </div>
      </Fold>
    </SidePanel>
  );
}

// --- collections ------------------------------------------------------------------------------------------------------------------

function Collections() {
  const list = useLoad<Collection[]>(() => api.get('/api/store/collections'), []);
  const [name, setName] = useState('');
  const [edit, setEdit] = useState<Collection | null>(null);
  const add = async () => {
    if (await act(() => api.post('/api/store/collections', { name }), 'Đã tạo bộ sưu tập')) {
      setName('');
      list.reload();
    }
  };
  return (
    <>
      <div className="sp-tools ss-add">
        <Input value={name} onChange={setName} placeholder="Bộ sưu tập mới, ví dụ: Chăm sóc da" aria-label="Tên bộ sưu tập" onKeyDown={(e) => e.key === 'Enter' && name.trim() && void add()} />
        <button className="btn" onClick={() => void add()} disabled={!name.trim()}>
          + Tạo
        </button>
      </div>
      {!list.data ? (
        <div aria-busy="true" />
      ) : !list.data.length ? (
        <p className="t2-empty">Chưa có bộ sưu tập nào.</p>
      ) : (
        <table className="t2-table sp-table">
          <thead>
            <tr>
              <th>Tên</th>
              <th className="sp-hm">Đường dẫn</th>
              <th className="sp-hm">Mô tả</th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((c) => (
              <tr key={c.id} {...pressable(() => setEdit(c))} aria-label={`Sửa ${c.name}`}>
                <td>
                  <b>{c.name}</b>
                </td>
                <td className="sp-hm c2-muted">{c.slug}</td>
                <td className="sp-hm c2-muted ss-desc">{c.description || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {edit && (
        <SidePanel
          label={edit.name}
          onClose={() => setEdit(null)}
          head={<h2>{edit.name || 'Bộ sưu tập'}</h2>}
          foot={
            <>
              <button
                className="btn ghost danger"
                onClick={async () => confirmAsk(`Xoá bộ sưu tập “${edit.name}”? Sản phẩm vẫn giữ nguyên.`) && (await act(() => api.del(`/api/store/collections/${edit.id}`), 'Đã xoá')) && (setEdit(null), list.reload())}
              >
                Xoá
              </button>
              <span className="sp-grow" />
              <button className="btn" onClick={async () => (await act(() => api.patch(`/api/store/collections/${edit.id}`, { name: edit.name, slug: edit.slug, description: edit.description, image: edit.image }), 'Đã lưu')) && (setEdit(null), list.reload())}>
                Lưu
              </button>
            </>
          }
        >
          <div className="sp-fields">
            <label className="sp-wide">
              <span>Tên</span>
              <Input value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} />
            </label>
            <label className="sp-wide">
              <span>Đường dẫn (cho khối “Danh sách sản phẩm”)</span>
              <Input value={edit.slug} onChange={(v) => setEdit({ ...edit, slug: v })} spellCheck={false} />
            </label>
            <label className="sp-wide">
              <span>Mô tả</span>
              <Textarea value={edit.description} onChange={(v) => setEdit({ ...edit, description: v })} rows={3} />
            </label>
            <label className="sp-wide">
              <span>Ảnh (để trống: ảnh sản phẩm đầu tiên)</span>
              <Input value={edit.image ?? ''} onChange={(v) => setEdit({ ...edit, image: v })} spellCheck={false} />
            </label>
            <div className="sp-wide">
              <UploadButton onUrl={(url) => setEdit((x) => x && { ...x, image: url })} />
            </div>
          </div>
        </SidePanel>
      )}
    </>
  );
}

// --- settings -----------------------------------------------------------------------------------------------------------------------

interface Rate {
  id: string;
  name: string;
  type: 'flat' | 'weight';
  price: string;
  tiers: { up_to_g: string; price: string }[];
  countries: string;
  provinces: string[];
  free_over: string;
  delivery: string;
}

function StoreSettings({ s, onSaved }: { s: Settings; onSaved: () => void }) {
  const cur = s.currency;
  const [f, setF] = useState(() => ({ ...s }));
  const [rates, setRates] = useState<Rate[]>([]);
  const [codMax, setCodMax] = useState(s.cod_max_cents ? amountIn(s.cod_max_cents, cur) : '');
  const provName = (c: string) => s.provinces.find(([k]) => k === c)?.[1] ?? c;
  useEffect(() => {
    setRates(s.shipping.map((r) => ({ id: r.id, name: r.name, type: r.type, price: amountIn(r.price_cents, cur), tiers: r.tiers.map((x) => ({ up_to_g: String(x.up_to_g), price: amountIn(x.price_cents, cur) })), countries: r.countries.join(', '), provinces: r.provinces, free_over: r.free_over_cents ? amountIn(r.free_over_cents, cur) : '', delivery: r.delivery })));
  }, [s, cur]);
  const all = Object.keys(s.country_names ?? {}).sort((a, b) => Number(b === 'VN') - Number(a === 'VN') || countryName(a, s.country_names).localeCompare(countryName(b, s.country_names), 'vi'));
  const set = <K extends keyof Settings>(k: K) => (v: Settings[K]) => setF({ ...f, [k]: v });
  const setRate = (i: number, patch: Partial<Rate>) => setRates(rates.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toggleCountry = (c: string) => set('countries')(f.countries.includes(c) ? f.countries.filter((x) => x !== c) : [...f.countries, c]);
  const save = async () => {
    const shipping = rates.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      price_cents: amountOut(r.price) ?? 0,
      tiers: r.tiers.map((x) => ({ up_to_g: Number(x.up_to_g) || 0, price_cents: amountOut(x.price) ?? 0 })),
      countries: r.countries.split(/[\s,;]+/).map((c) => c.trim().toUpperCase()).filter(Boolean),
      provinces: r.provinces,
      free_over_cents: amountOut(r.free_over) ?? 0,
      delivery: r.delivery,
    }));
    const body = { enabled: f.enabled, name: f.name, slug: f.slug, countries: f.countries, shipping, order_prefix: f.order_prefix, terms_required: f.terms_required, abandon_minutes: Number(f.abandon_minutes), gift_valid_months: Number(f.gift_valid_months), notify_email: f.notify_email, checkout_note: f.checkout_note, cod_enabled: f.cod_enabled, cod_max_cents: amountOut(codMax) ?? 0 };
    if (await act(() => api.put('/api/store/settings', body), 'Đã lưu thiết lập')) onSaved();
  };
  return (
    <div className="ss-settings">
      <section className="ss-card">
        <div className="ss-on">
          <Check checked={f.enabled} onChange={set('enabled')} label={<b>Cửa hàng đang mở</b>} />
          <small>Trang thanh toán và các khối sản phẩm hiện công khai.</small>
        </div>
        <div className="sp-fields">
          <label className="sp-wide">
            <span>Tên cửa hàng</span>
            <Input value={f.name} onChange={set('name')} />
          </label>
          <div className="sp-wide">
            <span className="sp-cap">Giao tới</span>
            <div className="ss-countries">
              {all.filter((c) => f.countries.includes(c)).map((c) => (
                <span key={c} className="ss-country">
                  {countryName(c, s.country_names)}
                  <button type="button" aria-label={`Bỏ ${countryName(c, s.country_names)}`} onClick={() => toggleCountry(c)}>
                    <span aria-hidden="true">×</span>
                  </button>
                </span>
              ))}
              {all.some((c) => !f.countries.includes(c)) && (
                <select className="ss-country-add" value="" aria-label="Thêm nước giao tới" onChange={(e) => e.target.value && toggleCountry(e.target.value)}>
                  <option value="">+ Thêm nước…</option>
                  {all.filter((c) => !f.countries.includes(c)).map((c) => (
                    <option key={c} value={c}>{countryName(c, s.country_names)}</option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </div>
        <Fold id="shop-slug" label="Đường dẫn cửa hàng" values={[f.slug]}>
          <label className="ss-f">
            <span>/store/&lt;tên&gt;/checkout – để trống: mã doanh nghiệp</span>
            <Input value={f.slug} onChange={set('slug')} spellCheck={false} />
          </label>
        </Fold>
      </section>

      <section className="ss-card">
        <h2>Thanh toán khi nhận hàng</h2>
        <Check checked={f.cod_enabled} onChange={set('cod_enabled')} label="Cho khách trả tiền khi nhận hàng (COD)" />
        {f.cod_enabled && (
          <div className="sp-fields">
            <label>
              <span>Chỉ nhận đơn COD đến (để trống: mọi đơn)</span>
              <Input value={codMax} onChange={setCodMax} inputMode="decimal" placeholder={cur === 'VND' ? '2000000' : ''} />
            </label>
          </div>
        )}
      </section>

      <section className="ss-card">
        <h2>Phí giao hàng</h2>
        {rates.map((r, i) => (
          <div key={r.id} className="ss-rate">
            <div className="ss-rate-row">
              <Input value={r.name} onChange={(name) => setRate(i, { name })} placeholder="Tên, ví dụ: Giao nhanh" aria-label="Tên cách giao" />
              <select value={r.type} onChange={(e) => setRate(i, { type: e.target.value as Rate['type'] })} aria-label="Cách tính">
                <option value="flat">Đồng giá</option>
                <option value="weight">Theo cân nặng</option>
              </select>
              {r.type === 'flat' && <Input value={r.price} onChange={(price) => setRate(i, { price })} inputMode="decimal" placeholder={cur === 'VND' ? '30000' : '4,90'} aria-label="Phí" />}
              <button type="button" className="icon-btn" aria-label="Xoá cách giao" onClick={() => setRates(rates.filter((_, j) => j !== i))}>
                <Icon name="trash" size={14} />
              </button>
            </div>
            {r.type === 'weight' && (
              <div className="ss-tiers">
                {r.tiers.map((x, k) => (
                  <div className="ss-tier" key={k}>
                    <Input type="number" value={x.up_to_g} onChange={(v) => setRate(i, { tiers: r.tiers.map((y, z) => (z === k ? { ...y, up_to_g: v } : y)) })} placeholder="đến … gram" aria-label="Đến gram" />
                    <Input value={x.price} onChange={(v) => setRate(i, { tiers: r.tiers.map((y, z) => (z === k ? { ...y, price: v } : y)) })} inputMode="decimal" placeholder="Phí" aria-label="Phí" />
                    <button type="button" className="icon-btn" aria-label="Xoá bậc" onClick={() => setRate(i, { tiers: r.tiers.filter((_, z) => z !== k) })}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                ))}
                <button type="button" className="btn small ghost ss-plus" onClick={() => setRate(i, { tiers: [...r.tiers, { up_to_g: '', price: '' }] })}>
                  + Bậc cân nặng
                </button>
              </div>
            )}
            {f.countries.includes('VN') && (
              <div className="ss-countries" role="group" aria-label={`Tỉnh/thành của ${r.name || 'cách giao'}`}>
                {!r.provinces.length && <span className="c2-muted">Cả nước</span>}
                {r.provinces.map((c) => (
                  <span key={c} className="ss-country">
                    {provName(c)}
                    <button type="button" aria-label={`Bỏ ${provName(c)}`} onClick={() => setRate(i, { provinces: r.provinces.filter((x) => x !== c) })}>
                      <span aria-hidden="true">×</span>
                    </button>
                  </span>
                ))}
                <select className="ss-country-add" value="" aria-label="Thêm tỉnh/thành" onChange={(e) => e.target.value && setRate(i, { provinces: [...r.provinces, e.target.value] })}>
                  <option value="">{r.provinces.length ? '+ Thêm tỉnh…' : 'Chỉ giao tỉnh…'}</option>
                  {s.provinces
                    .filter(([c]) => !r.provinces.includes(c))
                    .map(([c, n]) => (
                      <option key={c} value={c}>
                        {n}
                      </option>
                    ))}
                </select>
              </div>
            )}
            <Fold id={`shop-rate-${r.id}`} label="Nơi giao, miễn phí, thời gian" values={[r.countries, r.free_over, r.delivery]}>
              <div className="sp-fields">
                <label>
                  <span>Quốc gia (VN, … – trống = mọi nơi)</span>
                  <Input value={r.countries} onChange={(countries) => setRate(i, { countries })} spellCheck={false} />
                </label>
                <label>
                  <span>Miễn phí từ</span>
                  <Input value={r.free_over} onChange={(free_over) => setRate(i, { free_over })} inputMode="decimal" />
                </label>
                <label className="sp-wide">
                  <span>Thời gian giao</span>
                  <Input value={r.delivery} onChange={(delivery) => setRate(i, { delivery })} placeholder="Ví dụ: 2–4 ngày làm việc" />
                </label>
              </div>
            </Fold>
          </div>
        ))}
        <button type="button" className="btn small ghost ss-plus" onClick={() => setRates([...rates, { id: `rate${Date.now().toString(36)}`, name: '', type: 'flat', price: '', tiers: [], countries: '', provinces: [], free_over: '', delivery: '' }])}>
          + Cách giao
        </button>
        {rates.some((r) => r.provinces.length > 0) && <p className="sp-note">Tỉnh có phí riêng chỉ thấy phí riêng đó; các tỉnh còn lại thấy phí “Cả nước”.</p>}
      </section>

      {f.countries.includes('VN') && <GhnCard />}

      <section className="ss-card">
        <h2>Đơn hàng</h2>
        <div className="sp-fields">
          <label className="sp-wide">
            <span>Báo đơn mới tới (email nhóm, tuỳ chọn)</span>
            <Input value={f.notify_email} onChange={set('notify_email')} type="email" />
          </label>
        </div>
        <Check checked={f.terms_required} onChange={set('terms_required')} label="Bắt khách đồng ý điều khoản khi mua" />
        <Fold id="shop-orders" label="Mã đơn, giỏ bỏ dở, thẻ quà tặng" values={[f.checkout_note]}>
          <div className="sp-fields">
            <label>
              <span>Tiền tố mã đơn</span>
              <Input value={f.order_prefix} onChange={set('order_prefix')} />
            </label>
            <label>
              <span>Coi là bỏ dở sau (phút)</span>
              <Input type="number" min={15} value={f.abandon_minutes} onChange={(v) => set('abandon_minutes')(Number(v))} />
            </label>
            <label>
              <span>Thẻ quà tặng dùng được (tháng, 0 = mãi)</span>
              <Input type="number" min={0} value={f.gift_valid_months} onChange={(v) => set('gift_valid_months')(Number(v))} />
            </label>
            <label className="sp-wide">
              <span>Dòng nhắc trên nút đặt hàng</span>
              <Input value={f.checkout_note} onChange={set('checkout_note')} placeholder="Ví dụ: Giao trong 2 ngày làm việc" />
            </label>
          </div>
        </Fold>
      </section>

      <div className="ss-savebar">
        <button className="btn ghost" onClick={() => navigate('shop')}>
          Về đơn hàng
        </button>
        <button className="btn" onClick={() => void save()}>
          Lưu thiết lập
        </button>
      </div>
    </div>
  );
}
