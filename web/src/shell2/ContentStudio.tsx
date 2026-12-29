import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AudioLines, Check, ChevronDown, Copy, Download, Film, Image as ImageIcon, Mic, MoreHorizontal, Music, Paperclip, Pencil, Sparkles, X } from 'lucide-react';
import { api } from '../api';
import { serverText } from '../i18n';
import { BASE, Modal, act, confirmDialog, pressable, toast, useLoad } from '../ui';
import { lazyPages } from '../lazy';
import { connsFor, modelsFor, uploadInput, type Capability, type GenJob, type GenMeta } from '../pages/GenMediaKit';
import { Pop } from './DealTable';
import { A, Head, St, dayMonth } from './parts';
import { KINDS, KIND_LABEL, PLACEHOLDER, STATUS, canMake, capOfTab, copyText, costLine, draftOf, emptyDraft, errorText, inLibrary, isActive, jobBody, tabOfCap, usesOf, type Draft } from './content-studio-model';
import './deals.css';
import './content-studio.css';
// Rare windows of the former page, loaded only when opened so the page keeps its own chunk.
const { SocialModal, Templates } = lazyPages(() => import('../pages/KiStudio'), 'SocialModal', 'Templates');

/**
 * Nội dung AI of shell v2 (`ki-studio`, `ki-studio/<tab>`): three blocks – "Tạo mới" (kind, prompt, provider, model, the
 * rest folded under "Tuỳ chọn"), the library of what was made (cards, filter by kind) and the item's side panel (copy, edit,
 * "Dùng cho…" social post / e-mail or funnel / media library, download; rerun, variation, cancel and delete behind ⋯).
 * The own-provider HTTP templates and the link to the provider keys sit in ⋯ at the top. The former page stays at `?view=full`.
 * Data: the KI-Studio back end only – GET /api/genmedia/meta, /api/genmedia/jobs, /api/genmedia/voices, POST /api/genmedia/jobs,
 * /jobs/:id/rerun|cancel|library|social, DELETE /jobs/:id, POST /api/genmedia/inputs.
 */

const ICON: Record<Capability, typeof ImageIcon> = { image: ImageIcon, video: Film, audio_music: Music, audio_tts: AudioLines, stt: Mic };
const PAGE = 24;

type Ref = { file: string; name: string; url: string; mime: string };

export function ContentStudio({ tab }: { tab?: string }) {
  const meta = useLoad(() => api.get<GenMeta>('/api/genmedia/meta'), []);
  const [cap, setCapState] = useState<Capability>(() => capOfTab(tab));
  const [templates, setTemplates] = useState(tab === 'anbieter');
  const [menu, setMenu] = useState(false);
  const [filter, setFilter] = useState<Capability | ''>('');
  const [items, setItems] = useState<GenJob[] | null>(null);
  const [more, setMore] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ d: Draft; cap: Capability; n: number } | null>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  const setCap = (c: Capability) => {
    setCapState(c);
    history.replaceState(history.state, '', `${BASE}/ki-studio/${tabOfCap(c)}${location.search}`);
  };

  const load = useCallback(
    async (append?: string) => {
      const q = new URLSearchParams({ limit: String(PAGE) });
      if (filter) q.set('capability', filter);
      if (append) q.set('before', append);
      const rows = await api.get<GenJob[]>(`/api/genmedia/jobs?${q}`).catch(() => null);
      if (!rows) return;
      setMore(rows.length === PAGE);
      setItems((cur) => (append ? [...(cur ?? []), ...rows] : rows));
    },
    [filter],
  );
  useEffect(() => void load(), [load]);
  // While something is being made, look again every 3 s.
  const running = (items ?? []).some(isActive);
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(async () => {
      const ids = (items ?? []).filter(isActive).map((j) => j.id);
      const fresh = await Promise.all(ids.map((id) => api.get<GenJob>(`/api/genmedia/jobs/${id}`).catch(() => null)));
      setItems((cur) => (cur ?? []).map((j) => fresh.find((f) => f?.id === j.id) ?? j));
    }, 3000);
    return () => clearTimeout(t);
  }, [running, items]);

  const added = (j: GenJob) => {
    if (!filter || filter === j.capability) setItems((cur) => [j, ...(cur ?? [])]);
  };
  const changed = (j: GenJob) => setItems((cur) => (cur ?? []).map((x) => (x.id === j.id ? j : x)));
  const removed = (id: string) => (setItems((cur) => (cur ?? []).filter((x) => x.id !== id)), setOpenId(null));
  const edit = (j: GenJob) => {
    setOpenId(null);
    setCap(j.capability);
    setDraft({ d: draftOf(j), cap: j.capability, n: Date.now() });
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      promptRef.current?.focus();
    });
    toast('Đã đưa thiết lập vào ô Tạo mới');
  };

  const list = items ?? [];
  const open = list.find((j) => j.id === openId) ?? null;
  const busy = list.filter(isActive).length;

  return (
    <div className="s2-today ns-page">
      <Head
        title="Nội dung AI"
        actions={
          <span className="ct-rel">
            <button className="icon-btn" aria-label="Thêm thao tác" aria-expanded={menu} data-tour-holds={menu ? undefined : 'tab-anbieter'} onClick={() => setMenu(!menu)}>
              <MoreHorizontal size={18} />
            </button>
            {menu && (
              <Pop right onClose={() => setMenu(false)}>
                <button data-tour="tab-anbieter" onClick={() => (setMenu(false), setTemplates(true))}>Nhà cung cấp riêng (HTTP)</button>
                <button onClick={() => (location.href = `${BASE}/settings/ai-providers`)}>Kết nối nhà cung cấp AI</button>
                <button onClick={() => (location.href = `${BASE}/ki-studio/${tabOfCap(cap)}?view=full`)}>Mở bản đầy đủ</button>
              </Pop>
            )}
          </span>
        }
      >
        {items === null ? (
          ' '
        ) : (
          <>
            Hình ảnh, video, nhạc và giọng đọc bằng nhà cung cấp AI của bạn
            {busy ? (
              <>
                {' · '}
                <b>{busy} đang tạo</b>
              </>
            ) : null}
          </>
        )}
      </Head>

      <Maker key={cap} cap={cap} onCap={setCap} meta={meta.data} metaLoading={meta.loading && !meta.data} draft={draft} onDraftUsed={() => setDraft(null)} promptRef={promptRef} onStarted={added} />

      <section className="ns-lib" aria-label="Thư viện" data-tour="gm-gallery">
        <div className="ns-libhead">
          <h2>Đã tạo</h2>
          <div className="dl-chips" role="group" aria-label="Lọc theo loại">
            <button className="dl-chip" aria-pressed={filter === ''} onClick={() => setFilter('')}>
              Tất cả
            </button>
            {KINDS.map((k) => (
              <button key={k.cap} className="dl-chip" aria-pressed={filter === k.cap} onClick={() => setFilter(k.cap)}>
                {k.label}
              </button>
            ))}
          </div>
        </div>
        {items === null ? (
          <div className="ct-wait" aria-busy="true" />
        ) : !list.length ? (
          <p className="t2-empty">{filter ? `Chưa có ${KIND_LABEL[filter].toLowerCase()} nào.` : 'Chưa tạo gì. Mô tả ở ô phía trên – kết quả sẽ hiện ở đây và được lưu lại.'}</p>
        ) : (
          <div className="ns-grid">
            {list.map((j) => (
              <Card key={j.id} job={j} onOpen={() => setOpenId(j.id)} />
            ))}
          </div>
        )}
        {more && (
          <button className="btn secondary ns-more" onClick={() => void load(list[list.length - 1]?.created_at)}>
            Xem thêm
          </button>
        )}
      </section>

      {open && <ItemPanel key={open.id} job={open} onClose={() => setOpenId(null)} onEdit={() => edit(open)} onChanged={changed} onAdded={added} onRemoved={() => removed(open.id)} />}
      {templates && (
        <Modal title="Nhà cung cấp riêng" wide onClose={() => (setTemplates(false), tab === 'anbieter' && history.replaceState(history.state, '', `${BASE}/ki-studio/${tabOfCap(cap)}`))}>
          <Templates meta={meta.data} onChange={meta.reload} />
        </Modal>
      )}
    </div>
  );
}

// --- Tạo mới ----------------------------------------------------------------------------------------

function Maker({
  cap,
  onCap,
  meta,
  metaLoading,
  draft,
  onDraftUsed,
  promptRef,
  onStarted,
}: {
  cap: Capability;
  onCap: (c: Capability) => void;
  meta: GenMeta | undefined;
  metaLoading: boolean;
  draft: { d: Draft; cap: Capability; n: number } | null;
  onDraftUsed: () => void;
  promptRef: React.RefObject<HTMLTextAreaElement | null>;
  onStarted: (j: GenJob) => void;
}) {
  const conns = connsFor(meta, cap);
  const [d, setD] = useState<Draft>(() => emptyDraft(cap));
  // "Sửa" in the panel: that item's settings into the form, once.
  useEffect(() => {
    if (!draft || draft.cap !== cap) return;
    setD(draft.d);
    setOpts(true);
    onDraftUsed();
  }, [draft?.n]);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const conn = conns.find((c) => c.id === d.connection_id) ?? conns[0];
  const models = modelsFor(meta, conn, cap);
  const isKie = conn?.provider === 'kie';
  const isCustom = !!conn && !meta?.providers.some((p) => p.id === conn.provider && p.id !== 'custom_http');
  const tpls = (meta?.templates ?? []).filter((x) => x.capability === cap);
  const [ref, setRef] = useState<Ref | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [opts, setOpts] = useState(false);
  const media = cap === 'image' || cap === 'video';
  const voices = useLoad(
    () => (cap === 'audio_tts' && conn ? api.get<{ voices: { id: string; name: string }[] }>(`/api/genmedia/voices?connection_id=${encodeURIComponent(conn.id)}`).catch(() => ({ voices: [] })) : Promise.resolve({ voices: [] })),
    [cap, conn?.id],
  );
  const ids = useId();

  const pick = async (file: File) => {
    setUploading(true);
    const u = await uploadInput(file);
    setUploading(false);
    if (u) setRef(u);
  };
  const submit = async () => {
    let body;
    try {
      body = jobBody(cap, { ...d, connection_id: conn?.id ?? '' }, { custom: isCustom, kie: isKie, ref: ref?.file });
    } catch (e) {
      return void act(() => Promise.reject(e));
    }
    setBusy(true);
    const j = await act(() => api.post<GenJob>('/api/genmedia/jobs', body), cap === 'stt' ? 'Đã bắt đầu chép lời' : 'Đã bắt đầu tạo');
    setBusy(false);
    if (j) {
      onStarted(j);
      set({ prompt: '' });
      setRef(null);
    }
  };
  const optCount = [d.negative_prompt, d.duration, d.seed, d.voice, d.language, d.params, d.template_id, d.kie ? '1' : ''].filter(Boolean).length + (ref && cap !== 'stt' ? 1 : 0);

  const refBox = (
    <div className="ns-ref">
      {ref ? (
        <>
          {cap === 'stt' ? <audio src={ref.url} controls preload="none" /> : <img src={ref.url} alt="" />}
          <span className="ns-refname">{ref.name}</span>
          <button className="icon-btn" aria-label="Bỏ tệp" onClick={() => setRef(null)}>
            <X size={16} />
          </button>
        </>
      ) : (
        <label className="btn secondary small ns-file">
          <Paperclip size={14} /> {uploading ? 'Đang tải lên…' : cap === 'stt' ? 'Chọn tệp ghi âm' : cap === 'video' ? 'Ảnh mở đầu' : 'Ảnh tham chiếu'}
          <input type="file" hidden accept={cap === 'stt' ? 'audio/*,video/mp4,video/webm,video/quicktime' : 'image/png,image/jpeg,image/webp'} onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
        </label>
      )}
    </div>
  );

  return (
    <section className="ns-make" aria-label="Tạo mới">
      <div className="ns-kinds" role="tablist" aria-label="Loại nội dung">
        {KINDS.map((k) => {
          const I = ICON[k.cap];
          return (
            <button key={k.cap} role="tab" aria-selected={cap === k.cap} className="ns-kind" data-tour={`tab-${k.tab}`} onClick={() => onCap(k.cap)}>
              <I size={15} /> {k.label}
            </button>
          );
        })}
      </div>

      {metaLoading ? (
        <div className="ns-box ns-wait" aria-busy="true" />
      ) : !conns.length ? (
        <div className="ns-box ns-byok" data-tour="gm-byok">
          <Sparkles size={18} />
          <div>
            <b>Chưa kết nối nhà cung cấp AI cho {KIND_LABEL[cap].toLowerCase()}</b>
            <p>Dùng khoá riêng của fal.ai, kie.ai, Replicate, OpenAI, Gemini, ElevenLabs, Runway, Luma… – chi phí tính thẳng ở nhà cung cấp.</p>
            <A to="settings/ai-providers" className="btn small">
              Kết nối nhà cung cấp
            </A>
          </div>
        </div>
      ) : (
        <div className="ns-box">
          {cap === 'stt' && refBox}
          {!d.kie && (
            <textarea
              ref={promptRef}
              className="ns-prompt"
              data-tour="gm-prompt"
              aria-label={cap === 'audio_tts' ? 'Văn bản cần đọc' : cap === 'stt' ? 'Gợi ý' : 'Mô tả'}
              rows={cap === 'stt' ? 1 : 3}
              value={d.prompt}
              placeholder={PLACEHOLDER[cap]}
              onChange={(e) => set({ prompt: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canMake(cap, d, !!ref) && !busy && void submit()}
            />
          )}
          <div className="ns-bar">
            {conns.length > 1 && (
              <select className="ns-sel" aria-label="Nhà cung cấp" value={conn?.id ?? ''} onChange={(e) => set({ connection_id: e.target.value, model: '' })}>
                {conns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            )}
            <input className="ns-sel ns-model" data-tour="gm-model" aria-label="Mô hình" list={`${ids}-m`} value={d.model} placeholder={models[0]?.id ?? conn?.model ?? 'Mô hình'} onChange={(e) => set({ model: e.target.value })} />
            <datalist id={`${ids}-m`}>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </datalist>
            {media && (
              <select className="ns-sel" aria-label="Tỷ lệ khung hình" value={d.aspect_ratio} onChange={(e) => set({ aspect_ratio: e.target.value })}>
                <option value="">Tỷ lệ mặc định</option>
                {(meta?.aspects ?? []).map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            )}
            <button className={`ns-optbtn${opts ? ' on' : ''}`} aria-expanded={opts} data-tour-holds={opts ? undefined : media && !d.kie ? 'gm-reference gm-params' : 'gm-params'} onClick={() => setOpts(!opts)}>
              Tuỳ chọn{optCount ? ` · ${optCount}` : ''} <ChevronDown size={14} />
            </button>
            <button className="btn ns-go" data-tour="gm-generate" disabled={busy || uploading || !canMake(cap, d, !!ref)} onClick={submit}>
              <Sparkles size={15} /> {cap === 'stt' ? 'Chép lời' : 'Tạo'}
            </button>
          </div>
          {opts && (
            <div className="ns-opts">
              {media && !d.kie && (
                <label className="ns-f ns-wide">
                  <span>Không muốn có (prompt phủ định)</span>
                  <input value={d.negative_prompt} placeholder="ví dụ: chữ, watermark, mờ" onChange={(e) => set({ negative_prompt: e.target.value })} />
                </label>
              )}
              {(cap === 'video' || cap === 'audio_music') && (
                <label className="ns-f">
                  <span>Thời lượng (giây)</span>
                  <input type="number" min={1} max={cap === 'video' ? 60 : 600} value={d.duration} placeholder={cap === 'video' ? '5' : '30'} onChange={(e) => set({ duration: e.target.value })} />
                </label>
              )}
              {media && (
                <label className="ns-f">
                  <span>Seed</span>
                  <input type="number" min={0} value={d.seed} placeholder="ngẫu nhiên" onChange={(e) => set({ seed: e.target.value })} />
                </label>
              )}
              {cap === 'audio_tts' && (
                <label className="ns-f">
                  <span>Giọng</span>
                  <input list={`${ids}-v`} value={d.voice} placeholder={voices.data?.voices[0]?.id ?? 'Giọng mặc định'} onChange={(e) => set({ voice: e.target.value })} />
                  <datalist id={`${ids}-v`}>
                    {(voices.data?.voices ?? []).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </datalist>
                </label>
              )}
              {(cap === 'audio_tts' || cap === 'stt') && (
                <label className="ns-f">
                  <span>Ngôn ngữ</span>
                  <input value={d.language} placeholder="vi" onChange={(e) => set({ language: e.target.value })} />
                </label>
              )}
              {media && (
                <div className="ns-f ns-wide" data-tour="gm-reference">
                  <span>{cap === 'video' ? 'Ảnh mở đầu (ảnh thành video)' : 'Ảnh tham chiếu (sửa ảnh)'}</span>
                  {refBox}
                  {models.some((m) => m.ref) && <small>Mô hình nhận ảnh tham chiếu: {models.filter((m) => m.ref).map((m) => m.id).join(', ')}</small>}
                </div>
              )}
              {isCustom && (
                <label className="ns-f">
                  <span>Mẫu HTTP</span>
                  <select value={d.template_id} onChange={(e) => set({ template_id: e.target.value })}>
                    <option value="">Mẫu mới nhất</option>
                    {tpls.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {isKie && (
                <label className="ns-check ns-wide">
                  <input type="checkbox" checked={d.kie} onChange={(e) => set({ kie: e.target.checked })} /> Kie-Task: gọi endpoint riêng bằng JSON
                </label>
              )}
              {isKie && d.kie && (
                <>
                  <label className="ns-f ns-wide">
                    <span>Endpoint</span>
                    <input value={d.kie_endpoint} placeholder="/api/v1/jobs/createTask" onChange={(e) => set({ kie_endpoint: e.target.value })} />
                  </label>
                  <label className="ns-f ns-wide">
                    <span>JSON body (callBackUrl do AI Funnel tự đặt)</span>
                    <textarea className="mono" rows={5} value={d.kie_body} placeholder={'{\n  "model": "google/nano-banana",\n  "input": { "prompt": "…" }\n}'} onChange={(e) => set({ kie_body: e.target.value })} />
                  </label>
                  <label className="ns-f ns-wide">
                    <span>Đường dẫn hỏi trạng thái (không bắt buộc)</span>
                    <input value={d.kie_poll} placeholder="/api/v1/jobs/recordInfo" onChange={(e) => set({ kie_poll: e.target.value })} />
                  </label>
                </>
              )}
              <label className="ns-f ns-wide" data-tour="gm-params">
                <span>Tham số nâng cao (JSON, gửi nguyên cho nhà cung cấp)</span>
                <textarea className="mono" rows={3} value={d.params} placeholder={'{ "num_inference_steps": 28 }'} onChange={(e) => set({ params: e.target.value })} />
              </label>
              <small className="ns-wide ns-note">Chi phí tính vào tài khoản của bạn ở nhà cung cấp.</small>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// --- Thư viện ---------------------------------------------------------------------------------------

function Thumb({ job, full }: { job: GenJob; full?: boolean }) {
  const I = ICON[job.capability];
  if (isActive(job))
    return (
      <div className="ns-ph run">
        <I size={22} />
        <span>
          {STATUS[job.status][0]}
          {job.progress ? ` · ${job.progress}%` : ''}
        </span>
      </div>
    );
  if (job.status !== 'succeeded')
    return (
      <div className="ns-ph err">
        <I size={22} />
        <span>{errorText(serverText(job.error ?? '')) || STATUS[job.status][0]}</span>
      </div>
    );
  const shown = full ? job.results.slice(0, 4) : job.results.slice(0, 1);
  const r = shown[0];
  if (job.text !== null && !r) return <div className="ns-ph txt">{job.text}</div>;
  if (!r) return <div className="ns-ph"><I size={22} /></div>;
  return (
    <>
      {shown.map((x) =>
        x.kind === 'image' ? (
          <img key={x.url} className="ns-media" src={x.url} alt={job.prompt} loading="lazy" />
        ) : x.kind === 'video' ? (
          <video key={x.url} className="ns-media" src={x.url} muted playsInline preload="metadata" controls={full} />
        ) : x.kind === 'audio' ? (
          full ? (
            <audio key={x.url} src={x.url} controls preload="none" />
          ) : (
            <div key={x.url} className="ns-ph aud">
              <I size={26} />
            </div>
          )
        ) : null,
      )}
    </>
  );
}

function Card({ job, onOpen }: { job: GenJob; onOpen: () => void }) {
  return (
    <article className={`ns-card s-${job.status}`} {...pressable(onOpen)} aria-label={`${KIND_LABEL[job.capability]}: ${job.prompt || job.text || ''}`}>
      <div className="ns-thumb">
        <Thumb job={job} />
      </div>
      <div className="ns-cbody">
        <div className="ns-cmeta">
          <span>{KIND_LABEL[job.capability]}</span>
          {job.status === 'succeeded' ? <span>{dayMonth(job.created_at)}</span> : <St s={STATUS[job.status]} />}
        </div>
        <p className="ns-cprompt">{job.prompt || job.text || KIND_LABEL[job.capability]}</p>
      </div>
    </article>
  );
}

// --- Bảng chi tiết ----------------------------------------------------------------------------------

function ItemPanel({ job, onClose, onEdit, onChanged, onAdded, onRemoved }: { job: GenJob; onClose: () => void; onEdit: () => void; onChanged: (j: GenJob) => void; onAdded: (j: GenJob) => void; onRemoved: () => void }) {
  const box = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState<'' | 'use' | 'more'>('');
  const [social, setSocial] = useState(false);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal, .ct-pop') && onClose();
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      back?.focus?.();
    };
  }, [onClose]);

  const refresh = async () => {
    const j = await api.get<GenJob>(`/api/genmedia/jobs/${job.id}`).catch(() => null);
    if (j) onChanged(j);
  };
  const running = isActive(job);
  const uses = usesOf(job);
  const media = job.capability === 'image' || job.capability === 'video';
  const saved = inLibrary(job);
  const library = async () => {
    const r = await act(() => api.post<{ uploads: { url: string }[] }>(`/api/genmedia/jobs/${job.id}/library`, {}), 'Đã lưu vào thư viện media');
    if (r) await refresh();
    return r;
  };
  const mail = async () => {
    const r = await library();
    const url = r?.uploads[0]?.url;
    if (!url) return;
    await navigator.clipboard?.writeText(url).catch(() => {});
    toast('Đã chép link – dán vào trình soạn email hoặc phễu ở mục "Ảnh", hoặc chọn từ thư viện media');
  };
  const copy = async () => {
    await navigator.clipboard?.writeText(copyText(job)).catch(() => {});
    toast(job.text ? 'Đã chép văn bản' : 'Đã chép mô tả');
  };
  const rerun = async (variation: boolean) => {
    setMenu('');
    const j = await act(() => api.post<GenJob>(`/api/genmedia/jobs/${job.id}/rerun`, { variation }), variation ? 'Đã bắt đầu tạo biến thể' : 'Đã bắt đầu tạo lại');
    if (j) onAdded(j);
  };
  const cancel = async () => {
    setMenu('');
    if (await act(() => api.post(`/api/genmedia/jobs/${job.id}/cancel`, {}), 'Đã huỷ')) await refresh();
  };
  const remove = async () => {
    setMenu('');
    if (!(await confirmDialog('Xoá bản này? Bản đã lưu trong thư viện media vẫn được giữ.', { confirm: 'Xoá', danger: true }))) return;
    if (await act(() => api.del(`/api/genmedia/jobs/${job.id}`), 'Đã xoá')) onRemoved();
  };
  const cost = costLine(job.cost);

  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel ns-panel" role="dialog" aria-modal="true" aria-label={KIND_LABEL[job.capability]} tabIndex={-1} ref={box}>
        <header className="ns-ph-head">
          <div className="c2-who">
            <small>
              {KIND_LABEL[job.capability]} · {dayMonth(job.created_at)} {new Date(job.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
            </small>
            {job.status !== 'succeeded' && (
              <div>
                <St s={STATUS[job.status]} />
              </div>
            )}
          </div>
          <span className="ct-rel">
            <button className="icon-btn" aria-label="Thêm thao tác" aria-expanded={menu === 'more'} onClick={() => setMenu(menu === 'more' ? '' : 'more')}>
              <MoreHorizontal size={18} />
            </button>
            {menu === 'more' && (
              <Pop right onClose={() => setMenu('')}>
                {!running && job.capability !== 'stt' && <button onClick={() => rerun(false)}>Tạo lại cùng thiết lập</button>}
                {!running && media && <button onClick={() => rerun(true)}>Biến thể (seed mới)</button>}
                {running && <button onClick={cancel}>Huỷ</button>}
                {!running && (
                  <button className="pj-danger" onClick={remove}>
                    Xoá
                  </button>
                )}
              </Pop>
            )}
          </span>
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>

        <div className={`ns-big k-${job.capability}`}>
          <Thumb job={job} full />
        </div>

        <div className="ns-acts">
          {uses.length > 0 && (
            <span className="ct-rel">
              <button className="btn" aria-expanded={menu === 'use'} onClick={() => setMenu(menu === 'use' ? '' : 'use')}>
                Dùng cho… <ChevronDown size={14} />
              </button>
              {menu === 'use' && (
                <Pop onClose={() => setMenu('')}>
                  {uses.includes('social') && <button onClick={() => (setMenu(''), setSocial(true))}>Bài đăng mạng xã hội</button>}
                  {uses.includes('mail') && <button onClick={() => (setMenu(''), void mail())}>Email hoặc phễu (chép link)</button>}
                  {uses.includes('library') && (
                    <button disabled={saved} onClick={() => (setMenu(''), void library())}>
                      {saved ? (
                        <>
                          <Check size={14} /> Đã có trong thư viện media
                        </>
                      ) : (
                        'Lưu vào thư viện media'
                      )}
                    </button>
                  )}
                </Pop>
              )}
            </span>
          )}
          <button className="btn secondary" onClick={copy}>
            <Copy size={14} /> Sao chép
          </button>
          {!running && (
            <button className="btn secondary" onClick={onEdit}>
              <Pencil size={14} /> Sửa
            </button>
          )}
          {job.status === 'succeeded' && job.results[0] && (
            <a className="btn secondary" href={job.results[0].download_url}>
              <Download size={14} /> Tải xuống
            </a>
          )}
        </div>

        {job.text !== null && job.results.length > 0 && <div className="ns-text">{job.text}</div>}
        <section className="ns-sec">
          <h3>{job.capability === 'audio_tts' ? 'Văn bản' : job.capability === 'stt' ? 'Gợi ý' : 'Mô tả'}</h3>
          <p className="ns-full">{job.prompt || '—'}</p>
        </section>
        <dl className="c2-kv ns-kv">
          <dt>Nhà cung cấp</dt>
          <dd>{job.provider_label}</dd>
          <dt>Mô hình</dt>
          <dd className="mono">{job.model || 'mặc định'}</dd>
          {job.input?.aspect_ratio ? (
            <>
              <dt>Tỷ lệ</dt>
              <dd>{job.input.aspect_ratio}</dd>
            </>
          ) : null}
          {cost ? (
            <>
              <dt>Chi phí</dt>
              <dd>{cost}</dd>
            </>
          ) : null}
          {job.target_result ? (
            <>
              <dt>Đã gửi tới</dt>
              <dd>{job.target_result}</dd>
            </>
          ) : null}
          {job.status === 'failed' && job.error ? (
            <>
              <dt>Lỗi</dt>
              <dd className="ns-bad">{errorText(serverText(job.error))}</dd>
            </>
          ) : null}
        </dl>
        {social && <SocialModal job={job} onClose={() => setSocial(false)} onDone={() => void refresh()} />}
      </aside>
    </>
  );
}

