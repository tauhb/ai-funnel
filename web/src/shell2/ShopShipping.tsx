import { useState } from 'react';
import { api, currentLocation } from '../api';
import { act, Check, confirmAsk, Copy, Input, useLoad } from '../ui';
import { Fold } from './Fold';
import { A, dayMonth } from './parts';
import { money, num, Pill } from './shop-parts';
import './shop-store.css';
import { codText, parcelPill, type Parcel } from './shop-model';

/**
 * Cửa hàng v2 → Giao hàng: orders to hand over to GHN, the parcels on their way, and the COD money GHN still holds or has transferred
 * (/api/store/shipments). GhnCard is the connection in Thiết lập, GhnBlock the parcel in an order's panel.
 */

interface ToSend {
  id: string;
  number: string;
  name: string;
  address: string;
  cod_cents: number;
  weight_g: number;
  guessed: boolean;
  error: string;
}
interface Data {
  connected: boolean;
  test: boolean;
  last_error: string;
  late_days: number;
  sizes: Record<string, string>;
  orders: ToSend[];
  rows: (Parcel & { number: string; name: string; phone: string })[];
  cod: { held_cents: number; late_cents: number; transferred_cents: number; fee_cents: number; held: number; late: number; transferred: number };
}
const VIEWS = [
  ['send', 'Chờ tạo vận đơn'],
  ['way', 'Đang giao'],
  ['issue', 'Cần xử lý'],
  ['cod', 'Đối soát COD'],
] as const;
type View = (typeof VIEWS)[number][0];
const vnd = (c: number) => money(c, 'VND');
const labelLink = (ids: string[], size: string) => `/api/store/shipments/label?ids=${ids.join(',')}&size=${size}&locationId=${currentLocation()}`;

export function ShopShipping() {
  const [days, setDays] = useState(30);
  const { data: d, reload } = useLoad<Data>(() => api.get(`/api/store/shipments?days=${days}`), [days]);
  const [view, setView] = useState<View | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [size, setSize] = useState('printA5');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ order_id: string; error?: string }[]>([]);
  if (!d) return <div aria-busy="true" />;
  if (!d.connected && !d.rows.length)
    return (
      <p className="t2-empty">
        Chưa kết nối đơn vị giao hàng. <A to="shop/settings">Kết nối GHN trong Thiết lập</A> để tạo vận đơn và theo dõi tiền thu hộ ở đây.
      </p>
    );
  const way = d.rows.filter((r) => r.active && ['unknown', 'waiting', 'moving', 'back'].includes(r.phase));
  const issue = d.rows.filter((r) => r.issue);
  const cod = d.rows.filter((r) => r.cod_state).sort((a, b) => ORDER[a.cod_state] - ORDER[b.cod_state]);
  const count: Record<View, number> = { send: d.orders.length, way: way.length, issue: issue.length, cod: cod.length };
  const cur = view ?? (issue.length ? 'issue' : d.orders.length ? 'send' : 'way');
  const waiting = way.filter((r) => r.phase === 'waiting');
  const ids = cur === 'send' ? d.orders.map((o) => o.id) : waiting.map((r) => r.id);
  const on = picked.filter((x) => ids.includes(x));
  const toggle = (x: string) => setPicked(picked.includes(x) ? picked.filter((y) => y !== x) : [...picked, x]);
  const all = <Check checked={on.length > 0 && on.length === ids.length} onChange={(v) => setPicked(v ? ids : [])} label="Chọn tất cả" />;
  const send = async () => {
    setBusy(true);
    let r: { results: { order_id: string; ok: boolean; error?: string }[] } | undefined;
    await act(async () => (r = await api.post('/api/store/shipments', { order_ids: on.slice(0, 50) })));
    setBusy(false);
    setPicked([]);
    setFailed(r?.results.filter((x) => !x.ok) ?? []);
    reload();
  };
  const rows = cur === 'way' ? way : cur === 'issue' ? issue : cod;
  return (
    <>
      {d.test && <p className="sp-note">Đang dùng môi trường thử của GHN: không có hàng nào được lấy hay giao thật.</p>}
      {d.last_error && <p className="sp-note t2-bad">{d.last_error} Trạng thái dưới đây có thể đã cũ.</p>}
      <div className="c2-bar sp-bar">
        <div className="c2-tabs" role="tablist" aria-label="Vận đơn">
          {VIEWS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={cur === k} onClick={() => (setView(k), setPicked([]))}>
              {l} <span className="num">{num(count[k])}</span>
            </button>
          ))}
        </div>
      </div>

      {cur === 'send' && (
        <>
          {failed.length > 0 && (
            <ul className="ss-fails">
              {failed.map((x) => (
                <li key={x.order_id} className="t2-bad">
                  {x.error}
                </li>
              ))}
            </ul>
          )}
          {!d.orders.length ? (
            <p className="t2-empty">Không có đơn nào chờ tạo vận đơn. Đơn COD hiện ở đây sau khi khách đã xác nhận.</p>
          ) : (
            <>
              <div className="ss-pick">
                {all}
                <button className="btn" disabled={!on.length || busy || !d.connected} onClick={() => void send()}>
                  {busy ? 'Đang gửi GHN…' : on.length ? `Tạo ${num(on.length)} vận đơn` : 'Tạo vận đơn'}
                </button>
              </div>
              <ul className="ss-parcels">
                {d.orders.map((o) => (
                  <li key={o.id}>
                    <Check checked={on.includes(o.id)} onChange={() => toggle(o.id)} label="" aria={`Chọn đơn ${o.number}`} />
                    <div className="sp-who">
                      <b>
                        <span className="num">{o.number}</span> · {o.name}
                      </b>
                      <small>{o.address}</small>
                      {o.error && <small className="t2-bad">{o.error} Bấm tạo lại, không sinh hai vận đơn.</small>}
                    </div>
                    <div className="ss-pm">
                      <span className="num">{o.cod_cents ? `Thu ${vnd(o.cod_cents)}` : 'Đã trả tiền'}</span>
                      <small className="num c2-muted">
                        {num(o.weight_g)} g{o.guessed ? ' (ước tính)' : ''}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
              {d.orders.some((o) => o.guessed) && (
                <p className="sp-note">
                  “Ước tính”: sản phẩm chưa có cân nặng nên dùng cân nặng mặc định. Khai thiếu có thể bị GHN tính lại phí. <A to="shop/products">Nhập cân nặng</A>
                </p>
              )}
            </>
          )}
        </>
      )}

      {cur === 'cod' && (
        <>
          <div className="ss-pick">
            <select className="sp-sel" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Khoảng thời gian">
              {[7, 30, 90, 365].map((n) => (
                <option key={n} value={n}>
                  {n} ngày qua
                </option>
              ))}
            </select>
            <a className="btn secondary" href={`/api/store/shipments/export?days=${days}&locationId=${currentLocation()}`} download>
              Tải file đối soát
            </a>
          </div>
          <dl className="ss-cod">
            <div>
              <dt>GHN đang giữ</dt>
              <dd className="num">{vnd(d.cod.held_cents + d.cod.late_cents)}</dd>
              <small>{num(d.cod.held + d.cod.late)} đơn đã giao</small>
            </div>
            <div>
              <dt>Quá {d.late_days} ngày chưa chuyển</dt>
              <dd className={`num${d.cod.late ? ' t2-bad' : ''}`}>{vnd(d.cod.late_cents)}</dd>
              <small>{d.cod.late ? `${num(d.cod.late)} đơn, nên hỏi GHN` : 'Không có đơn nào'}</small>
            </div>
            <div>
              <dt>Đã chuyển trong {days} ngày</dt>
              <dd className="num">{vnd(d.cod.transferred_cents)}</dd>
              <small>{num(d.cod.transferred)} đơn</small>
            </div>
            <div>
              <dt>Phí GHN trong {days} ngày</dt>
              <dd className="num">{vnd(d.cod.fee_cents)}</dd>
              <small>Còn lại {vnd(d.cod.transferred_cents - d.cod.fee_cents)} nếu GHN trừ phí vào COD</small>
            </div>
          </dl>
        </>
      )}

      {cur === 'way' && waiting.length > 0 && (
        <div className="ss-pick">
          {all}
          <select className="sp-sel" value={size} onChange={(e) => setSize(e.target.value)} aria-label="Khổ nhãn">
            {Object.entries(d.sizes).map(([k, l]) => (
              <option key={k} value={k}>
                Nhãn {l}
              </option>
            ))}
          </select>
          {on.length ? (
            <a className="btn" href={labelLink(on, size)} target="_blank" rel="noopener noreferrer">
              In {num(on.length)} nhãn
            </a>
          ) : (
            <button className="btn" disabled>
              In nhãn
            </button>
          )}
        </div>
      )}
      {cur !== 'send' &&
        (rows.length ? (
          <ul className="ss-parcels">
            {rows.map((r) => (
              <li key={r.id}>
                {cur === 'way' && waiting.length > 0 && (r.phase === 'waiting' ? <Check checked={on.includes(r.id)} onChange={() => toggle(r.id)} label="" aria={`Chọn vận đơn ${r.code}`} /> : <span />)}
                <div className="sp-who">
                  <b>
                    <span className="num">{r.number}</span> · {r.name}
                  </b>
                  <small className="num">
                    {r.tracking_url ? (
                      <a className="sp-link" href={r.tracking_url} target="_blank" rel="noopener noreferrer">
                        {r.code}
                      </a>
                    ) : (
                      r.code || 'Chưa có mã'
                    )}
                    {cur !== 'cod' && r.expected_at && !r.ended_at && ` · dự kiến ${dayMonth(r.expected_at)}`}
                    {cur === 'cod' && r.ended_at && ` · giao ${dayMonth(r.ended_at)}`}
                    {cur === 'cod' && r.transferred_at && ` · chuyển tiền ${dayMonth(r.transferred_at)}`}
                    {cur === 'cod' && ` · phí ${vnd(r.fee_cents)}`}
                  </small>
                  {cur === 'issue' && (
                    <>
                      <span className="ss-issue">{r.issue}</span>
                      {r.reason && <small>GHN ghi: {r.reason}</small>}
                      <span className="sp-row">
                        <a className="sp-link" href={`tel:${r.phone}`}>
                          Gọi {r.phone}
                        </a>
                        <button className="sp-link" onClick={async () => (await act(() => api.post(`/api/store/shipments/${r.id}/resolve`, {}), 'Đã bỏ khỏi danh sách')) && reload()}>
                          Đã xử lý
                        </button>
                      </span>
                    </>
                  )}
                </div>
                <div className="ss-pm">
                  <Pill s={cur === 'cod' ? codText(r, d.late_days) : parcelPill(r)} />
                  {r.cod_remote_cents > 0 && <span className="num">{vnd(r.cod_remote_cents)}</span>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="t2-empty">{cur === 'issue' ? 'Không có vận đơn nào cần xử lý.' : cur === 'way' ? 'Không có kiện nào đang giao.' : 'Chưa có đơn COD nào giao xong trong thời gian này.'}</p>
        ))}
    </>
  );
}
const ORDER: Record<string, number> = { late: 0, held: 1, transferred: 2 };

// --- the parcel in an order's panel -------------------------------------------------------------------------------------------------------

export interface OrderShipment {
  current: Parcel | null;
  can_create: boolean;
  weight_g: number;
  guessed: boolean;
  required_note: string;
  insure: boolean;
  notes: Record<string, string>;
  sizes: Record<string, string>;
}

export function GhnBlock({ orderId, s, cod, onChanged }: { orderId: string; s: OrderShipment; cod: number; onChanged: () => void }) {
  const [f, setF] = useState({ weight_g: String(s.weight_g), required_note: s.required_note, insure: s.insure, note: '' });
  const [fee, setFee] = useState<{ fee_cents: number; insurance_cents: number; paid_cents: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const body = { ...f, weight_g: Number(f.weight_g) || 0 };
  const change = (patch: Partial<typeof f>) => (setF({ ...f, ...patch }), setFee(null));
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    const done = await act(fn, ok);
    setBusy(false);
    return done;
  };
  const p = s.current;
  if (p?.code)
    return (
      <section className="sp-block">
        <h3>Vận đơn GHN</h3>
        <div className="sp-facts">
          <Pill s={parcelPill(p)} />
          <span className="num">{p.code}</span>
          {p.test && <span>môi trường thử</span>}
        </div>
        <p className="c2-muted">
          {p.cod_cents ? `Thu hộ ${vnd(p.cod_remote_cents)}` : 'Không thu hộ'} · phí {vnd(p.fee_cents)}
          {p.expected_at && !p.ended_at ? ` · dự kiến giao ${dayMonth(p.expected_at)}` : ''}
          {p.transferred_at ? ` · GHN đã chuyển tiền ${dayMonth(p.transferred_at)}` : ''}
        </p>
        {p.issue && <p className="sp-note t2-bad">{p.issue}</p>}
        {p.error && <p className="sp-note t2-bad">{p.error}</p>}
        <div className="sp-row">
          {p.phase === 'waiting' && (
            <>
              <a className="btn small" href={labelLink([p.id], 'printA5')} target="_blank" rel="noopener noreferrer">
                In nhãn A5
              </a>
              <a className="btn small secondary" href={labelLink([p.id], 'print80x80')} target="_blank" rel="noopener noreferrer">
                In nhãn 80 × 80
              </a>
              <button className="btn small ghost danger-text" disabled={busy} onClick={async () => confirmAsk('Hủy vận đơn này ở GHN? Đơn hàng vẫn giữ và có thể tạo vận đơn mới.') && (await run(() => api.post(`/api/store/shipments/${p.id}/cancel`, {}), 'Đã hủy vận đơn')) && onChanged()}>
                Hủy vận đơn
              </button>
            </>
          )}
          <button className="btn small ghost" disabled={busy} onClick={async () => (await run(() => api.post(`/api/store/shipments/${p.id}/sync`, {}), 'Đã cập nhật từ GHN')) && onChanged()}>
            Cập nhật
          </button>
        </div>
      </section>
    );
  if (!s.can_create) return null;
  return (
    <section className="sp-block">
      <h3>Giao qua GHN</h3>
      {p && <p className="sp-note t2-bad">{p.error || 'Lần trước chưa rõ GHN đã nhận chưa.'} Bấm tạo lại, không sinh hai vận đơn.</p>}
      <div className="sp-fields">
        <label>
          <span>Cân nặng cả gói (gram){s.guessed ? ', ước tính' : ''}</span>
          <Input type="number" min={1} value={f.weight_g} onChange={(weight_g) => change({ weight_g })} />
        </label>
        <label>
          <span>Khi nhận, khách được</span>
          <select value={f.required_note} onChange={(e) => change({ required_note: e.target.value })}>
            {Object.entries(s.notes).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="sp-wide">
          <span>Lời nhắn cho người giao (tùy chọn)</span>
          <Input value={f.note} onChange={(note) => setF({ ...f, note })} maxLength={500} />
        </label>
      </div>
      <Check checked={f.insure} onChange={(insure) => change({ insure })} label="Khai giá trị hàng với GHN (tối đa 5 triệu, có thể tính phí)" />
      <p className="c2-muted">
        {cod ? `GHN thu hộ ${vnd(cod)}.` : 'Khách đã trả tiền, GHN không thu gì.'} Phí giao do shop trả GHN.
        {fee && (
          <>
            {' '}
            <b className="num">Phí GHN {vnd(fee.fee_cents)}</b>
            {fee.insurance_cents > 0 && ` (gồm ${vnd(fee.insurance_cents)} khai giá)`}, khách đã trả {vnd(fee.paid_cents)}.
          </>
        )}
      </p>
      <div className="sp-row">
        <button className="btn small" disabled={busy || !body.weight_g} onClick={async () => ((await run(() => api.post('/api/store/shipments', { order_ids: [orderId], ...body }), 'Đã tạo vận đơn')), onChanged())}>
          {busy ? 'Đang gửi GHN…' : p ? 'Tạo lại' : 'Tạo vận đơn'}
        </button>
        <button className="btn small secondary" disabled={busy || !body.weight_g} onClick={() => void run(async () => setFee(await api.post('/api/store/shipments/fee', { order_id: orderId, ...body })))}>
          Xem phí
        </button>
        {p && (
          <button className="btn small ghost danger-text" disabled={busy} onClick={async () => (await run(() => api.post(`/api/store/shipments/${p.id}/cancel`, {}), 'Đã bỏ vận đơn')) && onChanged()}>
            Bỏ vận đơn
          </button>
        )}
      </div>
    </section>
  );
}

// --- the connection (Thiết lập) -------------------------------------------------------------------------------------------------------------

interface Account {
  connected: boolean;
  mode: 'live' | 'test';
  shop_id: number;
  shop_name: string;
  required_note: string;
  default_weight_g: number;
  length: number;
  width: number;
  height: number;
  insure: boolean;
  hook_url: string;
  hook_public: boolean;
  last_error: string;
  notes: Record<string, string>;
}
export function GhnCard() {
  const { data, reload } = useLoad<Account>(() => api.get('/api/store/ghn'), []);
  if (!data) return <div aria-busy="true" />;
  return <GhnForm key={`${data.connected}${data.shop_id}${data.mode}`} a={data} reload={reload} />;
}
function GhnForm({ a, reload }: { a: Account; reload: () => void }) {
  const [edit, setEdit] = useState(!a.connected);
  const [mode, setMode] = useState(a.mode ?? 'live');
  const [token, setToken] = useState('');
  const [shops, setShops] = useState<{ id: number; name: string; address: string }[] | null>(null);
  const [shop, setShop] = useState(a.shop_id ?? 0);
  const [f, setF] = useState({ required_note: a.required_note, default_weight_g: String(a.default_weight_g), length: String(a.length), width: String(a.width), height: String(a.height), insure: a.insure });
  const [areas, setAreas] = useState<{ checked: number; missing: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    const done = await act(fn, ok);
    setBusy(false);
    return done;
  };
  const look = () =>
    run(async () => {
      const r = (await api.post('/api/store/ghn/shops', { mode, token })).shops as { id: number; name: string; address: string }[];
      setShops(r);
      if (!r.some((x) => x.id === shop)) setShop(r[0]?.id ?? 0);
    });
  const portal = mode === 'test' ? 'https://developer.ghn.dev' : 'https://developer.ghn.vn';
  const dims = [['default_weight_g', 'Cân nặng khi sản phẩm chưa nhập (gram)'], ['length', 'Hộp dài (cm)'], ['width', 'Hộp rộng (cm)'], ['height', 'Hộp cao (cm)']] as const;
  return (
    <section className="ss-card">
      <h2>Giao Hàng Nhanh (GHN)</h2>
      {a.connected && !edit && (
        <>
          <p>
            Đã kết nối <b>{a.shop_name}</b>
            {a.mode === 'test' ? ', môi trường thử' : ''}.{' '}
            <button type="button" className="sp-link" onClick={() => setEdit(true)}>
              Đổi tài khoản
            </button>
          </p>
          {a.last_error && <p className="sp-note t2-bad">{a.last_error}</p>}
          <div className="sp-fields">
            <label className="sp-wide">
              <span>Khi nhận, khách được</span>
              <select value={f.required_note} onChange={(e) => setF({ ...f, required_note: e.target.value })}>
                {Object.entries(a.notes).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            {dims.map(([k, l]) => (
              <label key={k}>
                <span>{l}</span>
                <Input type="number" min={1} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} />
              </label>
            ))}
          </div>
          <Check checked={f.insure} onChange={(insure) => setF({ ...f, insure })} label="Khai giá trị hàng với GHN (có thể tính phí)" />
          <div className="sp-chips">
            <button type="button" className="btn" disabled={busy} onClick={async () => (await run(() => api.put('/api/store/ghn', { mode: a.mode, ...f }), 'Đã lưu thiết lập GHN')) && reload()}>
              Lưu mặc định GHN
            </button>
            <button type="button" className="btn ghost danger-text" disabled={busy} onClick={async () => confirmAsk('Ngắt kết nối GHN? Vận đơn đang giao sẽ không tự cập nhật nữa.') && (await run(() => api.del('/api/store/ghn'), 'Đã ngắt kết nối')) && reload()}>
              Ngắt kết nối
            </button>
          </div>
          <Fold id="shop-ghn-more" label="Báo trạng thái tức thì, kiểm tra địa chỉ" values={[]}>
            <p className="c2-muted">App tự hỏi GHN mỗi 30 phút. Muốn cập nhật ngay, dán địa chỉ này vào mục “Webhook configuration” trên {portal.replace('https://', '')}. Đừng chia sẻ địa chỉ này.</p>
            {a.hook_public ? <Copy text={a.hook_url} label="Sao chép địa chỉ webhook" /> : <p className="sp-note">Địa chỉ này chỉ dùng được khi app chạy trên tên miền có https.</p>}
            <div className="sp-chips">
              <button type="button" className="btn secondary" disabled={busy} onClick={() => void run(async () => setAreas(await api.get('/api/store/ghn/areas')))}>
                Đối chiếu phường/xã với GHN
              </button>
            </div>
            {areas && (
              <p className={areas.missing.length ? 't2-bad' : ''}>
                {areas.missing.length ? `GHN thiếu ${num(areas.missing.length)}/${num(areas.checked)} phường/xã: ${areas.missing.slice(0, 20).join('; ')}${areas.missing.length > 20 ? '…' : ''}` : `Khớp đủ ${num(areas.checked)} phường/xã.`}
              </p>
            )}
          </Fold>
        </>
      )}
      {edit && (
        <>
          <p className="c2-muted">Tạo vận đơn, in nhãn, tự cập nhật trạng thái và theo dõi tiền thu hộ bằng tài khoản GHN của shop.</p>
          <div className="sp-fields">
            <label>
              <span>Môi trường</span>
              <select value={mode} onChange={(e) => (setMode(e.target.value as 'live' | 'test'), setShops(null))}>
                <option value="live">Giao thật</option>
                <option value="test">Thử (không giao thật)</option>
              </select>
            </label>
            <label>
              <span>Token API{a.connected && mode === a.mode ? ' (để trống: giữ token cũ)' : ''}</span>
              <Input type="password" value={token} onChange={(v) => (setToken(v), setShops(null))} autoComplete="off" spellCheck={false} />
            </label>
            {shops && shops.length > 0 && (
              <label className="sp-wide">
                <span>Lấy hàng ở</span>
                <select value={shop} onChange={(e) => setShop(Number(e.target.value))}>
                  {shops.map((x) => (
                    <option key={x.id} value={x.id}>
                      {[x.name, x.address].filter(Boolean).join(' – ')}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {shops && !shops.length && <p className="sp-note t2-bad">Tài khoản này chưa có cửa hàng nào. Tạo cửa hàng trên trang GHN trước.</p>}
          <p className="sp-note">
            Lấy token:{' '}
            <a className="sp-link" href={portal} target="_blank" rel="noopener noreferrer">
              {portal.replace('https://', '')}
            </a>{' '}
            → đăng nhập → Quản lý token. Tài khoản thử và thật tách riêng.
          </p>
          <div className="sp-chips">
            {shops?.length ? (
              <button type="button" className="btn" disabled={busy} onClick={async () => (await run(() => api.put('/api/store/ghn', { mode, token, shop_id: shop }), 'Đã kết nối GHN')) && (setEdit(false), reload())}>
                Kết nối
              </button>
            ) : (
              <button type="button" className="btn" disabled={busy || (!token && !(a.connected && mode === a.mode))} onClick={() => void look()}>
                {busy ? 'Đang hỏi GHN…' : 'Kiểm tra token'}
              </button>
            )}
            {a.connected && (
              <button type="button" className="btn ghost" onClick={() => setEdit(false)}>
                Thôi
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
