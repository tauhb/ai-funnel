import { useEffect, useRef, useState } from 'react';
import { api, dt } from '../api';
import { Icon } from '../icons';
import { act, ActionMenu, Field, Modal, navigate, Spinner, Textarea, useLoad } from '../ui';
import { LogView, PlanView, Progress, useBuild, type Build, type WerkstattMe } from '../werkstatt/Build';
import { AiLine, DiffList, type DiffData } from '../werkstatt/badges';
import { PluginFrame } from '../werkstatt/PluginFrame';
import { refreshPlugins, useActivePlugins } from '../werkstatt/shared';
import { A, St } from './parts';
import { BLOCK_VI, buildKind, buildStatus, buildSteps, isBusy, usd } from './workshop-model';

/**
 * One request of the Xưởng as a chat with the AI (left) and its state on the right: the steps, the cost, a live preview of
 * the plugin, what was created (with undo), the approval for admins and the log. On a phone the chat takes the width and
 * the state sits behind a toggle. The plan itself (permissions, cost, consent) is the classic PlanView inside the AI's
 * message, so the confirmation works exactly as before.
 */
export function WorkshopBuild({ id, me }: { id: string; me?: WerkstattMe }) {
  const r = useBuild(id);
  const b = r.data;
  // Deep link from the email or the push buttons: ?action=approve|reject opens the decision dialog (never decides by itself).
  const [deciding, setDeciding] = useState<'approve' | 'reject' | null>(() => {
    const a = new URLSearchParams(location.search).get('action');
    return a === 'approve' || a === 'reject' ? a : null;
  });
  const [pane, setPane] = useState<'chat' | 'side'>('chat');
  useEffect(() => {
    if (new URLSearchParams(location.search).has('action')) history.replaceState(history.state, '', location.pathname);
  }, []);
  if (!b) return r.loading ? <div className="s2-today wk2" aria-busy="true" /> : <p className="wk2-none">Không tìm thấy yêu cầu này. <A to="werkstatt">Về Xưởng</A></p>;
  const reload = () => void r.reload();
  const canDecide = !!me?.admin && b.status === 'awaiting_approval';
  return (
    <div className="s2-today wk2 wk2-build">
      <header className="wk2-bhead">
        <A to="werkstatt" className="wk2-back">
          <Icon name="back" size={15} /> Xưởng
        </A>
        <div className="wk2-btitle">
          <h1>{b.title}</h1>
          <St s={buildStatus(b.status)} />
        </div>
        <div className="t2-acts">
          <button type="button" className="btn secondary wk2-toggle" aria-pressed={pane === 'side'} onClick={() => setPane(pane === 'chat' ? 'side' : 'chat')}>
            {pane === 'chat' ? (
              <>
                <Icon name="eye" size={15} /> Trạng thái
              </>
            ) : (
              <>
                <Icon name="chat" size={15} /> Trò chuyện
              </>
            )}
          </button>
          <ActionMenu label="Thêm thao tác yêu cầu">
            {b.wish_id && <A to={`wishes/${b.wish_id}`}>Xem mong muốn</A>}
            {b.plugin_id && <A to={`werkstatt/plugins/${b.plugin_id}`}>Mở plugin</A>}
            {b.status === 'planned' && (
              <button type="button" onClick={() => act(() => api.post(`/api/werkstatt/builds/${b.id}/cancel`), 'Đã huỷ kế hoạch').then(reload)}>
                Huỷ kế hoạch
              </button>
            )}
            <A to={`werkstatt/${b.id}?view=full`}>Trang đầy đủ</A>
          </ActionMenu>
        </div>
      </header>

      <div className="wk2-split" data-pane={pane}>
        <section className="wk2-chat" aria-label="Trò chuyện với AI">
          <Thread b={b} me={me} onChange={reload} />
          <Composer b={b} />
        </section>
        <aside className="wk2-side" aria-label="Trạng thái">
          <StatePanel b={b} onChange={reload} />
          {canDecide && (
            <section className="wk2-card wk2-decide" data-tour="wk-approve">
              <h2>Phê duyệt</h2>
              <p>Dựng với quyền của người yêu cầu, chỉ trong {b.location || 'doanh nghiệp của họ'}.</p>
              <div className="wk2-acts">
                <button className="btn secondary" onClick={() => setDeciding('reject')}>
                  Từ chối
                </button>
                <button className="btn" onClick={() => setDeciding('approve')}>
                  <Icon name="ok" size={15} /> Duyệt và dựng
                </button>
              </div>
            </section>
          )}
          <details className="wk2-card wk2-log" open={isBusy(b.status)}>
            <summary>
              Nhật ký <span>{(b.log ?? []).length}</span>
            </summary>
            <LogView log={b.log ?? []} />
          </details>
        </aside>
      </div>

      {me?.admin && deciding && b.status !== 'awaiting_approval' && (
        <Modal title="Đã quyết định" onClose={() => setDeciding(null)} footer={<button className="btn" onClick={() => setDeciding(null)}>OK</button>}>
          <p>Yêu cầu này không còn chờ duyệt: {buildStatus(b.status)[0].toLowerCase()}.</p>
        </Modal>
      )}
      {canDecide && deciding && <DecideModal b={b} what={deciding} onClose={() => setDeciding(null)} onDone={() => (setDeciding(null), reload(), window.dispatchEvent(new Event('pghl:notes')))} />}
    </div>
  );
}

/** The conversation: your wish, the AI's plan (or its analysis), then what happened. */
function Thread({ b, me, onChange }: { b: Build; me?: WerkstattMe; onChange: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [b.status]);
  const plan = b.plan ?? {};
  return (
    <div className="wk2-thread" role="log" aria-live="polite">
      <div className="wk2-msg me">
        <div className="wk2-bubble">{b.text}</div>
        <small>
          {b.user}
          {b.location ? ` · ${b.location}` : ''} · {dt(b.created_at)}
        </small>
      </div>

      <div className="wk2-msg ai">
        <span className="wk2-av" aria-hidden="true">
          <Icon name="sparkles" size={15} />
        </span>
        <div className="wk2-bubble">
          {b.status === 'planning' ? (
            b.progress?.label ? (
              <Progress b={b} />
            ) : (
              <p className="wk2-wait">
                <Spinner /> AI đang phân tích yêu cầu của bạn …
              </p>
            )
          ) : b.status === 'planned' ? (
            <PlanView b={b} me={me} onChange={onChange} />
          ) : (
            <>
              <p className="wk2-kind">{buildKind(b)}</p>
              <p>
                <b>{plan.title ?? b.title}</b>
              </p>
              {plan.summary && <p>{plan.summary}</p>}
            </>
          )}
        </div>
      </div>
      {b.status === 'planning' && <p className="wk2-sys">Thường mất khoảng nửa phút. Bạn có thể rời trang – yêu cầu vẫn nằm trong Xưởng.</p>}

      {b.approval && (
        <p className="wk2-sys">
          {b.status === 'rejected' ? 'Bị từ chối' : 'Đã duyệt'} bởi {b.approval.by} · {dt(b.approval.at)}
          {b.approval.note ? ` – "${b.approval.note}"` : ''}
        </p>
      )}

      {!['planning', 'planned'].includes(b.status) && (
        <div className="wk2-msg ai">
          <span className="wk2-av" aria-hidden="true">
            <Icon name={b.status === 'done' ? 'ok' : b.status === 'failed' ? 'fail' : 'hammer'} size={15} />
          </span>
          <div className="wk2-bubble">
            {b.status === 'awaiting_approval' && <p>Kế hoạch đã được xác nhận và đang chờ admin duyệt. Bạn sẽ nhận thông báo khi bắt đầu dựng.</p>}
            {b.status === 'building' && (b.progress?.label ? <Progress b={b} /> : <p className="wk2-wait"><Spinner /> Đang dựng …</p>)}
            {b.status === 'done' && <p>{b.plugin_id ? 'Xong! Plugin đã sẵn sàng – xem trước ở phần trạng thái.' : 'Xong! Các mục bên dưới đã được tạo trong doanh nghiệp này.'}</p>}
            {b.status === 'undone' && <p>Các mục đã tạo đã được hoàn tác.</p>}
            {b.status === 'cancelled' && <p>Kế hoạch đã được huỷ, chưa có gì được tạo.</p>}
            {b.status === 'rejected' && <p>Yêu cầu bị từ chối – chưa có gì được tạo.</p>}
            {b.error && b.status !== 'planning' && <p className="wk2-err">{b.error}</p>}
            {b.status === 'done' && b.plugin_id && (
              <div className="wk2-acts">
                <A to={`werkstatt/plugins/${b.plugin_id}`} className="btn small">
                  <Icon name="puzzle" size={14} /> Xem plugin
                </A>
              </div>
            )}
          </div>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

/** The box at the bottom: change the finished plugin, or try again with a new description. Off while the AI works. */
function Composer({ b }: { b: Build }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const ended = ['failed', 'cancelled', 'rejected', 'undone'].includes(b.status);
  // a finished plugin, or a change of one that did not go through: the box asks for (another) change of that plugin
  const change = !!b.plugin_id && (b.status === 'done' || (b.kind === 'change' && ended));
  const retry = !change && (ended || b.status === 'done');
  const est = useLoad(() => (change ? api.get<{ typical_usd: number; max_usd: number }>('/api/werkstatt/estimate?kind=change').catch(() => undefined) : Promise.resolve(undefined)), [change]);
  const off = !change && !retry;
  const hint = isBusy(b.status) ? 'AI đang làm việc …' : b.status === 'planned' ? 'Xác nhận hoặc huỷ kế hoạch ở trên.' : b.status === 'awaiting_approval' ? 'Đang chờ admin duyệt.' : change ? 'Muốn chỉnh gì nữa? Mô tả thay đổi …' : 'Thử lại với mô tả mới …';
  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const t = text.trim();
    if (off || busy || t.length < (change ? 5 : 8)) return;
    setBusy(true);
    const r = change ? await act(() => api.post<{ id: string }>(`/api/werkstatt/plugins/${b.plugin_id}/change`, { feedback: t })) : await act(() => api.post<Build>('/api/werkstatt/builds', { text: t, wish_id: b.wish_id ?? undefined }));
    setBusy(false);
    if (r) (setText(''), navigate(`werkstatt/${r.id}`));
  };
  return (
    <form className="wk2-compose" onSubmit={send} data-tour={change ? 'wk-change' : undefined}>
      <textarea value={text} disabled={off} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && void send()} placeholder={hint} aria-label={hint} rows={2} maxLength={4000} />
      <div className="wk2-ask-row">
        <small>{change && est.data ? `Bản mới · ước tính ${usd(est.data.typical_usd)}, tối đa ${usd(est.data.max_usd)}` : ''}</small>
        <button className="btn" type="submit" disabled={off || busy || text.trim().length < (change ? 5 : 8)} aria-label={change ? 'Dựng phiên bản mới' : 'Gửi yêu cầu mới'}>
          <Icon name="send" size={15} />
        </button>
      </div>
    </form>
  );
}

/** Right side: steps, cost and AI, then the live preview or what was created. */
function StatePanel({ b, onChange }: { b: Build; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const active = useActivePlugins().find((p) => p.id === b.plugin_id);
  const preview = b.status === 'done' && active?.page;
  const created = b.created ?? [];
  return (
    <>
      <section className="wk2-card" data-tour="wk-progress">
        <ol className="wk2-steps" aria-label="Các bước">
          {buildSteps(b).map((s) => (
            <li key={s.label} className={s.state}>
              {s.label}
            </li>
          ))}
        </ol>
        <dl className="wk2-facts">
          <div>
            <dt>Chi phí AI</dt>
            <dd>
              {usd(b.cost_usd)}
              {b.est_cost_usd && b.status !== 'done' ? <small> · ước tính {usd(b.est_cost_usd)}</small> : null}
            </dd>
          </div>
          <div>
            <dt>Loại</dt>
            <dd>{buildKind(b)}</dd>
          </div>
          {b.finished_at && (
            <div>
              <dt>Xong lúc</dt>
              <dd>{dt(b.finished_at)}</dd>
            </div>
          )}
        </dl>
        <AiLine ai={b.ai} />
        <DiffList d={b.plan?.diff as DiffData | undefined} />
      </section>

      {preview && active && (
        <section className="wk2-card wk2-preview">
          <h2>Xem trước</h2>
          <PluginFrame key={active.id} pluginId={active.id} entry="page" title={active.name} height={300} />
          <A to={`plugin/${active.id}`} className="btn secondary small">
            <Icon name="play" size={14} /> Mở trang plugin
          </A>
        </section>
      )}

      {created.length > 0 && (
        <section className="wk2-card">
          <h2>Đã tạo</h2>
          <ul className="wk2-created">
            {created.map((c, i) => (
              <li key={i} className={c.undone ? 'undone' : ''}>
                {c.url && !c.undone ? <A to={c.url}>{c.name}</A> : c.name}
                <small>
                  {BLOCK_VI[c.block] ?? c.block}
                  {c.undone ? ' · đã hoàn tác' : ''}
                </small>
              </li>
            ))}
          </ul>
          {b.undoable && (
            <button className="btn secondary small" disabled={busy} onClick={async () => (setBusy(true), await act(() => api.post(`/api/werkstatt/builds/${b.id}/undo`), 'Đã hoàn tác'), setBusy(false), void refreshPlugins(), onChange())}>
              <Icon name="undo" size={14} /> Hoàn tác tất cả
            </button>
          )}
        </section>
      )}
    </>
  );
}

/** Approve or decline: says what is about to happen and asks for a note. */
export function DecideModal({ b, what, onClose, onDone }: { b: Build; what: 'approve' | 'reject'; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await act(() => api.post(`/api/werkstatt/builds/${b.id}/${what}`, { note }), what === 'approve' ? 'Đã duyệt – bắt đầu dựng' : 'Đã từ chối');
    setBusy(false);
    if (r) onDone();
  };
  const est = b.plan?.estimate?.typical_usd;
  return (
    <Modal
      title={what === 'approve' ? `Duyệt "${b.title}"?` : `Từ chối "${b.title}"?`}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className={`btn${what === 'reject' ? ' danger' : ''}`} disabled={busy} onClick={go}>
            {what === 'approve' ? 'Duyệt và dựng' : 'Từ chối'}
          </button>
        </>
      }
    >
      <p>
        {b.user}
        {b.location ? ` (${b.location})` : ''} muốn dựng "{b.title}"{est ? ` – chi phí AI ước tính ${usd(est)}` : ''}.
      </p>
      <p className="muted small">{what === 'approve' ? 'Dựng với quyền của người yêu cầu, chỉ trong doanh nghiệp của họ. Họ đã xác nhận các quyền trong kế hoạch.' : 'Người yêu cầu sẽ được báo – nên ghi ngắn lý do.'}</p>
      <Field label={what === 'approve' ? 'Ghi chú (không bắt buộc)' : 'Lý do'}>
        <Textarea value={note} onChange={setNote} rows={3} />
      </Field>
    </Modal>
  );
}
