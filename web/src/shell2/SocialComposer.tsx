import { useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { Later, lazyPages } from '../lazy';
import { act, ActionMenu, BASE, confirmAsk, Modal, navigate, toast, useLoad } from '../ui';
import { GLYPH, localInput, needsImage, PLATFORM, previewKind, sendGroups, textFor, tooLong, type Channel } from './social-model';

/**
 * The composer of a social post in the new frame (route social/new, `?at=` the time a day click suggests). Campaign-composer
 * pattern: the work on the left – channels, one text for all with an own text per channel, media, AI help, when – and a live
 * preview per channel on the right. Rare actions (client approval, add to recurring posts) sit in "⋯".
 */

const { GenImageButton } = lazyPages(() => import('../pages/GenMediaKit'), 'GenImageButton');

/** The platform badge: the channel's picture when it loads, else its sign. */
export function Glyph({ c, size = 'm' }: { c?: { identifier?: string; providerIdentifier?: string; picture?: string; name?: string }; size?: 's' | 'm' | 'l' }) {
  const [broken, setBroken] = useState(false);
  const id = c?.identifier ?? c?.providerIdentifier ?? '';
  return (
    <span className={`sp-glyph ${size} p-${id}`} aria-hidden="true">
      {c?.picture && !broken ? <img src={c.picture} alt="" onError={() => setBroken(true)} /> : (GLYPH[id] ?? '•')}
    </span>
  );
}

type Mode = 'schedule' | 'now' | 'draft';
interface Media {
  id: string;
  url: string;
}

/** "Facebook", "Instagram", "LinkedIn" – the platform, short. */
const short = (c: Channel) => PLATFORM[c.identifier]?.replace(/^Trang /, '').replace(/ \(.*\)$/, '') ?? c.label ?? c.name;

const AI: [string, string][] = [
  ['shorter', 'Ngắn gọn hơn'],
  ['emoji', 'Thêm emoji & hashtag'],
  ['friendly', 'Thân thiện hơn'],
];

function startAt() {
  const q = new URLSearchParams(location.search).get('at');
  const d = q ? new Date(q) : null;
  if (d && !Number.isNaN(d.getTime()) && d.getTime() > Date.now()) return localInput(d);
  const t = new Date(Date.now() + 864e5);
  t.setHours(10, 0, 0, 0);
  return localInput(t);
}

function takeCopy(): { text: string; channels: string[] } | null {
  try {
    const raw = sessionStorage.getItem('sp.copy');
    if (!raw) return null;
    sessionStorage.removeItem('sp.copy');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function SocialComposer() {
  const info = useLoad<{ channels: Channel[] }>(() => api.get('/api/social'), []);
  if (!info.data) return <div className="cc" aria-busy="true" />;
  return <Composer channels={info.data.channels} />;
}

function Composer({ channels }: { channels: Channel[] }) {
  const usable = channels.filter((c) => c.supported && !c.disabled);
  const [copy] = useState(takeCopy);
  const [sel, setSel] = useState<string[]>(() => (copy?.channels.length ? copy.channels.filter((id) => usable.some((c) => c.id === id)) : usable.slice(0, 1).map((c) => c.id)));
  const [text, setText] = useState(copy?.text ?? '');
  const [own, setOwn] = useState<Record<string, string>>({});
  const [edit, setEdit] = useState<string>('all');
  const [mode, setMode] = useState<Mode>('schedule');
  const [when, setWhen] = useState(startAt);
  const [media, setMedia] = useState<Media[]>([]);
  const [look, setLook] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [approvalLink, setApprovalLink] = useState('');
  const [queueOpen, setQueueOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const chosen = usable.filter((c) => sel.includes(c.id));
  const editing = chosen.find((c) => c.id === edit);
  const value = editing ? textFor(editing.id, text, own) : text;
  const hasOwn = !!editing && own[editing.id] !== undefined;
  const setValue = (v: string) => (editing ? setOwn((o) => ({ ...o, [editing.id]: v })) : setText(v));
  const limitOf = editing ? editing.limit ?? Infinity : chosen.reduce((m, c) => Math.min(m, c.limit ?? Infinity), Infinity);
  const long = tooLong(chosen, text, own);
  const missingImage = chosen.filter((c) => needsImage(c.identifier) && !media.length);
  const groups = sendGroups(sel, text, own);
  const empty = chosen.some((c) => !textFor(c.id, text, own).trim());
  const lookAt = chosen.find((c) => c.id === look) ?? chosen[0];
  const canSend = !busy && chosen.length > 0 && !empty && !long.length && !missingImage.length;

  const toggle = (id: string) => {
    setSel((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    setEdit((e) => (e === id ? 'all' : e));
  };
  const upload = async (files: FileList) => {
    for (const file of [...files].slice(0, 4 - media.length)) {
      const data = await new Promise<string>((r) => {
        const fr = new FileReader();
        fr.onload = () => r(String(fr.result));
        fr.readAsDataURL(file);
      });
      const res = await act(() => api.post<Media>('/api/uploads', { name: file.name, data }));
      if (res) setMedia((l) => [...l, res]);
    }
  };
  const submit = async () => {
    if (mode === 'now' && !confirmAsk(`Đăng ngay lên ${chosen.map((c) => c.name).join(', ')}?`)) return;
    setBusy(true);
    let ok = 0;
    for (const g of groups) {
      const r = await act(() => api.post('/api/social/posts', { ...g, type: mode, date: new Date(when).toISOString(), upload_ids: media.map((m) => m.id) }));
      if (r) ok++;
      else break;
    }
    setBusy(false);
    if (ok === groups.length) {
      toast(mode === 'now' ? 'Đang đăng' : mode === 'draft' ? 'Đã lưu nháp' : 'Đã lên lịch');
      navigate(mode === 'schedule' ? `social?d=${when.slice(0, 10)}` : 'social');
    }
  };
  const sendForApproval = async () => {
    const r = await act(() => api.post<{ url: string }>('/api/social-approvals', { title: '', posts: groups.map((g) => ({ ...g, date: mode === 'schedule' ? new Date(when).toISOString() : undefined })) }));
    if (r?.url) setApprovalLink(r.url);
  };
  const label = mode === 'now' ? 'Đăng ngay' : mode === 'draft' ? 'Lưu nháp' : 'Lên lịch';
  return (
    <div className="cc sp-compose">
      <header className="cc-head locked">
        <div className="cc-title">
          <a className="cc-back" href={`${BASE}/social`} aria-label="Về lịch đăng bài" onClick={(e) => (e.preventDefault(), navigate('social'))}>
            <Icon name="back" size={18} />
          </a>
          <h1 className="sp-ctitle">Bài đăng mới</h1>
        </div>
        <div className="cc-acts">
          <ActionMenu label="Thêm thao tác">
            <button disabled={!groups.length} onClick={sendForApproval}>
              Gửi khách duyệt
            </button>
            <button disabled={!text.trim()} onClick={() => setQueueOpen(true)}>
              Thêm vào bài lặp lại
            </button>
          </ActionMenu>
          <button className="btn" disabled={!canSend} onClick={submit}>
            {busy ? 'Đang gửi…' : label}
          </button>
        </div>
      </header>
      <div className="cc-grid">
        <div className="cc-col">
          <section className="cc-card cc-compose">
            <div className="sp-texthead">
              <h2>Bài đăng</h2>
              <button type="button" className={`btn secondary ai${aiOpen ? ' on' : ''}`} aria-expanded={aiOpen} onClick={() => setAiOpen(!aiOpen)}>
                <Icon name="sparkles" size={15} /> Viết bằng AI
              </button>
            </div>
            <div className="sp-pick" role="group" aria-label="Đăng lên kênh">
              {channels.map((c) => {
                const ok = c.supported && !c.disabled;
                const on = sel.includes(c.id);
                return (
                  <button key={c.id} type="button" className={`sp-chip${on ? ' on' : ''}`} aria-pressed={on} disabled={!ok} onClick={() => toggle(c.id)} title={ok ? c.label : c.disabled ? 'Đã tắt trong Postiz' : 'Nền tảng này chỉ đăng trong Postiz'}>
                    <Glyph c={c} size="s" />
                    {c.name}
                    {!ok && <span className="muted"> · {c.video ? 'chỉ video' : 'chỉ trong Postiz'}</span>}
                  </button>
                );
              })}
            </div>
            {chosen.length > 1 && (
              <div className="cc-seg small sp-for" role="radiogroup" aria-label="Nội dung cho kênh">
                <button role="radio" aria-checked={!editing} onClick={() => setEdit('all')}>
                  Chung
                </button>
                {chosen.map((c) => (
                  <button key={c.id} role="radio" aria-checked={edit === c.id} onClick={() => (setEdit(c.id), setLook(c.id))}>
                    {GLYPH[c.identifier] ?? '•'} {short(c)}
                    {own[c.id] !== undefined && <span className="sp-dot" aria-label="có nội dung riêng" />}
                  </button>
                ))}
              </div>
            )}
            {aiOpen && <AiHelp text={value} platform={editing?.identifier} onText={setValue} />}
            <textarea
              className="sp-text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Bạn muốn chia sẻ điều gì?"
              aria-label={editing ? `Nội dung cho ${short(editing)}` : 'Nội dung chung'}
              rows={8}
              autoFocus
            />
            <div className="sp-textfoot">
              {editing ? (
                hasOwn ? (
                  <button type="button" className="cc-link" onClick={() => setOwn(Object.fromEntries(Object.entries(own).filter(([k]) => k !== editing.id)))}>
                    Dùng nội dung chung
                  </button>
                ) : (
                  <span className="muted">Đang dùng nội dung chung – sửa để viết riêng</span>
                )
              ) : (
                <span className="muted">{Object.keys(own).length ? `${Object.keys(own).length} kênh có nội dung riêng` : ''}</span>
              )}
              <span className={value.length > limitOf ? 'cc-warn' : 'muted'}>
                {value.length.toLocaleString('vi-VN')}
                {Number.isFinite(limitOf) ? ` / ${limitOf.toLocaleString('vi-VN')}` : ''} ký tự
              </span>
            </div>
            {long.map(([c, n, max]) => (
              <p key={c.id} className="cc-warn small">
                Quá dài cho {c.name}: {n} / {max} ký tự
              </p>
            ))}
            <div className="sp-media" aria-label="Ảnh">
              {media.map((m) => (
                <span key={m.id} className="sp-thumb">
                  <img src={m.url} alt="" />
                  <button type="button" aria-label="Bỏ ảnh" onClick={() => setMedia(media.filter((x) => x.id !== m.id))}>
                    ✕
                  </button>
                </span>
              ))}
              {media.length < 4 && (
                <>
                  <button type="button" className="sp-addimg" onClick={() => fileRef.current?.click()}>
                    <Icon name="upload" size={18} />
                    Tải ảnh
                  </button>
                  <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/gif,image/webp" multiple onChange={(e) => e.target.files && upload(e.target.files)} />
                  <Later>
                    <GenImageButton aspect="1:1" label="Tạo ảnh bằng AI" onPick={(u) => setMedia((l) => [...l, u])} />
                  </Later>
                </>
              )}
            </div>
            {missingImage.length > 0 && <p className="cc-warn small">{missingImage.map((c) => c.name).join(', ')} cần ít nhất một ảnh.</p>}
          </section>

          <section className="cc-card">
            <h2>Thời gian</h2>
            <div className="sp-when">
              <div className="cc-seg" role="radiogroup" aria-label="Khi nào đăng">
                {(
                  [
                    ['schedule', 'Lên lịch'],
                    ['now', 'Đăng ngay'],
                    ['draft', 'Lưu nháp'],
                  ] as [Mode, string][]
                ).map(([k, l]) => (
                  <button key={k} role="radio" aria-checked={mode === k} onClick={() => setMode(k)}>
                    {l}
                  </button>
                ))}
              </div>
              {mode === 'schedule' && <input type="datetime-local" aria-label="Thời điểm đăng" value={when} min={localInput(new Date())} onChange={(e) => setWhen(e.target.value)} />}
              {mode === 'draft' && <span className="muted">Nháp được duyệt và đăng trong Postiz.</span>}
            </div>
          </section>
        </div>

        <aside className="cc-preview">
          <section className="cc-card">
            <h2>Xem trước</h2>
            {chosen.length > 1 && (
              <div className="cc-seg small sp-for" role="radiogroup" aria-label="Xem trước trên kênh">
                {chosen.map((c) => (
                  <button key={c.id} role="radio" aria-checked={lookAt?.id === c.id} onClick={() => setLook(c.id)}>
                    {GLYPH[c.identifier] ?? '•'} {short(c)}
                  </button>
                ))}
              </div>
            )}
            {lookAt ? <Preview c={lookAt} text={textFor(lookAt.id, text, own)} media={media} /> : <div className="cc-empty">Chọn một kênh để xem trước.</div>}
          </section>
        </aside>
      </div>
      {approvalLink && (
        <Modal title="Link cho khách duyệt" onClose={() => (setApprovalLink(''), navigate('social/approvals'))}>
          <p>Khách mở link này để duyệt, không cần đăng nhập. Bài được duyệt sẽ tự lên lịch.</p>
          <div className="sp-linkbox">
            <code>{approvalLink}</code>
            <button className="btn secondary" onClick={() => navigator.clipboard?.writeText(approvalLink).then(() => toast('Đã sao chép'))}>
              Sao chép
            </button>
          </div>
        </Modal>
      )}
      {queueOpen && <QueuePick text={text} onClose={() => setQueueOpen(false)} />}
    </div>
  );
}

/** AI help above the text: an idea → a post, or a quick rework of the text. */
function AiHelp({ text, platform, onText }: { text: string; platform?: string; onText: (v: string) => void }) {
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState('');
  const [undo, setUndo] = useState<string | null>(null);
  const run = async (action: string) => {
    setBusy(action);
    const r = await act(() => api.post<{ text: string }>('/api/social/ai-write', { action, idea, text, platform }));
    setBusy('');
    if (r?.text) {
      setUndo(text);
      onText(r.text);
    }
  };
  return (
    <div className="sp-ai">
      <div className="sp-ai-row">
        <input value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Ý tưởng, ví dụ: khai trương chi nhánh mới, giảm 30%" aria-label="Ý tưởng cho AI" onKeyDown={(e) => e.key === 'Enter' && (idea.trim() || text.trim()) && run('write')} />
        <button type="button" className="btn" disabled={!!busy || (!idea.trim() && !text.trim())} onClick={() => run('write')}>
          {busy === 'write' ? 'Đang viết…' : 'Viết bài'}
        </button>
      </div>
      <div className="sp-ai-row">
        {AI.map(([k, l]) => (
          <button key={k} type="button" className="sp-aichip" disabled={!!busy || !text.trim()} onClick={() => run(k)}>
            {busy === k ? 'Đang viết…' : l}
          </button>
        ))}
        {platform && (
          <button type="button" className="sp-aichip" disabled={!!busy || !text.trim()} onClick={() => run('fit')}>
            {busy === 'fit' ? 'Đang viết…' : `Hợp với ${PLATFORM[platform]?.replace(/^Trang /, '') ?? platform}`}
          </button>
        )}
        {undo !== null && (
          <button type="button" className="cc-link" onClick={() => (onText(undo), setUndo(null))}>
            Hoàn tác
          </button>
        )}
      </div>
    </div>
  );
}

function QueuePick({ text, onClose }: { text: string; onClose: () => void }) {
  const list = useLoad<{ id: string; name: string; items: unknown[] }[]>(() => api.get('/api/social-queues'), []);
  const [id, setId] = useState('');
  const pick = id || list.data?.[0]?.id || '';
  return (
    <Modal
      title="Thêm vào bài lặp lại"
      onClose={onClose}
      footer={
        list.data?.length ? (
          <button className="btn" disabled={!pick} onClick={async () => (await act(() => api.post(`/api/social-queues/${pick}/items`, { content: text }), 'Đã thêm vào nhóm')) && onClose()}>
            Thêm
          </button>
        ) : (
          <button className="btn" onClick={() => navigate('social/evergreen')}>
            Tạo nhóm bài lặp lại
          </button>
        )
      }
    >
      {!list.data ? null : list.data.length ? (
        <label className="field">
          <span>Nhóm</span>
          <select value={pick} onChange={(e) => setId(e.target.value)}>
            {list.data.map((q) => (
              <option key={q.id} value={q.id}>
                {q.name} ({q.items.length} bài)
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="muted">Chưa có nhóm nào. Nhóm bài lặp lại tự đăng xoay vòng theo lịch tuần.</p>
      )}
    </Modal>
  );
}

// --- live preview --------------------------------------------------------------------------------------------------------

function Preview({ c, text, media }: { c: Channel; text: string; media: Media[] }) {
  const kind = previewKind(c.identifier);
  const body = text.trim() || 'Nội dung bài đăng sẽ hiện ở đây.';
  const imgs = useMemo(() => media.slice(0, 4), [media]);
  const head = (sub: string) => (
    <div className="pv-head">
      <Glyph c={c} size="m" />
      <div>
        <b>{c.name}</b>
        <span>{sub}</span>
      </div>
    </div>
  );
  if (kind === 'photo')
    return (
      <div className="pv pv-photo" aria-label={`Xem trước trên ${c.label}`}>
        {head('')}
        <div className="pv-square">{imgs[0] ? <img src={imgs[0].url} alt="" /> : <span>Instagram cần ít nhất một ảnh</span>}</div>
        <div className="pv-icons" aria-hidden="true">
          ♡ ◯ ➤
        </div>
        <p className="pv-text clamp">
          <b>{c.name}</b> {body}
        </p>
      </div>
    );
  if (kind === 'video')
    return (
      <div className="pv pv-video" aria-label={`Xem trước trên ${c.label}`}>
        {imgs[0] && <img src={imgs[0].url} alt="" />}
        <div className="pv-over">
          <b>{c.name}</b>
          <p className="clamp">{body}</p>
        </div>
      </div>
    );
  if (kind === 'short')
    return (
      <div className="pv pv-short" aria-label={`Xem trước trên ${c.label}`}>
        {head('vừa xong')}
        <p className="pv-text">{body}</p>
        {imgs.length > 0 && (
          <div className={`pv-imgs n${imgs.length}`}>
            {imgs.map((m) => (
              <img key={m.id} src={m.url} alt="" />
            ))}
          </div>
        )}
        <div className="pv-icons" aria-hidden="true">
          ◯ ⟲ ♡
        </div>
      </div>
    );
  return (
    <div className="pv pv-feed" aria-label={`Xem trước trên ${c.label}`}>
      {head('Vừa xong · Công khai')}
      <p className="pv-text clamp">{body}</p>
      {imgs.length > 0 && (
        <div className={`pv-imgs n${imgs.length}`}>
          {imgs.map((m) => (
            <img key={m.id} src={m.url} alt="" />
          ))}
        </div>
      )}
      <div className="pv-actions" aria-hidden="true">
        <span>Thích</span>
        <span>Bình luận</span>
        <span>Chia sẻ</span>
      </div>
    </div>
  );
}
