import { Settings2, Sparkles, TrendingDown, TrendingUp, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { act, ActionMenu, confirmAsk, Select, Spinner, toast, useLoad } from '../ui';
import { A, dayMonth } from './parts';
import { initials } from './profile-model';
import { fillTemplate, filterFeed, googleToFeed, itemsToFeed, mergeFeed, NO_FILTER, oneDec, ownToFeed, sourcesOf, starLine, summarize, templateText, type FeedReview, type ReviewFilter } from './reviews-model';
import { RequestFlow } from './ReviewRequest';
import { ReviewSetup, type SetupTab } from './ReviewSetup';
import './reviews.css';

interface ReplyCfg {
  tone: string;
  tones: { id: string; label: string; hint: string }[];
  ai_problem: string | null;
}

/**
 * Đánh giá of shell v2: a summary line, one feed of every review (own survey, Google, Facebook and the other platforms)
 * with filters, and the reply written in place – AI suggestion and templates. "Xin đánh giá" asks customers; sources,
 * widget, QR, video testimonials and the AI tone sit behind "Cài đặt đánh giá".
 */
export function ReviewsFeed() {
  const own = useLoad(() => api.get<any>('/api/reviews'), []);
  const google = useLoad(() => api.get<any>('/api/google-reviews').catch(() => null), []);
  const items = useLoad(() => api.get<any>('/api/review-items?limit=200').catch(() => null), []);
  const cfg = useLoad(() => api.get<ReplyCfg>('/api/google-reviews/reply-settings').catch(() => null), []);
  const templates = useLoad(() => api.get<any[]>('/api/templates').catch(() => []), []);
  const [f, setF] = useState<ReviewFilter>(NO_FILTER);
  const [pending, setPending] = useState(false);
  const [asking, setAsking] = useState(false);
  const [setup, setSetup] = useState<SetupTab | ''>('');
  const [busy, setBusy] = useState(false);
  const reload = () => (own.reload(), google.reload(), items.reload());

  if (!own.data) return <Spinner />;
  const all = mergeFeed(ownToFeed(own.data.requests), googleToFeed(google.data), itemsToFeed(items.data?.items));
  const shown = filterFeed(all, f);
  const sum = summarize(all);
  const sources = sourcesOf(all);
  const waiting = (own.data.requests as any[]).filter((r) => !r.rating);
  const starCount = (n: number) => all.filter((r) => r.rating === n).length;
  const narrowed = !!(f.source || f.stars || f.open);
  const fetchNew = async () => {
    setBusy(true);
    const jobs: Promise<unknown>[] = [];
    if (google.data?.configured) jobs.push(api.post('/api/google-reviews/sync'));
    for (const c of items.data?.summary ? ((await api.get<any>('/api/review-sources').catch(() => null))?.connections ?? []) : []) if (c.enabled && c.kind === 'api') jobs.push(api.post(`/api/review-sources/${c.id}/sync`));
    await Promise.allSettled(jobs);
    setBusy(false);
    toast(jobs.length ? 'Đã lấy đánh giá mới' : 'Chưa nối nguồn nào để lấy');
    reload();
  };

  return (
    <div className="rv2" data-tour="reviews">
      <header className="rv2-head">
        <div className="rv2-title">
          <h1>Đánh giá</h1>
          <p className="rv2-sum" data-tour="reviews-stats">
            {sum.average !== null ? (
              <>
                <span className="rv2-avg">
                  <span className="rv2-star" aria-hidden>
                    ★
                  </span>{' '}
                  {oneDec(sum.average)}
                </span>
                <span>{sum.count} đánh giá</span>
                {sum.trend !== null && sum.trend !== 0 && (
                  <span className={`rv2-trend ${sum.trend > 0 ? 'up' : 'down'}`} title="Điểm trung bình 30 ngày qua so với 30 ngày trước">
                    {sum.trend > 0 ? <TrendingUp size={14} aria-hidden /> : <TrendingDown size={14} aria-hidden />} {sum.trend > 0 ? '+' : '−'}
                    {oneDec(Math.abs(sum.trend))} trong 30 ngày
                  </span>
                )}
                {google.data?.rating != null && (
                  <span className="rv2-muted">
                    Google {oneDec(google.data.rating)} ★ ({google.data.total ?? 0})
                  </span>
                )}
              </>
            ) : (
              <span className="rv2-muted">Chưa có đánh giá nào</span>
            )}
          </p>
        </div>
        <div className="rv2-acts">
          <ActionMenu label="Thêm" tour="reviews-more" holds="reviews-widget">
            <button type="button" className="btn secondary" disabled={busy} onClick={fetchNew}>
              Lấy đánh giá mới
            </button>
            <button type="button" className="btn secondary" data-tour="reviews-widget" onClick={() => setSetup('widget')}>
              Widget &amp; mã QR
            </button>
            <button type="button" className="btn secondary" onClick={() => setSetup('video')}>
              Testimonial video
            </button>
            <button type="button" className="btn secondary" onClick={() => setSetup('ai')}>
              Giọng văn trả lời AI
            </button>
            <A to="settings/reviews" className="btn secondary">
              Liên kết công khai &amp; nội dung yêu cầu
            </A>
            <A to="reviews?view=full" className="btn secondary">
              Bản đầy đủ
            </A>
          </ActionMenu>
          <button type="button" className="btn secondary rv2-setup" aria-label="Cài đặt đánh giá" onClick={() => setSetup('sources')} data-tour="reviews-settings">
            <Settings2 size={16} aria-hidden /> <span>Cài đặt đánh giá</span>
          </button>
          <button type="button" className="btn" onClick={() => setAsking(true)} data-tour="reviews-request">
            Xin đánh giá
          </button>
        </div>
      </header>

      <div className="rv2-filters" data-tour="reviews-filters" role="toolbar" aria-label="Lọc đánh giá">
        <div className="rv2-chips">
          <button type="button" className="rv2-chip" aria-pressed={!f.source && !pending} onClick={() => (setF({ ...f, source: '' }), setPending(false))}>
            Tất cả <span>{all.length}</span>
          </button>
          {sources.map((s) => (
            <button key={s.id} type="button" className="rv2-chip" aria-pressed={f.source === s.id && !pending} onClick={() => (setF({ ...f, source: f.source === s.id ? '' : s.id }), setPending(false))}>
              {s.label} <span>{s.n}</span>
            </button>
          ))}
          <span className="rv2-sep" aria-hidden />
          <button type="button" className="rv2-chip" aria-pressed={f.open && !pending} onClick={() => (setF({ ...f, open: !f.open }), setPending(false))}>
            Chưa trả lời <span>{sum.open}</span>
          </button>
          {waiting.length > 0 && (
            <button type="button" className="rv2-chip" aria-pressed={pending} onClick={() => setPending(!pending)}>
              Chờ khách <span>{waiting.length}</span>
            </button>
          )}
        </div>
        {!pending && (
          <span className="rv2-stars-pick">
            <Select
              value={String(f.stars)}
              onChange={(v) => setF({ ...f, stars: Number(v) })}
              aria="Lọc theo số sao"
              options={[['0', 'Mọi số sao'], ...[5, 4, 3, 2, 1].map((n) => [String(n), `${n} sao (${starCount(n)})`] as [string, string])]}
            />
          </span>
        )}
      </div>

      <section className="rv2-feed" aria-label="Danh sách đánh giá" data-tour="reviews-list google-panel">
        {pending ? (
          <Waiting rows={waiting} />
        ) : shown.length ? (
          shown.map((r) => <ReviewCard key={r.key} r={r} cfg={cfg.data} templates={templates.data ?? []} onChanged={reload} />)
        ) : (
          <div className="rv2-empty">
            {narrowed ? (
              <>
                <p>Không có đánh giá khớp bộ lọc.</p>
                <button type="button" className="btn secondary" onClick={() => setF(NO_FILTER)}>
                  Bỏ lọc
                </button>
              </>
            ) : (
              <>
                <p>Chưa có đánh giá nào.</p>
                <button type="button" className="btn" onClick={() => setAsking(true)}>
                  Xin đánh giá
                </button>
                <p className="rv2-muted">
                  Hoặc tự động: mẫu quy trình <A to="workflows">“Sau lịch hẹn: xin đánh giá”</A>.
                </p>
              </>
            )}
          </div>
        )}
      </section>

      {asking && <RequestFlow onClose={() => setAsking(false)} onSent={reload} />}
      {setup && <ReviewSetup tab={setup} onTab={setSetup} widget={own.data.widget} cfg={cfg.data} onCfg={cfg.reload} onClose={() => (setSetup(''), reload())} />}
    </div>
  );
}

function Waiting({ rows }: { rows: any[] }) {
  return (
    <div className="rv2-wait">
      {rows.map((r) => (
        <div key={r.id} className="rv2-wait-row">
          <span className="rv2-av" aria-hidden>
            {initials(r.name || '?')}
          </span>
          <span className="rv2-wait-who">{r.contact_id ? <A to={`contacts/${r.contact_id}`}>{r.name || '—'}</A> : '—'}</span>
          <span className="rv2-muted">{r.channel === 'sms' ? 'SMS' : 'Email'}</span>
          <time className="rv2-muted">đã hỏi {dayMonth(r.created_at)}</time>
        </div>
      ))}
    </div>
  );
}

const isAi = (r: FeedReview, text: string) => (r.draftSource === 'ai' || r.draftSource === 'auto') && !!r.draft && text === r.draft;

function ReviewCard({ r, cfg, templates, onChanged }: { r: FeedReview; cfg: ReplyCfg | null | undefined; templates: any[]; onChanged: () => void }) {
  const [open, setOpen] = useState(!!r.draft && !r.reply);
  const [editing, setEditing] = useState(false);
  const who = r.author || 'Khách ẩn danh';
  const low = (r.rating ?? 5) <= 2;
  const removeReply = async () => confirmAsk('Xoá phản hồi trên Google?') && (await act(() => api.del(`/api/google-reviews/${r.id}/reply`), 'Đã xoá phản hồi')) && onChanged();
  const dropDraft = async () => {
    const ok = r.kind === 'own' ? await act(() => api.patch(`/api/reviews/${r.id}`, { reply_draft: '' })) : await act(() => api.del(`/api/${r.kind === 'google' ? 'google-reviews' : 'review-items'}/${r.id}/reply-draft`));
    if (ok) (setOpen(false), onChanged());
  };
  return (
    <article className={`rv2-card${low ? ' low' : ''}`}>
      <span className="rv2-av" aria-hidden>
        {initials(who)}
      </span>
      <div className="rv2-main">
        <div className="rv2-top">
          <strong className="rv2-who">
            {r.contactId ? (
              <A to={`contacts/${r.contactId}`}>{who}</A>
            ) : r.authorUrl ? (
              <a href={r.authorUrl} target="_blank" rel="noopener noreferrer">
                {who}
              </a>
            ) : (
              who
            )}
          </strong>
          <span className={`rv2-src s-${r.source}`}>{r.sourceLabel}</span>
          <time className="rv2-muted">{dayMonth(r.at)}</time>
          <span className="rv2-grow" />
          <CardMenu r={r} onEdit={() => (setEditing(true), setOpen(true))} onRemove={removeReply} onDrop={dropDraft} onChanged={onChanged} />
        </div>
        <div className="rv2-stars" role="img" aria-label={r.rating ? `${r.rating} trên 5 sao` : 'Không chấm sao'}>
          {starLine(r.rating)}
        </div>
        {r.title && <strong className="rv2-ttl">{r.title}</strong>}
        {r.text ? <p className="rv2-text">{r.text}</p> : <p className="rv2-text rv2-muted">(chỉ chấm sao)</p>}
        {r.reply && !editing ? (
          <div className="rv2-reply">
            <small>
              Phản hồi của bạn{r.replyAt ? ` · ${dayMonth(r.replyAt)}` : ''}
              {r.kind === 'own' ? ` · đã gửi qua ${r.channel === 'sms' ? 'SMS' : 'email'}` : ''}
            </small>
            <p>{r.reply}</p>
          </div>
        ) : open ? (
          <ReplyBox r={r} cfg={cfg} templates={templates} initial={editing ? r.reply : r.draft} onClose={() => (setOpen(false), setEditing(false))} onChanged={() => (setEditing(false), onChanged())} />
        ) : (
          <button type="button" className="rv2-reply-open" data-tour-holds="review-suggest" onClick={() => setOpen(true)}>
            Viết phản hồi…
          </button>
        )}
      </div>
    </article>
  );
}

function CardMenu({ r, onEdit, onRemove, onDrop, onChanged }: { r: FeedReview; onEdit: () => void; onRemove: () => void; onDrop: () => void; onChanged: () => void }) {
  const entries: React.ReactNode[] = [];
  if (r.contactId)
    entries.push(
      <A key="c" to={`contacts/${r.contactId}`} className="btn secondary">
        Mở hồ sơ khách
      </A>,
    );
  if (r.link)
    entries.push(
      <a key="l" className="btn secondary" href={r.link} target="_blank" rel="noopener noreferrer">
        Xem trên {r.sourceLabel}
      </a>,
    );
  if (r.kind === 'own')
    entries.push(
      <button key="p" type="button" className="btn secondary" onClick={async () => (await act(() => api.patch(`/api/reviews/${r.id}`, { public: !r.public }), r.public ? 'Đã ẩn khỏi widget' : 'Đã hiện trên widget')) && onChanged()}>
        {r.public ? '✓ Đang hiện trên widget' : 'Hiện trên widget'}
      </button>,
    );
  if (r.kind === 'google' && r.direct && r.reply)
    entries.push(
      <button key="e" type="button" className="btn secondary" onClick={onEdit}>
        Sửa phản hồi
      </button>,
      <button key="d" type="button" className="btn secondary" onClick={onRemove}>
        Xoá phản hồi
      </button>,
    );
  if (r.draft && !r.reply)
    entries.push(
      <button key="x" type="button" className="btn secondary" onClick={onDrop}>
        Bỏ bản nháp
      </button>,
    );
  if (!entries.length) return null;
  return (
    <span className="rv2-more">
      <ActionMenu label={`Thao tác cho đánh giá của ${r.author || 'khách'}`} tour="review-more">
        {entries}
      </ActionMenu>
    </span>
  );
}

const base = (r: FeedReview) => (r.kind === 'own' ? 'reviews' : r.kind === 'google' ? 'google-reviews' : 'review-items');

function ReplyBox({ r, cfg, templates, initial, onClose, onChanged }: { r: FeedReview; cfg: ReplyCfg | null | undefined; templates: any[]; initial: string; onClose: () => void; onChanged: () => void }) {
  const [text, setText] = useState(initial);
  const [tone, setTone] = useState('');
  const [busy, setBusy] = useState('');
  const [aiDraft, setAiDraft] = useState(isAi(r, initial));
  const off = cfg ? cfg.ai_problem : 'Trợ lý AI chưa sẵn sàng';
  const suggest = async () => {
    if (text.trim() && !confirmAsk('Thay chữ đang viết bằng gợi ý mới của AI?')) return;
    setBusy('ai');
    const res = await act(() => api.post<any>(`/api/${base(r)}/${r.id}/suggest-reply`, { tone: tone || cfg?.tone }));
    setBusy('');
    if (res?.text) (setText(res.text), setAiDraft(true));
  };
  const send = async () => {
    setBusy('send');
    const t = text.trim();
    const res =
      r.kind === 'own'
        ? await act(() => api.post(`/api/reviews/${r.id}/reply`, { text: t }), 'Đã gửi phản hồi cho khách')
        : r.kind === 'google'
          ? await act(() => api.post(`/api/google-reviews/${r.id}/reply`, { comment: t }), 'Đã đăng phản hồi lên Google')
          : await act(() => api.post(`/api/review-items/${r.id}/reply`, { text: t }), `Đã đăng phản hồi lên ${r.sourceLabel}`);
    setBusy('');
    if (res) onChanged();
  };
  const saveDraft = async (quiet = false) => {
    const t = text.trim();
    if (!t) return false;
    const res = r.kind === 'own' ? await act(() => api.patch(`/api/reviews/${r.id}`, { reply_draft: t }), quiet ? undefined : 'Đã lưu nháp') : await act(() => api.put(`/api/${base(r)}/${r.id}/reply-draft`, { text: t }), quiet ? undefined : 'Đã lưu nháp');
    return !!res;
  };
  // Platforms without a reply API here: keep the draft, copy the text and open the review there.
  const copyOpen = async () => {
    await saveDraft(true);
    await navigator.clipboard?.writeText(text).then(
      () => toast(`Đã chép phản hồi – dán vào ${r.sourceLabel}`),
      () => undefined,
    );
    window.open(r.replyLink, '_blank', 'noopener');
    onChanged();
  };
  const pickTemplate = (id: string) => {
    const tpl = templates.find((x) => x.id === id);
    if (!tpl) return;
    const body = fillTemplate(templateText(tpl), r.author);
    setText(text.trim() ? `${text.trimEnd()}\n\n${body}` : body);
    setAiDraft(false);
  };
  return (
    <div className="rv2-box">
      {aiDraft && text === initial && <span className="rv2-ai-note">Bản nháp AI – đọc lại trước khi gửi</span>}
      <textarea
        value={text}
        onChange={(e) => (setText(e.target.value), setAiDraft(false))}
        rows={3}
        placeholder={r.kind === 'own' ? `Viết phản hồi gửi ${r.author || 'khách'}…` : `Viết phản hồi công khai trên ${r.sourceLabel}…`}
        aria-label="Nội dung phản hồi"
        autoFocus={!initial}
      />
      <div className="rv2-tools">
        <button type="button" className="btn secondary rv2-ai" data-tour="review-suggest" disabled={!!busy || !!off} title={off ?? 'AI viết nháp theo giọng văn của doanh nghiệp – bạn đọc lại rồi gửi'} onClick={suggest}>
          <Sparkles size={15} aria-hidden /> {busy === 'ai' ? 'Đang viết…' : 'Gợi ý bằng AI'}
        </button>
        {cfg && !off && (
          <select className="rv2-mini" value={tone || cfg.tone} onChange={(e) => setTone(e.target.value)} aria-label="Giọng điệu gợi ý">
            {cfg.tones.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        )}
        {templates.length > 0 && (
          <select className="rv2-mini" value="" onChange={(e) => pickTemplate(e.target.value)} aria-label="Chèn mẫu trả lời">
            <option value="">Mẫu trả lời…</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
        <span className="rv2-grow" />
        <button type="button" className="rv2-icon" aria-label="Đóng ô phản hồi" onClick={onClose}>
          <X size={16} />
        </button>
        {r.direct ? (
          <button type="button" className="btn" disabled={!text.trim() || !!busy} onClick={send}>
            {busy === 'send' ? 'Đang gửi…' : r.kind === 'own' ? 'Gửi cho khách' : 'Đăng phản hồi'}
          </button>
        ) : (
          <>
            <button type="button" className="btn secondary" disabled={!text.trim() || !!busy} onClick={async () => (await saveDraft()) && onChanged()}>
              Lưu nháp
            </button>
            {r.replyLink && (
              <button type="button" className="btn" disabled={!text.trim() || !!busy} onClick={copyOpen}>
                Chép &amp; mở {r.sourceLabel}
              </button>
            )}
          </>
        )}
      </div>
      {off && cfg && (
        <small className="rv2-muted">
          {off} <A to="settings/ai">Cài đặt AI</A>
        </small>
      )}
    </div>
  );
}
