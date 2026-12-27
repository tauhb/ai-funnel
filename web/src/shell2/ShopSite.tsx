import { useRef, useState } from 'react';
import { api } from '../api';
import { act, Check, confirmAsk, Input, Textarea, useLoad } from '../ui';
import { Thumb } from '../pages/site/Templates';
import { Fold } from './Fold';
import { A } from './parts';
import { Pill } from './shop-parts';

/**
 * Cửa hàng v2 → Website: which website shows the shop (or a new one from a template), what is still open before it may sell, the
 * seller's data, the policy pages and the confirmation badge. Data: /api/store/policies, /api/store/settings, /api/site-templates.
 */

interface PolicyView {
  company: Record<string, string>;
  policy: { reg_date: string; return_days: number; return_payer: 'buyer' | 'shop'; inspect: boolean; answer_days: number; handling: string; carriers: string; retention_years: number; limits: string; reviewed_at: string };
  missing: { key: string; label: string }[];
  pages: { slug: string; name: string; exists: boolean; edited: boolean; url: string }[];
  checks: { key: string; ok: boolean; label: string; to: string }[];
  badge_image: string;
  badge_url: string;
}
interface Template {
  id: string;
  name: string;
  description: string;
  shop: boolean;
}

/** Uploads one picture into the media library and hands back its address. */
export function UploadButton({ onUrl, label = 'Tải ảnh lên' }: { onUrl: (url: string) => void; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    const data = await new Promise<string>((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.onerror = () => no(r.error);
      r.readAsDataURL(f);
    });
    const res = await act(() => api.post<{ url: string }>('/api/uploads', { name: f.name, data }));
    setBusy(false);
    if (res) onUrl(new URL(res.url, location.href).pathname);
  };
  return (
    <>
      <button type="button" className="btn small secondary" disabled={busy} onClick={() => ref.current?.click()}>
        {busy ? 'Đang tải' : label}
      </button>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => (void pick(e.target.files?.[0]), (e.target.value = ''))} />
    </>
  );
}

export function ShopSite({ siteId, siteUrl, name, onSaved }: { siteId: string; siteUrl: string; name: string; onSaved: () => void }) {
  const view = useLoad<PolicyView>(() => api.get('/api/store/policies'), [siteId]);
  const sites = useLoad<{ id: string; name: string; kind: string }[]>(() => api.get('/api/funnels'), []);
  const v = view.data;
  const reload = () => (view.reload(), onSaved());
  if (!v || !sites.data) return <div aria-busy="true" />;
  const open = v.checks.filter((c) => !c.ok);
  return (
    <div className="ss-settings">
      <section className="ss-card">
        <h2>Website của cửa hàng</h2>
        <div className="sp-fields">
          <label className="sp-wide">
            <span>Trang sản phẩm, danh mục và giỏ hàng hiện trên website này</span>
            <select value={siteId} onChange={async (e) => (await act(() => api.put('/api/store/settings', { site_id: e.target.value }), 'Đã đổi website')) && reload()}>
              <option value="">Chưa chọn</option>
              {sites.data.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {siteId && (
          <div className="sp-chips">
            <a className="btn secondary" href={siteUrl} target="_blank" rel="noopener noreferrer">
              Xem website
            </a>
            <A to={`funnels/${siteId}`} className="btn ghost">
              Sửa trang, gắn tên miền
            </A>
          </div>
        )}
        <Templates hasSite={!!siteId} name={name} onDone={() => (sites.reload(), reload())} />
      </section>

      <section className="ss-card">
        <h2>{open.length ? `Còn ${open.length} việc trước khi mở bán` : 'Đủ điều kiện mở bán'}</h2>
        <ul className="ss-checks">
          {v.checks.map((c) => (
            <li key={c.key}>
              <Pill s={c.ok ? ['Xong', 'ok'] : ['Chưa', 'wait']} />
              <span>{c.label}</span>
              {c.key === 'samples' ? (
                <button className="btn small secondary" onClick={async () => confirmAsk('Gỡ mọi sản phẩm mẫu khỏi cửa hàng? Chúng chuyển sang ngừng bán, không bị xóa.') && (await act(() => api.post('/api/store/samples/remove', {}), 'Đã gỡ hàng mẫu')) && reload()}>
                  Gỡ hàng mẫu
                </button>
              ) : !c.ok && c.to === 'products' ? (
                <A to="shop/products" className="btn small ghost">
                  Mở
                </A>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <Policies key={JSON.stringify([v.company, v.policy])} v={v} hasSite={!!siteId} reload={reload} />
      <Badge v={v} reload={reload} />
    </div>
  );
}

function Templates({ hasSite, name, onDone }: { hasSite: boolean; name: string; onDone: () => void }) {
  const list = useLoad<{ templates: Template[] }>(() => api.get('/api/site-templates?kind=website'), []);
  const [busy, setBusy] = useState('');
  const shops = (list.data?.templates ?? []).filter((t) => t.shop);
  const make = async (t: Template) => {
    if (!(await confirmAsk(hasSite ? `Tạo website mới từ mẫu “${t.name}” và chuyển cửa hàng sang đó? Website cũ vẫn còn.` : `Tạo website từ mẫu “${t.name}” và mở cửa hàng trên đó?`))) return;
    setBusy(t.id);
    const r = await act(() => api.post<{ notes: string[] }>(`/api/site-templates/${t.id}/apply`, { name: name || undefined, use_shop: true }), 'Đã tạo website');
    setBusy('');
    if (r) onDone();
  };
  const rows = (
    <div className="ss-tpls">
      {shops.map((t) => (
        <div key={t.id} className="ss-tpl">
          <div className="ss-tplv">
            <Thumb id={t.id} />
          </div>
          <b>{t.name.replace('Cửa hàng ', '').replace(/^./, (c) => c.toUpperCase())}</b>
          <small>{t.description}</small>
          <button className="btn secondary" disabled={!!busy} onClick={() => void make(t)}>
            {busy === t.id ? 'Đang tạo' : 'Dùng mẫu này'}
          </button>
        </div>
      ))}
    </div>
  );
  return hasSite ? (
    <Fold id="shop-templates" label="Tạo website mới từ mẫu" values={[]}>
      {rows}
    </Fold>
  ) : (
    rows
  );
}

const COMPANY: [string, string, boolean?][] = [
  ['company', 'Tên doanh nghiệp hoặc hộ kinh doanh', true],
  ['owner', 'Người đại diện'],
  ['vat_id', 'Mã số thuế'],
  ['street', 'Địa chỉ', true],
  ['city', 'Tỉnh/thành phố'],
  ['phone', 'Số điện thoại'],
  ['email', 'Email'],
  ['register_no', 'Số đăng ký kinh doanh'],
  ['register_court', 'Nơi cấp'],
];

function Policies({ v, hasSite, reload }: { v: PolicyView; hasSite: boolean; reload: () => void }) {
  const [c, setC] = useState(v.company);
  const [p, setP] = useState(v.policy);
  const written = v.pages.some((x) => x.exists);
  const edited = v.pages.filter((x) => x.exists && x.edited);
  const set = <K extends keyof PolicyView['policy']>(k: K) => (x: PolicyView['policy'][K]) => setP({ ...p, [k]: x });
  const save = async (apply: boolean) => {
    const { reviewed_at: _r, ...policy } = p;
    if (!(await act(() => api.put('/api/store/policies', { company: c, policy }), apply ? undefined : 'Đã lưu'))) return;
    if (apply) {
      const overwrite = edited.length && (await confirmAsk(`Có trang đã sửa tay: ${edited.map((x) => x.name).join(', ')}. Viết lại cả các trang này? Chọn Hủy để giữ bản đã sửa.`)) ? edited.map((x) => x.slug) : [];
      await act(() => api.post('/api/store/policies/apply', { overwrite }), 'Đã viết trang chính sách');
    }
    reload();
  };
  return (
    <section className="ss-card">
      <h2>Người bán và chính sách</h2>
      <p className="sp-note">Bản nháp soạn theo Nghị định 248/2026/NĐ-CP và Luật Bảo vệ quyền lợi người tiêu dùng. Nên có luật sư đọc trước khi mở bán.</p>
      <div className="sp-fields">
        {COMPANY.map(([k, l, wide]) => (
          <label key={k} className={wide ? 'sp-wide' : undefined}>
            <span>{l}</span>
            <Input value={c[k] ?? ''} onChange={(x) => setC({ ...c, [k]: x })} />
          </label>
        ))}
        <label>
          <span>Ngày cấp đăng ký</span>
          <Input value={p.reg_date} onChange={set('reg_date')} placeholder="02/01/2026" />
        </label>
        <label>
          <span>Chuẩn bị hàng trong</span>
          <Input value={p.handling} onChange={set('handling')} placeholder="Ví dụ: 1 ngày làm việc" />
        </label>
        <label>
          <span>Đơn vị giao hàng</span>
          <Input value={p.carriers} onChange={set('carriers')} placeholder="Ví dụ: GHN, GHTK" />
        </label>
        <label>
          <span>Đổi ý được trả trong (ngày, 0 = không nhận)</span>
          <Input type="number" min={0} value={p.return_days} onChange={(x) => set('return_days')(Number(x))} />
        </label>
        <label>
          <span>Phí gửi lại khi khách đổi ý</span>
          <select value={p.return_payer} onChange={(e) => set('return_payer')(e.target.value as 'buyer' | 'shop')}>
            <option value="buyer">Khách trả</option>
            <option value="shop">Shop trả</option>
          </select>
        </label>
        <label>
          <span>Trả lời khiếu nại trong (ngày làm việc)</span>
          <Input type="number" min={1} value={p.answer_days} onChange={(x) => set('answer_days')(Number(x))} />
        </label>
        <label>
          <span>Lưu thông tin đơn hàng (năm)</span>
          <Input type="number" min={1} value={p.retention_years} onChange={(x) => set('retention_years')(Number(x))} />
        </label>
        <label className="sp-wide">
          <span>Giới hạn bán hàng, nếu có (tuổi, khu vực, số lượng)</span>
          <Textarea value={p.limits} onChange={set('limits')} rows={2} />
        </label>
      </div>
      <Check checked={p.inspect} onChange={set('inspect')} label="Cho khách mở gói kiểm hàng trước khi trả tiền" />
      {written && (
        <ul className="ss-checks">
          {v.pages.map((x) => (
            <li key={x.slug}>
              <Pill s={!x.exists ? ['Chưa có', 'wait'] : x.edited ? ['Đã sửa tay', ''] : ['Theo mẫu', 'ok']} />
              {x.url ? (
                <a href={x.url} target="_blank" rel="noopener noreferrer">
                  {x.name}
                </a>
              ) : (
                <span>{x.name}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {written && <Check checked={!!v.policy.reviewed_at} onChange={async (on) => (await act(() => api.put('/api/store/policies', { policy: { reviewed_at: on ? new Date().toISOString().slice(0, 10) : '' } }))) && reload()} label="Tôi đã đọc lại các trang chính sách" />}
      <div className="sp-chips">
        <button className="btn" disabled={!hasSite} onClick={() => void save(true)}>
          {written ? 'Lưu và viết lại trang' : 'Lưu và tạo trang'}
        </button>
        <button className="btn ghost" onClick={() => void save(false)}>
          Chỉ lưu
        </button>
      </div>
    </section>
  );
}

function Badge({ v, reload }: { v: PolicyView; reload: () => void }) {
  const [image, setImage] = useState(v.badge_image);
  const [url, setUrl] = useState(v.badge_url);
  return (
    <section className="ss-card">
      <h2>Thông báo website với cơ quan nhà nước</h2>
      <p className="sp-note">Website có đặt hàng phải gửi thông báo tới UBND cấp tỉnh và được xác nhận trước khi hoạt động (Nghị định 248/2026/NĐ-CP, Điều 23). Sau khi được xác nhận, gắn biểu tượng được cấp vào chân trang tại đây.</p>
      <div className="sp-fields">
        <label className="sp-wide">
          <span>Ảnh biểu tượng</span>
          <Input value={image} onChange={setImage} placeholder="https:// hoặc /uploads/" spellCheck={false} />
        </label>
        <label className="sp-wide">
          <span>Link xác nhận</span>
          <Input value={url} onChange={setUrl} placeholder="https://" spellCheck={false} />
        </label>
      </div>
      <div className="sp-chips">
        <UploadButton onUrl={setImage} />
        <button className="btn" onClick={async () => (await act(() => api.put('/api/store/settings', { badge_image: image, badge_url: url }), 'Đã lưu biểu tượng')) && reload()}>
          Lưu
        </button>
      </div>
    </section>
  );
}
