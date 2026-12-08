import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { PageSuspense, lazyPages } from '../lazy';
import { useSession } from '../session';
import { SortableGrid } from '../sortable/Sortable';
import { act, ActionMenu, confirmDialog, Field, Input, Link, Modal, navigate, pressable, Spinner, toast, useLoad } from '../ui';
import { BuilderTop } from '../pages/BuilderTop';
import { EXAMPLES, STACKS, nameFromPrompt, num, stackLabel, stash, take, took, usd, when, type Stack } from './ai-studio-model';
import './ai-studio.css';

/**
 * AI Studio in shell v2. The home: one large prompt box ("Anh muốn tạo gì?") with example chips and the kind (web page or
 * app), then the recent projects as cards with a live thumbnail of their preview. "Tạo" makes the project, hands the prompt to
 * its chat and sends it when an AI is connected. A project: the builder frame (BuilderTop) with the chat on the left and the
 * preview on the right, "Xuất bản" in view and the rare actions (versions, model, ZIP, rebuild, rename, delete) behind ⋯; on
 * a phone chat and preview are two tabs. Same API as the classic screen (pages/AiStudio.tsx, still under ?view=full).
 */

const { PublishDialog } = lazyPages(() => import('../pages/AiStudioPublish'), 'PublishDialog');

type Project = { id: string; name: string; stack: Stack; connection_id: string; build_status: string; input_tokens: number; output_tokens: number; cost_usd: number; updated_at: string; preview_url?: string };
type Turn = { id: string; prompt: string; reply: string; error: string; tools: { id: string; name: string; args?: Record<string, unknown>; ok: boolean; summary: string }[]; files: { action: string; path: string }[]; thought_ms: number; input_tokens: number; output_tokens: number; cost_usd: number; created_at: string };
type Version = { n: number; label: string; files: number; bytes: number; created_at: string };
type Detail = { project: Project; turns: Turn[]; versions: Version[]; preview_url: string; connections: { id: string; label: string; model: string }[]; budget: { used_usd: number; limit_usd: number }; ai_ready: boolean };

export function AiStudioHome({ id }: { id?: string }) {
  return id ? <StudioProject key={id} id={id} /> : <StudioStart />;
}

/** "Chưa kết nối AI" – a line, not a block. */
function KeyLine({ short }: { short?: boolean }) {
  return (
    <p className="ais-key" data-tour="studio-connect">
      <Icon name="key" size={15} />
      <span>Chưa kết nối AI.</span>
      <Link to="settings/ai-providers">{short ? 'Kết nối key AI' : 'Kết nối key Claude, OpenAI hoặc OpenRouter'}</Link>
    </p>
  );
}

/** A live, scaled-down view of a project's preview. */
function Thumb({ url }: { url?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.25);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1280));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="aih-thumb" ref={box} aria-hidden="true">
      {url && <iframe src={url} title="" tabIndex={-1} loading="lazy" sandbox="allow-scripts" style={{ transform: `scale(${scale})` }} />}
    </div>
  );
}

function Rename({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(project.name);
  const save = async () => {
    if (await act(() => api.patch(`/api/ai-studio/projects/${project.id}`, { name: name.trim() }), 'Đã đổi tên')) {
      onClose();
      onDone();
    }
  };
  return (
    <Modal title="Đổi tên dự án" onClose={onClose} footer={<button className="btn" disabled={!name.trim()} onClick={() => void save()}>Lưu</button>}>
      <Field label="Tên">
        <Input value={name} onChange={setName} autoFocus maxLength={80} />
      </Field>
    </Modal>
  );
}

const remove = async (p: Project) => {
  if (!(await confirmDialog(`Xóa „${p.name}“ cùng mọi phiên bản? Không khôi phục được.`, { confirm: 'Xóa', danger: true }))) return false;
  return !!(await act(() => api.del(`/api/ai-studio/projects/${p.id}`), 'Đã xóa dự án'));
};

// --- the home ----------------------------------------------------------------------------------------------------------

function StudioStart() {
  const session = useSession();
  const list = useLoad(() => api.get<Project[]>('/api/ai-studio/projects'), []);
  const setup = useLoad(() => api.get<{ ai_ready: boolean }>('/api/ai-studio/setup'), []);
  const [prompt, setPrompt] = useState('');
  const [stack, setStack] = useState<Stack>('html');
  const [busy, setBusy] = useState(false);
  const [blank, setBlank] = useState(false);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const create = async (name: string, s: Stack, first = '') => {
    setBusy(true);
    const p = await act(() => api.post<Project>('/api/ai-studio/projects', { name, stack: s }));
    setBusy(false);
    if (!p) return;
    if (first) stash(p.id, first);
    navigate(`ai-studio/${p.id}`);
  };
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (prompt.trim() && !busy) void create(nameFromPrompt(prompt), stack, prompt.trim());
  };
  const zip = (p: Project) => `/api/ai-studio/projects/${p.id}/export?locationId=${encodeURIComponent(session.locationId ?? '')}`;

  return (
    <div className="aih">
      <section className="aih-hero">
        <span className="aih-eyebrow">
          <Icon name="sparkles" size={15} /> AI Studio
        </span>
        <h1>Anh muốn tạo gì?</h1>
        <form className="aih-box" onSubmit={submit}>
          <textarea
            ref={box}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
            }}
            placeholder="Ví dụ: landing page cho lớp yoga buổi sáng, có lịch học, học phí và nút đăng ký"
            aria-label="Mô tả trang hoặc ứng dụng cần tạo"
            rows={3}
            maxLength={8000}
          />
          <div className="aih-row">
            <div className="aih-kind" role="group" aria-label="Loại dự án">
              {STACKS.map(([k, l]) => (
                <button key={k} type="button" aria-pressed={stack === k} onClick={() => setStack(k)}>
                  {l}
                </button>
              ))}
            </div>
            <button className="btn aih-go" type="submit" disabled={busy || !prompt.trim()}>
              {busy ? 'Đang tạo …' : 'Tạo'} <Icon name="send" size={15} />
            </button>
          </div>
        </form>
        <div className="aih-chips" data-tour="studio-examples">
          {EXAMPLES.map((e) => (
            <button
              key={e.id}
              type="button"
              className={prompt === e.prompt ? 'on' : ''}
              title={e.prompt}
              onClick={() => {
                setPrompt(e.prompt);
                setStack(e.stack);
                box.current?.focus();
              }}
            >
              {e.label}
            </button>
          ))}
        </div>
        {setup.data && !setup.data.ai_ready && <KeyLine />}
      </section>

      <section className="aih-recent" aria-label="Dự án gần đây">
        <div className="aih-head">
          <h2>Dự án gần đây</h2>
          <button className="btn secondary" data-tour="page-actions" onClick={() => setBlank(true)}>
            <Icon name="plus" size={15} /> Dự án trống
          </button>
        </div>
        {!list.data ? (
          <Spinner />
        ) : !list.data.length ? (
          <p className="aih-none">Chưa có dự án nào – mô tả ở trên rồi bấm Tạo.</p>
        ) : (
          <SortableGrid id="ai-studio.projects" className="aih-grid">
            {list.data.map((p) => (
              <article
                key={p.id}
                className="aih-card"
                aria-label={p.name}
                {...pressable((e) => {
                  if ((e.target as HTMLElement).closest('button, a, .act-more')) return;
                  navigate(`ai-studio/${p.id}`);
                })}
              >
                <Thumb url={p.preview_url} />
                <div className="aih-body">
                  <div className="aih-top">
                    <h3>{p.name}</h3>
                    <ActionMenu label={`Thao tác với ${p.name}`} tour="studio-card-more">
                      <button className="btn secondary" onClick={() => navigate(`ai-studio/${p.id}`)}>
                        Mở
                      </button>
                      <button className="btn secondary" onClick={() => setRenaming(p)}>
                        Đổi tên
                      </button>
                      <a className="btn secondary" href={zip(p)}>
                        Xuất ZIP
                      </a>
                      <button className="btn secondary danger" onClick={() => void remove(p).then((ok) => void (ok && list.reload()))}>
                        Xóa
                      </button>
                    </ActionMenu>
                  </div>
                  <p className="aih-meta">
                    <span>{stackLabel(p.stack)}</span>
                    <span>{when(p.updated_at)}</span>
                    <span className="num" title={`${num(p.input_tokens + p.output_tokens)} token`}>
                      {usd(p.cost_usd)}
                    </span>
                  </p>
                </div>
              </article>
            ))}
          </SortableGrid>
        )}
      </section>

      {blank && <NewBlank onClose={() => setBlank(false)} onCreate={(n, s) => void create(n, s)} />}
      {renaming && <Rename project={renaming} onClose={() => setRenaming(null)} onDone={list.reload} />}
    </div>
  );
}

function NewBlank({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string, stack: Stack) => void }) {
  const [name, setName] = useState('');
  const [stack, setStack] = useState<Stack>('react');
  return (
    <Modal title="Dự án trống" onClose={onClose} footer={<button className="btn" disabled={!name.trim()} onClick={() => onCreate(name.trim(), stack)}>Tạo</button>}>
      <Field label="Tên">
        <Input value={name} onChange={setName} autoFocus maxLength={80} />
      </Field>
      <Field label="Mẫu">
        <div className="aih-kind" role="group" aria-label="Mẫu">
          {(
            [
              ['react', 'React (Vite)'],
              ['html', 'HTML'],
            ] as [Stack, string][]
          ).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={stack === k} onClick={() => setStack(k)}>
              {l}
            </button>
          ))}
        </div>
      </Field>
    </Modal>
  );
}

// --- a project ---------------------------------------------------------------------------------------------------------

function Versions({ id, versions, onClose, onRestored }: { id: string; versions: Version[]; onClose: () => void; onRestored: () => void }) {
  const [busy, setBusy] = useState<number | null>(null);
  const restore = async (n: number) => {
    setBusy(n);
    const ok = await act(() => api.post(`/api/ai-studio/projects/${id}/versions/${n}/restore`), `Đã khôi phục v${n}`);
    setBusy(null);
    if (ok) {
      onClose();
      onRestored();
    }
  };
  return (
    <Modal title="Phiên bản" onClose={onClose}>
      <ul className="ais-versions">
        {versions.map((v, i) => (
          <li key={v.n}>
            <b className="num">v{v.n}</b>
            <span className="ais-vlabel">
              <span>{v.label === 'Vorlage' ? 'Mẫu ban đầu' : v.label.replace(/^Wiederhergestellt: Version (\d+)$/, 'Khôi phục từ v$1')}</span>
              <small>
                {when(v.created_at)} · {num(v.files)} tệp
              </small>
            </span>
            {i === 0 ? (
              <span className="t2-st ok">Hiện tại</span>
            ) : (
              <button className="btn secondary" disabled={busy !== null} onClick={() => void restore(v.n)}>
                {busy === v.n ? 'Đang khôi phục …' : 'Khôi phục'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function TurnView({ turn }: { turn: Turn }) {
  const changed = turn.files.filter((f) => f.action === 'write').map((f) => f.path);
  const gone = turn.files.filter((f) => f.action !== 'write').map((f) => f.path);
  return (
    <div className="ais-turn">
      <p className="ais-ask">{turn.prompt}</p>
      <div className="ais-answer">
        {turn.error ? <p className="ais-err">{turn.error}</p> : <p>{turn.reply}</p>}
        {(changed.length > 0 || gone.length > 0) && (
          <p className="ais-files">
            {changed.length > 0 && <span>Đã sửa: {changed.map((p) => <code key={p}>{p}</code>)}</span>}
            {gone.length > 0 && <span>Đã xóa: {gone.map((p) => <code key={p}>{p}</code>)}</span>}
          </p>
        )}
        <details className="ais-meta">
          <summary>
            {took(turn.thought_ms)} · {turn.tools.length} công cụ · {num(turn.input_tokens + turn.output_tokens)} token · {usd(turn.cost_usd)}
          </summary>
          <ul>
            {turn.tools.map((c) => (
              <li key={c.id} className={c.ok ? '' : 'bad'}>
                <code>{c.name}</code> {String(c.args?.path ?? c.args?.query ?? '')} <small>{c.summary}</small>
              </li>
            ))}
            <li>
              <small>
                {num(turn.input_tokens)} vào · {num(turn.output_tokens)} ra
              </small>
            </li>
          </ul>
        </details>
      </div>
    </div>
  );
}

function StudioProject({ id }: { id: string }) {
  const session = useSession();
  const data = useLoad(() => api.get<Detail>(`/api/ai-studio/projects/${id}`), [id]);
  const pub = useLoad(() => api.get<{ published: boolean; url?: string }>(`/api/ai-studio/projects/${id}/publish`), [id]);
  const [prompt, setPrompt] = useState(() => take(id));
  const [autoSend, setAutoSend] = useState(() => !!prompt);
  const [pending, setPending] = useState('');
  const [frame, setFrame] = useState(0);
  const [tab, setTab] = useState<'chat' | 'preview'>('chat');
  const [publish, setPublish] = useState(false);
  const [versions, setVersions] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const d = data.data;

  const send = async (text = prompt) => {
    const t = text.trim();
    if (!t || pending) return;
    setPending(t);
    setPrompt('');
    const ok = await act(() => api.post(`/api/ai-studio/projects/${id}/turns`, { prompt: t }));
    setPending('');
    if (!ok) setPrompt(t);
    await data.reload();
    setFrame((n) => n + 1);
  };
  // The prompt typed on the home goes out by itself once the project is loaded and an AI is connected.
  useEffect(() => {
    if (!autoSend || !d) return;
    setAutoSend(false);
    if (d.ai_ready) void send(prompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSend, d]);
  useEffect(() => {
    if (d && !d.turns.length && !pending) setTab('chat');
    else if (d && tab === 'chat' && !pending && !prompt && window.matchMedia?.('(max-width: 760px)').matches) setTab('preview');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!d]);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [d?.turns.length, pending]);

  if (!d) return <Spinner />;
  const { project: p, turns, connections, budget, ai_ready } = d;
  const reloadAll = () => {
    void data.reload();
    setFrame((n) => n + 1);
  };
  const rebuild = async () => {
    const r = await act(() => api.post<{ ok: boolean }>(`/api/ai-studio/projects/${id}/build`));
    if (r) toast(r.ok ? 'Đã build lại' : 'Build có lỗi – xem trong chat hoặc nhờ AI sửa');
    reloadAll();
  };
  const sub: ReactNode = (
    <span className="bld-sub ais-sub">
      {pub.data?.published ? <span className="t2-st ok">Đã xuất bản</span> : <span className="t2-st">Bản nháp</span>}
      <span>
        {stackLabel(p.stack)} · v{d.versions[0]?.n ?? 1} · {usd(p.cost_usd)}
      </span>
    </span>
  );
  const tabs: [string, ReactNode][] = [
    ['chat', 'Chat'],
    ['preview', 'Xem trước'],
  ];

  return (
    <div className={`bld ais ais-on-${tab}`}>
      <BuilderTop
        className="ais-top"
        back={
          <Link to="ai-studio" className="icon-btn" label="Về AI Studio">
            <Icon name="back" />
          </Link>
        }
        title={p.name}
        sub={sub}
        tabs={tabs}
        tab={tab}
        onTab={(k) => setTab(k as 'chat' | 'preview')}
        tabsLabel="Phần của dự án"
      >
        {pub.data?.published && pub.data.url && (
          <a className="btn secondary ais-live" href={pub.data.url} target="_blank" rel="noreferrer">
            Mở trang <Icon name="external" size={13} />
          </a>
        )}
        <button className="btn" data-tour="studio-publish" onClick={() => setPublish(true)}>
          Xuất bản
        </button>
        <ActionMenu tour="studio-more">
          <button className="btn secondary" onClick={() => setVersions(true)}>
            <Icon name="history" size={15} /> Phiên bản ({d.versions.length})
          </button>
          <a className="btn secondary" href={`/api/ai-studio/projects/${id}/export?locationId=${encodeURIComponent(session.locationId ?? '')}`}>
            <Icon name="download" size={15} /> Xuất ZIP
          </a>
          <button className="btn secondary" onClick={() => void rebuild()}>
            <Icon name="refresh" size={15} /> Build lại
          </button>
          <button className="btn secondary" onClick={() => setRenaming(true)}>
            <Icon name="edit" size={15} /> Đổi tên
          </button>
          <button className="btn secondary danger" onClick={() => void remove(p).then((ok) => ok && navigate('ai-studio'))}>
            <Icon name="trash" size={15} /> Xóa dự án
          </button>
        </ActionMenu>
      </BuilderTop>

      <div className="ais-work">
        <section className="ais-chat" data-tour="studio-chat" aria-label="Chat">
          <div className="ais-log" ref={log}>
            {!turns.length && !pending && (
              <div className="ais-start">
                <p>Mô tả trang hoặc ứng dụng, AI sẽ viết và dựng thử bên phải.</p>
                <div className="aih-chips" data-tour="studio-examples">
                  {EXAMPLES.map((e) => (
                    <button key={e.id} type="button" title={e.prompt} onClick={() => setPrompt(e.prompt)}>
                      {e.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {turns.map((t) => (
              <TurnView key={t.id} turn={t} />
            ))}
            {pending && (
              <div className="ais-turn">
                <p className="ais-ask">{pending}</p>
                <p className="ais-working" role="status">
                  <span className="ais-dot" /> Đang làm …
                </p>
              </div>
            )}
          </div>
          {!ai_ready && <KeyLine short />}
          <form
            className="ais-compose"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Muốn sửa gì? Ví dụ: đổi màu nút sang cam, thêm phần câu hỏi thường gặp"
              aria-label="Tin nhắn"
              rows={3}
              maxLength={8000}
            />
            <div className="ais-compose-row">
              <select
                className="ais-model"
                value={p.connection_id}
                aria-label="Mô hình AI"
                onChange={(e) => void act(() => api.patch(`/api/ai-studio/projects/${id}`, { connection_id: e.target.value })).then(() => data.reload())}
              >
                <option value="">Mô hình mặc định</option>
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} · {c.model}
                  </option>
                ))}
              </select>
              <span className="ais-budget" title="Chi phí AI tháng này / hạn mức">
                {usd(budget.used_usd)} / {usd(budget.limit_usd)}
              </span>
              <button className="btn" type="submit" disabled={!!pending || !prompt.trim()}>
                {pending ? 'Đang làm …' : 'Gửi'}
              </button>
            </div>
          </form>
        </section>

        <section className="ais-preview" data-tour="studio-preview" aria-label="Xem trước">
          <div className="ais-bar">
            <span className="ais-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="ais-url">{pub.data?.published && pub.data.url ? pub.data.url.replace(/^https?:\/\//, '') : 'Bản xem trước'}</span>
            <button type="button" className="icon-btn" aria-label="Tải lại xem trước" title="Tải lại xem trước" onClick={() => setFrame((n) => n + 1)}>
              <Icon name="refresh" size={15} />
            </button>
            <a className="icon-btn" href={d.preview_url} target="_blank" rel="noreferrer" aria-label="Mở xem trước ở tab mới" title="Mở xem trước ở tab mới">
              <Icon name="external" size={15} />
            </a>
          </div>
          <iframe key={frame} title="Xem trước" src={d.preview_url} sandbox="allow-scripts allow-forms" />
        </section>
      </div>

      {publish && (
        <PageSuspense>
          <PublishDialog
            id={id}
            onClose={() => {
              setPublish(false);
              void pub.reload();
            }}
          />
        </PageSuspense>
      )}
      {versions && <Versions id={id} versions={d.versions} onClose={() => setVersions(false)} onRestored={reloadAll} />}
      {renaming && <Rename project={p} onClose={() => setRenaming(false)} onDone={() => void data.reload()} />}
    </div>
  );
}
