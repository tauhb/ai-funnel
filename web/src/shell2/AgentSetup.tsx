import { Suspense, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { ownWords } from '../single-business';
import { Icon } from '../icons';
import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { act, ActionMenu, Check, confirmAsk, Field, Input, Link, navigate, Select, Spinner, Textarea, useLoad } from '../ui';
import { agentBody, agentDefaults, CADENCE, CHANNELS, DELIVER, EMOJIS, isStep, KNOWLEDGE, MODES, STEPS, stepProblem, VISIBILITY, WEEKDAYS, channelLabel, modeLabel, type Agent, type Step } from './agents-model';
import { cloneAgent, deleteAgent, downloadAgent, openAgentChat, RunsModal } from './AgentsHome';
import { Fold } from './Fold';
import './campaign-composer.css';
import './agents.css';

/**
 * Creating and editing a Nhân viên AI in the new frame. agents/new asks how (describe it and let the AI draft it – the classic
 * AgentAiCreate dialog – or set it up yourself, or a template / an import); then four steps like the approved composers:
 * Vai trò → Kiến thức → Kênh & công cụ → Thử trò chuyện. Every field of the classic editor (web/src/agent/AgentEditor.tsx) is
 * here; rare ones sit in folds. A new agent is saved when it leaves the first step.
 */

const { AgentAiCreate } = lazyPages(() => import('../agent/AgentAiCreate'), 'AgentAiCreate');
const { ImportAgent } = lazyPages(() => import('../agent/AgentsPage'), 'ImportAgent');

/** The accent of the chosen look as #rrggbb – the colour picker's start when the agent has no colour of its own. */
const brandHex = () => {
  const c = document.createElement('canvas').getContext('2d');
  if (!c) return '';
  c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || 'black';
  return /^#[0-9a-f]{6}$/i.test(c.fillStyle) ? c.fillStyle : '';
};

const stepFromUrl = (): Step => {
  const s = new URLSearchParams(location.search).get('step');
  return isStep(s) ? s : 'role';
};

/** agents/new: how to start. */
export function AgentNew() {
  const [how, setHow] = useState<'ai' | 'manual' | 'import' | null>(() => (new URLSearchParams(location.search).get('how') === 'manual' ? 'manual' : null));
  if (how === 'manual') return <AgentSetup />;
  return (
    <div className="cc ag-new">
      <header className="cc-head locked">
        <div className="cc-title">
          <Link to="agents" className="cc-back" label="Về danh sách nhân viên AI">
            <Icon name="back" size={16} />
          </Link>
          <h1 className="ag-h1">Nhân viên AI mới</h1>
        </div>
      </header>
      <div className="ag-choice" role="list">
        <button role="listitem" className="ag-pick ai" onClick={() => setHow('ai')} data-tour="agents-ai">
          <span className="ag-pick-ico" aria-hidden="true">
            <Icon name="ai" size={22} />
          </span>
          <b>Mô tả để AI tạo</b>
          <span>Kể việc cần làm, AI chọn công cụ, viết hướng dẫn và chế độ an toàn. Bạn xem lại rồi mới lưu.</span>
        </button>
        <button role="listitem" className="ag-pick" onClick={() => setHow('manual')} data-tour="agents-manual">
          <span className="ag-pick-ico" aria-hidden="true">
            <Icon name="edit" size={22} />
          </span>
          <b>Tự cài</b>
          <span>Đi qua 4 bước: vai trò, kiến thức, kênh & công cụ, rồi thử trò chuyện.</span>
        </button>
      </div>
      <p className="ag-more">
        Hoặc <Link to="agents/templates">bắt đầu từ mẫu có sẵn</Link> ·{' '}
        <button className="ag-link" onClick={() => setHow('import')}>
          nhập từ tệp JSON
        </button>
      </p>
      {how === 'ai' && (
        <Suspense fallback={null}>
          <AgentAiCreate onClose={() => setHow(null)} onCreated={(a: any) => navigate(`agents/setup/${a.id}`)} />
        </Suspense>
      )}
      {how === 'import' && (
        <Suspense fallback={null}>
          <ImportAgent onClose={() => setHow(null)} onDone={() => navigate('agents')} />
        </Suspense>
      )}
    </div>
  );
}

/** agents/setup/<id>: the four steps for an existing agent. */
export function AgentEdit({ id }: { id: string }) {
  const one = useLoad(() => api.get<Agent>(`/api/agents/${id}`), [id]);
  if (one.error) return <p className="error">{one.error}</p>;
  if (!one.data) return <Spinner />;
  return <AgentSetup key={id} initial={one.data} />;
}

function AgentSetup({ initial }: { initial?: Agent }) {
  const session = useSession();
  const admin = session.user.role === 'admin';
  const [a, setA] = useState<Agent>(() => agentDefaults(initial));
  const [step, setStep] = useState<Step>(stepFromUrl);
  const [dirty, setDirty] = useState(false);
  const [problem, setProblem] = useState('');
  const [logs, setLogs] = useState(false);
  const set = (patch: Partial<Agent>) => (setA((x) => ({ ...x, ...patch })), setDirty(true), setProblem(''));
  const saved = !!a.id;
  const locked = a.can_edit === false;

  const save = async (quiet = false): Promise<Agent | null> => {
    if (locked) return a;
    const p = stepProblem(a, step);
    if (p) return setProblem(p), null;
    const r = await act(() => (a.id ? api.patch<Agent>(`/api/agents/${a.id}`, agentBody(a, admin)) : api.post<Agent>('/api/agents', agentBody(a, admin))), quiet ? undefined : 'Đã lưu');
    if (!r) return null;
    setA(agentDefaults(r));
    setDirty(false);
    window.dispatchEvent(new CustomEvent('pghl:agent-changed'));
    return r;
  };
  const go = async (s: Step) => {
    if (s === step) return;
    if (dirty || !saved) {
      const r = await save(true);
      if (!r) return;
      if (!saved) return navigate(`agents/setup/${r.id}?step=${s}`);
    }
    setStep(s);
    history.replaceState(history.state, '', `${location.pathname}?step=${s}`);
    window.scrollTo({ top: 0 });
  };
  const idx = STEPS.findIndex(([k]) => k === step);
  const next = idx < STEPS.length - 1 ? STEPS[idx + 1] : null;
  const prev = idx > 0 ? STEPS[idx - 1] : null;

  return (
    <div className="cc ag-setup">
      <header className="cc-head">
        <div className="cc-title">
          <Link to="agents" className="cc-back" label="Về danh sách nhân viên AI">
            <Icon name="back" size={16} />
          </Link>
          <span className="ag-av sm" aria-hidden="true">
            {a.emoji}
          </span>
          <input className="cc-name" value={a.name} placeholder="Tên nhân viên AI" disabled={locked} onChange={(e) => set({ name: e.target.value })} onBlur={() => saved && dirty && void save(true)} aria-label="Tên nhân viên AI" data-tour="agent-name" />
        </div>
        <ol className="cc-steps ag-steps" aria-label="Các bước">
          {STEPS.map(([k, label], i) => (
            <li key={k}>
              <button type="button" aria-current={k === step ? 'step' : undefined} className={i < idx ? 'done' : ''} onClick={() => void go(k)}>
                <span className="cc-num">{i < idx ? <Icon name="ok" size={12} /> : i + 1}</span>
                <span className="ag-step-label">{label}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="cc-acts">
          {!locked && (
            <button type="button" className="btn secondary" onClick={() => void save()} data-tour="agent-save">
              Lưu
            </button>
          )}
          {saved && (
            <ActionMenu label="Thêm thao tác">
              <button type="button" onClick={() => openAgentChat(a.id!)}>
                Trò chuyện
              </button>
              <button type="button" onClick={async () => {
                const c = await cloneAgent(a);
                if (c) navigate(`agents/setup/${c.id}`);
              }}>
                Nhân bản
              </button>
              <button type="button" onClick={() => setLogs(true)}>
                Nhật ký
              </button>
              <button type="button" onClick={() => void downloadAgent(a)}>
                Xuất JSON
              </button>
              {!locked && (
                <button type="button" className="danger" onClick={async () => (await deleteAgent(a)) && navigate('agents')}>
                  Xoá
                </button>
              )}
            </ActionMenu>
          )}
        </div>
      </header>

      <fieldset className="ag-body" disabled={locked}>
        {step === 'role' && <RoleStep a={a} set={set} admin={admin} />}
        {step === 'knowledge' && <KnowledgeStep a={a} set={set} />}
        {step === 'channels' && <ChannelsStep a={a} set={set} />}
        {step === 'test' && <TestStep a={a} onLogs={() => setLogs(true)} />}
      </fieldset>

      <div className="cc-foot ag-foot">
        {problem && <span className="cc-warn ag-problem">{problem}</span>}
        {prev && (
          <button type="button" className="btn secondary" onClick={() => void go(prev[0])}>
            Quay lại
          </button>
        )}
        {next ? (
          <button type="button" className="btn" onClick={() => void go(next[0])}>
            Tiếp: {next[1]}
          </button>
        ) : (
          <button type="button" className="btn" onClick={async () => (locked || !dirty || (await save(true))) && navigate('agents')}>
            Xong
          </button>
        )}
      </div>
      {logs && a.id && <RunsModal agent={a} onClose={() => setLogs(false)} />}
    </div>
  );
}

type StepProps = { a: Agent; set: (p: Partial<Agent>) => void };

function RoleStep({ a, set, admin }: StepProps & { admin: boolean }) {
  return (
    <div className="cc-grid ag-grid">
      <section className="cc-card">
        <h2>Nhân viên này làm gì?</h2>
        <Field label="Vai trò (một dòng)" hint="Hiện ở danh sách.">
          <Input value={a.description} onChange={(v) => set({ description: v })} placeholder="Ví dụ: Trả lời giá, giờ mở cửa và đặt lịch cho khách" />
        </Field>
        <Field label="Hướng dẫn" hint="Giọng điệu, quy tắc, điều không bao giờ được làm.">
          <Textarea value={a.instructions} onChange={(v) => set({ instructions: v })} rows={7} placeholder="Bạn là lễ tân của spa. Xưng em, gọi khách là anh/chị…" />
        </Field>
        <Fold id="agent-look" label="Biểu tượng, câu hỏi gợi ý, ai được dùng" values={[a.starters.length, a.visibility !== 'private' ? 1 : 0]}>
          <div className="cc-row ag-look">
            <Field label="Biểu tượng">
              <Select value={a.emoji} onChange={(v) => set({ emoji: v })} options={EMOJIS.includes(a.emoji) ? EMOJIS : [a.emoji, ...EMOJIS]} aria="Biểu tượng" />
            </Field>
            <Field label="Màu">
              <input type="color" className="ag-color" value={a.color || brandHex()} onChange={(e) => set({ color: e.target.value })} aria-label="Màu" />
            </Field>
          </div>
          <Field label="Câu hỏi gợi ý" hint="Mỗi dòng một câu, hiện thành nút trong chat (tối đa 8).">
            <Textarea value={a.starters.join('\n')} onChange={(v) => set({ starters: v.split('\n').slice(0, 8) })} rows={3} />
          </Field>
          <Field label="Ai được dùng">
            <Select value={a.visibility} onChange={(v) => set({ visibility: v })} options={VISIBILITY.filter(([k]) => admin || k !== 'team' || a.visibility === 'team')} aria="Ai được dùng" />
          </Field>
        </Fold>
      </section>
      <section className="cc-card">
        <h2>Được phép làm gì?</h2>
        <div className="ag-modes" role="radiogroup" aria-label="Chế độ an toàn" data-tour="agent-mode">
          {MODES.map(([k, label, text]) => (
            <label key={k} className={a.mode === k ? 'on' : ''}>
              <input type="radio" name="agent-mode" checked={a.mode === k} onChange={() => set({ mode: k })} />
              <span>
                <b>{label}</b>
                <small>{text}</small>
              </span>
            </label>
          ))}
        </div>
        <Fold id="agent-safety" label="An toàn nâng cao" values={[a.web_fetch, a.max_steps !== 12 ? 1 : 0, !a.confirm_sensitive]}>
          {admin ? (
            <Check
              checked={!!a.confirm_sensitive}
              onChange={(v) => (v || confirmAsk('Thật sự cho gửi, xoá và thanh toán mà không hỏi lại? Sau khi đọc email hoặc trang web, nhân viên AI vẫn sẽ hỏi.')) && set({ confirm_sensitive: v })}
              label="Luôn xác nhận gửi, xoá, thanh toán và đăng bài (nên bật)"
            />
          ) : (
            <p className="muted small">{ownWords('Gửi, xoá, thanh toán và đăng bài luôn cần xác nhận (chỉ admin agency tắt được).')}</p>
          )}
          <Check checked={!!a.web_fetch} onChange={(v) => set({ web_fetch: v })} label="Được đọc trang web công khai" />
          <Field label="Số bước tối đa mỗi việc">
            <Input type="number" min={1} max={30} value={a.max_steps} onChange={(v) => set({ max_steps: Number(v) || 12 })} />
          </Field>
          <p className="muted small">Luôn làm việc với quyền của bạn, chỉ trong doanh nghiệp này. Mọi thay đổi ghi vào nhật ký. Nội dung email, chat, trang web chỉ là dữ liệu, không ra lệnh được cho nhân viên AI.</p>
        </Fold>
      </section>
    </div>
  );
}

function KnowledgeStep({ a, set }: StepProps) {
  const memory = useLoad(() => (a.id ? api.get<any[]>(`/api/agent/memory?agent_id=${a.id}`) : Promise.resolve([])), [a.id]);
  const src = a.knowledge.sources;
  return (
    <div className="cc-grid ag-grid">
      <section className="cc-card">
        <h2>Nhân viên cần biết gì?</h2>
        <Field label="Kiến thức riêng" hint="Giá, giờ mở cửa, quy trình, câu hỏi hay gặp. Không ghi mật khẩu.">
          <Textarea value={a.knowledge.text} onChange={(v) => set({ knowledge: { ...a.knowledge, text: v } })} rows={10} placeholder={'Giờ mở cửa: 9:00–20:00\nGội đầu dưỡng sinh: 150.000 đ / 60 phút'} />
        </Field>
      </section>
      <section className="cc-card">
        <h2>Lấy thêm từ</h2>
        <div className="ag-checks">
          {KNOWLEDGE.map(([k, l]) => (
            <Check key={k} checked={src.includes(k)} onChange={(v) => set({ knowledge: { ...a.knowledge, sources: v ? [...src, k] : src.filter((x) => x !== k) } })} label={l} />
          ))}
        </div>
        <Fold id="agent-memory" label={`Ghi nhớ${memory.data?.length ? ` (${memory.data.length})` : ''}`} values={[memory.data?.length]}>
          <Check checked={!!a.memory} onChange={(v) => set({ memory: v })} label="Được ghi nhớ giữa các cuộc trò chuyện" />
          {memory.data?.map((n: any) => (
            <div key={n.id} className="ag-note-row">
              <span>{n.text}</span>
              <button type="button" className="icon-btn" aria-label="Xoá ghi nhớ" onClick={async () => (await act(() => api.del(`/api/agent/memory/${n.id}?agent_id=${a.id}`))) && memory.reload()}>
                ✕
              </button>
            </div>
          ))}
        </Fold>
      </section>
    </div>
  );
}

function ChannelsStep({ a, set }: StepProps) {
  const tools = useLoad(() => api.get<any[]>('/api/agent/tools'), []);
  const boot = useLoad(() => api.get<any>('/api/agent/bootstrap'), []);
  const [models, setModels] = useState<string[]>([]);
  useEffect(() => {
    if (!a.connection_id || a.connection_id === 'bridge') return setModels([]);
    api
      .get<any>(`/api/ai-connections/${a.connection_id}/models`)
      .then((r) => setModels(r.models ?? []))
      .catch(() => setModels([]));
  }, [a.connection_id]);
  const groups = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const t of tools.data ?? []) m.set(t.group, [...(m.get(t.group) ?? []), t]);
    return [...m.entries()].sort((x, y) => (x[0] === 'Agent' ? -1 : y[0] === 'Agent' ? 1 : x[0].localeCompare(y[0])));
  }, [tools.data]);
  const all = a.tools === null;
  const has = (name: string) => all || (a.tools ?? []).includes(name);
  const toggleTool = (names: string[], on: boolean) => {
    const cur: string[] = all ? (tools.data ?? []).map((t) => t.name) : (a.tools ?? []);
    set({ tools: on ? [...new Set([...cur, ...names])] : cur.filter((n) => !names.includes(n)) });
  };
  const r = a.responder;
  const setR = (p: Partial<Agent['responder']>) => set({ responder: { ...r, ...p } });
  const upS = (i: number, p: any) => set({ schedules: a.schedules.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const count = all ? 'tất cả' : String(a.tools?.length ?? 0);
  return (
    <div className="cc-grid ag-grid">
      <section className="cc-card">
        <div className="ag-card-head">
          <h2>Trả lời khách trên kênh</h2>
          <button type="button" className="a2-switch" role="switch" aria-checked={!!r.enabled} aria-label={r.enabled ? 'Tắt tự trả lời' : 'Bật tự trả lời'} onClick={() => setR({ enabled: !r.enabled })} />
        </div>
        <div className="ag-chips" role="group" aria-label="Kênh">
          {CHANNELS.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={r.channels.includes(k)} onClick={() => setR({ channels: r.channels.includes(k) ? r.channels.filter((x) => x !== k) : [...r.channels, k] })}>
              {l}
            </button>
          ))}
        </div>
        <Field label="Trả lời dạng">
          <Select value={r.mode} onChange={(v) => setR({ mode: v as 'draft' | 'send' })} options={[['draft', 'Bản nháp (nhóm bấm gửi)'], ['send', a.mode === 'auto' ? 'Gửi thẳng' : 'Gửi thẳng (chỉ ở chế độ Tự chủ)']]} aria="Trả lời dạng" />
        </Field>
        <Check checked={!!r.outside_hours} onChange={(v) => setR({ outside_hours: v })} label="Chỉ ngoài giờ làm việc" />
        <p className="muted small">Không đụng vào cuộc trò chuyện nhóm đã nhận. Kênh mà Trợ lý AI đang trả lời (chatbot, nháp email) vẫn để Trợ lý AI.</p>
        <Fold id="agent-schedules" label={`Lịch chạy${a.schedules.length ? ` (${a.schedules.length})` : ''}`} values={[a.schedules.length]}>
          {a.schedules.map((s, i) => (
            <div key={s.id ?? i} className="ag-sched">
              <Input value={s.prompt} onChange={(v) => upS(i, { prompt: v })} placeholder="Việc cần làm, ví dụ: hôm nay có gì quan trọng?" aria-label="Việc cần làm" />
              <div className="cc-row">
                <Select value={s.cadence} onChange={(v) => upS(i, { cadence: v })} options={CADENCE} aria="Tần suất" />
                {s.cadence === 'weekly' && <Select value={String(s.weekday ?? 0)} onChange={(v) => upS(i, { weekday: Number(v) })} options={WEEKDAYS} aria="Thứ" />}
                {s.cadence === 'monthly' && <Input type="number" min={1} max={28} value={s.day ?? 1} onChange={(v) => upS(i, { day: Number(v) })} aria-label="Ngày trong tháng" className="ag-num" />}
                <Input type="time" value={s.time} onChange={(v) => upS(i, { time: v })} aria-label="Giờ" className="ag-time" />
                <Select value={s.deliver} onChange={(v) => upS(i, { deliver: v })} options={DELIVER} aria="Nhận kết quả qua" />
                <button type="button" className="icon-btn" aria-label="Xoá lịch chạy" onClick={() => set({ schedules: a.schedules.filter((_, j) => j !== i) })}>
                  ✕
                </button>
              </div>
            </div>
          ))}
          <button type="button" className="btn small secondary ag-add" onClick={() => set({ schedules: [...a.schedules, { cadence: 'daily', time: '08:00', prompt: '', deliver: 'notification', enabled: true, weekday: 0, day: 1 }] })}>
            + Lịch chạy
          </button>
          <p className="muted small">Việc cần xác nhận khi chạy theo lịch sẽ nằm ở "Chờ duyệt".</p>
        </Fold>
      </section>
      <section className="cc-card">
        <h2>Công cụ được dùng</h2>
        <Check checked={all} onChange={(v) => set({ tools: v ? null : (tools.data ?? []).filter((t) => t.source === 'agent').map((t) => t.name) })} label="Tất cả công cụ (cả công cụ thêm sau này)" tour="agent-all-tools" />
        {!all && (
          <div className="ag-tools" data-tour="agent-tool-groups">
            {groups.map(([g, list]) => {
              const every = list.every((x) => has(x.name));
              return (
                <details key={g} className="ag-tool-group">
                  <summary>
                    <span>{g}</span>
                    <small>
                      {list.filter((x) => has(x.name)).length}/{list.length}
                    </small>
                  </summary>
                  <button type="button" className="ag-link" onClick={() => toggleTool(list.map((t) => t.name), !every)}>
                    {every ? 'Bỏ chọn cả nhóm' : 'Chọn cả nhóm'}
                  </button>
                  {list.map((t) => (
                    <Check
                      key={t.name}
                      checked={has(t.name)}
                      onChange={(v) => toggleTool([t.name], v)}
                      label={
                        <span title={t.description}>
                          {t.title}
                          {t.klass === 'write' && <span className="ag-klass">thay đổi</span>}
                          {t.klass === 'sensitive' && <span className="ag-klass hot">gửi đi</span>}
                        </span>
                      }
                    />
                  ))}
                </details>
              );
            })}
          </div>
        )}
        <p className="muted small">Đang chọn: {count} công cụ.</p>
        <Fold id="agent-model" label="Mô hình AI" values={[a.connection_id, a.model]}>
          <Field label="Kết nối" hint='Mặc định = kết nối gán cho "Nhân viên AI" ở Cài đặt → Kết nối AI.'>
            <Select
              value={a.connection_id}
              onChange={(v) => set({ connection_id: v, model: '' })}
              options={[['', 'Mặc định'], ...(boot.data?.models ?? []).map((m: any) => [m.id, `${m.label}${m.model ? ` · ${m.model}` : ''}`] as [string, string]), ['bridge', 'Gói của tôi qua Bridge (chỉ chat, chỉ mình tôi)']]}
              aria="Kết nối mô hình"
            />
          </Field>
          <Field label="Mô hình (không bắt buộc)" hint="Để trống = mặc định của kết nối.">
            <Input value={a.model} onChange={(v) => set({ model: v })} list="agent-models" placeholder="Ví dụ: gpt-5-mini" disabled={a.connection_id === 'bridge'} />
            <datalist id="agent-models">
              {models.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </Field>
        </Fold>
      </section>
    </div>
  );
}

function TestStep({ a, onLogs }: { a: Agent; onLogs: () => void }) {
  const starters = a.starters.filter((s) => s.trim());
  const rows: [string, string][] = [
    ['Vai trò', a.description || '—'],
    ['Được phép', modeLabel(a.mode)],
    ['Kiến thức', a.knowledge.sources.map((s) => (KNOWLEDGE.find(([k]) => k === s)?.[1] ?? s).replace(/ \(.*\)$/, '')).join(', ') || '—'],
    ['Kênh', a.responder.channels.length ? `${a.responder.channels.map(channelLabel).join(', ')} · ${a.responder.enabled ? 'đang bật' : 'đang tắt'}` : 'Chỉ trò chuyện nội bộ'],
    ['Công cụ', a.tools === null ? 'Tất cả' : `${a.tools.length} công cụ`],
  ];
  return (
    <div className="cc-grid ag-grid">
      <section className="cc-card ag-try">
        <h2>Thử trò chuyện</h2>
        <p className="muted">Hỏi như khách hỏi. Mọi thay đổi vẫn hiện thành thẻ để bạn xác nhận.</p>
        {starters.length > 0 && (
          <div className="ag-chips">
            {starters.map((s) => (
              <button key={s} type="button" onClick={() => openAgentChat(a.id!, s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        <div className="ag-try-acts">
          <button type="button" className="btn" onClick={() => openAgentChat(a.id!)}>
            <Icon name="chat" size={15} /> Bắt đầu trò chuyện thử
          </button>
          <button type="button" className="btn secondary" onClick={onLogs}>
            Nhật ký
          </button>
        </div>
      </section>
      <section className="cc-card">
        <h2>Tóm tắt</h2>
        <dl className="ag-sum-list">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
