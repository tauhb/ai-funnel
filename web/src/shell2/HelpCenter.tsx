import { useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { act, ActionMenu, BASE, confirmAsk, Field, Input, Modal, navigate, pressable, Textarea, toast, useLoad } from '../ui';
import { dayMonth } from './parts';
import { articleState, helpfulText, num, shortUrl, STATUS_TABS, type KbArticle, type KbCategory, type KbInfo, type StatusTab } from './help-center-model';
import './help-center.css';

/**
 * Trung tâm trợ giúp in the new frame (docs/helpdesk.md): three blocks – the head with the public link (copy, open) and
 * "+ Bài viết"; the categories as a slim list on the left (a picker on a phone); the articles as five columns (Tiêu đề,
 * Danh mục, Trạng thái, Lượt xem, Cập nhật), cards on a phone. A row opens the editor (HelpArticle.tsx). Categories are
 * added and edited in a small dialog, the help center's own settings (public on/off, address, title, colour, intro,
 * contact line, SEO, own domain) sit behind ⋯. The classic page stays under help-center?view=full.
 */

/** A row opens its article; ⌘/Ctrl-click in a new tab; links and buttons inside the row do their own thing. */
const open = (to: string) =>
  pressable((e) => {
    if ((e.target as HTMLElement).closest('a, button')) return;
    if ('metaKey' in e && (e.metaKey || e.ctrlKey)) return void window.open(`${BASE}/${to}`, '_blank');
    navigate(to);
  });

function CategoryDialog({ cat, onClose, onSaved }: { cat?: KbCategory; onClose: () => void; onSaved: (id?: string) => void }) {
  const [c, setC] = useState({ name: cat?.name ?? '', description: cat?.description ?? '', slug: cat?.slug ?? '' });
  const save = async () => {
    const r = await act(() => (cat ? api.patch<KbCategory>(`/api/kb/categories/${cat.id}`, c) : api.post<KbCategory>('/api/kb/categories', { name: c.name, description: c.description })), 'Đã lưu danh mục');
    if (r) onSaved(r.id);
  };
  const remove = async () => {
    if (!cat || !confirmAsk(`Xoá danh mục "${cat.name}"? Các bài viết vẫn giữ, chuyển sang "Chưa có danh mục".`)) return;
    if (await act(() => api.del(`/api/kb/categories/${cat.id}`), 'Đã xoá danh mục')) onSaved('');
  };
  return (
    <Modal
      title={cat ? 'Sửa danh mục' : 'Danh mục mới'}
      onClose={onClose}
      footer={
        <>
          {cat && (
            <button className="btn danger" onClick={() => void remove()}>
              Xoá
            </button>
          )}
          <button className="btn" onClick={() => void save()} disabled={!c.name.trim()}>
            Lưu
          </button>
        </>
      }
    >
      <Field label="Tên">
        <Input value={c.name} onChange={(v) => setC({ ...c, name: v })} autoFocus maxLength={80} placeholder="Ví dụ: Thanh toán & hoàn tiền" />
      </Field>
      <Field label="Mô tả (khách thấy)">
        <Input value={c.description} onChange={(v) => setC({ ...c, description: v })} maxLength={300} />
      </Field>
      {cat && (
        <Field label="Địa chỉ" hint="Phần đường dẫn của danh mục trên trang trợ giúp">
          <Input value={c.slug} onChange={(v) => setC({ ...c, slug: v })} maxLength={80} />
        </Field>
      )}
    </Modal>
  );
}

interface HcSettings {
  enabled: boolean;
  slug: string;
  title: string;
  intro: string;
  color: string;
  domain: string;
  seo_title: string;
  seo_description: string;
  contact_text: string;
}

/** The help center's own settings (also under Cài đặt → Dịch vụ → Cổng & trung tâm trợ giúp). */
function SettingsDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const loaded = useLoad<{ settings: { help_center: HcSettings }; help_center_url: string }>(() => api.get('/api/helpdesk/settings'), []);
  const [patch, setPatch] = useState<Partial<HcSettings>>({});
  const hc = loaded.data ? { ...loaded.data.settings.help_center, ...patch } : undefined;
  const set = (p: Partial<HcSettings>) => setPatch({ ...patch, ...p });
  const save = async () => {
    if (await act(() => api.put('/api/helpdesk/settings', { help_center: patch }), 'Đã lưu cài đặt')) onSaved();
  };
  return (
    <Modal
      title="Cài đặt trung tâm trợ giúp"
      onClose={onClose}
      className="hc-settings"
      footer={
        <>
          <button className="btn ghost" onClick={() => navigate('settings/helpdesk')}>
            Cài đặt dịch vụ
          </button>
          <button className="btn" onClick={() => void save()} disabled={!Object.keys(patch).length}>
            Lưu
          </button>
        </>
      }
    >
      {!hc ? (
        <div className="hc-wait" aria-busy="true" />
      ) : (
        <>
          <label className="hc-switch-row">
            <span>
              <b>Công khai trung tâm trợ giúp</b>
              <small>{hc.enabled ? 'Khách xem và tìm được bài đã đăng' : 'Đang tắt – chỉ bạn xem được bản xem trước'}</small>
            </span>
            <button type="button" className="a2-switch" role="switch" aria-checked={hc.enabled} aria-label={hc.enabled ? 'Tắt công khai' : 'Bật công khai'} onClick={() => set({ enabled: !hc.enabled })} />
          </label>
          <div className="hc-two">
            <Field label="Địa chỉ" hint="…/help/địa-chỉ">
              <Input value={hc.slug} onChange={(v) => set({ slug: v })} placeholder="cong-ty" maxLength={60} />
            </Field>
            <Field label="Tiêu đề">
              <Input value={hc.title} onChange={(v) => set({ title: v })} placeholder="Trung tâm trợ giúp" maxLength={120} />
            </Field>
          </div>
          <Field label="Lời chào">
            <Input value={hc.intro} onChange={(v) => set({ intro: v })} placeholder="Chúng tôi có thể giúp gì?" maxLength={300} />
          </Field>
          <Field label="Dòng liên hệ" hint="Hiện dưới các bài viết">
            <Input value={hc.contact_text} onChange={(v) => set({ contact_text: v })} placeholder="Hãy nhắn cho chúng tôi – chúng tôi luôn sẵn lòng hỗ trợ." maxLength={500} />
          </Field>
          <details className="cc-fold">
            <summary>Màu, tên miền & SEO</summary>
            <div className="cc-fold-body">
              <Field label="Màu chủ đạo">
                <span className="hc-color">
                  <input key={hc.color ? 'set' : 'none'} type="color" defaultValue={hc.color || undefined} onChange={(e) => set({ color: e.target.value })} aria-label="Màu chủ đạo" />
                  <span className="c2-muted">{hc.color || 'Theo thương hiệu'}</span>
                  {hc.color && (
                    <button type="button" className="btn ghost small" onClick={() => set({ color: '' })}>
                      Mặc định
                    </button>
                  )}
                </span>
              </Field>
              <Field label="Tên miền riêng" hint="Trỏ CNAME về máy chủ này, ví dụ hotro.congty.vn">
                <Input value={hc.domain} onChange={(v) => set({ domain: v })} placeholder="hotro.congty.vn" />
              </Field>
              <Field label="Tiêu đề SEO">
                <Input value={hc.seo_title} onChange={(v) => set({ seo_title: v })} placeholder="Tiêu đề trên Google" maxLength={120} />
              </Field>
              <Field label="Mô tả SEO">
                <Textarea value={hc.seo_description} onChange={(v) => set({ seo_description: v })} rows={2} placeholder="Mô tả trên Google" maxLength={300} />
              </Field>
            </div>
          </details>
        </>
      )}
    </Modal>
  );
}

/** The public address as a chip: open in a new tab, copy. */
function PublicLink({ info }: { info: KbInfo }) {
  return (
    <span className={`hc-link${info.enabled ? '' : ' off'}`} data-tour="kb-public">
      <a href={info.url} target="_blank" rel="noopener" title={info.enabled ? 'Mở trang trợ giúp' : 'Chưa công khai – chỉ bạn xem được'}>
        <Icon name="external" size={14} />
        <span>{shortUrl(info.url)}</span>
      </a>
      <button
        type="button"
        className="icon-btn"
        aria-label="Sao chép link trang trợ giúp"
        title="Sao chép link"
        onClick={async () => {
          await navigator.clipboard?.writeText(info.url).catch(() => {});
          toast('Đã sao chép link');
        }}
      >
        <Icon name="copy" size={14} />
      </button>
    </span>
  );
}

export function HelpCenter() {
  const info = useLoad<KbInfo>(() => api.get('/api/kb/info'), []);
  const cats = useLoad<KbCategory[]>(() => api.get('/api/kb/categories'), []);
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<StatusTab>('all');
  const arts = useLoad<KbArticle[]>(() => api.get(`/api/kb/articles?category_id=${encodeURIComponent(cat)}&q=${encodeURIComponent(q)}`), [cat, q]);
  const every = useLoad<KbArticle[]>(() => api.get('/api/kb/articles'), []);
  const [dialog, setDialog] = useState<{ kind: 'cat'; cat?: KbCategory } | { kind: 'settings' } | null>(null);

  if (!cats.data || !info.data) return <div className="s2-today hc" aria-busy="true" />;
  const list = arts.data ?? [];
  const counts: Record<StatusTab, number> = { all: list.length, published: 0, draft: 0 };
  for (const a of list) counts[a.status]++;
  const shown = tab === 'all' ? list : list.filter((a) => a.status === tab);
  const all = every.data ?? [];
  const published = all.filter((a) => a.status === 'published').length;
  const drafts = all.length - published;
  const reloadAll = () => (arts.reload(), cats.reload(), every.reload());
  const newArticle = () => navigate(cat && cat !== 'none' ? `help-center/new?category=${cat}` : 'help-center/new');

  const catName = (id: string) => (id === 'none' ? 'Chưa có danh mục' : (cats.data!.find((c) => c.id === id)?.name ?? 'Tất cả bài viết'));
  const catItems: [string, string, number | null][] = [['', 'Tất cả bài viết', null], ...cats.data.map((c): [string, string, number] => [c.id, c.name, c.articles]), ['none', 'Chưa có danh mục', null]];

  return (
    <div className="s2-today hc">
      <header className="t2-head" data-tour="page-head">
        <div>
          <h1>Trung tâm trợ giúp</h1>
          <p>
            {info.data.enabled ? (
              all.length ? (
                <>
                  <b>{num(published)} bài đã đăng</b>
                  {drafts ? `, ${num(drafts)} bản nháp.` : '.'}
                </>
              ) : (
                'Viết bài cho những câu hỏi khách hay gặp.'
              )
            ) : (
              <span className="hc-off" data-tour="kb-notice">
                Trang trợ giúp chưa công khai.{' '}
                <button type="button" className="hc-inline" onClick={() => setDialog({ kind: 'settings' })}>
                  Bật công khai
                </button>
              </span>
            )}
          </p>
        </div>
        <div className="t2-acts hc-acts">
          <PublicLink info={info.data} />
          <button className="btn" data-tour="kb-new" onClick={newArticle}>
            <Icon name="plus" size={15} /> Bài viết
          </button>
          <ActionMenu label="Thêm thao tác" tour="kb-more">
            <button className="btn secondary" onClick={() => setDialog({ kind: 'cat' })}>+ Danh mục</button>
            <button className="btn secondary" onClick={() => setDialog({ kind: 'settings' })}>Cài đặt trung tâm trợ giúp</button>
            <button className="btn secondary" onClick={() => navigate('tickets')}>Phiếu hỗ trợ</button>
            <button className="btn secondary" onClick={() => navigate('help-center?view=full')}>Mở trang cổ điển</button>
          </ActionMenu>
        </div>
      </header>

      <div className="hc-grid">
        <nav className="hc-cats" aria-label="Danh mục" data-tour="kb-cats">
          {catItems.map(([id, name, n]) => {
            const c = cats.data!.find((x) => x.id === id);
            return (
              <div key={id || 'all'} className={`hc-cat${cat === id ? ' on' : ''}${id === 'none' ? ' hc-none' : ''}`}>
                <button type="button" aria-current={cat === id ? 'true' : undefined} onClick={() => setCat(id)}>
                  <span>{name}</span>
                  {n !== null && <small className="num">{n}</small>}
                </button>
                {c && (
                  <button type="button" className="icon-btn hc-cat-edit" aria-label={`Sửa danh mục ${c.name}`} onClick={() => setDialog({ kind: 'cat', cat: c })}>
                    <Icon name="edit" size={13} />
                  </button>
                )}
              </div>
            );
          })}
          <button type="button" className="hc-cat-add" onClick={() => setDialog({ kind: 'cat' })}>
            <Icon name="plus" size={13} /> Danh mục
          </button>
        </nav>

        <section className="hc-main" aria-label="Bài viết">
          <div className="hc-pick">
            <label className="hc-sr" htmlFor="hc-cat-pick">
              Danh mục
            </label>
            <select id="hc-cat-pick" value={cat} onChange={(e) => (e.target.value === '+' ? setDialog({ kind: 'cat' }) : setCat(e.target.value))}>
              {catItems.map(([id, name, n]) => (
                <option key={id || 'all'} value={id}>
                  {name}
                  {n !== null ? ` (${n})` : ''}
                </option>
              ))}
              <option value="+">+ Danh mục mới</option>
            </select>
            {cat && cat !== 'none' && (
              <button type="button" className="icon-btn" aria-label={`Sửa danh mục ${catName(cat)}`} onClick={() => setDialog({ kind: 'cat', cat: cats.data!.find((c) => c.id === cat) })}>
                <Icon name="edit" size={14} />
              </button>
            )}
          </div>
          <div className="c2-bar hc-bar" data-tour="kb-search">
            <div className="c2-tabs" role="tablist" aria-label="Lọc theo trạng thái">
              {STATUS_TABS.map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                  {l}
                  <span className="num">{num(counts[k])}</span>
                </button>
              ))}
            </div>
            <label className="c2-search">
              <Icon name="search" size={15} />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm bài viết…" aria-label="Tìm bài viết" />
            </label>
          </div>

          {!arts.data ? (
            <div className="hc-wait" aria-busy="true" />
          ) : shown.length ? (
            <>
              <table className="t2-table hc-table" data-tour="kb-list">
                <thead>
                  <tr>
                    <th>Tiêu đề</th>
                    <th>Danh mục</th>
                    <th>Trạng thái</th>
                    <th className="r">Lượt xem</th>
                    <th className="r">Cập nhật</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((a) => {
                    const st = articleState(a.status);
                    const help = helpfulText(a);
                    return (
                      <tr key={a.id} {...open(`help-center/${a.id}`)}>
                        <td>
                          <span className="hc-title">
                            <b>{a.title}</b>
                            {a.status === 'published' && (
                              <a className="hc-ext" href={a.url} target="_blank" rel="noopener" aria-label={`Xem "${a.title}" trên trang trợ giúp`} title="Xem trên trang trợ giúp">
                                <Icon name="external" size={13} />
                              </a>
                            )}
                          </span>
                        </td>
                        <td className="c2-muted">{a.category_name || '—'}</td>
                        <td>
                          <span className={`t2-st ${st[1]}`}>{st[0]}</span>
                        </td>
                        <td className="r num">
                          {num(a.views)}
                          {help && <small className="hc-help">{help}</small>}
                        </td>
                        <td className="r c2-muted num">{dayMonth(a.updated_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <ul className="hc-cards" aria-label="Bài viết">
                {shown.map((a) => {
                  const st = articleState(a.status);
                  const help = helpfulText(a);
                  return (
                    <li key={a.id} className="hc-card" {...open(`help-center/${a.id}`)}>
                      <b>{a.title}</b>
                      <span className="hc-card-meta">
                        <span className={`t2-st ${st[1]}`}>{st[0]}</span>
                        {a.category_name && <span>{a.category_name}</span>}
                      </span>
                      <span className="hc-card-foot c2-muted num">
                        <span>
                          {num(a.views)} lượt xem{help ? ` · ${help}` : ''}
                        </span>
                        <span>{dayMonth(a.updated_at)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <div className="t2-empty hc-empty">
              <p>{q || tab !== 'all' ? 'Không có bài viết nào khớp bộ lọc.' : cat ? 'Chưa có bài viết nào ở mục này.' : 'Chưa có bài viết nào.'}</p>
              {!q && tab === 'all' && (
                <button className="btn" onClick={newArticle}>
                  {cat ? 'Viết bài cho mục này' : 'Viết bài đầu tiên'}
                </button>
              )}
            </div>
          )}
        </section>
      </div>

      {dialog?.kind === 'cat' && (
        <CategoryDialog
          cat={dialog.cat}
          onClose={() => setDialog(null)}
          onSaved={(id) => {
            setDialog(null);
            if (id === '' && dialog.cat && cat === dialog.cat.id) setCat('');
            else if (id && !dialog.cat) setCat(id);
            reloadAll();
          }}
        />
      )}
      {dialog?.kind === 'settings' && <SettingsDialog onClose={() => setDialog(null)} onSaved={() => (setDialog(null), info.reload())} />}
    </div>
  );
}
