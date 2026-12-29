import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { defaultCurrency } from '../i18n/regional';
import { refreshProjects } from '../nav';
import { kindOfUrl } from '../pages/Docs';
import { can, useSession } from '../session';
import { Slot } from '../slots';
import { act, ActionMenu, confirmAsk, Input, navigate, Spinner, Textarea, useLoad } from '../ui';
import { A, dayMonth } from './parts';
import { money, num } from './shop-parts';
import { DOC_KIND, PROJECT_STATUS, PROJECT_TABS, uptimeText, type ProjectTab } from './project-model';
import './project2.css';

/**
 * Dự án (route project, the profile of this business as a project) in shell v2: name, one line and "Lưu" with the rest
 * behind ⋯, five figures, then tabs – Tổng quan (status, words, goals, notes), Chỉ số & liên kết, Tài liệu & tệp, Kỹ thuật
 * (Claude/Codex sessions, repositories, servers). Everything of the classic page (pages/Project.tsx, ?view=full) stays.
 */

type Row = Record<string, string>;
interface Profile {
  status: string;
  category: string;
  tagline: string;
  description: string;
  website: string;
  goals: string;
  notes: string;
  links: Row[];
  repos: string[];
  servers: Row[];
  kpis: Row[];
  claude_sessions: Row[];
  codex_sessions: Row[];
  uptime: { last: { at: string; ok: number; status: number; ms: number } | null; week_pct: number | null };
  stats: { contacts: number; open_opportunities: number; open_value: number; open_tasks: number; overdue_tasks: number; unread: number; drafts: number; last_activity: string | null };
  [k: string]: unknown;
}

export function ProjectHome() {
  const session = useSession();
  const p = useLoad<Profile>(() => api.get('/api/project'), [session.locationId]);
  const [v, setV] = useState<Profile | null>(null);
  const [tab, setTab] = useState<ProjectTab>('overview');
  useEffect(() => setV(p.data ? { ...p.data } : null), [p.data]);
  const loc = session.locations.find((l) => l.id === session.locationId);
  const title = loc?.name ?? 'Dự án';
  if (!p.data || !v)
    return (
      <div className="s2-today pj2" aria-busy="true">
        <header className="t2-head">
          <div>
            <h1>{title}</h1>
          </div>
        </header>
        {p.error ? <p className="t2-empty t2-bad">{p.error}</p> : <Spinner />}
      </div>
    );
  const edit = can(session, 'settings');
  const set = (patch: Partial<Profile>) => setV({ ...v, ...patch });
  const dirty = JSON.stringify(strip(v)) !== JSON.stringify(strip(p.data));
  const s = p.data.stats;
  const save = async () => {
    if (await act(() => api.put('/api/project', strip(v)), 'Đã lưu')) {
      p.reload();
      void refreshProjects(session);
    }
  };
  const st = PROJECT_STATUS[v.status] ?? [v.status, ''];
  const up = uptimeText(p.data.uptime);
  const sessions = [...(v.claude_sessions ?? []).map((x) => ['Claude', x] as const), ...(v.codex_sessions ?? []).map((x) => ['Codex', x] as const)].filter(([, x]) => x.url);

  return (
    <div className="s2-today pj2" data-tour="project-page">
      <header className="t2-head">
        <div>
          <h1>{title}</h1>
          <p>
            <span className={`pj2-pill ${st[1]}`}>{st[0]}</span>
            {v.tagline ? <> {v.tagline}</> : <span className="c2-muted"> Hồ sơ dự án</span>}
          </p>
        </div>
        <div className="t2-acts">
          {edit && (
            <button className="btn" data-tour="project-save" disabled={!dirty} onClick={() => void save()}>
              Lưu
            </button>
          )}
          <ActionMenu label="Thêm thao tác">
            {v.website && (
              <a href={v.website} target="_blank" rel="noreferrer">
                Mở website
              </a>
            )}
            {v.website && (
              <button type="button" onClick={async () => (await act(() => api.post('/api/project/check', {}), 'Đã kiểm tra website')) && p.reload()}>
                Kiểm tra website ngay
              </button>
            )}
            {sessions.map(([kind, x], i) => (
              <a key={`${kind}${i}`} href={x.url} target="_blank" rel="noreferrer">
                {kind}: {x.label || 'phiên làm việc'}
              </a>
            ))}
            <A to="pm">Công việc của dự án</A>
            <button type="button" onClick={() => navigate('project?view=full')}>
              Bản đầy đủ
            </button>
          </ActionMenu>
        </div>
      </header>

      <div className="pj2-nums" data-tour="project-stats">
        <A to="contacts" className="pj2-num">
          <small>Khách hàng</small>
          <b className="num">{num(s.contacts)}</b>
        </A>
        <A to="opportunities" className="pj2-num">
          <small>Cơ hội mở</small>
          <b className="num">{num(s.open_opportunities)}</b>
          <span>{money(s.open_value, defaultCurrency())}</span>
        </A>
        <A to="tasks" className="pj2-num">
          <small>Việc chưa xong</small>
          <b className="num">{num(s.open_tasks)}</b>
          {s.overdue_tasks > 0 && <span className="t2-bad">{num(s.overdue_tasks)} quá hạn</span>}
        </A>
        <A to="conversations" className="pj2-num">
          <small>Chưa đọc / nháp</small>
          <b className="num">
            {num(s.unread)} / {num(s.drafts)}
          </b>
        </A>
        <div className="pj2-num" data-tour="project-uptime">
          <small>Website</small>
          <b className={up.tone}>{up.text}</b>
          <span>{up.sub || (s.last_activity ? `Hoạt động ${dayMonth(s.last_activity)}` : '')}</span>
        </div>
      </div>

      <div className="c2-bar pj2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Phần của hồ sơ">
          {PROJECT_TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} data-tour-holds={tab === k ? undefined : HOLDS[k]} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>

      <fieldset className="pj2-body" disabled={!edit}>
        {tab === 'overview' && (
          <div className="pj2-grid">
            <section className="pj2-card">
              <div className="pj2-row">
                <label className="pj2-f" data-tour="project-status">
                  <span>Trạng thái</span>
                  <select value={v.status} onChange={(e) => set({ status: e.target.value })}>
                    {Object.entries(PROJECT_STATUS).map(([k, [l]]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="pj2-f">
                  <span>Lĩnh vực</span>
                  <Input value={v.category} onChange={(category) => set({ category })} placeholder="Ví dụ: Spa, Khoá học, Bán lẻ" />
                </label>
              </div>
              <label className="pj2-f">
                <span>Mô tả ngắn</span>
                <Input value={v.tagline} onChange={(tagline) => set({ tagline })} />
              </label>
              <label className="pj2-f" data-tour="project-website">
                <span>Website</span>
                <Input value={v.website} onChange={(website) => set({ website })} placeholder="https://…" />
                <small>Kiểm tra mỗi 10 phút.</small>
              </label>
              <label className="pj2-f">
                <span>Giới thiệu</span>
                <Textarea value={v.description} onChange={(description) => set({ description })} rows={4} />
              </label>
            </section>
            <section className="pj2-card">
              <label className="pj2-f" data-tour="project-goals">
                <span>Mục tiêu</span>
                <Textarea value={v.goals} onChange={(goals) => set({ goals })} rows={4} placeholder="Cần đạt gì, đến khi nào?" />
              </label>
              <label className="pj2-f">
                <span>Ghi chú</span>
                <Textarea value={v.notes} onChange={(notes) => set({ notes })} rows={6} />
              </label>
            </section>
          </div>
        )}

        {tab === 'numbers' && (
          <div className="pj2-grid">
            <section className="pj2-card" data-tour="project-kpis">
              <h2>Chỉ số</h2>
              <Rows items={v.kpis} onChange={(kpis) => set({ kpis })} fields={[['label', 'Chỉ số'], ['value', 'Hiện tại'], ['target', 'Mục tiêu']]} add="Thêm chỉ số" />
            </section>
            <section className="pj2-card">
              <h2>Liên kết</h2>
              <Rows items={v.links} onChange={(links) => set({ links })} fields={[['label', 'Tên'], ['url', 'https://…']]} add="Thêm liên kết" />
              {v.links.some((l) => l.url) && (
                <p className="pj2-links">
                  {v.links
                    .filter((l) => l.url)
                    .map((l, i) => (
                      <a key={i} href={l.url} target="_blank" rel="noreferrer">
                        {l.label || l.url} ↗
                      </a>
                    ))}
                </p>
              )}
            </section>
          </div>
        )}

        {tab === 'files' && (
          <div className="pj2-grid">
            <Docs edit={edit} />
            <div className="pj2-slot">
              <Slot name="project.files" />
            </div>
          </div>
        )}

        {tab === 'tech' && (
          <div className="pj2-grid">
            <section className="pj2-card" data-tour="project-claude">
              <h2>Phiên Claude</h2>
              <Rows items={v.claude_sessions ?? []} onChange={(claude_sessions) => set({ claude_sessions })} fields={[['label', 'Ví dụ: Ra mắt'], ['url', 'https://claude.ai/code/session_…']]} add="Thêm phiên" />
              <h2 className="pj2-h2b" data-tour="project-codex">
                Việc Codex
              </h2>
              <Rows items={v.codex_sessions ?? []} onChange={(codex_sessions) => set({ codex_sessions })} fields={[['label', 'Ví dụ: Lỗi thanh toán'], ['url', 'https://chatgpt.com/codex/tasks/…']]} add="Thêm việc" />
            </section>
            <section className="pj2-card" data-tour="project-servers">
              <h2>Mã nguồn</h2>
              <Rows items={v.repos.map((r) => ({ repo: r }))} onChange={(rows) => set({ repos: rows.map((r) => r.repo) })} fields={[['repo', 'chủ/kho']]} add="Thêm kho mã" />
              <h2 className="pj2-h2b">Máy chủ</h2>
              <Rows items={v.servers} onChange={(servers) => set({ servers })} fields={[['name', 'Ví dụ: VPS 8'], ['detail', 'Docker, cổng…']]} add="Thêm máy chủ" />
            </section>
          </div>
        )}
      </fieldset>

      {edit && dirty && (
        <div className="pj2-save">
          <span>Có thay đổi chưa lưu</span>
          <button className="btn ghost" onClick={() => setV({ ...p.data! })}>
            Bỏ
          </button>
          <button className="btn" onClick={() => void save()}>
            Lưu
          </button>
        </div>
      )}
    </div>
  );
}

/** What a guided tour finds on each tab (tour/engine.tsx opens it). */
const HOLDS: Partial<Record<ProjectTab, string>> = { numbers: 'project-kpis', files: 'project-docs', tech: 'project-claude project-codex project-servers' };

/** The profile without what the server adds (figures, uptime, timestamps). */
function strip(v: Profile) {
  const { stats: _s, uptime: _u, updated_at: _a, ...rest } = v;
  return rest;
}

function Rows({ items, onChange, fields, add }: { items: Row[]; onChange: (v: Row[]) => void; fields: [string, string][]; add: string }) {
  return (
    <div className="pj2-rows">
      {items.map((it, i) => (
        <div key={i} className="pj2-r" style={{ gridTemplateColumns: `${fields.map(() => 'minmax(0, 1fr)').join(' ')} auto` }}>
          {fields.map(([k, ph]) => (
            <Input key={k} value={it[k] ?? ''} onChange={(x) => onChange(items.map((y, j) => (j === i ? { ...y, [k]: x } : y)))} placeholder={ph} aria-label={ph} />
          ))}
          <button type="button" className="icon-btn" aria-label="Xoá dòng" onClick={() => onChange(items.filter((_, j) => j !== i))}>
            <Icon name="trash" size={14} />
          </button>
        </div>
      ))}
      <button type="button" className="btn small ghost pj2-add" onClick={() => onChange([...items, Object.fromEntries(fields.map(([k]) => [k, '']))])}>
        + {add}
      </button>
    </div>
  );
}

interface Doc {
  id: string;
  title: string;
  url: string;
  kind: string;
  source?: string;
  pinned?: boolean;
  updated_at: string;
  session_url?: string;
}

function Docs({ edit }: { edit: boolean }) {
  const session = useSession();
  const docs = useLoad<Doc[]>(() => api.get('/api/docs'), [session.locationId]);
  const [add, setAdd] = useState({ title: '', url: '' });
  return (
    <section className="pj2-card" data-tour="project-docs">
      <h2>Báo cáo & tài liệu</h2>
      {!docs.data ? (
        <Spinner />
      ) : docs.data.length ? (
        <ul className="pj2-docs">
          {docs.data.map((d) => (
            <li key={d.id}>
              <Icon name={d.kind === 'session' ? 'claude' : d.kind === 'link' ? 'link' : 'doc'} size={16} />
              <span className="pj2-doc">
                <a href={d.url} target="_blank" rel="noreferrer">
                  {d.pinned && <Icon name="pin" size={12} />} {d.title || d.url}
                </a>
                <small>
                  {DOC_KIND[d.kind] ?? 'Liên kết'}
                  {d.source ? ` · ${d.source}` : ''} · {dayMonth(d.updated_at)}
                  {d.session_url && (
                    <>
                      {' · '}
                      <a href={d.session_url} target="_blank" rel="noreferrer">
                        Mở phiên
                      </a>
                    </>
                  )}
                </small>
              </span>
              {edit && (
                <span className="pj2-doc-acts">
                  <button type="button" className="icon-btn" aria-label={d.pinned ? 'Bỏ ghim' : 'Ghim'} onClick={async () => (await act(() => api.patch(`/api/docs/${d.id}`, { pinned: !d.pinned }))) && docs.reload()}>
                    <Icon name="pin" size={14} />
                  </button>
                  <button type="button" className="icon-btn" aria-label="Gỡ khỏi dự án" onClick={async () => confirmAsk(`Gỡ “${d.title}” khỏi dự án?`) && (await act(() => api.del(`/api/docs/${d.id}`))) && docs.reload()}>
                    <Icon name="trash" size={14} />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="c2-muted">Chưa có gì. Artifact của Claude, canvas ChatGPT và việc Codex của dự án tự hiện ở đây.</p>
      )}
      {edit && (
        <div className="pj2-r pj2-adddoc">
          <Input value={add.title} onChange={(title) => setAdd({ ...add, title })} placeholder="Tiêu đề" aria-label="Tiêu đề" />
          <Input value={add.url} onChange={(url) => setAdd({ ...add, url })} placeholder="Liên kết (claude.ai, chatgpt.com…)" aria-label="Liên kết" />
          <button type="button" className="btn small secondary" disabled={!add.url} onClick={async () => (await act(() => api.post('/api/docs', { ...add, kind: kindOfUrl(add.url) }), 'Đã lưu vào dự án')) && (setAdd({ title: '', url: '' }), docs.reload())}>
            Lưu vào
          </button>
        </div>
      )}
    </section>
  );
}
