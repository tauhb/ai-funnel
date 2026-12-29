import { useEffect, useState, type CSSProperties } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { ownWords, singleBusiness } from '../single-business';
import { PageSuspense, lazyPages } from '../lazy';
import { useSession, type Branding } from '../session';
import { Slot } from '../slots';
import { act, confirmAsk, CodeBox, Field, Input, pressable, Select, Textarea, useLoad } from '../ui';
import { PRODUCT_ICON } from '../theme/brand-icon';
import { RouteTabs, SidePanel, when } from './agency-parts';
import { Head } from './parts';
import './brand.css';

/**
 * Thương hiệu riêng of shell v2 (wave 10): Logo & màu with a live preview, Tên miền as a list with its DNS state and a guided
 * "Thêm tên miền" panel, Trang đăng nhập (greeting with a preview, then the sign-in methods). Three routes, one screen:
 * agency/branding, agency/domains, agency/login. The classic tabs: ?view=full. Nothing here touches DNS: the panel only says
 * which records to set at the registrar; the server's domain agent sets up nginx/HTTPS once they point here.
 */

const { BrandingLook } = lazyPages(() => import('../theme/BrandingLook'), 'BrandingLook');
const { LoginSettings } = lazyPages(() => import('../pages/LoginSettings'), 'LoginSettings');

type Tab = 'branding' | 'domains' | 'login';
const TABS = [
  ['agency/branding', 'Logo & màu'],
  ['agency/domains', 'Tên miền'],
  ['agency/login', 'Trang đăng nhập'],
] as const;

type Brand = Branding & { app_domain?: string; app_domain_status?: DomainState };
interface DomainState {
  status: string;
  message?: string;
  checked_at?: string;
}
interface Domain extends DomainState {
  domain: string;
  kind: 'app' | 'funnel';
  alias?: string;
  location_id?: string;
  location?: string;
  name?: string;
}
interface Domains {
  server_ip: string;
  agent: boolean;
  domains: Domain[];
}

export function BrandHome({ tab }: { tab: Tab }) {
  return (
    <div className="s2-today ag3 br3">
      <Head title="Thương hiệu riêng">Khách đăng nhập thấy tên, logo và màu của bạn.</Head>
      <RouteTabs label="Thương hiệu riêng" tabs={TABS} value={`agency/${tab}`} />
      {tab === 'branding' && <Look />}
      {tab === 'domains' && <DomainList />}
      {tab === 'login' && <Login />}
    </div>
  );
}

/** The agency's branding, loaded once, with a draft and a save that reloads the session (the frame shows it at once). */
function useBrand() {
  const session = useSession();
  const b = useLoad<Brand>(() => api.get('/api/agency/branding'), []);
  const [draft, setDraft] = useState<Brand | null>(null);
  useEffect(() => {
    if (b.data) setDraft(b.data);
  }, [b.data]);
  const dirty = !!draft && !!b.data && JSON.stringify(draft) !== JSON.stringify(b.data);
  const save = async () => {
    if (!draft) return;
    const { app_domain_status: _s, ...body } = draft;
    const r = await act(() => api.patch<Brand>('/api/agency/branding', body), 'Đã lưu thương hiệu');
    if (r) {
      b.setData(r);
      void session.reload();
    }
  };
  const set = (p: Partial<Brand>) => setDraft((d) => (d ? { ...d, ...p } : d));
  return { draft, set, dirty, save, reset: () => setDraft(b.data ?? null) };
}

function SaveBar({ dirty, onSave, onReset }: { dirty: boolean; onSave: () => void; onReset: () => void }) {
  return (
    <div className="br3-save">
      <button className="btn" disabled={!dirty} onClick={onSave}>
        Lưu
      </button>
      {dirty && (
        <button className="btn ghost" onClick={onReset}>
          Bỏ thay đổi
        </button>
      )}
    </div>
  );
}

/* ====================================================================================================================== */
/* Logo & màu                                                                                                             */
/* ====================================================================================================================== */

type LogoKey = 'logo_url' | 'logo_dark_url' | 'mark_url' | 'mark_dark_url' | 'favicon_url';
const SLOTS: { key: LogoKey; title: string; hint: string; dark?: boolean; accept: string }[] = [
  { key: 'logo_url', title: 'Logo', hint: 'Logo ngang cho thanh bên (PNG, SVG, WebP).', accept: 'image/png,image/svg+xml,image/webp,image/jpeg' },
  { key: 'logo_dark_url', title: 'Logo nền tối', hint: 'Bản màu trắng cho thanh bên tối. Không có thì dùng logo trên.', dark: true, accept: 'image/png,image/svg+xml,image/webp,image/jpeg' },
  { key: 'mark_url', title: 'Biểu tượng vuông', hint: 'Cho thanh bên thu gọn – tốt nhất 128 × 128.', accept: 'image/png,image/svg+xml,image/webp,image/jpeg' },
  { key: 'mark_dark_url', title: 'Biểu tượng nền tối', hint: 'Không có thì dùng biểu tượng trên.', dark: true, accept: 'image/png,image/svg+xml,image/webp,image/jpeg' },
  { key: 'favicon_url', title: 'Favicon', hint: 'Biểu tượng trên tab trình duyệt. Không có thì dùng biểu tượng vuông.', accept: 'image/png,image/svg+xml,image/webp' },
];

/** The theme's accent as #rrggbb (a colour input needs one when no brand colour is set yet). */
function themeHex(): string {
  const el = document.createElement('i');
  el.style.color = 'var(--brand)';
  document.body.append(el);
  const n = (getComputedStyle(el).color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
  el.remove();
  return n.length === 3 ? `#${n.map((x) => x.toString(16).padStart(2, '0')).join('')}` : `#${'0'.repeat(6)}`;
}

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });

function Look() {
  const { draft, set, dirty, save, reset } = useBrand();
  const [look, setLook] = useState(false);
  if (!draft) return <div className="ag3-wait" aria-busy="true" />;
  const upload = async (file: File, key: LogoKey) => {
    const data = await readAsDataUrl(file);
    const res = await act(() => api.post<{ url: string }>('/api/agency/branding/logo', { name: file.name, data }));
    if (res) set({ [key]: res.url });
  };
  return (
    <>
      <div className="br3-grid">
        <section className="br3-form">
          <h2 className="br3-h">Tên và màu</h2>
          <div className="br3-two" data-tour="branding-form">
            <Field label={singleBusiness() ? 'Tên ứng dụng' : 'Tên agency / ứng dụng'}>
              <Input value={draft.name} onChange={(x) => set({ name: x })} />
            </Field>
            <Field label="Màu thương hiệu">
              <span className="br3-color">
                <input type="color" value={/^#[0-9a-f]{6}$/i.test(draft.color ?? '') ? draft.color : themeHex()} onChange={(e) => set({ color: e.target.value })} aria-label="Chọn màu thương hiệu" />
                <Input value={draft.color} onChange={(x) => set({ color: x })} aria-label="Mã màu" />
              </span>
            </Field>
          </div>
          <h2 className="br3-h">Logo</h2>
          <div className="br3-logos" data-tour="branding-logos">
            {SLOTS.map((s) => (
              <div key={s.key} className="br3-slot" title={s.hint}>
                <div className={`br3-stage${s.dark ? ' dark' : ''}`}>{draft[s.key] ? <img src={draft[s.key]} alt="" /> : <span>Chưa có</span>}</div>
                <b>{s.title}</b>
                <span className="br3-slot-acts">
                  <label className="btn secondary small">
                    Tải lên
                    <input type="file" accept={s.accept} className="sr-only" aria-label={`Tải lên ${s.title}`} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0], s.key)} />
                  </label>
                  {draft[s.key] && (
                    <button className="btn ghost small" onClick={() => set({ [s.key]: '' })} aria-label={`Gỡ ${s.title}`}>
                      Gỡ
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
          <details className="br3-fold">
            <summary>Dán địa chỉ ảnh thay vì tải lên</summary>
            <div className="br3-urls">
              {SLOTS.map((s) => (
                <Field key={s.key} label={s.title}>
                  <Input value={draft[s.key]} onChange={(x) => set({ [s.key]: x })} placeholder="https://…" />
                </Field>
              ))}
            </div>
          </details>
          <Field label="Tên cạnh logo">
            <Select
              value={draft.show_name ?? ''}
              onChange={(x) => set({ show_name: x })}
              options={[
                ['', 'Hiện tên'],
                ['no', 'Không hiện (chỉ logo)'],
              ]}
            />
          </Field>
          <SaveBar dirty={dirty} onSave={() => void save()} onReset={reset} />
        </section>
        <aside className="br3-side" aria-label="Xem trước" data-tour="branding-preview">
          <h2 className="br3-h">Xem trước</h2>
          <AppPreview b={draft} />
          <p className="br3-note">Sau khi lưu, “AI Funnel” không còn hiện ở đâu nữa – kể cả với tài khoản của {singleBusiness() ? 'nhân viên' : 'khách'}.</p>
        </aside>
      </div>
      <section className="br3-more">
        <button className="br3-more-h" aria-expanded={look} data-tour-holds={look ? undefined : 'branding-look'} onClick={() => setLook(!look)}>
          <span>
            <b>Giao diện mặc định của {singleBusiness() ? 'nhân viên' : 'khách'}</b>
            <small>Giao diện, màu nhấn, cỡ chữ… mà khách thấy, và có cho khách tự đổi không.</small>
          </span>
          <span aria-hidden="true">{look ? '−' : '+'}</span>
        </button>
        {look && (
          <PageSuspense>
            <div className="br3-look">
              <BrandingLook />
            </div>
          </PageSuspense>
        )}
      </section>
      <Slot name="agency.branding" />
    </>
  );
}

/** The preview colour from the draft (only a valid #rrggbb; else the theme's own). */
const tone = (c?: string): CSSProperties => (/^#[0-9a-f]{6}$/i.test(c ?? '') ? ({ '--pv': c } as CSSProperties) : {});

/** A small app and its narrow sidebar with the draft's logo, name and colour. */
function AppPreview({ b }: { b: Brand }) {
  const wide = b.logo_url;
  const mark = b.mark_url || b.logo_url;
  return (
    <div className="br3-pv" style={tone(b.color)}>
      <div className="br3-app">
        <div className="br3-app-side">
          <span className="br3-app-brand">
            {wide ? <img src={wide} alt="" className="wide" /> : <img src={mark || PRODUCT_ICON} alt="" className="mark" />}
            {b.show_name !== 'no' && <span>{b.name || 'AI Funnel'}</span>}
          </span>
          <i className="on" />
          <i />
          <i />
          <i />
        </div>
        <div className="br3-app-main">
          <b>Tổng quan</b>
          <i />
          <i className="short" />
          <span className="br3-app-btn">Thêm khách</span>
        </div>
      </div>
      <div className="br3-narrow">
        <img src={b.mark_url || PRODUCT_ICON} alt="" />
        <i className="on" />
        <i />
        <i />
      </div>
    </div>
  );
}

/* ====================================================================================================================== */
/* Tên miền                                                                                                               */
/* ====================================================================================================================== */

const STATE: Record<string, [string, string]> = {
  active: ['HTTPS đang chạy', 'ok'],
  pending_dns: ['Chờ DNS', 'wait'],
  pending: ['Đang thiết lập', 'wait'],
  unverified: ['Chưa xác nhận', 'wait'],
  error: ['Lỗi', 'bad'],
};
const stateOf = (s?: DomainState): [string, string] => (s ? STATE[s.status] ?? [s.status, ''] : ['Chưa kiểm tra', '']);
const kindOf = (d: Domain) => (d.kind === 'funnel' ? 'Website / phễu' : d.location_id ? 'Đăng nhập của khách' : ownWords('Ứng dụng agency'));

function DomainList() {
  const session = useSession();
  const data = useLoad<Domains>(() => api.get('/api/agency/domains'), []);
  const [pick, setPick] = useState<Domain | null>(null);
  const [add, setAdd] = useState(false);
  if (!data.data) return <div className="ag3-wait" aria-busy="true" />;
  const { domains, agent, server_ip } = data.data;
  const order = new Map(session.locations.map((l) => [l.id, l.name]));
  const reload = () => void data.reload();
  return (
    <section className="ag3-sec">
      <div className="ag3-bar br3-dbar">
        <span className="ag3-count">{domains.length ? `${domains.length} tên miền, ${domains.filter((d) => d.status === 'active').length} đang chạy HTTPS` : 'Chưa có tên miền riêng'}</span>
        <span className="br3-dacts">
          <button className="btn ghost small" onClick={reload} aria-label="Kiểm tra lại trạng thái">
            <RefreshCw size={14} aria-hidden="true" /> Làm mới
          </button>
          <button className="btn" data-tour="domains-howto" onClick={() => setAdd(true)}>
            Thêm tên miền
          </button>
        </span>
      </div>
      {!agent && <p className="br3-warn">Máy chủ này chưa bật trợ lý tên miền (thiếu PGHL_AGENT_TOKEN) – tên miền phải được thêm tay vào proxy.</p>}
      {domains.length ? (
        <table className="t2-table ag3-table" data-tour="domains-list">
          <thead>
            <tr>
              <th>Tên miền</th>
              <th className="t2-hm">Loại</th>
              <th className="t2-hm">Doanh nghiệp</th>
              <th>Trạng thái</th>
              <th className="t2-hm">Kiểm tra</th>
            </tr>
          </thead>
          <tbody>
            {domains.map((d) => {
              const st = stateOf(d);
              return (
                <tr key={d.domain} className="ag3-row" {...pressable(() => setPick(d))} aria-label={`Chi tiết ${d.domain}`}>
                  <td>
                    <span className="ag3-two">
                      <b className="br3-dom">{d.domain}</b>
                      {d.alias && <small>+ {d.alias}</small>}
                    </span>
                  </td>
                  <td className="t2-hm">{kindOf(d)}</td>
                  <td className="t2-hm">{d.location ?? (d.location_id ? order.get(d.location_id) : null) ?? <span className="c2-muted">{singleBusiness() ? '—' : 'Agency'}</span>}</td>
                  <td>
                    <span className={`t2-st ${st[1]}`}>{st[0]}</span>
                  </td>
                  <td className="t2-hm c2-muted">{when(d.checked_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div className="br3-empty">
          <p>{ownWords('Khách sẽ đăng nhập ở tên miền của bạn, website và phễu chạy trên tên miền của từng doanh nghiệp.')}</p>
          <button className="btn secondary" onClick={() => setAdd(true)}>
            Thêm tên miền đầu tiên
          </button>
        </div>
      )}
      {pick && <DomainPanel d={pick} ip={server_ip} onClose={() => setPick(null)} onChanged={() => (setPick(null), reload())} />}
      {add && <AddDomain ip={server_ip} onClose={() => setAdd(false)} onDone={() => (setAdd(false), reload())} />}
    </section>
  );
}

/** The records to set at the registrar, ready to copy. */
function Records({ domain, ip }: { domain: string; ip: string }) {
  const apex = domain.split('.').length <= 2;
  const host = apex ? '@' : domain.split('.')[0];
  const rows: [string, string, string][] = [['A', host, ip || 'IP máy chủ']];
  if (apex) rows.push(['A', 'www', ip || 'IP máy chủ']);
  return (
    <table className="br3-dns">
      <thead>
        <tr>
          <th>Loại</th>
          <th>Tên</th>
          <th>Trỏ tới</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([t, n, v]) => (
          <tr key={n}>
            <td>{t}</td>
            <td>
              <code>{n}</code>
            </td>
            <td>
              <code>{v}</code>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DomainPanel({ d, ip, onClose, onChanged }: { d: Domain; ip: string; onClose: () => void; onChanged: () => void }) {
  const session = useSession();
  const st = stateOf(d);
  const remove = async () => {
    if (!confirmAsk(`Gỡ tên miền ${d.domain}? Người dùng sẽ không vào được qua địa chỉ này nữa.`)) return;
    const url = d.location_id ? `/api/agency/locations/${d.location_id}/branding` : '/api/agency/branding';
    if (await act(() => api.patch(url, { app_domain: '' }), 'Đã gỡ tên miền')) onChanged();
  };
  return (
    <SidePanel
      label={d.domain}
      onClose={onClose}
      head={
        <>
          <h2>{d.domain}</h2>
          <small>{kindOf(d)}</small>
        </>
      }
    >
      <dl className="ag3-kv">
        <dt>Trạng thái</dt>
        <dd>
          <span className={`t2-st ${st[1]}`}>{st[0]}</span>
          {d.message && <div className="c2-muted br3-msg">{d.message}</div>}
        </dd>
        {d.alias && (
          <>
            <dt>Tên phụ</dt>
            <dd>{d.alias}</dd>
          </>
        )}
        <dt>Doanh nghiệp</dt>
        <dd>{d.location ?? 'Agency'}</dd>
        <dt>Kiểm tra lần cuối</dt>
        <dd>{when(d.checked_at)}</dd>
      </dl>
      <div>
        <h3 className="br3-h3">Bản ghi DNS cần có</h3>
        <Records domain={d.domain} ip={ip} />
      </div>
      <div className="ag3-acts">
        <a className="btn secondary" href={`https://${d.domain}`} target="_blank" rel="noreferrer">
          <ExternalLink size={14} aria-hidden="true" /> Mở
        </a>
        {d.kind === 'funnel' && d.location_id ? (
          <button className="btn secondary" onClick={() => session.switchLocation(d.location_id!, 'funnels')}>
            Đổi trong phễu
          </button>
        ) : (
          <button className="btn ghost" onClick={() => void remove()}>
            Gỡ tên miền
          </button>
        )}
      </div>
    </SidePanel>
  );
}

type Kind = 'app' | 'client' | 'site';
const KINDS: [Kind, string, string][] = [
  ['app', 'Ứng dụng agency', 'Mọi người đăng nhập ở đây, link trong email (đặt lịch, hóa đơn) cũng dùng tên miền này.'],
  ['client', 'Đăng nhập của một doanh nghiệp', 'Trang đăng nhập riêng mang thương hiệu của doanh nghiệp đó.'],
  ['site', 'Website / phễu', 'Gắn trong phần cài đặt phễu của doanh nghiệp.'],
];

function AddDomain({ ip, onClose, onDone }: { ip: string; onClose: () => void; onDone: () => void }) {
  const session = useSession();
  const [kind, setKind] = useState<Kind>('app');
  const [domain, setDomain] = useState('');
  const [loc, setLoc] = useState(session.locations[0]?.id ?? '');
  const clean = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const ok = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(clean);
  const save = async () => {
    const url = kind === 'client' ? `/api/agency/locations/${loc}/branding` : '/api/agency/branding';
    if (await act(() => api.patch(url, { app_domain: clean }), 'Đã thêm tên miền – chờ DNS')) onDone();
  };
  return (
    <SidePanel
      label="Thêm tên miền"
      onClose={onClose}
      head={
        <>
          <h2>Thêm tên miền</h2>
          <small>Ba bước, không cần chạm vào máy chủ.</small>
        </>
      }
    >
      <ol className="br3-steps">
        <li>
          <b>Dùng cho việc gì?</b>
          <div className="br3-kinds" role="radiogroup" aria-label="Loại tên miền">
            {KINDS.map(([k, t, s]) => (
              <button key={k} role="radio" aria-checked={kind === k} className="br3-kind" onClick={() => setKind(k)}>
                <b>{t}</b>
                <small>{s}</small>
              </button>
            ))}
          </div>
        </li>
        {kind === 'site' ? (
          <li>
            <b>Mở phễu của doanh nghiệp</b>
            <Field label="Doanh nghiệp">
              <Select value={loc} onChange={setLoc} options={session.locations.map((l) => [l.id, l.name])} />
            </Field>
            <p className="c2-muted br3-p">Trong Phễu & website → Cài đặt & tên miền, nhập tên miền; sau đó trỏ DNS như bước dưới.</p>
            <button className="btn" disabled={!loc} onClick={() => session.switchLocation(loc, 'funnels')}>
              Mở Phễu & website
            </button>
          </li>
        ) : (
          <li>
            <b>Tên miền</b>
            {kind === 'client' && (
              <Field label="Doanh nghiệp">
                <Select value={loc} onChange={setLoc} options={session.locations.map((l) => [l.id, l.name])} />
              </Field>
            )}
            <Field label="Địa chỉ">
              <Input value={domain} onChange={setDomain} placeholder={kind === 'app' ? 'app.agency-cua-ban.vn' : 'crm.khach-hang.vn'} autoFocus />
            </Field>
          </li>
        )}
        <li>
          <b>Trỏ DNS ở nhà cung cấp tên miền</b>
          <Records domain={ok ? clean : kind === 'app' ? 'app.agency-cua-ban.vn' : 'crm.khach-hang.vn'} ip={ip} />
          <p className="c2-muted br3-p">Vài phút sau khi DNS trỏ về, máy chủ tự cài HTTPS. Trạng thái hiện trong danh sách.</p>
          {ip && <CodeBox text={ip} />}
        </li>
      </ol>
      {kind !== 'site' && (
        <div className="ag3-acts">
          <button className="btn" disabled={!ok || (kind === 'client' && !loc)} onClick={() => void save()}>
            Lưu tên miền
          </button>
          <button className="btn ghost" onClick={onClose}>
            Hủy
          </button>
        </div>
      )}
    </SidePanel>
  );
}

/* ====================================================================================================================== */
/* Trang đăng nhập                                                                                                        */
/* ====================================================================================================================== */

function Login() {
  const { draft, set, dirty, save, reset } = useBrand();
  if (!draft) return <div className="ag3-wait" aria-busy="true" />;
  const name = draft.name || 'AI Funnel';
  return (
    <>
      <div className="br3-grid">
        <section className="br3-form">
          <h2 className="br3-h">Lời chào</h2>
          <Field label="Tiêu đề">
            <Input value={draft.login_title} onChange={(x) => set({ login_title: x })} placeholder={`Đăng nhập vào ${name}`} />
          </Field>
          <Field label="Lời nhắn">
            <Textarea value={draft.login_text} onChange={(x) => set({ login_text: x })} rows={2} placeholder="Chào mừng bạn đến cổng khách hàng." />
          </Field>
          <Field label="Email hỗ trợ">
            <Input value={draft.support_email} onChange={(x) => set({ support_email: x })} placeholder={singleBusiness() ? 'hotro@doanhnghiep.vn' : 'hotro@agency.vn'} />
          </Field>
          <SaveBar dirty={dirty} onSave={() => void save()} onReset={reset} />
        </section>
        <aside className="br3-side" aria-label="Xem trước trang đăng nhập">
          <h2 className="br3-h">Xem trước</h2>
          <div className="br3-login" style={tone(draft.color)}>
            <img src={draft.mark_url || draft.logo_url || PRODUCT_ICON} alt="" />
            <b>{draft.login_title || `Đăng nhập vào ${name}`}</b>
            {draft.login_text && <p>{draft.login_text}</p>}
            <i />
            <i />
            <span className="br3-app-btn">Đăng nhập</span>
            {draft.support_email && <small>Cần giúp? {draft.support_email}</small>}
          </div>
        </aside>
      </div>
      <section className="br3-ways">
        <h2 className="br3-h">Cách đăng nhập</h2>
        <PageSuspense>
          <LoginSettings />
        </PageSuspense>
      </section>
    </>
  );
}
