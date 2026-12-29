import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, Clapperboard, Download, ExternalLink, FileText, Link2, MoreHorizontal, Paperclip, RefreshCw, Send, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { ago, api, currentLocation } from '../api';
import { ownWords } from '../single-business';
import { useSession } from '../session';
import { BASE, act, confirmDialog, navigate, pressable, toast, toastError, useLoad } from '../ui';
import { lazyPages } from '../lazy';
import { Pop } from './DealTable';
import { A, Head, St, dayMonth } from './parts';
import {
  FORMATS,
  FRAMINGS,
  HOOKS,
  LAYOUTS,
  LENGTHS,
  SUBTITLES,
  captionOf,
  hoursText,
  isRunning,
  isUrl,
  isYoutube,
  labelOf,
  limitOf,
  localInput,
  originText,
  rangeText,
  scoreTone,
  sizeText,
  stageText,
  stateOf,
  summary,
  tagsText,
  tomorrowTen,
  type Clip,
  type Job,
  type Studio,
} from './video-model';
import './deals.css';
import './content-studio.css';
import './video-home.css';

// The former page's parts, loaded only when their tab opens (they keep their own chunks; the page-wide translation shows them in Vietnamese).
const { Recycling, Autopilot } = lazyPages(() => import('../pages/VideoRecycle'), 'Recycling', 'Autopilot');
const { YoutubeStudio, UgcStudio } = lazyPages(() => import('../pages/VideoStudio'), 'YoutubeStudio', 'UgcStudio');

/**
 * Video Studio of shell v2 (`video-studio[/…]`): a long video becomes AI-picked 9:16 shorts (OpenShorts), people review them
 * and send them to the Social Planner. Three blocks: the calm input on top ("Dán link video hoặc tải lên", options folded),
 * the videos as cards (thumbnail, đang xử lý / sẵn sàng / đã đăng, number of clips) and – small tabs – "Tái chế nội dung" and
 * "Tự động". Opening a video shows its shorts in a 9:16 grid; a side panel holds caption, the time range, Duyệt / Bỏ and
 * "Lên lịch đăng". YouTube Studio and AI Shorts sit in ⋯. Not connected: one friendly empty state. Classic page: `?view=full`.
 */

const mediaSrc = (url: string, extra = '') => `${url}?locationId=${encodeURIComponent(currentLocation())}${extra}`;
const clipSrc = (c: Clip, extra = '') => mediaSrc(c.video_url, `&v=${encodeURIComponent(c.updated_at)}${extra}`);

function usePoll(active: boolean, reload: () => unknown, ms = 4000) {
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void reload(), ms);
    return () => clearInterval(t);
  }, [active, reload, ms]);
}

function Loading() {
  return <div className="ct-wait" aria-busy="true" />;
}

const TABS: [string, string][] = [
  ['', 'Video'],
  ['recycling', 'Tái chế nội dung'],
  ['autopilot', 'Tự động'],
];

export function VideoHome({ path = [] }: { path?: string[] }) {
  const session = useSession();
  const st = useLoad(() => api.get<Studio>('/api/video-studio'), []);
  const [sub] = path;
  const tool = sub === 'youtube' || sub === 'ugc' ? sub : null;
  const tab = sub === 'recycling' || sub === 'autopilot' ? sub : '';
  const jobId = sub && !tool && !tab ? sub : undefined;
  const jobs = useLoad(() => api.get<Job[]>('/api/video-studio/jobs?clips=1'), []);
  const running = !!jobs.data?.some(isRunning);
  usePoll(running && !jobId, jobs.reload);
  const [menu, setMenu] = useState(false);
  const admin = session.user.role === 'admin';

  if (st.error) return <p className="t2-empty">{st.error}</p>;
  const s = st.data;
  if (!s) return <Loading />;
  if (!s.configured) return <NotConnected admin={admin} />;
  if (jobId) return <JobView key={jobId} id={jobId} studio={s} onChanged={jobs.reload} />;

  const list = jobs.data ?? [];
  return (
    <div className="s2-today vh-page">
      <Head
        title="Video Studio"
        actions={
          <span className="ct-rel">
            <button className="icon-btn" aria-label="Thêm thao tác" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <MoreHorizontal size={18} />
            </button>
            {menu && (
              <Pop right onClose={() => setMenu(false)}>
                <button onClick={() => (setMenu(false), navigate('video-studio/youtube'))}>YouTube Studio: tiêu đề, mô tả, thumbnail</button>
                {s.features.ai_shorts && <button onClick={() => (setMenu(false), navigate('video-studio/ugc'))}>AI Short từ sản phẩm</button>}
                <button onClick={() => (setMenu(false), navigate('social'))}>Mở Social Planner</button>
                {admin && <button onClick={() => (setMenu(false), navigate('agency/integrations/setup'))}>Thiết lập OpenShorts</button>}
                <button onClick={() => (location.href = `${BASE}/video-studio${sub ? `/${sub}` : ''}?view=full`)}>Mở bản đầy đủ</button>
              </Pop>
            )}
          </span>
        }
      >
        {jobs.data ? summary(list) || 'Video dài thành video ngắn 9:16 do AI chọn' : ' '}
      </Head>
      {s.error && <p className="vh-warn">OpenShorts báo lỗi: {s.error}</p>}

      {tool ? (
        <section className="vh-tool">
          <A to="video-studio" className="vh-back">
            <ArrowLeft size={15} /> Video Studio
          </A>
          <h2>{tool === 'youtube' ? 'YouTube Studio' : 'AI Short từ sản phẩm'}</h2>
          <Suspense fallback={<Loading />}>{tool === 'youtube' ? <YoutubeStudio studio={s} /> : <UgcStudio studio={s} />}</Suspense>
        </section>
      ) : (
        <>
          {tab === '' && <NewVideo studio={s} onCreated={jobs.reload} />}
          <div className="c2-bar vh-bar">
            <div className="c2-tabs" role="tablist" aria-label="Video Studio">
              {TABS.map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} data-tour={k ? `tab-${k}` : undefined} onClick={() => navigate(k ? `video-studio/${k}` : 'video-studio')}>
                  {l}
                  {k === '' && jobs.data ? <span className="num">{list.length}</span> : null}
                </button>
              ))}
            </div>
          </div>
          {tab === '' &&
            (!jobs.data ? (
              <Loading />
            ) : list.length ? (
              <div className="vh-grid" data-tour="vs-jobs">
                {list.map((j) => (
                  <VideoCard key={j.id} j={j} />
                ))}
              </div>
            ) : (
              <p className="t2-empty" data-tour="vs-jobs">Chưa có video nào. Dán link hoặc tải video lên – AI sẽ tìm những khoảnh khắc hay nhất.</p>
            ))}
          {tab === 'recycling' && <RecycleTab jobs={list} loading={!jobs.data} />}
          {tab === 'autopilot' && (
            <Suspense fallback={<Loading />}>
              <div className="vh-classic">
                <Autopilot publicBase={s.public_base} layouts={LAYOUTS} subtitles={SUBTITLES} />
              </div>
            </Suspense>
          )}
        </>
      )}
    </div>
  );
}

// --- chưa kết nối -----------------------------------------------------------------------------------

function NotConnected({ admin }: { admin: boolean }) {
  return (
    <div className="s2-today vh-page">
      <Head title="Video Studio">Video dài thành video ngắn 9:16 do AI chọn</Head>
      <div className="vh-empty">
        <span className="vh-empty-ic">
          <Clapperboard size={28} />
        </span>
        <h2>Chưa kết nối OpenShorts</h2>
        <p>Video Studio cắt video qua OpenShorts – tự host cạnh AI Funnel hoặc dùng openshorts.app.</p>
        {admin ? (
          <A to="agency/integrations/setup" className="btn">
            Kết nối OpenShorts
          </A>
        ) : (
          <p className="vh-muted">{ownWords('Agency sẽ thiết lập trong mục Tích hợp.')}</p>
        )}
      </div>
    </div>
  );
}

// --- ô nhập -----------------------------------------------------------------------------------------

function NewVideo({ studio, onCreated }: { studio: Studio; onCreated: () => void }) {
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [o, setO] = useState({ clips: '', length: '', layout: 'auto', subtitles: 'default', hook: true, hook_style: 'pill', dub_language: '', format: 'vertical' });
  const [opts, setOpts] = useState(false);
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const set = (p: Partial<typeof o>) => setO((x) => ({ ...x, ...p }));
  const ytBlocked = !file && !studio.youtube_urls && isYoutube(url);
  const ready = rights && (file ? true : isUrl(url)) && !ytBlocked;
  const take = (f?: File | null) => {
    if (!f) return;
    if (f.size > studio.max_upload_mb * 1024 * 1024) return toastError(`Tệp lớn hơn ${sizeText(studio.max_upload_mb)}`);
    setFile(f);
    setUrl('');
  };
  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      let upload_id: string | undefined;
      if (file) {
        setProgress(0);
        const { uploadVideo } = await import('../pages/VideoStudio');
        upload_id = await uploadVideo(file, setProgress);
      }
      const [min_seconds, max_seconds] = o.length ? o.length.split('-').map(Number) : [undefined, undefined];
      const { length: _len, ...rest } = o;
      await api.post('/api/video-studio/jobs', { url: file ? undefined : url.trim(), upload_id, title: title.trim() || undefined, options: { ...rest, min_seconds, max_seconds, clips: o.clips ? Number(o.clips) : undefined, dub_language: o.dub_language || undefined } });
      toast(file ? 'Đã tải lên – OpenShorts bắt đầu cắt' : 'Đã bắt đầu tạo video ngắn');
      setUrl('');
      setFile(null);
      setTitle('');
      onCreated();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };
  const optCount = [o.clips, o.length, o.layout !== 'auto', o.subtitles !== 'default', o.format !== 'vertical', o.hook_style !== 'pill', !o.hook, o.dub_language, title].filter(Boolean).length;
  const note = `${studio.mode === 'hosted' ? 'Chạy trên openshorts.app: khoảng 1 phút cho mỗi 8 phút video.' : 'Chạy trên máy chủ của bạn: khoảng 5–8 phút cho mỗi 8 phút video.'}${studio.retention_hours ? ` Clip được giữ ${hoursText(studio.retention_hours)} trong OpenShorts.` : ''}`;
  return (
    <section className="vh-new" aria-label="Video mới" data-tour="vs-new">
      <div
        className={`vh-box${over ? ' over' : ''}`}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files?.[0]);
        }}
      >
        <div className="vh-input">
          {file ? (
            <span className="vh-file">
              <Upload size={16} />
              <b>{file.name}</b>
              <small>{(file.size / 1024 / 1024).toFixed(1)} MB</small>
              <button className="icon-btn" aria-label="Bỏ tệp" onClick={() => setFile(null)}>
                <X size={15} />
              </button>
            </span>
          ) : (
            <>
              <Link2 size={17} className="vh-input-ic" />
              <input value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void submit()} inputMode="url" placeholder="Dán link video hoặc tải lên" aria-label="Link video" />
            </>
          )}
          <label className="btn secondary vh-up" title={`MP4, MOV, WebM, MKV – tối đa ${sizeText(studio.max_upload_mb)}`}>
            <Paperclip size={15} /> <span>Tải lên</span>
            <input type="file" hidden accept="video/*,.mkv,.mov,.m4v" onChange={(e) => take(e.target.files?.[0])} />
          </label>
        </div>
        <div className="vh-row">
          <label className="ns-check vh-rights" data-tour="vs-rights">
            <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} /> Tôi có quyền với video này
          </label>
          <button className={`ns-optbtn${opts ? ' on' : ''}`} aria-expanded={opts} onClick={() => setOpts(!opts)}>
            Tuỳ chọn{optCount ? ` · ${optCount}` : ''} <ChevronDown size={14} />
          </button>
          <button className="btn vh-go" disabled={!ready || busy} onClick={submit}>
            <Sparkles size={15} /> {busy ? (progress !== null ? `Đang tải lên ${Math.round(progress * 100)}%` : 'Đang bắt đầu…') : 'Tạo video ngắn'}
          </button>
        </div>
        {progress !== null && (
          <div className="vh-prog" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${Math.max(2, progress * 100)}%` }} />
          </div>
        )}
        {ytBlocked && <p className="vh-bad">Bản OpenShorts này không nhận link YouTube – hãy tải tệp lên.</p>}
        {opts && (
          <div className="ns-opts">
            <label className="ns-f ns-wide">
              <span>Tiêu đề (không bắt buộc)</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ví dụ: Livestream khoá học tháng 12" />
            </label>
            <label className="ns-f">
              <span>Số clip</span>
              <select value={o.clips} onChange={(e) => set({ clips: e.target.value })}>
                <option value="">AI quyết định</option>
                {Array.from({ length: 10 }, (_, i) => (
                  <option key={i} value={String(i + 1)}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <label className="ns-f">
              <span>Phụ đề</span>
              <select value={o.subtitles} onChange={(e) => set({ subtitles: e.target.value })}>
                {Object.entries(studio.subtitle_styles).map(([k, l]) => (
                  <option key={k} value={k}>
                    {labelOf(SUBTITLES, k, l)}
                  </option>
                ))}
              </select>
            </label>
            <label className="ns-f">
              <span>Độ dài clip</span>
              <select value={o.length} onChange={(e) => set({ length: e.target.value })}>
                {LENGTHS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="ns-f">
              <span>Bố cục</span>
              <select value={o.layout} onChange={(e) => set({ layout: e.target.value })}>
                {Object.entries(studio.layouts).map(([k, l]) => (
                  <option key={k} value={k}>
                    {labelOf(LAYOUTS, k, l)}
                  </option>
                ))}
              </select>
            </label>
            <label className="ns-f">
              <span>Khung hình</span>
              <select value={o.format} onChange={(e) => set({ format: e.target.value })}>
                {Object.entries(studio.formats).map(([k, l]) => (
                  <option key={k} value={k}>
                    {labelOf(FORMATS, k, l)}
                  </option>
                ))}
              </select>
            </label>
            <label className="ns-f">
              <span>Kiểu chữ mở đầu (hook)</span>
              <select value={o.hook_style} onChange={(e) => set({ hook_style: e.target.value })}>
                {Object.entries(studio.hook_styles).map(([k, l]) => (
                  <option key={k} value={k}>
                    {labelOf(HOOKS, k, l)}
                  </option>
                ))}
              </select>
            </label>
            <label className="ns-check ns-wide">
              <input type="checkbox" checked={o.hook} onChange={(e) => set({ hook: e.target.checked })} /> Hiện chữ mở đầu trong vài giây đầu
            </label>
            {studio.dubbing ? (
              <label className="ns-f">
                <span>Lồng tiếng AI (ElevenLabs)</span>
                <select value={o.dub_language} onChange={(e) => set({ dub_language: e.target.value })}>
                  <option value="">Không – giữ tiếng gốc</option>
                  {Object.entries(studio.languages).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <small className="ns-wide ns-note">{ownWords('OpenShorts tự nhận ngôn ngữ của video. Lồng tiếng AI cần khoá ElevenLabs (Agency → Tích hợp).')}</small>
            )}
            <small className="ns-wide ns-note">{note}</small>
          </div>
        )}
      </div>
    </section>
  );
}

// --- thẻ video --------------------------------------------------------------------------------------

function Poster({ clip, label }: { clip?: Clip; label?: string }) {
  if (clip?.thumb_url) return <img className="vh-media" src={mediaSrc(clip.thumb_url)} alt="" loading="lazy" />;
  if (clip && !clip.pending) return <video className="vh-media" src={clipSrc(clip, '#t=1')} preload="metadata" muted playsInline aria-label={label} />;
  return (
    <span className="vh-ph">
      <Clapperboard size={22} />
    </span>
  );
}

function VideoCard({ j }: { j: Job }) {
  const st = stateOf(j);
  const running = isRunning(j);
  const first = j.clips?.[0];
  const origin = originText(j.origin);
  return (
    <article className={`vh-card${running ? ' run' : ''}`} {...pressable(() => navigate(`video-studio/${j.id}`))} aria-label={j.title}>
      <div className="vh-thumb">
        <Poster clip={first} label={j.title} />
        {j.clips_count > 0 && <span className="vh-count">{j.clips_count} clip</span>}
      </div>
      <div className="vh-cbody">
        <b className="vh-ctitle">{j.title}</b>
        <div className="vh-cmeta">
          <St s={st} />
          <span>
            {dayMonth(j.created_at)}
            {origin ? ` · ${origin}` : ''}
          </span>
        </div>
        {running && (
          <div className="vh-prog" aria-label={stageText(j.stage)}>
            <i style={{ width: `${Math.max(3, Math.min(100, j.progress))}%` }} />
          </div>
        )}
        {(running || j.status === 'confirm') && <small className="vh-muted">{stageText(j.stage)}</small>}
        {j.status === 'failed' && j.error && <small className="vh-bad vh-clamp">{j.error}</small>}
      </div>
    </article>
  );
}

// --- tái chế ----------------------------------------------------------------------------------------

function RecycleTab({ jobs, loading }: { jobs: Job[]; loading: boolean }) {
  const done = jobs.filter((j) => j.kind === 'clips' && j.status === 'completed');
  const [pick, setPick] = useState<string>('');
  const cur = done.find((j) => j.id === pick) ?? done[0];
  if (loading) return <Loading />;
  if (!cur) return <p className="t2-empty">Tái chế dùng video đã cắt xong. Khi có video sẵn sàng, AI sẽ viết blog, newsletter, bài mạng xã hội… từ nội dung của nó.</p>;
  return (
    <section className="vh-recycle">
      <div className="dl-chips vh-chips" role="group" aria-label="Chọn video">
        {done.map((j) => (
          <button key={j.id} className="dl-chip" aria-pressed={j.id === cur.id} onClick={() => setPick(j.id)}>
            {j.title}
          </button>
        ))}
      </div>
      <Suspense fallback={<Loading />}>
        <div className="vh-classic">
          <Recycling key={cur.id} job={cur} />
        </div>
      </Suspense>
    </section>
  );
}

// --- xem lại một video ------------------------------------------------------------------------------

function JobView({ id, studio, onChanged }: { id: string; studio: Studio; onChanged: () => void }) {
  const job = useLoad(() => api.get<Job>(`/api/video-studio/jobs/${id}`), [id]);
  const j = job.data;
  const running = !!j && (isRunning(j) || !!j.clips?.some((c) => c.pending));
  usePoll(running, job.reload);
  const params = useMemo(() => new URLSearchParams(location.search), []);
  const [view, setView] = useState(params.get('tab') === 'recycling' ? 'recycling' : 'clips');
  const [openId, setOpenId] = useState<string | null>(params.get('clip'));
  const [menu, setMenu] = useState(false);
  const switchView = (v: string) => {
    setView(v);
    history.replaceState(history.state, '', v === 'recycling' ? `${location.pathname}?tab=recycling` : location.pathname);
  };
  // Still frames for newsletters (captured once in the browser, stored by AI Funnel) – as the former page did.
  useEffect(() => {
    const missing = (j?.clips ?? []).filter((c) => !c.thumb_url && !c.pending);
    if (!missing.length) return;
    void import('../pages/VideoRecycle').then(({ captureThumb }) => missing.forEach((c) => captureThumb(c.id, clipSrc(c))));
  }, [j?.clips?.map((c) => `${c.id}${c.thumb_url ? 1 : 0}`).join()]);

  if (job.error)
    return (
      <div className="s2-today vh-page">
        <A to="video-studio" className="vh-back">
          <ArrowLeft size={15} /> Tất cả video
        </A>
        <p className="t2-empty">{job.error}</p>
      </div>
    );
  if (!j) return <Loading />;
  const clips = j.clips ?? [];
  const open = clips.find((c) => c.id === openId) ?? null;
  const done = j.kind === 'clips' && j.status === 'completed';
  const opts = j.options ?? {};
  const refresh = async () => {
    setMenu(false);
    const r = await act(() => api.post<Job>(`/api/video-studio/jobs/${id}/refresh`));
    if (r) job.setData(r);
  };
  const confirmLow = async () => {
    const r = await act(() => api.post<Job>(`/api/video-studio/jobs/${id}/confirm`), 'Đã bắt đầu xử lý');
    if (r) job.setData(r);
  };
  const remove = async () => {
    setMenu(false);
    if (!(await confirmDialog('Xoá video và các clip khỏi Video Studio? Bài đã lên lịch vẫn còn trong Social Planner.', { confirm: 'Xoá', danger: true }))) return;
    if (await act(() => api.del(`/api/video-studio/jobs/${id}`), 'Đã xoá')) {
      onChanged();
      navigate('video-studio');
    }
  };
  const source = j.source_type === 'ugc' ? 'AI Short' : j.source_type === 'upload' ? j.source_name : null;
  const meta = [
    source,
    ago(j.created_at),
    j.kind === 'clips' ? labelOf(LAYOUTS, opts.layout ?? 'auto', 'Tự động') : '',
    j.kind === 'clips' ? `Phụ đề: ${labelOf(SUBTITLES, opts.subtitles ?? 'default', 'Mặc định')}` : '',
    opts.dub_language ? `lồng tiếng: ${opts.dub_language}` : '',
    originText(j.origin),
  ].filter(Boolean);

  return (
    <div className="s2-today vh-page">
      <A to="video-studio" className="vh-back">
        <ArrowLeft size={15} /> Tất cả video
      </A>
      <header className="t2-head vh-jhead">
        <div>
          <h1>{j.title}</h1>
          <p>
            <St s={stateOf(j)} />
            <span className="vh-muted">{meta.join(' · ')}</span>
          </p>
        </div>
        <div className="t2-acts">
          <span className="ct-rel">
            <button className="icon-btn" aria-label="Thêm thao tác" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <MoreHorizontal size={18} />
            </button>
            {menu && (
              <Pop right onClose={() => setMenu(false)}>
                {j.source_type === 'url' && j.source_url && <button onClick={() => (setMenu(false), window.open(j.source_url!, '_blank', 'noopener,noreferrer'))}>Mở video gốc</button>}
                {['queued', 'processing'].includes(j.status) && <button onClick={refresh}>Lấy trạng thái ngay</button>}
                <button className="pj-danger" onClick={remove}>
                  Xoá video
                </button>
              </Pop>
            )}
          </span>
        </div>
      </header>

      {isRunning(j) && (
        <div className="vh-stage">
          <div className="vh-prog">
            <i style={{ width: `${Math.max(3, Math.min(100, j.progress))}%` }} />
          </div>
          <small className="vh-muted">{stageText(j.stage)} · tự cập nhật</small>
        </div>
      )}
      {j.status === 'confirm' && (
        <p className="vh-warn">
          {stageText(j.stage)}
          <button className="btn small" onClick={confirmLow}>
            Vẫn xử lý
          </button>
        </p>
      )}
      {j.status === 'failed' && <p className="vh-warn bad">{j.error}</p>}

      {done && (
        <div className="c2-bar vh-bar">
          <div className="c2-tabs" role="tablist" aria-label="Video">
            <button role="tab" aria-selected={view === 'clips'} onClick={() => switchView('clips')}>
              Clip <span className="num">{clips.length}</span>
            </button>
            <button role="tab" aria-selected={view === 'recycling'} onClick={() => switchView('recycling')}>
              Tái chế nội dung
            </button>
          </div>
        </div>
      )}

      {view === 'recycling' && done ? (
        <Suspense fallback={<Loading />}>
          <div className="vh-classic">
            <Recycling job={j} />
          </div>
        </Suspense>
      ) : clips.length ? (
        <div className="vh-clips">
          {clips.map((c) => (
            <ClipTile key={c.id} c={c} on={c.id === openId} onOpen={() => setOpenId(c.id)} />
          ))}
        </div>
      ) : (
        <p className="t2-empty">{isRunning(j) ? 'Clip đầu tiên sẽ hiện ở đây ngay khi OpenShorts cắt xong.' : j.status === 'failed' ? 'Không có clip.' : 'Chưa có clip.'}</p>
      )}

      {open && (
        <ClipPanel
          key={open.id}
          c={open}
          job={j}
          studio={studio}
          onClose={() => setOpenId(null)}
          onChanged={() => (job.reload(), onChanged())}
          onRemoved={() => {
            setOpenId(null);
            job.reload();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function ClipTile({ c, on, onOpen }: { c: Clip; on: boolean; onOpen: () => void }) {
  const tone = scoreTone(c.score);
  return (
    <article className={`vh-clip${on ? ' on' : ''}`} {...pressable(onOpen)} aria-label={c.title}>
      <div className="vh-916">
        <Poster clip={c} label={c.title} />
        {c.score !== null && (
          <span className={`vh-score ${tone}`} title={`Điểm lan truyền ${c.score}/100`}>
            {c.score}
          </span>
        )}
        {c.pending > 0 && <span className="vh-busy">Đang xử lý…</span>}
        {c.planned > 0 ? (
          <span className="vh-flag" title={`Đã lên lịch ${c.planned} lần`}>
            <Send size={12} />
          </span>
        ) : c.edited ? (
          <span className="vh-flag soft" title="Đã duyệt">
            <Check size={13} />
          </span>
        ) : null}
      </div>
      <b className="vh-ctitle">{c.title}</b>
      <small className="vh-muted">{c.duration ? `${Math.round(c.duration)} giây` : rangeText(c)}</small>
    </article>
  );
}

// --- bảng bên: duyệt một clip -------------------------------------------------------------------------

function ClipPanel({ c, job, studio, onClose, onChanged, onRemoved }: { c: Clip; job: Job; studio: Studio; onClose: () => void; onChanged: () => void; onRemoved: () => void }) {
  const box = useRef<HTMLElement>(null);
  const [title, setTitle] = useState(c.title);
  const [desc, setDesc] = useState(c.description ?? '');
  const [tags, setTags] = useState((c.hashtags ?? []).join(' '));
  const [mode, setMode] = useState<'' | 'plan'>('');
  const [menu, setMenu] = useState(false);
  const [fix, setFix] = useState(false);
  const [busy, setBusy] = useState(false);
  const dirty = title !== c.title || desc !== (c.description ?? '') || tagsText(tags) !== (c.hashtags ?? []).join(' ');
  const working = c.pending > 0;
  const close = useCallback(() => onClose(), [onClose]);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal, .ct-pop') && close();
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      back?.focus?.();
    };
  }, [close]);

  const approve = async () => {
    if (!title.trim()) return toastError('Tiêu đề không được trống');
    setBusy(true);
    const r = await act(() => api.patch(`/api/video-studio/clips/${c.id}`, { title, description: desc, hashtags: tags }), 'Đã duyệt');
    setBusy(false);
    if (r) onChanged();
  };
  const discard = async () => {
    if (!(await confirmDialog(`Bỏ clip “${c.title}”?`, { confirm: 'Bỏ clip', danger: true }))) return;
    if (await act(() => api.del(`/api/video-studio/clips/${c.id}`), 'Đã bỏ clip')) onRemoved();
  };
  const saveDoc = async () => {
    setMenu(false);
    if (await act(() => api.post(`/api/video-studio/clips/${c.id}/doc`), 'Đã lưu vào Tài liệu của dự án')) onChanged();
  };
  const flags = [c.planned ? `đã lên lịch ${c.planned} lần` : '', c.doc_saved ? 'đã lưu tài liệu' : '', c.edited && !c.planned ? 'đã duyệt' : ''].filter(Boolean);

  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel vh-panel" role="dialog" aria-modal="true" aria-label={c.title} tabIndex={-1} ref={box}>
        <header className="vh-ph-head">
          <div className="c2-who">
            <small>{c.score !== null ? `Điểm lan truyền ${c.score}/100` : 'Clip'}</small>
            {flags.length > 0 && <small className="vh-ok">{flags.join(' · ')}</small>}
          </div>
          <span className="ct-rel">
            <button className="icon-btn" aria-label="Thêm thao tác" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <MoreHorizontal size={18} />
            </button>
            {menu && (
              <Pop right onClose={() => setMenu(false)}>
                <a href={clipSrc(c, '&download=1')} download onClick={() => setMenu(false)}>
                  <Download size={14} /> Tải clip xuống
                </a>
                <button onClick={saveDoc}>
                  <FileText size={14} /> Lưu vào Tài liệu dự án
                </button>
              </Pop>
            )}
          </span>
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>

        {mode === 'plan' ? (
          <PlanForm c={{ ...c, title, description: desc, hashtags: tagsText(tags).split(' ').filter(Boolean) }} studio={studio} onBack={() => setMode('')} onDone={() => (setMode(''), onChanged())} />
        ) : (
          <>
            <div className="vh-player">
              <video src={clipSrc(c)} controls preload="metadata" playsInline />
              {working && <span className="vh-busy">Đang xử lý lại…</span>}
            </div>
            <dl className="vh-facts">
              <div>
                <dt>Đoạn trong video gốc</dt>
                <dd className="vh-range">{rangeText(c)}</dd>
              </div>
              {c.reason && (
                <div>
                  <dt>AI chọn vì</dt>
                  <dd>{c.reason}</dd>
                </div>
              )}
            </dl>
            {c.op_status === 'failed' && c.op_error && <p className="vh-bad">Xử lý lại lỗi: {c.op_error}</p>}

            <div className="vh-form">
              <label className="ns-f">
                <span>
                  Tiêu đề <em className={title.length > 100 ? 'vh-bad' : ''}>{title.length}/100</em>
                </span>
                <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label className="ns-f">
                <span>Caption</span>
                <textarea rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} />
              </label>
              <label className="ns-f">
                <span>Hashtag</span>
                <input value={tags} placeholder="#marketing #khoahoc" onChange={(e) => setTags(e.target.value)} />
              </label>
            </div>

            <div className="vh-acts vh-sticky">
              <button className="btn" disabled={busy || working || !studio.social} onClick={() => setMode('plan')} title={studio.social ? undefined : 'Chưa có Social Planner'}>
                <Send size={15} /> Lên lịch đăng
              </button>
              <button className="btn secondary" disabled={busy || working || !title.trim()} onClick={approve}>
                <Check size={15} /> {dirty ? 'Lưu & duyệt' : 'Duyệt'}
              </button>
              <button className="btn ghost vh-drop" disabled={busy || working} onClick={discard}>
                <Trash2 size={15} /> Bỏ
              </button>
            </div>

            {job.kind === 'clips' && job.status === 'completed' && (studio.features.subtitles || studio.dubbing || studio.features.rerender) && (
              <section className="vh-fix">
                <button className={`ns-optbtn${fix ? ' on' : ''}`} aria-expanded={fix} onClick={() => setFix(!fix)}>
                  <RefreshCw size={14} /> Xử lý lại (phụ đề, lồng tiếng, khung hình) <ChevronDown size={14} />
                </button>
                {fix && <Rework c={c} studio={studio} disabled={working} onDone={onChanged} />}
              </section>
            )}
          </>
        )}
      </aside>
    </>
  );
}

function Rework({ c, studio, disabled, onDone }: { c: Clip; studio: Studio; disabled: boolean; onDone: () => void }) {
  const [preset, setPreset] = useState('hormozi');
  const [lang, setLang] = useState('');
  const [framing, setFraming] = useState('full');
  const op = async (body: Record<string, unknown>, ok: string) => {
    if (await act(() => api.post(`/api/video-studio/clips/${c.id}/edit`, body), ok)) onDone();
  };
  return (
    <div className="vh-ops">
      <small className="vh-muted">Chạy trong OpenShorts; clip sẽ được thay khi xong.</small>
      {studio.features.subtitles && (
        <div className="vh-op">
          <select aria-label="Kiểu phụ đề" value={preset} onChange={(e) => setPreset(e.target.value)}>
            {SUBTITLES.filter((x) => x[0] !== 'off').map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <button className="btn small secondary" disabled={disabled} onClick={() => op({ op: 'subtitles', preset }, 'Đang đặt lại phụ đề')}>
            Đặt phụ đề
          </button>
        </div>
      )}
      {studio.dubbing && (
        <div className="vh-op">
          <select aria-label="Ngôn ngữ lồng tiếng" value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="">Chọn ngôn ngữ</option>
            {Object.entries(studio.languages).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <button className="btn small secondary" disabled={disabled || !lang} onClick={() => op({ op: 'dub', language: lang, subtitles: preset }, 'Đang lồng tiếng')}>
            Lồng tiếng
          </button>
        </div>
      )}
      {studio.features.rerender && (
        <div className="vh-op">
          <select aria-label="Khung hình" value={framing} onChange={(e) => setFraming(e.target.value)}>
            {FRAMINGS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <button className="btn small secondary" disabled={disabled} onClick={() => op({ op: 'framing', framing }, 'Đang đổi khung hình')}>
            Đổi khung hình
          </button>
        </div>
      )}
    </div>
  );
}

// --- lên lịch đăng (Social Planner) -------------------------------------------------------------------

interface Channel {
  id: string;
  name: string;
  label?: string;
  identifier?: string;
  video?: boolean;
  disabled?: boolean;
  limit?: number;
}

function PlanForm({ c, studio, onBack, onDone }: { c: Clip; studio: Studio; onBack: () => void; onDone: () => void }) {
  const social = useLoad(() => api.get<{ configured: boolean; channels: Channel[] }>('/api/social'), []);
  const channels = (social.data?.channels ?? []).filter((x) => x.video && !x.disabled);
  const [sel, setSel] = useState<string[]>([]);
  const [mode, setMode] = useState<'schedule' | 'now' | 'draft'>('schedule');
  const [when, setWhen] = useState(tomorrowTen);
  const [caption, setCaption] = useState(() => captionOf(c));
  const [ytTitle, setYtTitle] = useState(String(c.title).slice(0, 100));
  const [busy, setBusy] = useState(false);
  const chosen = channels.filter((x) => sel.includes(x.id));
  const limit = limitOf(chosen);
  const tooLong = caption.length > limit.limit;
  const hasYoutube = chosen.some((x) => x.identifier === 'youtube');
  const submit = async () => {
    if (mode === 'now' && !(await confirmDialog(`Đăng ngay lên ${chosen.map((x) => x.name).join(', ')}?`, { confirm: 'Đăng ngay' }))) return;
    setBusy(true);
    const r = await act(() => api.post(`/api/video-studio/clips/${c.id}/schedule`, { integration_ids: sel, type: mode, date: new Date(when).toISOString(), caption, title: ytTitle }));
    setBusy(false);
    if (r) {
      toast(mode === 'now' ? 'Đang đăng' : mode === 'draft' ? 'Đã lưu nháp trong Social Planner' : 'Đã lên lịch');
      onDone();
    }
  };
  return (
    <section className="vh-plan" aria-label="Lên lịch đăng">
      <button className="vh-back as-btn" onClick={onBack}>
        <ArrowLeft size={15} /> Quay lại clip
      </button>
      <h2>Lên lịch đăng</h2>
      {!social.data ? (
        <Loading />
      ) : !social.data.configured ? (
        <p className="t2-empty">{ownWords('Social Planner chưa được kết nối (Agency → Tích hợp → Postiz).')}</p>
      ) : (
        <>
          {!studio.public_base && <p className="vh-warn">Postiz lấy video từ AI Funnel – AI Funnel cần truy cập công khai qua https (PGHL_BASE_URL).</p>}
          <div className="ns-f">
            <span>Kênh</span>
            {channels.length ? (
              <div className="dl-chips">
                {channels.map((x) => {
                  const on = sel.includes(x.id);
                  return (
                    <button key={x.id} type="button" className="dl-chip" aria-pressed={on} title={x.label} onClick={() => setSel(on ? sel.filter((y) => y !== x.id) : [...sel, x.id])}>
                      {x.name}
                      {x.label ? <small className="vh-muted">&nbsp;{x.label}</small> : null}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="vh-muted">
                Chưa có kênh nhận video – kết nối YouTube, TikTok, Instagram… trong <A to="social">Social Planner</A>.
              </p>
            )}
          </div>
          {hasYoutube && (
            <label className="ns-f">
              <span>
                Tiêu đề YouTube <em>{ytTitle.length}/100</em>
              </span>
              <input value={ytTitle} maxLength={100} onChange={(e) => setYtTitle(e.target.value)} />
            </label>
          )}
          <label className="ns-f">
            <span>
              Nội dung{' '}
              <em className={tooLong ? 'vh-bad' : ''}>
                {caption.length}
                {Number.isFinite(limit.limit) ? `/${limit.limit} (${limit.label})` : ' ký tự'}
              </em>
            </span>
            <textarea rows={5} value={caption} onChange={(e) => setCaption(e.target.value)} />
          </label>
          <div className="vh-two">
            <label className="ns-f">
              <span>Khi nào</span>
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="schedule">Lên lịch</option>
                <option value="now">Đăng ngay</option>
                <option value="draft">Lưu nháp (duyệt trong Postiz)</option>
              </select>
            </label>
            {mode === 'schedule' && (
              <label className="ns-f">
                <span>Thời điểm</span>
                <input type="datetime-local" value={when} min={localInput(new Date())} onChange={(e) => setWhen(e.target.value)} />
              </label>
            )}
          </div>
          <div className="vh-acts">
            <button className="btn" disabled={busy || !sel.length || !caption.trim() || tooLong || !studio.public_base} onClick={submit}>
              <Send size={15} /> {mode === 'now' ? 'Đăng ngay' : mode === 'draft' ? 'Lưu nháp' : 'Lên lịch'}
            </button>
            <A to="social" className="btn ghost">
              <ExternalLink size={14} /> Social Planner
            </A>
          </div>
        </>
      )}
    </section>
  );
}
