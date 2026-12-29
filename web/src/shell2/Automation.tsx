import { useState } from 'react';
import { api } from '../api';
import { act, BASE, navigate, useLoad } from '../ui';
import { flowDetail } from './automation-model';

/**
 * Tự động & AI of shell v2 (research/revamp/aifunnel-prototype.html vAuto): what runs by itself, in plain words.
 * Two tabs – Quy trình (each with when it starts, how often it ran, a switch) and Nhân viên AI. The editor, the recipe
 * library and the run logs stay where they are: `workflows/:id`, `workflows?view=full`, `agents`.
 * Data: GET /api/automation/overview; the switch is PATCH /api/workflows/:id { status: active | paused }.
 */

interface Flow {
  id: string;
  name: string;
  status: 'active' | 'paused' | 'draft' | string;
  when: string;
  runs30: number;
  waiting: number;
  failed30: number;
}
interface Overview {
  workflows: Flow[];
  totals: { active: number; runs7: number };
  agents: { id: string; name: string; emoji: string; description: string }[];
}

const num = (n: number) => n.toLocaleString('vi-VN');

function A({ to, className, holds, children }: { to: string; className?: string; holds?: string; children: React.ReactNode }) {
  return (
    <a
      href={`${BASE}/${to}`}
      className={className}
      data-tour-holds={holds}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

export function Automation() {
  const [tab, setTab] = useState<'flows' | 'ai'>('flows');
  const { data } = useLoad<Overview>(() => api.get('/api/automation/overview'), []);
  const [status, setStatus] = useState<Record<string, string>>({});
  if (!data) return <div className="s2-today" aria-busy="true" />;
  const flows = data.workflows.map((f) => (status[f.id] ? { ...f, status: status[f.id] } : f));
  const active = flows.filter((f) => f.status === 'active').length;

  const toggle = async (f: Flow) => {
    const next = f.status === 'active' ? 'paused' : 'active';
    setStatus((s) => ({ ...s, [f.id]: next }));
    const ok = await act(() => api.patch(`/api/workflows/${f.id}`, { status: next }), next === 'active' ? `Đã bật “${f.name}”` : `Đã tắt “${f.name}”`);
    if (!ok) setStatus((s) => ({ ...s, [f.id]: f.status }));
  };
  const create = async () => {
    const r = await act(() => api.post<{ id: string }>('/api/workflows', { name: 'Quy trình mới', trigger: { type: 'form.submitted', config: {} } }));
    if (r) navigate(`workflows/${r.id}`);
  };

  return (
    <div className="s2-today">
      <header className="t2-head">
        <div>
          <h1>Tự động & AI</h1>
          <p>
            {active ? (
              <>
                <b>{active} quy trình đang chạy</b>, đã chạy {num(data.totals.runs7)} lần trong 7 ngày.
              </>
            ) : (
              'Chưa có quy trình nào đang chạy.'
            )}
            {data.agents.length ? ` ${data.agents.length} nhân viên AI.` : ''}
          </p>
        </div>
        <div className="t2-acts">
          <A to="workflows?view=full" className="btn secondary" holds="workflows-import wfai-open">
            Thư viện công thức
          </A>
          <button className="btn" data-tour="workflows-new" onClick={() => void create()}>
            Tạo quy trình
          </button>
        </div>
      </header>

      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Tự động & AI">
          <button role="tab" aria-selected={tab === 'flows'} onClick={() => setTab('flows')}>
            Quy trình <span className="num">{flows.length}</span>
          </button>
          <button role="tab" aria-selected={tab === 'ai'} onClick={() => setTab('ai')}>
            Nhân viên AI <span className="num">{data.agents.length}</span>
          </button>
        </div>
      </div>

      {tab === 'flows' ? (
        flows.length ? (
          <ul className="t2-rows au-list" data-tour="workflows-list">
            {flows.map((f) => (
              <li key={f.id} className="t2-row">
                <span className="t2-t">
                  <A to={`workflows/${f.id}`} className="au-name">
                    <b>{f.name}</b>
                  </A>
                  <small className={f.failed30 ? 'au-bad' : undefined}>{flowDetail(f)}</small>
                </span>
                {f.status === 'draft' ? (
                  <A to={`workflows/${f.id}`} className="btn secondary small">
                    Hoàn thiện
                  </A>
                ) : (
                  <button className="a2-switch" role="switch" aria-checked={f.status === 'active'} aria-label={`${f.status === 'active' ? 'Tắt' : 'Bật'} ${f.name}`} onClick={() => void toggle(f)} />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="t2-empty">
            Chưa có quy trình nào. <A to="workflows?view=full">Chọn một công thức có sẵn</A>, ví dụ nhắc lịch trước 1 ngày.
          </p>
        )
      ) : data.agents.length ? (
        <ul className="t2-rows au-list">
          {data.agents.map((a) => (
            <li key={a.id}>
              <A to="agents" className="t2-row">
                <span className="t2-ch" aria-hidden="true">
                  {a.emoji}
                </span>
                <span className="t2-t">
                  <b>{a.name}</b>
                  <small>{a.description || 'Nhân viên AI'}</small>
                </span>
              </A>
            </li>
          ))}
        </ul>
      ) : (
        <p className="t2-empty">
          Chưa có nhân viên AI. <A to="agents">Tạo một lễ tân AI</A> trả lời giá, giờ mở cửa và đặt lịch cho khách.
        </p>
      )}
    </div>
  );
}
