import { useEffect, useMemo, useState } from 'react';
import { api, currentLocation } from '../api';
import { act, ActionMenu, Check, confirmAsk, Copy, Field, Input, Modal, pressable, useLoad } from '../ui';
import { A, dayMonth } from './parts';
import { Chips, FilterButton, money, num, Pill, Search, ShopTabs, SidePanel } from './shop-parts';
import {
  initial,
  itemsLine,
  NO_ORDER_FILTER,
  ORDER_TABS,
  orderFilterOn,
  ordersOf,
  orderState,
  parsePrice,
  PAY_LABEL,
  SHIP_LABEL,
  tabCounts,
  type Order,
  type OrderFilter,
  type OrderTab,
  type PayFilter,
} from './shop-model';
import './shop2.css';

/**
 * Đơn hàng of shell v2: one sentence, the tabs Mới / Đang xử lý / Đã giao / Hoàn tiền / Giỏ bỏ dở with counts, search and "Lọc"
 * (payment state, period – they look at every order, cancelled ones too), five columns (Mã, Khách hàng, Tổng tiền, Trạng thái,
 * Ngày) that turn into cards on the phone. A row opens the order in a side panel: the actions up top (Đánh dấu đã giao,
 * Hoàn tiền, In), then the goods, the payment, the delivery (carrier, tracking, mail to the buyer) and the buyer. The store's
 * settings, gift cards and the packing slips of every open order sit in "⋯". The classic page stays under shop?view=full.
 * Data: /api/store/orders, /api/store/abandoned, /api/store/settings.
 */

interface Settings {
  enabled: boolean;
  checkout_url: string;
  currency: string;
  providers: string[];
  carriers: [string, string][];
  stats: { to_ship: number; paid: number; revenue_cents: number };
}
interface Cart {
  id: string;
  email: string;
  contact_id: string | null;
  contact_name: string | null;
  items: { name: string; qty: number }[];
  value_cents: number;
  reminded: boolean;
  updated_at: string;
  recovery_url: string;
}
interface Carts {
  count: number;
  value_cents: number;
  currency: string;
  carts: Cart[];
}

const PAYS: [PayFilter, string][] = [
  ['pending', 'Chờ thanh toán'],
  ['paid', 'Đã thu tiền'],
  ['refunded', 'Đã hoàn tiền'],
  ['cancelled', 'Đã hủy'],
];
const DAYS: [number, string][] = [
  [7, '7 ngày'],
  [30, '30 ngày'],
  [90, '90 ngày'],
];
const slipUrl = (id?: string) => (id ? `/api/store/orders/${id}/packing-slip?locationId=${currentLocation()}` : `/api/store/packing-slips?open=1&locationId=${currentLocation()}`);
const who = (o: Order) => o.contact_name || o.name || o.email || 'Khách lẻ';

export function OrdersPage({ start }: { start?: OrderTab } = {}) {
  const list = useLoad<Order[]>(() => api.get('/api/store/orders?limit=500'), []);
  const set = useLoad<Settings>(() => api.get('/api/store/settings'), []);
  const [days, setDays] = useState(30);
  const carts = useLoad<Carts>(() => api.get(`/api/store/abandoned?days=${days}`), [days]);
  const [tab, setTab] = useState<OrderTab | null>(start ?? null);
  const [f, setF] = useState<OrderFilter>(NO_ORDER_FILTER);
  const [open, setOpen] = useState<string | null>(null);
  const rows = list.data ?? [];
  const counts = useMemo(() => tabCounts(rows), [rows]);
  if (!list.data) return <div className="s2-today" aria-busy="true" />;
  const cur: OrderTab = tab ?? (counts.new ? 'new' : counts.working ? 'working' : 'done');
  const filtering = orderFilterOn(f);
  const shown = cur === 'carts' && !filtering ? [] : ordersOf(rows, cur, f);
  const unpaid = rows.filter((o) => o.status === 'pending');
  const toShip = rows.filter((o) => o.status === 'paid' && o.fulfilment === 'unfulfilled' && !(o.refunded_cents ?? 0));
  const s = set.data;
  const reload = () => (list.reload(), set.reload());

  return (
    <div className="s2-today sp-page">
      <ShopTabs cur="orders" />
      <header className="t2-head">
        <div>
          <h1>Đơn hàng</h1>
          <p>
            {!rows.length ? (
              'Đơn khách đặt trên cửa hàng online hiện ở đây.'
            ) : toShip.length || unpaid.length ? (
              <>
                {toShip.length > 0 && <b>{num(toShip.length)} đơn cần gửi.</b>} {unpaid.length === 1 ? `${unpaid[0].number} chờ thanh toán ${money(unpaid[0].total_cents, unpaid[0].currency)}.` : unpaid.length ? `${num(unpaid.length)} đơn chờ thanh toán.` : ''}
              </>
            ) : (
              'Mọi đơn đã xong.'
            )}{' '}
            {s && !s.enabled && (
              <A to="shop/settings" className="sp-link">
                Cửa hàng đang tắt – bật lên
              </A>
            )}
          </p>
          {s && s.stats.paid > 0 && (
            <p className="sp-sub">
              Đã thu <b>{money(s.stats.revenue_cents, s.currency)}</b> từ {num(s.stats.paid)} đơn · {s.providers.length ? `nhận tiền qua ${s.providers.join(', ')}` : <A to="settings/payments">chưa nối cổng thanh toán</A>}
            </p>
          )}
        </div>
        <div className="t2-acts">
          {s?.enabled && <Copy text={s.checkout_url} label="Link thanh toán" />}
          <ActionMenu label="Thêm thao tác">
            <a href={slipUrl()} target="_blank" rel="noopener noreferrer">
              In phiếu đóng gói đơn chờ gửi
            </a>
            <A to="gift-cards">Thẻ quà tặng</A>
            <A to="products">Sản phẩm & dịch vụ</A>
            <A to="shop/settings">Thiết lập cửa hàng</A>
            <A to="shop?view=full">Màn đơn hàng cổ điển</A>
          </ActionMenu>
        </div>
      </header>

      <div className="c2-bar sp-bar">
        <div className="c2-tabs" role="tablist" aria-label="Trạng thái đơn">
          {ORDER_TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={!filtering && cur === k} onClick={() => (setTab(k), setF(NO_ORDER_FILTER))}>
              {l} <span className="num">{num(k === 'carts' ? (carts.data?.count ?? 0) : counts[k])}</span>
            </button>
          ))}
        </div>
        {cur !== 'carts' || filtering ? (
          <div className="sp-tools">
            <Search value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Tìm mã, khách, vận đơn" />
            <FilterButton count={f.pay.length + (f.days ? 1 : 0)} onClear={() => setF({ ...NO_ORDER_FILTER, q: f.q })}>
              <Chips label="Thanh toán" items={PAYS} value={f.pay} onChange={(pay) => setF({ ...f, pay })} />
              <Chips label="Thời gian" items={DAYS} value={f.days ? [f.days] : []} onChange={(v) => setF({ ...f, days: v[0] ?? 0 })} single />
            </FilterButton>
          </div>
        ) : (
          <div className="sp-tools">
            <select className="sp-sel" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Khoảng thời gian">
              {DAYS.map(([d, l]) => (
                <option key={d} value={d}>
                  {l} qua
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {filtering && (
        <p className="sp-sub">
          {num(shown.length)} đơn khớp ·{' '}
          <button className="sp-link" onClick={() => setF(NO_ORDER_FILTER)}>
            Bỏ lọc
          </button>
        </p>
      )}

      {cur === 'carts' && !filtering ? (
        <CartList data={carts.data} />
      ) : shown.length ? (
        <table className="t2-table sp-table">
          <thead>
            <tr>
              <th>Mã</th>
              <th>Khách hàng</th>
              <th className="r">Tổng tiền</th>
              <th className="sp-sth">Trạng thái</th>
              <th className="r sp-hm">Ngày</th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, 200).map((o) => (
              <tr key={o.id} {...pressable(() => setOpen(o.id))} aria-label={`Mở đơn ${o.number}`}>
                <td className="sp-code num">
                  {o.number}
                  <small className="sp-pt num">{dayMonth(o.created_at)}</small>
                </td>
                <td>
                  <span className="sp-who">
                    <b>{who(o)}</b>
                    <small>{itemsLine(o.items)}</small>
                  </span>
                </td>
                <td className="sp-money">{money(o.total_cents, o.currency)}</td>
                <td className="sp-stc">
                  <Pill s={orderState(o)} />
                </td>
                <td className="r num c2-muted sp-hm">{dayMonth(o.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">
          {filtering ? (
            'Không có đơn nào khớp.'
          ) : rows.length ? (
            'Không có đơn nào ở mục này.'
          ) : (
            <>
              {s?.enabled ? (
                <>
                  Chưa có đơn nào. Gửi <A to="shop/products">trang sản phẩm</A> hoặc link thanh toán cho khách để nhận đơn đầu tiên.
                </>
              ) : (
                <>
                  Chưa có đơn nào. <A to="shop/settings">Bật cửa hàng online</A> để khách tự đặt.
                </>
              )}
            </>
          )}
        </p>
      )}

      {open && <OrderPanel id={open} carriers={s?.carriers ?? []} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}

// --- abandoned carts ---------------------------------------------------------------------------------------------------

function CartList({ data }: { data: Carts | undefined }) {
  if (!data) return <div aria-busy="true" />;
  if (!data.count) return <p className="t2-empty">Không có giỏ bỏ dở trong thời gian này.</p>;
  return (
    <>
      <p className="sp-sub">
        {num(data.count)} giỏ, trị giá <b>{money(data.value_cents, data.currency)}</b> (chưa thuế). Quy trình “Bỏ dở thanh toán” tự nhắc khách.
      </p>
      <table className="t2-table sp-table">
        <thead>
          <tr>
            <th>Khách hàng</th>
            <th className="r">Giá trị</th>
            <th className="sp-sth">Đã nhắc</th>
            <th className="r sp-hm">Lần cuối</th>
            <th className="r">Link giỏ</th>
          </tr>
        </thead>
        <tbody>
          {data.carts.map((c) => (
            <tr key={c.id}>
              <td>
                <span className="sp-who">
                  {c.contact_id ? (
                    <A to={`contacts/${c.contact_id}`}>
                      <b>{c.contact_name || c.email}</b>
                    </A>
                  ) : (
                    <b>{c.email}</b>
                  )}
                  <small>{itemsLine(c.items)}</small>
                </span>
              </td>
              <td className="sp-money">{money(c.value_cents, data.currency)}</td>
              <td className="sp-stc">
                <Pill s={c.reminded ? ['Đã nhắc', 'ok'] : ['Chưa nhắc', 'wait']} />
              </td>
              <td className="r num c2-muted sp-hm">{dayMonth(c.updated_at)}</td>
              <td className="r sp-copy">
                <Copy text={c.recovery_url} label="Sao chép" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

// --- the order's panel -------------------------------------------------------------------------------------------------

interface OrderFull extends Order {
  phone: string;
  address: { company?: string; street?: string; postal_code?: string; city?: string; country?: string };
  country_name: string;
  note: string;
  shipping: { name?: string };
  shipping_cents: number;
  gift_cents: number;
  carrier: string;
  tracking_url: string;
  status_url: string;
  meta: { invoice_error?: string; payment_mismatch?: string };
  invoice: { id: string; number: string | null } | null;
  payment: { provider_label: string; received_cents: number; gift_cents: number; refunded_cents: number; provider_ref: string } | null;
  gift_cards: { code: string }[];
}

function OrderPanel({ id, carriers, onClose, onChanged }: { id: string; carriers: [string, string][]; onClose: () => void; onChanged: () => void }) {
  const o = useLoad<OrderFull>(() => api.get(`/api/store/orders/${id}`), [id]);
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const [notify, setNotify] = useState(true);
  const [refund, setRefund] = useState(false);
  useEffect(() => {
    if (o.data) (setCarrier(o.data.carrier || carriers[0]?.[0] || 'other'), setTracking(o.data.tracking_number || ''));
  }, [o.data?.id]);
  const d = o.data;
  const patch = async (body: Record<string, unknown>, ok: string) => {
    if (await act(() => api.patch(`/api/store/orders/${id}`, body), ok)) (o.reload(), onChanged());
  };
  const cancel = async () => {
    if (confirmAsk('Hủy đơn chưa thanh toán này?')) await patch({ fulfilment: 'cancelled' }, 'Đã hủy đơn');
  };
  if (!d)
    return (
      <SidePanel label="Đơn hàng" onClose={onClose} head={<div className="c2-who" />}>
        <div aria-busy="true" />
      </SidePanel>
    );
  const paid = d.status === 'paid';
  const name = who(d);
  return (
    <SidePanel
      label={`Đơn ${d.number}`}
      onClose={onClose}
      head={
        <>
          <span className="c2-av" aria-hidden="true">
            {initial(name)}
          </span>
          <div className="c2-who">
            <h2 className="num">{d.number}</h2>
            <small>
              {d.contact_id ? <A to={`contacts/${d.contact_id}`}>{name}</A> : name} · {new Date(d.created_at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
            </small>
          </div>
        </>
      }
      foot={
        <a className="btn small ghost" href={d.status_url} target="_blank" rel="noopener noreferrer">
          Trang đơn của người mua
        </a>
      }
    >
      <section className="sp-sum">
        <div className="sp-big num">{money(d.total_cents, d.currency)}</div>
        <div className="sp-facts">
          <Pill s={PAY_LABEL[d.status] ?? [d.status, '']} />
          {paid && <Pill s={SHIP_LABEL[d.fulfilment] ?? [d.fulfilment, '']} />}
          {(d.refunded_cents ?? 0) > 0 && <span>đã hoàn {money(d.refunded_cents ?? 0, d.currency)}</span>}
        </div>
        <div className="sp-acts">
          {paid && d.fulfilment !== 'delivered' && (
            <button className="btn small" onClick={() => void patch({ fulfilment: 'delivered' }, 'Đã đánh dấu đã giao')}>
              Đánh dấu đã giao
            </button>
          )}
          {paid && d.payment && (
            <button className="btn small secondary" onClick={() => setRefund(true)}>
              Hoàn tiền
            </button>
          )}
          {paid && (
            <a className="btn small secondary" href={slipUrl(d.id)} target="_blank" rel="noopener noreferrer">
              In
            </a>
          )}
          {d.status === 'pending' && (
            <button className="btn small secondary" onClick={() => void cancel()}>
              Hủy đơn
            </button>
          )}
        </div>
      </section>

      <section className="sp-block">
        <h3>Hàng</h3>
        <ul className="sp-lines">
          {d.items.map((l, i) => (
            <li key={i}>
              <span>
                <span>
                  <span className="num sp-qty">{l.qty} ×</span> {l.name}
                </span>
                {(l.variant || l.sku) && <small>{[l.variant, l.sku].filter(Boolean).join(' · ')}</small>}
              </span>
              <span className="num">{money(l.total_cents ?? 0, d.currency)}</span>
            </li>
          ))}
          {d.shipping?.name && (
            <li className="sp-soft">
              <span>Giao hàng: {d.shipping.name}</span>
              <span className="num">{money(d.shipping_cents, d.currency)}</span>
            </li>
          )}
          <li className="sp-total">
            <span>Tổng</span>
            <span className="num">{money(d.total_cents, d.currency)}</span>
          </li>
          {d.gift_cents > 0 && (
            <li className="sp-soft">
              <span>trong đó trả bằng thẻ quà tặng</span>
              <span className="num">{money(d.gift_cents, d.currency)}</span>
            </li>
          )}
        </ul>
      </section>

      <section className="sp-block">
        <h3>Thanh toán</h3>
        {d.payment ? (
          <p>
            {d.payment.provider_label || 'Online'} · <span className="num">{money(d.payment.received_cents + d.payment.gift_cents, d.currency)}</span>
            {d.payment.provider_ref && <small className="sp-pt num"> · {d.payment.provider_ref}</small>}
          </p>
        ) : (
          <p className="c2-muted">{d.status === 'pending' ? 'Khách chưa trả tiền.' : 'Không có thanh toán online.'}</p>
        )}
        <div className="sp-row">
          {d.invoice && <A to={`invoices/${d.invoice.id}`}>Hóa đơn {d.invoice.number || 'nháp'}</A>}
          {paid && d.invoice && (
            <button className="sp-link" onClick={() => void act(() => api.post(`/api/store/orders/${id}/resend`, {}), 'Đã gửi lại xác nhận')}>
              Gửi lại xác nhận cho khách
            </button>
          )}
        </div>
        {d.meta?.invoice_error && <p className="sp-note t2-bad">Hóa đơn chưa chốt: {d.meta.invoice_error}</p>}
        {d.meta?.payment_mismatch && <p className="sp-note t2-bad">Số tiền không khớp: {d.meta.payment_mismatch}</p>}
        {d.gift_cards?.length > 0 && <p className="sp-note">Mã quà tặng đã bán: {d.gift_cards.map((c) => c.code).join(', ')}</p>}
      </section>

      {paid && (
        <details className="sp-more" open={d.fulfilment !== 'delivered' || undefined}>
          <summary>Giao hàng</summary>
          <div className="sp-more-in">
            <div className="sp-fields">
              <label>
                <span>Đơn vị vận chuyển</span>
                <select value={carrier} onChange={(e) => setCarrier(e.target.value)}>
                  {carriers.map(([k, l]) => (
                    <option key={k} value={k}>
                      {k === 'other' ? 'Khác' : l}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Mã vận đơn</span>
                <input value={tracking} onChange={(e) => setTracking(e.target.value)} spellCheck={false} />
              </label>
            </div>
            {d.tracking_url && (
              <a className="sp-link" href={d.tracking_url} target="_blank" rel="noopener noreferrer">
                Theo dõi kiện hàng
              </a>
            )}
            <Check checked={notify} onChange={setNotify} label="Email báo khách khi gửi hàng" />
            <div className="sp-row">
              <button className="btn small" disabled={d.fulfilment === 'shipped' || d.fulfilment === 'delivered'} onClick={() => void patch({ fulfilment: 'shipped', carrier, tracking_number: tracking, notify }, 'Đã đánh dấu đã gửi')}>
                Đã gửi hàng
              </button>
              <button className="btn small secondary" disabled={d.fulfilment !== 'unfulfilled'} onClick={() => void patch({ fulfilment: 'processing' }, 'Đã lưu')}>
                Đang đóng gói
              </button>
              <button className="btn small ghost" onClick={() => void patch({ carrier, tracking_number: tracking }, 'Đã lưu mã vận đơn')}>
                Lưu mã vận đơn
              </button>
            </div>
          </div>
        </details>
      )}

      <section className="sp-block">
        <h3>Người mua</h3>
        <p>
          {name}
          <br />
          <span className="c2-muted">
            {[d.email, d.phone].filter(Boolean).join(' · ')}
            {d.address?.street && (
              <>
                <br />
                {[d.address.company, d.address.street, [d.address.postal_code, d.address.city].filter(Boolean).join(' '), d.country_name].filter(Boolean).join(', ')}
              </>
            )}
          </span>
        </p>
        {d.note && <p className="sp-quote">“{d.note}”</p>}
      </section>
      {refund && <RefundModal order={d} onClose={() => setRefund(false)} onDone={() => (setRefund(false), o.reload(), onChanged())} />}
    </SidePanel>
  );
}

/** Full refund (money back through the provider, a gift-card part back onto the card) or part of it. */
function RefundModal({ order, onClose, onDone }: { order: OrderFull; onClose: () => void; onDone: () => void }) {
  const [part, setPart] = useState(false);
  const [amount, setAmount] = useState('');
  const cents = parsePrice(amount, order.currency);
  const left = order.total_cents - (order.refunded_cents ?? 0);
  const ok = !part || (cents !== null && cents > 0 && cents <= left);
  const run = async () => {
    if (!ok) return;
    if (await act(() => api.post(`/api/store/orders/${order.id}/refund`, part ? { amount_cents: cents } : {}), 'Đã hoàn tiền')) onDone();
  };
  return (
    <Modal
      title={`Hoàn tiền đơn ${order.number}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Hủy
          </button>
          <button className="btn danger" disabled={!ok} onClick={() => void run()}>
            {part && cents ? `Hoàn ${money(cents, order.currency)}` : `Hoàn ${money(left, order.currency)}`}
          </button>
        </>
      }
    >
      <div className="sp-radio" role="radiogroup" aria-label="Hoàn bao nhiêu">
        <label className="check">
          <input type="radio" name="refund" checked={!part} onChange={() => setPart(false)} /> Toàn bộ đơn ({money(left, order.currency)})
        </label>
        <label className="check">
          <input type="radio" name="refund" checked={part} onChange={() => setPart(true)} /> Một phần
        </label>
      </div>
      {part && (
        <Field label={`Số tiền (${order.currency === 'VND' ? '₫' : order.currency})`}>
          <Input value={amount} onChange={setAmount} inputMode="decimal" autoFocus placeholder={order.currency === 'VND' ? '100.000' : '10,00'} />
        </Field>
      )}
      <p className="sp-note">Tiền trả lại qua cổng thanh toán; phần trả bằng thẻ quà tặng quay về thẻ. Hóa đơn giữ nguyên – cần điều chỉnh thuế thì lập phiếu điều chỉnh.</p>
    </Modal>
  );
}
