import { Suspense, useEffect, useState } from 'react';
import { ArrowLeft, Eye, Hammer, ImagePlus, PencilLine, Search, ShieldCheck, Star, X } from 'lucide-react';
import { ago, api } from '../api';
import { ActionMenu, Modal, act, confirmAsk, navigate, pressable, useLoad, useRoute } from '../ui';
import { lazyPages } from '../lazy';
import { PluginFrame } from '../werkstatt/PluginFrame';
import { PluginIcon, refreshPlugins } from '../werkstatt/shared';
import { BoardShelf } from '../boards/Shelf';
import { A, dayMonth } from './parts';
import { SORTS, categoryText, insideLines, installsText, previewEntries, ratingText, riskOf, scopeText, type Card, type Catalogue, type Detail, type Review, type ScopeInfo } from './market-model';
import type { ReviewRow } from '../werkstatt/Marktplatz';
import './deals.css';
import './market.css';

// Parts of the former page and the feedback page, loaded only when they open (they keep their own chunks).
const { ScreenshotPicker } = lazyPages(() => import('../pages/Feedback'), 'ScreenshotPicker');
const { ReviewView } = lazyPages(() => import('../werkstatt/Marktplatz'), 'ReviewView');

/**
 * Chợ ứng dụng of shell v2 (`marktplatz[/:id]`): plugins discovered by search and category chips, shown as cards; a small
 * "Đã cài" tab. Opening one shows a header with the Cài đặt button and tabs Giới thiệu / Xem thử (live, sample data) /
 * Quyền truy cập / Đánh giá. Installing goes through a consent screen with the permissions in plain Vietnamese.
 * Screenshots, the admin block and "Gỡ khỏi Chợ" sit in ⋯. Classic page: `?view=full`.
 */
export function MarketHome() {
  const route = useRoute();
  return route[1] ? <MarketDetail key={route[1]} id={route[1]} /> : <MarketList />;
}

function Stars({ value, small }: { value: number | null; small?: boolean }) {
  if (value === null) return <span className="mk2-muted">Chưa có đánh giá</span>;
  return (
    <span className={`mk2-stars${small ? ' small' : ''}`} aria-label={`${ratingText(value)} trên 5 sao`}>
      <Star size={small ? 13 : 15} aria-hidden /> {ratingText(value)}
    </span>
  );
}

// --- home ---------------------------------------------------------------------------------------------------------------------

function MarketList() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('');
  const [sort, setSort] = useState('popular');
  const [tab, setTab] = useState<'all' | 'installed'>(() => (new URLSearchParams(location.search).get('tab') === 'installed' ? 'installed' : 'all'));
  useEffect(() => {
    const t = setTimeout(() => setQuery(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  const l = useLoad(() => api.get<Catalogue>(`/api/marktplatz?${new URLSearchParams({ q: query, category: cat, sort })}`), [query, cat, sort]);
  const all = useLoad(() => api.get<Catalogue>('/api/marktplatz'), []);
  const d = l.data;
  const installedCount = (all.data?.plugins ?? []).filter((p) => p.installed).length;
  const total = (all.data?.plugins ?? []).length;
  const list = (d?.plugins ?? []).filter((p) => tab === 'all' || p.installed);
  const pick = (t: 'all' | 'installed') => {
    setTab(t);
    history.replaceState(history.state, '', t === 'installed' ? '?tab=installed' : location.pathname);
  };

  return (
    <div className="s2-today mk2">
      <header className="t2-head">
        <div>
          <h1>Chợ ứng dụng</h1>
          <p>Thêm tính năng cho tài khoản – xem thử với dữ liệu mẫu rồi mới cài.</p>
        </div>
        <div className="t2-acts">
          <button className="btn secondary" onClick={() => navigate('werkstatt')}>
            <Hammer size={15} aria-hidden /> Xưởng
          </button>
          <ActionMenu label="Thêm thao tác Chợ ứng dụng">
            <button type="button" onClick={() => navigate('marktplatz?view=full')}>
              Trang đầy đủ
            </button>
          </ActionMenu>
        </div>
      </header>

      <div className="mk2-search" data-tour="mk-search">
        <Search size={17} aria-hidden />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm ứng dụng …" aria-label="Tìm ứng dụng" />
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sắp xếp">
          {SORTS.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div className="dl-chips mk2-chips" role="group" aria-label="Danh mục" data-tour="mk-categories">
        <button type="button" className="dl-chip" aria-pressed={cat === ''} onClick={() => setCat('')}>
          Tất cả
        </button>
        {(d?.categories ?? all.data?.categories ?? [])
          .filter((c) => c.count || cat === c.key)
          .map((c) => (
            <button key={c.key} type="button" className="dl-chip" aria-pressed={cat === c.key} onClick={() => setCat(cat === c.key ? '' : c.key)}>
              {categoryText(c.key, c.label)} <span>{c.count}</span>
            </button>
          ))}
      </div>

      <div className="c2-bar mk2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Chợ ứng dụng">
          <button role="tab" aria-selected={tab === 'all'} onClick={() => pick('all')}>
            Khám phá <span>{total}</span>
          </button>
          <button role="tab" aria-selected={tab === 'installed'} onClick={() => pick('installed')}>
            Đã cài <span>{installedCount}</span>
          </button>
        </div>
      </div>

      {l.loading && !d ? (
        <div className="ct-wait" aria-busy="true" />
      ) : !list.length ? (
        <div className="mk2-empty" data-tour="mk-empty">
          {tab === 'installed' && !query && !cat ? (
            <>
              <b>Chưa cài ứng dụng nào</b>
              <span>Chọn một ứng dụng ở tab Khám phá, xem thử rồi cài.</span>
            </>
          ) : query || cat ? (
            <b>Không tìm thấy ứng dụng nào.</b>
          ) : (
            <>
              <b>Chợ ứng dụng chưa có gì</b>
              <span>Admin đưa ứng dụng lên đây từ Xưởng sau khi đã kiểm tra.</span>
              <A to="werkstatt" className="btn secondary">
                Mở Xưởng
              </A>
            </>
          )}
        </div>
      ) : (
        <div className="mk2-grid" data-tour="mk-grid">
          {list.map((p) => (
            <MarketCard key={p.id} p={p} />
          ))}
        </div>
      )}
      {tab === 'all' && (
        <div className="mk2-shelf">
          <BoardShelf />
        </div>
      )}
    </div>
  );
}

function CardBadges({ p }: { p: Card }) {
  return (
    <>
      {p.installed && <span className="mk2-pill ok">Đã cài</span>}
      {p.update_available && <span className="mk2-pill new">Có bản mới</span>}
      {p.in_core && <span className="mk2-pill core">Đã có sẵn</span>}
      {p.killed && <span className="mk2-pill bad">Đã tắt</span>}
    </>
  );
}

function MarketCard({ p }: { p: Card }) {
  const [risk, tone] = riskOf(p.risk);
  return (
    <article className="mk2-card" data-tour="mk-card" aria-label={p.name} {...pressable(() => navigate(`marktplatz/${p.id}`))}>
      {p.screenshots[0] && <img className="mk2-shot" src={p.screenshots[0]} alt="" loading="lazy" />}
      <div className="mk2-top">
        <span className="mk2-ico">
          <PluginIcon name={p.icon} size={20} />
        </span>
        <div className="mk2-name">
          <b>{p.name}</b>
          <small>{categoryText(p.category, p.category_label)}</small>
        </div>
      </div>
      <p className="mk2-desc">{p.description}</p>
      <div className="mk2-foot">
        <Stars value={p.rating} small />
        <span className="mk2-muted">{installsText(p.installs)}</span>
        <span className={`t2-st ${tone} mk2-risk`}>{risk}</span>
      </div>
      {(p.installed || p.update_available || p.in_core || p.killed) && (
        <div className="mk2-badges">
          <CardBadges p={p} />
        </div>
      )}
    </article>
  );
}

// --- detail -------------------------------------------------------------------------------------------------------------------

type Tab = 'about' | 'preview' | 'scopes' | 'reviews';

function MarketDetail({ id }: { id: string }) {
  const r = useLoad(() => api.get<Detail>(`/api/marktplatz/${id}`), [id]);
  const reviews = useLoad(() => api.get<Review[]>(`/api/marktplatz/${id}/reviews`).catch(() => [] as Review[]), [id]);
  const mgmt = useLoad(() => api.get<{ can_manage: boolean }>(`/api/plugins/${id}`).catch(() => null), [id]);
  const me = useLoad(() => api.get<{ admin: boolean }>('/api/werkstatt/me').catch(() => ({ admin: false })), []);
  const cat = useLoad(() => api.get<Catalogue>('/api/marktplatz'), []);
  const [modal, setModal] = useState<'install' | 'update' | 'shot' | null>(null);
  const [tab, setTab] = useState<Tab>('about');
  const p = r.data;
  if (r.loading && !p) return <div className="ct-wait" aria-busy="true" />;
  if (!p)
    return (
      <div className="s2-today mk2">
        <div className="mk2-empty">
          <b>{r.error || 'Không tìm thấy ứng dụng.'}</b>
          <A to="marktplatz" className="btn secondary">
            Về Chợ ứng dụng
          </A>
        </div>
      </div>
    );
  const admin = !!me.data?.admin;
  const manage = !!mgmt.data?.can_manage || admin;
  const reload = () => {
    void r.reload();
    void reviews.reload();
    void refreshPlugins();
  };
  const entries = previewEntries(p.entries);
  const meta = [categoryText(p.category, p.category_label), `Phiên bản ${p.version}`, ...(p.published_at ? [`ra mắt ${dayMonth(p.published_at)}`] : [])];
  const unpublish = () =>
    confirmAsk(`Gỡ „${p.name}“ khỏi Chợ ứng dụng? Các tài khoản đã cài vẫn dùng tiếp.`) &&
    act(() => api.post(`/api/marktplatz/${p.id}/unpublish`), 'Đã gỡ khỏi Chợ ứng dụng').then((x) => x && (reload(), navigate('marktplatz')));
  const tabs: [Tab, string, number | null][] = [
    ['about', 'Giới thiệu', null],
    ['preview', 'Xem thử', null],
    ['scopes', 'Quyền truy cập', p.scopes.length],
    ['reviews', 'Đánh giá', p.reviews],
  ];

  return (
    <div className="s2-today mk2 mk2-detail">
      <A to="marktplatz" className="mk2-back">
        <ArrowLeft size={15} aria-hidden /> Chợ ứng dụng
      </A>
      <header className="mk2-head">
        <span className="mk2-ico big">
          <PluginIcon name={p.icon} size={30} />
        </span>
        <div className="mk2-title">
          <h1>{p.name}</h1>
          <p className="mk2-muted">{meta.join(' · ')}</p>
          <p className="mk2-line">
            <Stars value={p.rating} />
            {p.reviews > 0 && <span className="mk2-muted">({p.reviews})</span>}
            <span className="mk2-muted">{installsText(p.installs)}</span>
            {p.votes > 0 && <span className="mk2-muted">{p.votes} phiếu mong muốn</span>}
          </p>
        </div>
        <div className="mk2-acts" data-tour="mk-install">
          {p.in_core ? (
            <span className="mk2-pill core">Đã có sẵn trong phần mềm (từ bản {p.core_version})</span>
          ) : p.installed ? (
            <>
              <span className="mk2-pill ok">{p.installed_scope === 'private' ? 'Đã cài cho riêng bạn' : 'Đã cài cho cả tài khoản'}</span>
              {p.update_available && (
                <button className="btn" onClick={() => setModal('update')}>
                  Cập nhật lên {p.update?.to}
                </button>
              )}
              <button className="btn secondary" onClick={() => navigate(`werkstatt/plugins/${p.id}`)}>
                Quản lý
              </button>
            </>
          ) : (
            !p.killed && (
              <button className="btn mk2-install" onClick={() => setModal('install')}>
                Cài đặt
              </button>
            )
          )}
          {(manage || admin) && (
            <ActionMenu label="Thêm thao tác ứng dụng">
              {manage && (
                <button type="button" onClick={() => setModal('shot')}>
                  Thêm ảnh chụp
                </button>
              )}
              {admin && (
                <button type="button" onClick={() => act(() => api.post(`/api/marktplatz/${p.id}/screenshots/auto`), 'Đã chụp ảnh').then((x) => x && reload())}>
                  Tự chụp ảnh
                </button>
              )}
              {admin && (
                <button type="button" className="mk2-danger" onClick={unpublish}>
                  Gỡ khỏi Chợ ứng dụng
                </button>
              )}
              <button type="button" onClick={() => navigate(`marktplatz/${p.id}?view=full`)}>
                Trang đầy đủ
              </button>
            </ActionMenu>
          )}
        </div>
      </header>
      {p.killed && <p className="mk2-warn">Ứng dụng này đã bị tắt vì gặp nhiều lỗi và không cài được nữa.</p>}

      <div className="c2-bar mk2-bar">
        <div className="c2-tabs" role="tablist" aria-label={p.name}>
          {tabs.map(([k, label, n]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-tour={k === 'preview' ? 'mk-preview' : k === 'reviews' ? 'mk-reviews' : undefined}>
              {label} {n ? <span>{n}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div className="mk2-body">
        {tab === 'about' && <About p={p} manage={manage} admin={admin} onChange={reload} onPreview={entries.length ? () => setTab('preview') : undefined} />}
        {tab === 'preview' && <Preview p={p} entries={entries} />}
        {tab === 'scopes' && (
          <section className="mk2-panel">
            <ScopeRows scopes={p.scopes} />
            <p className="mk2-muted mk2-safe">
              <ShieldCheck size={15} aria-hidden /> Ứng dụng chạy bằng quyền của bạn và chỉ trong tài khoản này. Nó không gửi, xoá hay thanh toán được gì, và không bao giờ thấy thông tin đăng nhập.
            </p>
          </section>
        )}
        {tab === 'reviews' && <Reviews p={p} reviews={reviews.data ?? []} admin={admin} onChange={reload} />}
      </div>

      {modal === 'install' && <InstallModal p={p} canLocation={!!cat.data?.can_install} onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
      {modal === 'update' && p.update && <UpdateModal p={p} onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
      {modal === 'shot' && <ShotModal id={p.id} onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
    </div>
  );
}

function About({ p, manage, admin, onChange, onPreview }: { p: Detail; manage: boolean; admin: boolean; onChange: () => void; onPreview?: () => void }) {
  const inside = insideLines(p.entries);
  return (
    <>
      <section className="mk2-panel">
        <p className="mk2-text">{p.description}</p>
        {onPreview && (
          <button className="btn secondary mk2-try" onClick={onPreview}>
            <Eye size={15} aria-hidden /> Xem thử với dữ liệu mẫu
          </button>
        )}
        {p.screenshots.length > 0 && (
          <div className="mk2-shots" data-tour="mk-shots">
            {p.screenshots.map((s) => (
              <figure key={s}>
                <img src={s} alt={`Ảnh chụp ${p.name}`} loading="lazy" />
                {manage && (
                  <button className="mk2-x" aria-label="Xoá ảnh" onClick={() => confirmAsk('Xoá ảnh này?') && act(() => api.del(s)).then((x) => x && onChange())}>
                    <X size={14} aria-hidden />
                  </button>
                )}
              </figure>
            ))}
          </div>
        )}
      </section>
      {inside.length > 0 && (
        <section className="mk2-panel">
          <h2>Có gì bên trong</h2>
          <ul className="mk2-list">
            {inside.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      {(p.changelog.length > 0 || admin) && (
        <section className="mk2-panel mk2-folds">
          {p.changelog.length > 0 && (
            <details data-tour="mk-changelog">
              <summary>Lịch sử thay đổi</summary>
              <ul className="mk2-list">
                {p.changelog.map((c) => (
                  <li key={c.version}>
                    <b>{c.version}</b> {c.changelog || '–'} <span className="mk2-muted">{dayMonth(c.at)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {admin && <AdminFold p={p} />}
        </section>
      )}
    </>
  );
}

function AdminFold({ p }: { p: Detail }) {
  const [open, setOpen] = useState(false);
  const l = useLoad(() => (open ? api.get<ReviewRow[]>(`/api/marktplatz/${p.id}/security-reviews`) : Promise.resolve(null)), [open, p.id]);
  return (
    <details onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>Dành cho admin</summary>
      {p.owner && (
        <p className="mk2-muted">
          Tạo bởi {p.owner.user || '—'} ({p.owner.location || '—'}).
        </p>
      )}
      {l.data?.[0] ? (
        <Suspense fallback={null}>
          <ReviewView r={l.data[0]} />
        </Suspense>
      ) : (
        open && !l.loading && <p className="mk2-muted">Chưa có kết quả kiểm tra bảo mật.</p>
      )}
    </details>
  );
}

function Preview({ p, entries }: { p: Detail; entries: { key: string; label: string }[] }) {
  const [pick, setPick] = useState(entries[0]?.key ?? '');
  const entry = entries.find((e) => e.key === pick)?.key ?? entries[0]?.key;
  if (!entry)
    return (
      <section className="mk2-panel">
        <p className="mk2-muted">Ứng dụng này không có màn hình riêng – nó chạy trong tự động hoá hoặc theo lịch.</p>
      </section>
    );
  return (
    <section className="mk2-panel mk2-preview">
      <div className="mk2-prev-head">
        <span className="mk2-muted">Dữ liệu ở đây là ví dụ – ứng dụng không xem được dữ liệu của bạn.</span>
        {entries.length > 1 && (
          <div className="dl-chips" role="group" aria-label="Phần xem thử">
            {entries.map((e) => (
              <button key={e.key} type="button" className="dl-chip" aria-pressed={e.key === entry} onClick={() => setPick(e.key)}>
                {e.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="mk2-frame">
        <PluginFrame key={`${p.id}:${entry}`} pluginId={p.id} entry={entry} demo height={entry === 'page' ? 420 : undefined} title={p.name} />
      </div>
    </section>
  );
}

function ScopeRows({ scopes }: { scopes: ScopeInfo[] }) {
  if (!scopes.length) return <p className="mk2-muted">Ứng dụng không xin quyền nào – nó không đọc hay sửa được dữ liệu.</p>;
  return (
    <ul className="mk2-scopes" data-tour="wk-scopes">
      {scopes.map((s) => {
        const [label, hint] = scopeText(s);
        const [risk, tone] = riskOf(s.risk);
        return (
          <li key={s.key}>
            <span className={`mk2-sic${s.write ? ' w' : ''}`} aria-hidden>
              {s.write ? <PencilLine size={16} /> : <Eye size={16} />}
            </span>
            <span className="mk2-sname">
              <b>{label}</b>
              <small>{hint}</small>
            </span>
            <span className={`t2-st ${tone}`}>{risk}</span>
          </li>
        );
      })}
    </ul>
  );
}

function PickStars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <span className="mk2-pick" role="radiogroup" aria-label="Số sao">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} className={n <= value ? 'on' : ''} onClick={() => onChange(n)} aria-label={`${n} sao`}>
          <Star size={20} aria-hidden />
        </button>
      ))}
    </span>
  );
}

function Reviews({ p, reviews, admin, onChange }: { p: Detail; reviews: Review[]; admin: boolean; onChange: () => void }) {
  const [rating, setRating] = useState(p.my_review?.rating ?? 0);
  const [text, setText] = useState(p.my_review?.body ?? '');
  const save = async () => (await act(() => api.put(`/api/marktplatz/${p.id}/reviews`, { rating, body: text }), 'Đã lưu đánh giá')) && onChange();
  const drop = async () => (await act(() => api.del(`/api/marktplatz/${p.id}/reviews`), 'Đã xoá đánh giá')) && (setRating(0), setText(''), onChange());
  return (
    <section className="mk2-panel">
      {p.can_review ? (
        <div className="mk2-rform">
          <PickStars value={rating} onChange={setRating} />
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Ứng dụng giúp bạn thế nào? (không bắt buộc)" aria-label="Nhận xét" />
          <div className="mk2-racts">
            <button className="btn" disabled={!rating} onClick={save}>
              {p.my_review ? 'Sửa đánh giá' : 'Gửi đánh giá'}
            </button>
            {p.my_review && (
              <button className="btn ghost" onClick={drop}>
                Xoá
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="mk2-muted">Cài ứng dụng rồi mới đánh giá được.</p>
      )}
      {reviews.length === 0 ? (
        <p className="mk2-muted">Chưa có đánh giá.</p>
      ) : (
        <ul className="mk2-reviews">
          {reviews.map((x) => (
            <li key={x.id}>
              <div className="mk2-rhead">
                <Stars value={x.rating} small />
                <span className="mk2-muted">
                  {x.author || 'Ẩn danh'} · {ago(x.updated_at)}
                </span>
                {admin && !x.mine && (
                  <button className="btn ghost small" onClick={() => confirmAsk('Xoá đánh giá này?') && act(() => api.del(`/api/marktplatz/${p.id}/reviews?review=${x.id}`)).then((r) => r && onChange())}>
                    Xoá
                  </button>
                )}
              </div>
              {x.body && <p>{x.body}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// --- consent, update, screenshot ------------------------------------------------------------------------------------------------

function Consent({ title, intro, scopes, confirm, busy, onConfirm, onClose, children }: { title: string; intro?: string; scopes: ScopeInfo[]; confirm: string; busy: boolean; onConfirm: () => void; onClose: () => void; children?: React.ReactNode }) {
  const [ok, setOk] = useState(false);
  return (
    <Modal
      title={title}
      onClose={onClose}
      className="mk2-modal"
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" data-tour="wk-consent-ok" disabled={!ok || busy} onClick={onConfirm}>
            {confirm}
          </button>
        </>
      }
    >
      <p className="mk2-cintro">{intro ?? 'Ứng dụng sẽ được phép:'}</p>
      <ScopeRows scopes={scopes} />
      <p className="mk2-muted mk2-safe">
        <ShieldCheck size={15} aria-hidden /> Chạy bằng quyền của bạn, chỉ trong tài khoản này. Không gửi, xoá hay thanh toán được gì.
      </p>
      {children}
      <label className="mk2-agree">
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> Tôi đã đọc các quyền trên và đồng ý
      </label>
    </Modal>
  );
}

function InstallModal({ p, canLocation, onClose, onDone }: { p: Detail; canLocation: boolean; onClose: () => void; onDone: () => void }) {
  const [scope, setScope] = useState(canLocation ? 'location' : 'private');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await act(() => api.post(`/api/marktplatz/${p.id}/install`, { scope, consent: p.scopes.map((s) => s.key) }), `Đã cài „${p.name}“`);
    setBusy(false);
    if (r) onDone();
  };
  return (
    <Consent title={`Cài „${p.name}“`} scopes={p.scopes} confirm="Cài đặt" busy={busy} onConfirm={go} onClose={onClose}>
      <div className="mk2-for" data-tour="mk-install-scope">
        <span>Cài cho</span>
        <div className="dl-chips" role="radiogroup" aria-label="Cài cho">
          {canLocation && (
            <button type="button" role="radio" className="dl-chip" aria-pressed={scope === 'location'} aria-checked={scope === 'location'} onClick={() => setScope('location')}>
              Mọi người trong tài khoản
            </button>
          )}
          <button type="button" role="radio" className="dl-chip" aria-pressed={scope === 'private'} aria-checked={scope === 'private'} onClick={() => setScope('private')}>
            Chỉ mình tôi
          </button>
        </div>
      </div>
      {!canLocation && <p className="mk2-muted">Muốn cài cho cả tài khoản, bạn cần quyền „Cài đặt“.</p>}
    </Consent>
  );
}

function Changes({ u }: { u: NonNullable<Detail['update']> }) {
  if (!u.changelog.length) return null;
  return (
    <>
      <h4 className="mk2-h4">
        Mới trong bản {u.to} (đang dùng {u.from})
      </h4>
      <ul className="mk2-list">
        {u.changelog.map((c) => (
          <li key={c.version}>
            <b>{c.version}</b> {c.changelog || '–'}
          </li>
        ))}
      </ul>
    </>
  );
}

function UpdateModal({ p, onClose, onDone }: { p: Detail; onClose: () => void; onDone: () => void }) {
  const u = p.update!;
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await act(() => api.post(`/api/marktplatz/${p.id}/update`, { consent: p.scopes.map((s) => s.key) }), `Đã cập nhật lên bản ${u.to}`);
    setBusy(false);
    if (r) onDone();
  };
  if (u.new_scopes.length)
    return (
      <Consent title={`Cập nhật lên ${u.to}`} intro="Bản mới xin thêm các quyền sau:" scopes={p.scopes.filter((s) => u.new_scopes.some((n) => n.key === s.key))} confirm="Cập nhật" busy={busy} onConfirm={go} onClose={onClose}>
        <Changes u={u} />
      </Consent>
    );
  return (
    <Modal
      title={`Cập nhật lên ${u.to}`}
      onClose={onClose}
      className="mk2-modal"
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" disabled={busy} onClick={go}>
            Cập nhật
          </button>
        </>
      }
    >
      <p className="mk2-muted">Không có quyền mới – vẫn dùng các quyền bạn đã đồng ý.</p>
      <Changes u={u} />
    </Modal>
  );
}

function ShotModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const [img, setImg] = useState('');
  return (
    <Modal
      title="Thêm ảnh chụp"
      onClose={onClose}
      className="mk2-modal"
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" disabled={!img} onClick={async () => (await act(() => api.post(`/api/marktplatz/${id}/screenshots`, { image: img }), 'Đã lưu ảnh')) && onDone()}>
            <ImagePlus size={15} aria-hidden /> Lưu
          </button>
        </>
      }
    >
      <p className="mk2-muted">Ảnh ứng dụng đang chạy – tối đa bốn ảnh. Đừng để lộ dữ liệu khách thật.</p>
      <Suspense fallback={null}>
        <ScreenshotPicker value={img} onChange={setImg} />
      </Suspense>
    </Modal>
  );
}
