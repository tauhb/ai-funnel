import { useState } from 'react';
import { api } from '../api';
import { localYmd } from '../format';
import { act, Check, confirmAsk, Input, pressable, useLoad } from '../ui';
import { dayMonth } from './parts';
import { amountIn, amountOut, couponState, couponText, type Coupon } from './shop-model';
import { money, num, Pill, SidePanel } from './shop-parts';

/** Mã giảm giá – the discount codes buyers type at the store's checkout (/api/store/coupons). */
interface Draft {
  id?: string;
  code: string;
  kind: 'percent' | 'amount';
  value: string;
  min_order: string;
  max_uses: string;
  expires: string;
  active: boolean;
  uses: number;
}
const NEW: Draft = { code: '', kind: 'percent', value: '', min_order: '', max_uses: '', expires: '', active: true, uses: 0 };

export function ShopCoupons({ currency }: { currency: string }) {
  const list = useLoad<Coupon[]>(() => api.get('/api/store/coupons'), []);
  const [d, setD] = useState<Draft | null>(null);
  const done = () => (setD(null), list.reload());
  const edit = (c: Coupon) =>
    setD({ id: c.id, code: c.code, kind: c.kind, value: c.kind === 'percent' ? String(c.value) : amountIn(c.value, currency), min_order: c.min_order_cents ? amountIn(c.min_order_cents, currency) : '', max_uses: c.max_uses ? String(c.max_uses) : '', expires: c.expires_at ? localYmd(new Date(c.expires_at)) : '', active: c.active, uses: c.uses });
  const save = async () => {
    if (!d) return;
    const body = {
      code: d.code,
      kind: d.kind,
      value: d.kind === 'percent' ? Number(d.value) : (amountOut(d.value) ?? 0),
      min_order_cents: amountOut(d.min_order) ?? 0,
      max_uses: d.max_uses ? Number(d.max_uses) : null,
      // valid through the whole of the last day, in the shop's time
      expires_at: d.expires ? new Date(`${d.expires}T23:59:59`).toISOString() : null,
      active: d.active,
    };
    if (await act(() => (d.id ? api.patch(`/api/store/coupons/${d.id}`, body) : api.post('/api/store/coupons', body)), d.id ? 'Đã lưu mã' : 'Đã tạo mã')) done();
  };
  if (!list.data) return <div aria-busy="true" />;
  return (
    <>
      <div className="sp-tools">
        <button className="btn" onClick={() => setD(NEW)}>
          + Tạo mã
        </button>
      </div>
      {!list.data.length ? (
        <p className="t2-empty">Chưa có mã nào. Tạo mã để khách nhập ở trang thanh toán.</p>
      ) : (
        <table className="t2-table sp-table">
          <thead>
            <tr>
              <th>Mã</th>
              <th>Giảm</th>
              <th className="r sp-hm">Đã dùng</th>
              <th className="r sp-hm">Hết hạn</th>
              <th className="sp-sth">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((c) => (
              <tr key={c.id} {...pressable(() => edit(c))} aria-label={`Sửa mã ${c.code}`}>
                <td>
                  <b>{c.code}</b>
                </td>
                <td>{couponText(c, (v) => money(v, currency))}</td>
                <td className="r num sp-hm">
                  {num(c.uses)}
                  {c.max_uses ? `/${num(c.max_uses)}` : ''}
                </td>
                <td className="r num sp-hm">{c.expires_at ? dayMonth(c.expires_at) : 'Không'}</td>
                <td className="sp-stc">
                  <Pill s={couponState(c)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {d && (
        <SidePanel
          label={d.id ? `Mã ${d.code}` : 'Mã giảm giá mới'}
          onClose={() => setD(null)}
          head={
            <div>
              <h2>{d.id ? d.code : 'Mã giảm giá mới'}</h2>
            </div>
          }
          foot={
            <>
              {d.id && (
                <button className="btn ghost danger" onClick={async () => confirmAsk(`Xoá mã “${d.code}”? Đơn đã dùng mã vẫn giữ nguyên.`) && (await act(() => api.del(`/api/store/coupons/${d.id}`), 'Đã xoá')) && done()}>
                  Xoá
                </button>
              )}
              <span className="sp-grow" />
              <button className="btn" disabled={!d.code.trim() || !d.value.trim()} onClick={() => void save()}>
                Lưu
              </button>
            </>
          }
        >
          <div className="sp-fields">
            <label className="sp-wide">
              <span>Mã (chữ không dấu, số)</span>
              <Input value={d.code} onChange={(code) => setD({ ...d, code: code.toUpperCase() })} spellCheck={false} autoFocus placeholder="CHAOBAN10" />
            </label>
            <label>
              <span>Cách giảm</span>
              <select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as Draft['kind'], value: '' })}>
                <option value="percent">Theo phần trăm</option>
                <option value="amount">Số tiền cố định</option>
              </select>
            </label>
            <label>
              <span>{d.kind === 'percent' ? 'Giảm (%)' : `Giảm (${currency === 'VND' ? '₫' : currency})`}</span>
              <Input value={d.value} onChange={(value) => setD({ ...d, value })} inputMode="decimal" />
            </label>
            <label>
              <span>Đơn từ (để trống: mọi đơn)</span>
              <Input value={d.min_order} onChange={(min_order) => setD({ ...d, min_order })} inputMode="decimal" />
            </label>
            <label>
              <span>Số lượt (để trống: tùy ý)</span>
              <Input type="number" min={1} value={d.max_uses} onChange={(max_uses) => setD({ ...d, max_uses })} />
            </label>
            <label className="sp-wide">
              <span>Ngày cuối cùng dùng được (để trống: không hết hạn)</span>
              <Input type="date" value={d.expires} onChange={(expires) => setD({ ...d, expires })} />
            </label>
          </div>
          <Check checked={d.active} onChange={(active) => setD({ ...d, active })} label="Đang dùng được" />
          <p className="sp-note">Mã giảm trên tiền hàng, không giảm phí giao và thẻ quà tặng. Đơn hủy trả lại lượt dùng.</p>
        </SidePanel>
      )}
    </>
  );
}
