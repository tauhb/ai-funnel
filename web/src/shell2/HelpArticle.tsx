import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { BuilderTop } from '../pages/BuilderTop';
import { act, ActionMenu, BASE, Check, confirmAsk, Field, Input, navigate, TagInput, Textarea, toast, useLoad } from '../ui';
import { dayMonth } from './parts';
import { articleState, helpfulText, MD_HINT, num, type KbArticle, type KbCategory } from './help-center-model';
import './help-center.css';

/**
 * One help-center article on the editors' frame (builder-top.css): back to Trung tâm trợ giúp, the title with status and
 * category below it, Soạn / Xem trước / SEO as tabs, and on the right the publish switch, Lưu and ⋯ (open on the help
 * center or the draft preview there, delete). Soạn is the title and the Markdown text with category, keywords and the
 * readers' numbers beside it. `id` "new" starts an article; it is created on the first save.
 */

type View = 'write' | 'preview' | 'seo';
type Draft = Pick<KbArticle, 'title' | 'body' | 'excerpt' | 'tags' | 'seo' | 'slug' | 'status'> & { category_id: string };

const blank = (category: string): Draft => ({ title: '', body: '', excerpt: '', tags: [], seo: {}, slug: '', status: 'draft', category_id: category });
const draftOf = (a: KbArticle): Draft => ({ title: a.title, body: a.body ?? '', excerpt: a.excerpt ?? '', tags: a.tags ?? [], seo: a.seo ?? {}, slug: a.slug, status: a.status, category_id: a.category_id ?? '' });

export function HelpArticle({ id }: { id: string }) {
  const fresh = id === 'new';
  const cats = useLoad<KbCategory[]>(() => api.get('/api/kb/categories'), []);
  const loaded = useLoad<KbArticle | null>(() => (fresh ? Promise.resolve(null) : api.get(`/api/kb/articles/${id}`)), [id]);
  const [d, setD] = useState<Draft>();
  const [saved, setSaved] = useState<Draft>();
  const [view, setView] = useState<View>('write');
  const [html, setHtml] = useState('');
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (loaded.loading) return;
    const start = loaded.data ? draftOf(loaded.data) : blank(new URLSearchParams(location.search).get('category') ?? '');
    setD(start);
    setSaved(start);
  }, [loaded.data, loaded.loading]);
  useEffect(() => {
    if (view !== 'preview' || !d) return;
    void api
      .post<{ html: string }>('/api/kb/preview', { body: d.body ?? '' })
      .then((r) => setHtml(r.html))
      .catch(() => setHtml(''));
  }, [view]);
  // the title grows with its text
  useEffect(() => {
    const t = titleRef.current;
    if (t) (t.style.height = 'auto'), (t.style.height = `${t.scrollHeight}px`);
  }, [d?.title, view]);

  const dirty = !!d && !!saved && JSON.stringify(d) !== JSON.stringify(saved);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!d || !cats.data) return <div className="bld hc-ed" aria-busy="true" />;
  const a = loaded.data;
  const upd = (p: Partial<Draft>) => setD({ ...d, ...p });

  const save = async (status?: Draft['status']) => {
    if (!d.title.trim()) {
      toast('Hãy đặt tiêu đề cho bài viết');
      setView('write');
      titleRef.current?.focus();
      return;
    }
    const next = { ...d, status: status ?? d.status };
    const body = { title: next.title, body: next.body, excerpt: next.excerpt, category_id: next.category_id || '', tags: next.tags, seo: next.seo, status: next.status, ...(fresh ? {} : { slug: next.slug }) };
    setBusy(true);
    const msg = status === 'published' && d.status !== 'published' ? 'Đã đăng bài viết' : status === 'draft' && d.status === 'published' ? 'Đã chuyển về nháp' : 'Đã lưu';
    const r = await act(() => (fresh ? api.post<KbArticle>('/api/kb/articles', body) : api.patch<KbArticle>(`/api/kb/articles/${id}`, body)), msg);
    setBusy(false);
    if (!r) return;
    const after = draftOf(r);
    setD(after);
    setSaved(after);
    if (fresh) {
      history.replaceState(null, '', `${BASE}/help-center/${r.id}`);
      window.dispatchEvent(new Event('pghl:nav'));
    } else loaded.reload();
  };
  const leave = async () => {
    if (dirty && !confirmAsk('Bỏ các thay đổi chưa lưu?')) return;
    navigate('help-center');
  };
  const remove = async () => {
    if (!confirmAsk(`Xoá bài "${d.title || 'chưa đặt tên'}"? Không khôi phục được.`)) return;
    if (await act(() => api.del(`/api/kb/articles/${id}`), 'Đã xoá bài viết')) navigate('help-center');
  };

  const st = articleState(d.status);
  const catName = cats.data.find((c) => c.id === d.category_id)?.name;
  const live = d.status === 'published';
  const help = a ? helpfulText(a) : '';
  const votes = a ? a.helpful_yes + a.helpful_no : 0;

  return (
    <div className="bld hc-ed">
      <BuilderTop
        className="hc-top"
        back={
          <button type="button" className="icon-btn" aria-label="Về Trung tâm trợ giúp" title="Về Trung tâm trợ giúp" onClick={() => void leave()}>
            <Icon name="back" />
          </button>
        }
        title={d.title || 'Bài viết mới'}
        sub={
          <span className="bld-sub hc-sub">
            <span className={`t2-st ${st[1]}`}>{st[0]}</span>
            {catName ? ` · ${catName}` : ''}
            {dirty ? ' · chưa lưu' : ''}
          </span>
        }
        tabs={[
          ['write', 'Soạn'],
          ['preview', 'Xem trước'],
          ['seo', 'SEO & địa chỉ'],
        ]}
        tab={view}
        onTab={(k) => setView(k as View)}
        tabsLabel="Phần của bài viết"
      >
        <label className="hc-pub" data-tour="kb-publish">
          <span>{live ? 'Đã đăng' : 'Đăng công khai'}</span>
          <button type="button" className="a2-switch" role="switch" aria-checked={live} aria-label={live ? 'Chuyển về nháp' : 'Đăng bài viết'} disabled={busy} onClick={() => void save(live ? 'draft' : 'published')} />
        </label>
        <button type="button" className="btn" onClick={() => void save()} disabled={busy || (!dirty && !fresh)}>
          Lưu
        </button>
        <ActionMenu label="Thêm thao tác" tour="kb-more">
          {a && live && (
            <a className="btn secondary" href={a.url} target="_blank" rel="noopener">
              Xem trên trang trợ giúp ↗
            </a>
          )}
          {a?.preview_url && (
            <a className="btn secondary" href={a.preview_url} target="_blank" rel="noopener">
              Mở bản xem trước ↗
            </a>
          )}
          <a className="btn secondary" href={`${BASE}/help-center?view=full`} onClick={(e) => (e.preventDefault(), navigate('help-center?view=full'))}>
            Mở trang cổ điển
          </a>
          {!fresh && (
            <button className="btn secondary danger" onClick={() => void remove()}>
              Xoá bài viết
            </button>
          )}
        </ActionMenu>
      </BuilderTop>

      <div className="bld-sheet">
        {view === 'write' && (
          <div className="bld-sheet-in hc-write">
            <div className="hc-doc">
              <textarea
                ref={titleRef}
                className="hc-title-in"
                rows={1}
                value={d.title}
                onChange={(e) => upd({ title: e.target.value.replace(/\n/g, ' ') })}
                placeholder="Tiêu đề, ví dụ: Cách đổi mật khẩu"
                aria-label="Tiêu đề"
                maxLength={200}
                autoFocus={fresh}
                data-tour="kb-title"
              />
              <textarea className="hc-body" value={d.body} onChange={(e) => upd({ body: e.target.value })} placeholder="Viết nội dung bằng Markdown…" aria-label="Nội dung" data-tour="kb-body" />
              <p className="hc-hint">{MD_HINT}</p>
            </div>
            <aside className="hc-side">
              <Field label="Danh mục" tour="kb-category">
                <select value={d.category_id} onChange={(e) => upd({ category_id: e.target.value })} aria-label="Danh mục">
                  <option value="">— Chưa có danh mục —</option>
                  {cats.data.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Từ khoá tìm kiếm" tour="kb-tags" hint="Cả những từ không có trong bài">
                <TagInput value={d.tags ?? []} onChange={(v) => upd({ tags: v })} placeholder="Thêm + Enter" />
              </Field>
              {a && (
                <dl className="hc-stats">
                  <div>
                    <dt>Lượt xem</dt>
                    <dd className="num">{num(a.views)}</dd>
                  </div>
                  <div>
                    <dt>Hữu ích?</dt>
                    <dd className="num">{votes ? `${help.replace(' hữu ích', '')} · ${num(votes)} phiếu` : '—'}</dd>
                  </div>
                  <div>
                    <dt>Cập nhật</dt>
                    <dd className="num">{dayMonth(a.updated_at)}</dd>
                  </div>
                </dl>
              )}
            </aside>
          </div>
        )}
        {view === 'preview' && (
          <div className="bld-sheet-in hc-preview">
            <article className="prose">
              <h1>{d.title || 'Bài viết mới'}</h1>
              {html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <p className="c2-muted">Chưa có nội dung.</p>}
            </article>
          </div>
        )}
        {view === 'seo' && (
          <div className="bld-sheet-in hc-seo">
            <Field label="Mô tả ngắn" hint="Hiện trong danh sách và kết quả tìm kiếm – để trống thì lấy đoạn đầu bài">
              <Textarea value={d.excerpt} onChange={(v) => upd({ excerpt: v })} rows={2} maxLength={400} />
            </Field>
            <Field label="Tiêu đề SEO">
              <Input value={d.seo?.title} onChange={(v) => upd({ seo: { ...d.seo, title: v } })} placeholder={d.title} maxLength={120} />
            </Field>
            <Field label="Mô tả SEO (meta description)">
              <Textarea value={d.seo?.description} onChange={(v) => upd({ seo: { ...d.seo, description: v } })} rows={2} maxLength={300} />
            </Field>
            {!fresh && (
              <Field label="Địa chỉ bài (slug)" hint={a ? a.url : undefined}>
                <Input value={d.slug} onChange={(v) => upd({ slug: v })} maxLength={80} />
              </Field>
            )}
            <Check checked={!!d.seo?.noindex} onChange={(v) => upd({ seo: { ...d.seo, noindex: v } })} label="Ẩn khỏi Google và công cụ tìm kiếm (noindex)" />
          </div>
        )}
      </div>
    </div>
  );
}
