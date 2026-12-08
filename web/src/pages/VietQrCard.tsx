import { useState } from 'react';
import { api } from '../api';
import { Badge, Copy, Field, Input, Select, act, confirmAsk, useLoad } from '../ui';

/**
 * AI Funnel (V5): VietQR settings (server/modules/vn-vietqr.ts) – the bank account the QR pays into and, optionally, the SePay key
 * that confirms incoming transfers automatically. A Vietnamese feature, so its texts are Vietnamese.
 */
const KEEP = '••••••';

/** `plain`: the Nhận tiền page of shell v2 – its heading says what it is; SePay stays folded until it is used. */
export function VietQrCard({ plain }: { plain?: boolean }) {
  const s = useLoad(() => api.get<any>('/api/pay/vietqr'), []);
  if (!s.data) return null;
  return <VietQrForm key={`${s.data.ready}-${s.data.sepay_set}`} v={s.data} onSaved={s.reload} plain={plain} />;
}

function VietQrForm({ v, onSaved, plain }: { v: any; onSaved: () => void; plain?: boolean }) {
  const [f, setF] = useState({ bin: v.bin || '970436', account: v.account, holder: v.holder, sepay_key: v.sepay_set ? KEEP : '' });
  const set = (k: keyof typeof f) => (x: string) => setF({ ...f, [k]: x });
  const save = async () => (await act(() => api.put('/api/pay/vietqr', f), 'Đã lưu VietQR')) && onSaved();
  const sepay = (
    <>
      <Field label="Khóa API SePay (tùy chọn – tự xác nhận khi tiền về)" hint="Trên my.sepay.vn → Tích hợp Webhooks: tạo webhook với địa chỉ bên dưới, kiểu chứng thực “API Key”, dán khóa đó vào đây. Không có SePay thì bạn xác nhận thủ công khi thấy tiền về.">
        <Input value={f.sepay_key} onChange={set('sepay_key')} type="password" autoComplete="new-password" />
      </Field>
      <Field label="Địa chỉ webhook cho SePay">
        <Copy text={v.webhook_url} />
      </Field>
    </>
  );
  return (
    <section className="card pay-card" data-tour="pay-vietqr">
      <h3>
        Chuyển khoản VietQR {v.ready ? <Badge tone="green">đã thiết lập</Badge> : <Badge>chưa thiết lập</Badge>}
      </h3>
      {!plain && (
      <p className="muted small">
        Khách quét mã QR bằng ứng dụng ngân hàng bất kỳ – số tiền và nội dung chuyển khoản được điền sẵn. Áp dụng cho hóa đơn, liên kết mua, đặt lịch và cửa hàng
        (chỉ VND). Tiền vào thẳng tài khoản của bạn, không qua trung gian.
      </p>
      )}
      <div className="grid2">
        <Field label="Ngân hàng">
          <Select value={f.bin} onChange={set('bin')} options={v.banks.map((b: any) => [b.bin, b.name])} />
        </Field>
        <Field label="Số tài khoản">
          <Input value={f.account} onChange={set('account')} spellCheck={false} autoComplete="off" />
        </Field>
      </div>
      <Field label="Chủ tài khoản (hiện cho khách để đối chiếu)">
        <Input value={f.holder} onChange={set('holder')} placeholder="CONG TY TNHH ABC" />
      </Field>
      {plain ? (
        <details className="st2-more" open={v.sepay_set}>
          <summary>Tự xác nhận khi tiền về (SePay)</summary>
          {sepay}
        </details>
      ) : (
        sepay
      )}
      <div className="row shop-actions">
        <button className="btn" onClick={save} disabled={!f.account}>
          Lưu
        </button>
        {v.ready && (
          <button className="btn ghost" onClick={async () => confirmAsk('Tắt VietQR? Thông tin tài khoản và khóa SePay sẽ bị xóa.') && (await act(() => api.del('/api/pay/vietqr'), 'Đã tắt VietQR')) && onSaved()}>
            Tắt
          </button>
        )}
      </div>
    </section>
  );
}
