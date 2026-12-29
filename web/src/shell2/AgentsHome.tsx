import { Suspense, useState } from 'react';
import { api, dt } from '../api';
import { Icon } from '../icons';
import { lazyPages } from '../lazy';
import { can, useSession } from '../session';
import { act, ActionMenu, confirmAsk, Modal, navigate, pressable, Spinner, useLoad } from '../ui';
import { channelLine, modeLabel, RUN_STATUS, SOURCE_LABEL, switchState, type Agent } from './agents-model';
import { A } from './parts';
import './agents.css';

/**
 * Nhân viên AI of the new frame: the agents as rows (name, role, channels, chats of 7 days, a switch for answering customers)
 * with the rare things behind ⋯. Creating and editing is AgentSetup.tsx (agents/new, agents/setup/<id>); templates, approvals,
 * usage, ChatGPT & Claude, the bridge, models and prompt tests stay the classic tabs (AgentsPage), as does ?view=full.
 */

// The import dialog of the classic page (its own chunk, only when it is opened).
const { ImportAgent } = lazyPages(() => import('../agent/AgentsPage'), 'ImportAgent');

/** Opens the floating chat with this agent (null = the built-in one), as the classic page does. */
export const openAgentChat = (agentId: string | null, prompt?: string) => window.dispatchEvent(new CustomEvent('pghl:agent', { detail: { agentId, prompt, reload: true } }));
const changed = () => window.dispatchEvent(new CustomEvent('pghl:agent-changed'));

export async function downloadAgent(a: Pick<Agent, 'id' | 'name'>) {
  const data = await act(() => api.get(`/api/agents/${a.id}/export`));
  if (!data) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${a.name.replace(/[^\p{L}\p{N}_-]+/gu, '-')}.agent.json`;
  link.click();
  URL.revokeObjectURL(url);
}
export const cloneAgent = (a: Pick<Agent, 'id'>) => act(() => api.post<Agent>(`/api/agents/${a.id}/clone`), 'Đã tạo bản sao');
export const deleteAgent = async (a: Pick<Agent, 'id' | 'name'>) => {
  if (!confirmAsk(`Xoá nhân viên AI "${a.name}"? Ghi nhớ của nhân viên này cũng bị xoá.`)) return false;
  const r = await act(() => api.del(`/api/agents/${a.id}`), 'Đã xoá');
  if (r) changed();
  return !!r;
};

/** Nhật ký: the last 50 runs of one agent (chats, auto-replies, schedules, workflows). */
export function RunsModal({ agent, onClose }: { agent: Pick<Agent, 'id' | 'name' | 'emoji'>; onClose: () => void }) {
  const runs = useLoad(() => api.get<any[]>(`/api/agents/${agent.id}/runs`), [agent.id]);
  return (
    <Modal title={`Nhật ký · ${agent.name}`} onClose={onClose} wide>
      {!runs.data ? (
        <Spinner />
      ) : !runs.data.length ? (
        <p className="muted">Chưa có lần chạy nào.</p>
      ) : (
        <table className="t2-table ag-runs">
          <thead>
            <tr>
              <th>Lúc</th>
              <th>Qua</th>
              <th>Kết quả</th>
              <th>Người dùng</th>
            </tr>
          </thead>
          <tbody>
            {runs.data.map((r) => (
              <tr key={r.id}>
                <td className="ag-nowrap">{dt(r.started_at)}</td>
                <td>{SOURCE_LABEL[r.source] ?? r.source}</td>
                <td>
                  <span className={r.error ? 'ag-bad' : undefined} title={r.error || undefined}>
                    {RUN_STATUS[r.status] ?? r.status}
                  </span>
                  {r.summary ? <small className="ag-sum">{r.summary}</small> : null}
                  {r.conversation_id ? (
                    <button className="ag-link" onClick={() => (onClose(), openAgentChat(agent.id ?? null))}>
                      Mở cuộc trò chuyện
                    </button>
                  ) : null}
                </td>
                <td>{r.user ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

export function AgentsHome() {
  const session = useSession();
  const list = useLoad(() => api.get<Agent[]>('/api/agents'), []);
  const boot = useLoad(() => api.get<any>('/api/agent/bootstrap'), []);
  const approvals = useLoad(() => api.get<any[]>('/api/agent/approvals'), []);
  const [logs, setLogs] = useState<Agent | null>(null);
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState('');
  if (!list.data) return <div className="s2-today ag" aria-busy="true" />;
  const agents = list.data;
  const builtIn = boot.data?.default_agent;
  const answering = agents.filter((a) => switchState(a) === 'on').length;
  const chats = agents.reduce((n, a) => n + (a.runs_7d ?? 0), 0);
  const noModel = boot.data && !boot.data.connection && !(boot.data.models ?? []).length;
  const settings = can(session, 'settings');
  const waiting = approvals.data?.length ?? 0;

  const toggle = async (a: Agent) => {
    const st = switchState(a);
    if (st === 'setup') return navigate(`agents/setup/${a.id}?step=channels`);
    if (st === 'locked') return;
    setBusy(a.id!);
    const r = await act(() => api.patch<Agent>(`/api/agents/${a.id}`, { responder: { ...a.responder, enabled: st === 'off' } }), st === 'off' ? `${a.name} bắt đầu trả lời khách` : `${a.name} ngừng trả lời khách`);
    setBusy('');
    if (r) (list.setData(agents.map((x) => (x.id === a.id ? { ...x, ...r, runs_7d: x.runs_7d } : x))), changed());
  };

  return (
    <div className="s2-today ag">
      <header className="t2-head">
        <div>
          <h1>Nhân viên AI</h1>
          <p>
            {agents.length ? (
              <>
                <b>{answering ? `${answering} nhân viên đang trả lời khách` : 'Chưa nhân viên nào trả lời khách'}</b>, {chats} cuộc trò chuyện trong 7 ngày.
              </>
            ) : (
              'Làm việc trong CRM với quyền của bạn, hỏi bạn trước khi thay đổi.'
            )}
          </p>
        </div>
        <div className="t2-acts">
          <button className="btn secondary" onClick={() => openAgentChat(null)} data-tour="agents-chat">
            <Icon name="bot" size={15} /> Mở chat
          </button>
          <button className="btn" onClick={() => navigate('agents/new')} data-tour="agents-new">
            <Icon name="plus" size={15} /> Nhân viên AI
          </button>
          <ActionMenu label="Thêm thao tác nhân viên AI" holds="tab-templates">
            <button type="button" data-tour="tab-templates" onClick={() => navigate('agents/templates')}>
              Mẫu có sẵn
            </button>
            <button type="button" onClick={() => setImporting(true)}>
              Nhập từ tệp JSON
            </button>
            <button type="button" onClick={() => navigate('agents/connect')}>
              Dùng trong ChatGPT & Claude
            </button>
            <button type="button" onClick={() => navigate('agents/bridge')}>
              Dùng gói ChatGPT/Claude của bạn
            </button>
            {settings && (
              <button type="button" onClick={() => navigate('agents/models')}>
                Mô hình AI
              </button>
            )}
            {settings && (
              <button type="button" onClick={() => navigate('agents/tests')}>
                Thử prompt
              </button>
            )}
            <A to="agents?view=full">Trang đầy đủ</A>
          </ActionMenu>
        </div>
      </header>

      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Nhân viên AI">
          <button role="tab" aria-selected="true">
            Nhân viên <span className="num">{agents.length + (builtIn ? 1 : 0)}</span>
          </button>
          <button role="tab" aria-selected="false" data-tour="tab-approvals" onClick={() => navigate('agents/approvals')}>
            Chờ duyệt {waiting ? <span className="num ag-wait">{waiting}</span> : null}
          </button>
          <button role="tab" aria-selected="false" onClick={() => navigate('agents/usage')}>
            Mức sử dụng
          </button>
        </div>
      </div>

      {noModel && (
        <p className="ag-note">
          Chưa kết nối mô hình AI. <A to="settings/ai-providers">Thêm khoá API</A> hoặc <A to="agents/bridge">dùng gói ChatGPT/Claude của bạn</A>.
        </p>
      )}

      <ul className="ag-list" data-tour="agents-list">
        {builtIn && (
          <li className="ag-row" {...pressable(() => openAgentChat(null))} aria-label={`Trò chuyện với ${builtIn.name}`}>
            <span className="ag-av" aria-hidden="true">
              {builtIn.emoji}
            </span>
            <span className="ag-t">
              <b>{builtIn.name}</b>
              <small>{builtIn.description}</small>
            </span>
            <span className="ag-ch">Có sẵn · {modeLabel(builtIn.mode)}</span>
            <span className="ag-fig" />
            <span className="ag-end">
              <button className="btn secondary small" onClick={(e) => (e.stopPropagation(), openAgentChat(null))}>
                Trò chuyện
              </button>
            </span>
          </li>
        )}
        {agents.map((a) => {
          const st = switchState(a);
          return (
            <li key={a.id} className="ag-row" data-tour="agent-card" {...pressable(() => (a.can_edit === false ? openAgentChat(a.id!) : navigate(`agents/setup/${a.id}`)))}>
              <span className="ag-av" aria-hidden="true">
                {a.emoji}
              </span>
              <span className="ag-t">
                <b>{a.name}</b>
                <small>{a.description || modeLabel(a.mode)}</small>
              </span>
              <span className={`ag-ch${a.responder?.channels?.length ? '' : ' none'}`}>{channelLine(a.responder)}</span>
              <span className="ag-fig" title="Cuộc trò chuyện trong 7 ngày">
                <b>{a.runs_7d ?? 0}</b>
                <small>
                  <span className="long">cuộc trò chuyện · </span>7 ngày
                </small>
              </span>
              <span className="ag-end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                {st === 'setup' ? (
                  <button className="ag-link" onClick={() => void toggle(a)}>
                    + Kênh
                  </button>
                ) : (
                  <button
                    className="a2-switch"
                    role="switch"
                    aria-checked={st === 'on'}
                    disabled={st === 'locked' || busy === a.id}
                    aria-label={`${st === 'on' ? 'Tắt' : 'Bật'} tự trả lời của ${a.name}`}
                    title={st === 'locked' ? `Của ${a.owner ?? 'người khác'} – bạn không sửa được` : st === 'on' ? 'Đang trả lời khách' : 'Đang tắt'}
                    onClick={() => void toggle(a)}
                  />
                )}
                <ActionMenu label={`Thao tác với ${a.name}`}>
                  <button type="button" onClick={() => openAgentChat(a.id!)}>
                    Trò chuyện
                  </button>
                  {a.can_edit !== false && (
                    <button type="button" onClick={() => navigate(`agents/setup/${a.id}`)}>
                      Sửa
                    </button>
                  )}
                  <button type="button" onClick={async () => (await cloneAgent(a)) && list.reload()}>
                    Nhân bản
                  </button>
                  <button type="button" onClick={() => setLogs(a)}>
                    Nhật ký
                  </button>
                  <button type="button" onClick={() => void downloadAgent(a)}>
                    Xuất JSON
                  </button>
                  {a.can_edit !== false && (
                    <button type="button" className="danger" onClick={async () => (await deleteAgent(a)) && list.reload()}>
                      Xoá
                    </button>
                  )}
                </ActionMenu>
              </span>
            </li>
          );
        })}
      </ul>
      {!agents.length && (
        <div className="ag-start">
          <p>Chưa có nhân viên AI riêng. Tạo một lễ tân trả lời giá, giờ mở cửa và đặt lịch cho khách – hoặc bắt đầu từ mẫu.</p>
          <div className="ag-start-acts">
            <button className="btn" onClick={() => navigate('agents/new')}>
              <Icon name="plus" size={15} /> Nhân viên AI
            </button>
            <button className="btn secondary" onClick={() => navigate('agents/templates')}>
              Mẫu có sẵn
            </button>
          </div>
        </div>
      )}

      {logs && <RunsModal agent={logs} onClose={() => setLogs(null)} />}
      {importing && (
        <Suspense fallback={null}>
          <ImportAgent onClose={() => setImporting(false)} onDone={() => (setImporting(false), void list.reload())} />
        </Suspense>
      )}
    </div>
  );
}
