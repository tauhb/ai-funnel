import { useEffect, useState } from 'react';
import { api } from '../api';
import { act, ActionMenu, confirmAsk, navigate, pressable, Select, TagInput, useLoad } from '../ui';
import { ComposerHead, StepCard } from './DocParts';
import { dayMonth } from './parts';
import { blankRule, dmButtons, MODES, PLATFORMS, ruleBody, ruleProblem, ruleSentence, type Rule } from './comment-dm-model';
import './campaign-composer.css';
import './doc-composer.css';
import './comment-dm.css';

/**
 * "+ Quy tắc" of Bình luận → tin nhắn (comment-dm/new, comment-dm/<id>) in five short steps like the approved composers:
 * chọn bài/trang → từ khóa → trả lời công khai → tin nhắn riêng → xác nhận, with a live preview of what the commenter sees.
 * Every field of the classic dialog (pages/CommentDm.tsx RuleDialog) is here. Saving is POST/PATCH /api/ig-comments/rules.
 */

type FStep = 'where' | 'keys' | 'public' | 'dm' | 'confirm';
const STEPS: readonly (readonly [FStep, string])[] = [
  ['where', 'Bài & trang'],
  ['keys', 'Từ khóa'],
  ['public', 'Trả lời công khai'],
  ['dm', 'Tin nhắn riêng'],
  ['confirm', 'Xác nhận'],
];

interface Media {
  id: string;
  label: string;
  type: string;
  at: string | null;
}

export function CommentDmFlow({ id }: { id: string }) {
  const rules = useLoad<Rule[]>(() => (id ? api.get('/api/ig-comments/rules') : Promise.resolve([])), [id]);
  const workflows = useLoad<any[]>(() => api.get('/api/workflows'), []);
  const [r, setR] = useState<Rule | null>(id ? null : blankRule());
  const [step, setStep] = useState<FStep>('where');
  const [busy, setBusy] = useState(false);
  const [media, setMedia] = useState<Media[] | null>(null);
  const [mediaErr, setMediaErr] = useState('');

  useEffect(() => {
    if (id && rules.data && !r) {
      const found = rules.data.find((x) => x.id === id);
      setR(found ? { ...blankRule(), ...found } : null);
    }
  }, [id, rules.data, r]);

  if (id && rules.data && !rules.data.some((x) => x.id === id))
    return (
      <div className="s2-today cdm">
        <p className="t2-empty">
          Không tìm thấy quy tắc này.{' '}
          <button type="button" className="cdm-link" onClick={() => navigate('comment-dm')}>
            Về danh sách
          </button>
        </p>
      </div>
    );
  if (!r) return <div className="cc dc cdm-flow" aria-busy="true" />;

  const set = (p: Partial<Rule>) => setR({ ...r, ...p });
  const story = r.kind === 'story_reply';
  const problem = ruleProblem(r);
  const say = ruleSentence(r);
  const btns = dmButtons(r);
  const flows = (workflows.data ?? []).filter((w) => w.status === 'active').map((w) => [w.id, w.name] as [string, string]);

  const loadMedia = async () => {
    setMediaErr('');
    try {
      setMedia(await api.get<Media[]>(`/api/ig-comments/media?platform=${r.platform === 'facebook' ? 'facebook' : 'instagram'}`));
    } catch (e) {
      setMedia([]);
      setMediaErr((e as Error).message);
    }
  };
  const save = async () => {
    if (problem) return setStep(problem.step);
    setBusy(true);
    const body = { ...ruleBody(r), name: r.name.trim() || r.keywords[0] || 'Quy tắc mới' };
    const ok = await act(() => (id ? api.patch(`/api/ig-comments/rules/${id}`, body) : api.post('/api/ig-comments/rules', body)), 'Đã lưu quy tắc');
    setBusy(false);
    if (ok) navigate('comment-dm');
  };
  const remove = async () => {
    if (!confirmAsk(`Xóa quy tắc “${r.name}”? Nhật ký vẫn được giữ.`)) return;
    if (await act(() => api.del(`/api/ig-comments/rules/${id}`), 'Đã xóa quy tắc')) navigate('comment-dm');
  };
  const setBtn = (i: number, p: Partial<Rule['buttons'][number]>) => set({ buttons: r.buttons.map((b, j) => (j === i ? { ...b, ...p } : b)) });
  const next = (s: FStep, label: string) => (
    <button type="button" className="btn" onClick={() => setStep(s)}>
      {label}
    </button>
  );
  const back = (s: FStep) => (
    <button type="button" className="btn secondary" onClick={() => setStep(s)}>
      Quay lại
    </button>
  );
  const foot = (b: FStep | null, n: FStep, label: string) => (
    <>
      {b && back(b)}
      {next(n, label)}
    </>
  );

  const head = (
    <ComposerHead<FStep>
      back="comment-dm"
      backLabel="Về Bình luận → tin nhắn"
      title={r.name}
      onTitle={(v) => set({ name: v.slice(0, 120) })}
      titleLabel="Tên quy tắc"
      state={!id ? ['Mới', ''] : r.enabled ? ['Đang bật', 'ok'] : ['Đang tắt', '']}
      step={step}
      onStep={setStep}
      steps={STEPS}
      actions={
        id ? (
          <>
            <ActionMenu label="Thao tác khác">
              <button type="button" className="btn secondary danger-text" onClick={() => void remove()}>
                Xóa quy tắc
              </button>
            </ActionMenu>
            <button type="button" className="btn dc-keep" disabled={busy || !!problem} title={problem?.text} onClick={() => void save()}>
              Lưu
            </button>
          </>
        ) : null
      }
    />
  );

  const choice = (on: boolean, onPick: () => void, title: string, sub: string) => (
    <div className={`cdm-choice${on ? ' on' : ''}`} role="radio" aria-checked={on} {...pressable(onPick)}>
      <b>{title}</b>
      <small>{sub}</small>
    </div>
  );

  return (
    <div className="cc dc cdm-flow">
      {head}
      <div className="dc-grid cdm-grid">
        <div className="cc-col dc-main">
          <StepCard<FStep> k="where" step={step} steps={STEPS} foot={foot(null, 'keys', 'Tiếp: từ khóa')}>
            <div className="cdm-choices" role="radiogroup" aria-label="Kích hoạt khi">
              {choice(!story, () => set({ kind: 'comment' }), 'Bình luận dưới bài', 'Bài viết hoặc reel')}
              {choice(story, () => set({ kind: 'story_reply', platform: 'instagram', scope: 'all' }), 'Trả lời story', 'Chỉ Instagram')}
            </div>
            {!story && (
              <>
                <div className="cdm-lbl">Nền tảng</div>
                <div className="cdm-seg" role="radiogroup" aria-label="Nền tảng">
                  {PLATFORMS.map(([k, label]) => (
                    <button key={k} type="button" role="radio" aria-checked={r.platform === k} onClick={() => set({ platform: k, media_id: '', media_label: '' })}>
                      {label}
                    </button>
                  ))}
                </div>
                <div className="cdm-lbl">Bài nào?</div>
                <div className="cdm-seg" role="radiogroup" aria-label="Bài nào">
                  <button type="button" role="radio" aria-checked={r.scope === 'all'} onClick={() => set({ scope: 'all' })}>
                    Mọi bài & reel
                  </button>
                  <button type="button" role="radio" aria-checked={r.scope === 'post'} onClick={() => set({ scope: 'post' })}>
                    Một bài cụ thể
                  </button>
                </div>
                {r.scope === 'post' && (
                  <div className="cdm-post">
                    <div className="cc-row">
                      <input className="grow" value={r.media_id} onChange={(e) => set({ media_id: e.target.value.trim(), media_label: '' })} placeholder="ID bài viết hoặc reel" aria-label="ID bài viết" />
                      <button type="button" className="btn secondary" onClick={() => void loadMedia()}>
                        Tải bài viết
                      </button>
                    </div>
                    {r.media_label && <p className="cdm-picked">Đã chọn: {r.media_label}</p>}
                    {mediaErr && <p className="cdm-bad">{mediaErr}</p>}
                    {media && media.length > 0 && (
                      <ul className="cdm-media">
                        {media.map((m) => (
                          <li key={m.id} className={m.id === r.media_id ? 'on' : undefined} {...pressable(() => set({ media_id: m.id, media_label: m.label }))}>
                            <b>{m.label || m.type}</b>
                            <small>
                              {m.type}
                              {m.at ? ` · ${dayMonth(m.at)}` : ''}
                            </small>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </>
            )}
          </StepCard>

          <StepCard<FStep> k="keys" step={step} steps={STEPS} foot={foot('where', 'public', 'Tiếp: trả lời công khai')}>
            <div className="cdm-lbl">Khớp khi bình luận</div>
            <div className="cdm-seg" role="radiogroup" aria-label="Cách khớp">
              {MODES.map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={r.match_mode === k} onClick={() => set({ match_mode: k })}>
                  {label}
                </button>
              ))}
            </div>
            {r.match_mode !== 'any' && (
              <>
                <div className="cdm-lbl">Từ khóa</div>
                <TagInput value={r.keywords} onChange={(v) => set({ keywords: v })} placeholder="giá, inbox, tư vấn… (Enter để thêm)" />
                <p className="cdm-hint">Không phân biệt hoa thường, dấu, dấu câu hay emoji.</p>
              </>
            )}
          </StepCard>

          <StepCard<FStep> k="public" step={step} steps={STEPS} foot={foot('keys', 'dm', 'Tiếp: tin nhắn riêng')}>
            {story ? (
              <p className="dc-info">Trả lời story không có bình luận công khai – chỉ gửi tin nhắn riêng.</p>
            ) : (
              <>
                <p className="cdm-hint">Các câu được dùng lần lượt, tránh bị coi là spam. Để trống = không trả lời công khai.</p>
                <div className="cdm-lines">
                  {r.public_replies.map((t, i) => (
                    <div className="cc-row" key={i}>
                      <input className="grow" value={t} maxLength={300} onChange={(e) => set({ public_replies: r.public_replies.map((x, j) => (j === i ? e.target.value : x)) })} placeholder="Mình đã nhắn riêng cho bạn rồi nhé 📩" aria-label={`Câu trả lời ${i + 1}`} />
                      <button type="button" className="btn ghost small" aria-label={`Bỏ câu ${i + 1}`} onClick={() => set({ public_replies: r.public_replies.filter((_, j) => j !== i) })}>
                        ✕
                      </button>
                    </div>
                  ))}
                  {r.public_replies.length < 10 && (
                    <button type="button" className="btn secondary small cdm-add" onClick={() => set({ public_replies: [...r.public_replies, ''] })}>
                      + Câu khác
                    </button>
                  )}
                </div>
              </>
            )}
          </StepCard>

          <StepCard<FStep> k="dm" step={step} steps={STEPS} foot={foot('public', 'confirm', 'Tiếp: xác nhận')}>
            <label className="field">
              <span>Nội dung</span>
              <textarea rows={4} maxLength={1000} value={r.dm_text} onChange={(e) => set({ dm_text: e.target.value })} placeholder="Chào bạn! Học phí khóa học là…" />
            </label>
            <p className="cdm-hint">{story ? 'Gửi vào cuộc trò chuyện nơi người đó trả lời story.' : 'Meta cho phép một tin nhắn riêng cho mỗi bình luận; khi khách trả lời, cửa sổ 24 giờ mở ra.'}</p>
            <div className="dc-grid2">
              <label className="field">
                <span>Liên kết (https)</span>
                <input value={r.link_url} onChange={(e) => set({ link_url: e.target.value })} placeholder="https://…" />
              </label>
              <label className="field">
                <span>Chữ trên nút liên kết</span>
                <input value={r.link_label} maxLength={20} onChange={(e) => set({ link_label: e.target.value })} />
              </label>
            </div>
            <div className="cdm-lbl">Nút thêm (tối đa 3 nút tính cả nút liên kết)</div>
            <div className="cdm-lines">
              {r.buttons.map((b, i) => (
                <div className="cc-row cdm-btnrow" key={i}>
                  <Select value={b.type} onChange={(v) => setBtn(i, { type: v as 'reply' | 'url' })} options={[['reply', 'Trả lời'], ['url', 'Liên kết']]} aria={`Loại nút ${i + 1}`} />
                  <input className="grow" value={b.title} maxLength={20} onChange={(e) => setBtn(i, { title: e.target.value })} placeholder="Chữ trên nút" aria-label={`Chữ nút ${i + 1}`} />
                  <input className="grow" value={b.value} onChange={(e) => setBtn(i, { value: e.target.value })} placeholder={b.type === 'url' ? 'https://…' : 'Câu gửi lại (trống = chữ trên nút)'} aria-label={`Giá trị nút ${i + 1}`} />
                  <button type="button" className="btn ghost small" aria-label={`Bỏ nút ${i + 1}`} onClick={() => set({ buttons: r.buttons.filter((_, j) => j !== i) })}>
                    ✕
                  </button>
                </div>
              ))}
              {r.buttons.length + (r.link_url ? 1 : 0) < 3 && (
                <button type="button" className="btn secondary small cdm-add" onClick={() => set({ buttons: [...r.buttons, { type: 'reply', title: '', value: '' }] })}>
                  + Nút
                </button>
              )}
            </div>
          </StepCard>

          <StepCard<FStep>
            k="confirm"
            step={step}
            steps={STEPS}
            foot={
              <>
                {back('dm')}
                <button type="button" className="btn" disabled={busy || !!problem} onClick={() => void save()}>
                  {id ? 'Lưu quy tắc' : 'Tạo quy tắc'}
                </button>
              </>
            }
          >
            <p className="cdm-sum">
              {say.when} <span className="cdm-arrow">→</span> {say.then}.
            </p>
            {problem && (
              <p className="dc-note">
                {problem.text}{' '}
                <button type="button" className="cdm-link" onClick={() => setStep(problem.step)}>
                  Sửa
                </button>
              </p>
            )}
            <label className="field">
              <span>Tên quy tắc</span>
              <input value={r.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} placeholder={r.keywords[0] ? `Từ khóa “${r.keywords[0]}”` : 'Hỏi giá khóa học'} />
            </label>
            <div className="cdm-lbl">Gắn thẻ cho khách</div>
            <TagInput value={r.tags} onChange={(v) => set({ tags: v })} placeholder="hoi-gia, lead-khoa-hoc" />
            <p className="cdm-hint">Người bình luận được tạo (hoặc nhận ra) thành khách hàng và gắn các thẻ này.</p>
            <label className="field">
              <span>Chạy quy trình (tùy chọn)</span>
              <Select value={r.workflow_id} onChange={(v) => set({ workflow_id: v })} options={flows} placeholder="Không chạy" />
            </label>
            <details className="cc-fold">
              <summary>Giới hạn</summary>
              <div className="cc-fold-body">
                <label className="field cdm-narrow">
                  <span>Tối đa mỗi giờ (1–700)</span>
                  <input type="number" min={1} max={700} value={r.max_per_hour} onChange={(e) => set({ max_per_hour: Math.max(1, Math.min(700, Number(e.target.value) || 60)) })} />
                </label>
                <label className="check">
                  <input type="checkbox" checked={r.once_per_person} onChange={(e) => set({ once_per_person: e.target.checked })} /> Mỗi người chỉ nhận tin nhắn riêng một lần
                </label>
              </div>
            </details>
            <label className="check cdm-enabled">
              <input type="checkbox" checked={r.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> Bật quy tắc ngay
            </label>
          </StepCard>
        </div>

        <aside className="dc-side cdm-side" aria-label="Xem trước">
          <section className="cc-card cdm-preview">
            <h2>Khách sẽ thấy</h2>
            {!story && (
              <div className="cdm-pv-post">
                <small>{r.scope === 'post' ? r.media_label || (r.media_id ? `Bài ${r.media_id}` : 'Bài viết của bạn') : 'Bất kỳ bài nào của bạn'}</small>
                <div className="cdm-pv-c">
                  <b>Khách</b> {r.match_mode === 'any' ? 'Hay quá!' : r.keywords[0] || 'giá'}
                </div>
                {r.public_replies.some((x) => x.trim()) && (
                  <div className="cdm-pv-c cdm-pv-reply">
                    <b>Bạn</b> {r.public_replies.find((x) => x.trim())}
                  </div>
                )}
              </div>
            )}
            <div className="cdm-pv-dm">
              <small>Tin nhắn riêng</small>
              <div className="cdm-pv-bubble">{r.dm_text.trim() || (r.link_url ? r.link_label || 'Mở ngay' : 'Xin chào!')}</div>
              {btns.length > 0 && (
                <div className="cdm-pv-btns">
                  {btns.map((b, i) => (
                    <span key={i}>
                      {b.type === 'url' ? '🔗 ' : ''}
                      {b.title}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
