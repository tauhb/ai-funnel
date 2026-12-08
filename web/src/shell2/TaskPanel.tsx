import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, X } from 'lucide-react';
import { api, dt } from '../api';
import { act, confirmAsk, TagInput, toast, useLoad } from '../ui';
import { AssociationsPanel } from '../pages/ObjectKit';
import { FieldInput, fmtHM, fmtMinutes, LinkPicker, parseDuration, PeoplePicker, taskApi, usePmMeta, type FieldDef, type Task } from '../pages/PmKit';
import { ActivityList, AttachmentsPanel, ChecklistsPanel, CommentsPanel, DependenciesPanel, newChecklist, RecurrenceEditor, TimePanel, type Activity, type Attachment, type Comment, type Deps } from '../pages/PmTaskParts';
import { Pop } from './DealTable';
import { A } from './parts';
import { dayIn, ddmm, initial, isLate, PRIO_LABEL, type PmStatus } from './projects-model';

/**
 * One task of Dự án & công việc (shell v2), opened from the board, the list or "Việc của tôi": a side panel like the deal's.
 * On top what is used every day – done, title, status, who, due date, priority, description, subtasks, comments; the rest of
 * the former task window folds away below (checklists, files, dependencies, time, history, links, more fields) and the rare
 * actions sit in ⋯ (duplicate, save as task template, open in its project, delete).
 * Data: GET / PATCH / DELETE /api/pm/tasks/:id, PATCH …/dates, POST …/duplicate; the folded parts are those of PmTaskParts.
 */

interface Detail {
  task: Task;
  subtasks: Task[];
  trail: { id: string; title: string }[];
  comments: Comment[];
  attachments: Attachment[];
  dependencies: Deps;
  activity: Activity[];
  project: { id: string; name: string; color: string; billable: boolean };
  statuses: PmStatus[];
  sections: { id: string; name: string }[];
  fields: FieldDef[];
}

export function Avatar({ name, small }: { name?: string | null; small?: boolean }) {
  return (
    <span className={`pj-av${small ? ' s' : ''}`} title={name || 'Chưa giao'} aria-hidden="true">
      {name ? initial(name) : '–'}
    </span>
  );
}

export function PrioDot({ p }: { p: number }) {
  return p > 0 ? <i className={`pj-prio p${p}`} title={`Ưu tiên: ${PRIO_LABEL[p]}`} aria-label={`Ưu tiên ${PRIO_LABEL[p]}`} role="img" /> : null;
}

function Draft({ value, onSave, label, multiline, grow, className, placeholder }: { value: string; onSave: (v: string) => void; label: string; multiline?: boolean; grow?: boolean; className?: string; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const done = () => v !== value && onSave(v);
  return multiline ? (
    <textarea className={className} value={v} placeholder={placeholder} aria-label={label} rows={3} onChange={(e) => setV(e.target.value)} onBlur={done} />
  ) : grow ? (
    <textarea
      className={className}
      value={v}
      rows={1}
      aria-label={label}
      onChange={(e) => setV(e.target.value.replace(/\n/g, ' '))}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.preventDefault(), e.currentTarget.blur());
        if (e.key === 'Escape' && v !== value) (e.stopPropagation(), setV(value));
      }}
    />
  ) : (
    <input
      className={className}
      value={v}
      placeholder={placeholder}
      aria-label={label}
      onChange={(e) => setV(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape' && v !== value) (e.stopPropagation(), setV(value));
      }}
    />
  );
}

export function TaskPanel({ id, onClose, onChanged, onOpen, inProject }: { id: string; onClose: () => void; onChanged: () => void; onOpen: (id: string) => void; inProject?: boolean }) {
  const meta = usePmMeta();
  const d = useLoad(() => api.get<Detail>(`/api/pm/tasks/${id}`), [id]);
  const projects = useLoad(() => api.get<{ id: string; name: string }[]>('/api/pm/projects'), []);
  const [menu, setMenu] = useState(false);
  const [sub, setSub] = useState('');
  const [estimate, setEstimate] = useState('');
  const box = useRef<HTMLElement>(null);
  const tk = d.data?.task;
  useEffect(() => setEstimate(tk?.estimate_minutes ? fmtMinutes(tk.estimate_minutes) : ''), [tk?.estimate_minutes, tk?.id]);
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
    await d.reload();
    onChanged();
  };
  const save = async (patch: Record<string, unknown>) => {
    const r = await taskApi.patch(id, patch);
    if (r) await refresh();
    return r;
  };
  const dates = async (patch: { start?: string | null; due?: string | null }) => {
    if (await taskApi.dates(id, patch)) await refresh();
  };

  const shell = (body: React.ReactNode, label = 'Công việc') => (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel pj-panel" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
        {body}
      </aside>
    </>
  );
  if (d.error && !d.data)
    return shell(
      <>
        <PanelClose onClose={onClose} />
        <p className="t2-empty">{d.error}</p>
      </>,
    );
  if (!d.data || !tk || !meta) return shell(<div className="ct-wait" aria-busy="true" />);

  const { project, statuses, sections, fields, subtasks, trail, dependencies } = d.data;
  const tz = meta.timezone;
  const today = dayIn(new Date().toISOString(), tz)!;
  const due = dayIn(tk.due_at, tz) ?? '';
  const start = dayIn(tk.start_at, tz) ?? '';
  const late = isLate(tk, today, tz);
  const estPct = tk.estimate_minutes ? Math.min(100, Math.round((tk.logged_seconds / 60 / tk.estimate_minutes) * 100)) : 0;
  const status = statuses.find((s) => s.id === tk.status_id) ?? statuses[0];
  const addSub = async () => {
    const title = sub.trim();
    if (!title) return;
    setSub('');
    if (await taskApi.create({ title, project_id: tk.project_id, parent_id: tk.id })) await refresh();
  };

  return shell(
    <>
      <header className="pj-ph">
        <input type="checkbox" className="pj-done" checked={tk.done} aria-label={tk.done ? 'Mở lại công việc' : 'Đánh dấu đã xong'} onChange={(e) => void save({ done: e.target.checked })} />
        <div className="c2-who">
          {trail.length > 0 && (
            <nav className="pj-trail" aria-label="Việc cha">
              {trail.map((p) => (
                <button key={p.id} onClick={() => onOpen(p.id)}>
                  {p.title}
                </button>
              ))}
            </nav>
          )}
          <h2>
            <Draft grow className={`pj-title-ed${tk.done ? ' done' : ''}`} value={tk.title} label="Tên công việc" onSave={(v) => (v.trim() ? void save({ title: v.trim() }) : void refresh())} />
          </h2>
          <small>
            <i className="pj-pdot" style={{ '--pc': project.color } as React.CSSProperties} aria-hidden="true" /> {inProject ? project.name : <A to={`pm/${project.id}?task=${tk.id}`}>{project.name}</A>}
          </small>
        </div>
        <span className="ct-rel">
          <button className="icon-btn" aria-label="Thêm thao tác với công việc" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <MoreHorizontal size={18} />
          </button>
          {menu && (
            <Pop right onClose={() => setMenu(false)}>
              <button
                role="menuitem"
                onClick={async () => {
                  setMenu(false);
                  const r = await act(() => api.post<Task>(`/api/pm/tasks/${tk.id}/duplicate`, {}), 'Đã nhân bản');
                  if (r) (onChanged(), onOpen(r.id));
                }}
              >
                Nhân bản
              </button>
              <button
                role="menuitem"
                onClick={async () => {
                  setMenu(false);
                  const data = { title: tk.title, description: tk.description, priority: tk.priority, tags: tk.tags, estimate_minutes: tk.estimate_minutes ?? undefined, checklist: tk.checklists.map((c) => ({ title: c.title, items: c.items.map((i) => i.text) })), subtasks: subtasks.map((s) => s.title) };
                  await act(() => api.post('/api/pm/templates', { name: tk.title, data }), 'Đã lưu làm mẫu công việc');
                }}
              >
                Lưu làm mẫu công việc
              </button>
              <a role="menuitem" className="dl-mi" href={`/app/pm/${project.id}?view=full&task=${tk.id}`}>
                Mở bản đầy đủ
              </a>
              <button
                role="menuitem"
                className="pj-danger"
                onClick={async () => {
                  setMenu(false);
                  if (!confirmAsk(tk.subtasks.total ? 'Xoá công việc cùng mọi việc con?' : `Xoá công việc „${tk.title}“?`)) return;
                  if (await taskApi.remove(tk.id)) (onChanged(), onClose());
                }}
              >
                Xoá công việc
              </button>
            </Pop>
          )}
        </span>
        <PanelClose onClose={onClose} />
      </header>

      {tk.blocked && (
        <p className="pj-note" role="status">
          Đang chờ một việc khác xong trước.
        </p>
      )}

      <section className="dl-fields pj-fields">
        <label>
          <span>Trạng thái</span>
          <select value={status?.id ?? ''} onChange={(e) => void save({ status_id: e.target.value })} style={{ '--stage': status?.color } as React.CSSProperties} className="pj-stsel">
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <div className="pj-lab">
          <span>Người làm</span>
          <PeoplePicker team={meta.team} value={tk.assignees.map((a) => a.id)} onChange={(ids) => void save({ assignees: ids })} label="Người làm" empty="Chưa giao" />
        </div>
        <label>
          <span>Hạn{late && <b className="dl-late"> · trễ</b>}</span>
          <input type="date" value={due} min={start || undefined} className={late ? 'pj-latein' : ''} onChange={(e) => void dates({ due: e.target.value || null })} />
        </label>
        <label>
          <span>Ưu tiên</span>
          <select value={tk.priority} onChange={(e) => void save({ priority: Number(e.target.value) })}>
            {[4, 3, 2, 1, 0].map((p) => (
              <option key={p} value={p}>
                {PRIO_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
      </section>

      <Draft multiline className="pj-desc" value={tk.description} label="Mô tả" placeholder="Thêm mô tả…" onSave={(v) => void save({ description: v })} />

      <section className="pj-sec" aria-label="Việc con">
        <h3>
          Việc con {tk.subtasks.total > 0 && <span className="ct-soft num">{tk.subtasks.done}/{tk.subtasks.total}</span>}
        </h3>
        {subtasks.map((s) => (
          <div key={s.id} className={`pj-sub${s.done ? ' done' : ''}`}>
            <input type="checkbox" checked={s.done} aria-label={`${s.title} đã xong`} onChange={async (e) => (await taskApi.patch(s.id, { done: e.target.checked })) && refresh()} />
            <button className="pj-sublink" onClick={() => onOpen(s.id)}>
              {s.title}
            </button>
            {s.due_at && <span className={`num pj-due${isLate(s, today, tz) ? ' late' : ''}`}>{ddmm(dayIn(s.due_at, tz))}</span>}
            {s.assignees[0] && <Avatar name={s.assignees[0].name} small />}
          </div>
        ))}
        <input className="pj-add" value={sub} onChange={(e) => setSub(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void addSub()} onBlur={() => void addSub()} placeholder="+ Thêm việc con" aria-label="Thêm việc con" />
      </section>

      <section className="pj-sec" aria-label="Bình luận">
        <h3>Bình luận {d.data.comments.length > 0 && <span className="ct-soft num">{d.data.comments.length}</span>}</h3>
        <CommentsPanel task={tk} comments={d.data.comments} team={meta.team} me={meta.me.id} manager={meta.me.manager} onChange={() => void refresh()} />
      </section>

      <div className="pj-folds">
        <details className="dl-more">
          <summary>Thêm chi tiết</summary>
          <div className="dl-fields pj-fields">
            <label>
              <span>Bắt đầu</span>
              <input type="date" value={start} max={due || undefined} onChange={(e) => void dates({ start: e.target.value || null })} />
            </label>
            <label>
              <span>Ước lượng</span>
              <input
                value={estimate}
                placeholder="VD: 2h hoặc 1:30"
                onChange={(e) => setEstimate(e.target.value)}
                onBlur={() => {
                  const m = parseDuration(estimate);
                  if (estimate.trim() && m === null) return toast('Ghi thời lượng dạng „2h“, „1:30“ hoặc „45m“');
                  if ((m ?? null) !== (tk.estimate_minutes ?? null)) void save({ estimate_minutes: m });
                }}
              />
              {tk.estimate_minutes ? (
                <small className="pj-est">
                  <i style={{ width: `${estPct}%` }} className={tk.logged_seconds / 60 > tk.estimate_minutes ? 'over' : ''} />
                  <span className="num">
                    {fmtHM(tk.logged_seconds)} / {fmtMinutes(tk.estimate_minutes)}
                  </span>
                </small>
              ) : null}
            </label>
            <div className="pj-lab">
              <span>Người theo dõi</span>
              <PeoplePicker team={meta.team} label="Người theo dõi" value={tk.watchers} onChange={(ids) => void save({ watchers: ids })} empty="Không ai" />
            </div>
            <label>
              <span>Phần</span>
              <select value={tk.section_id ?? ''} onChange={(e) => void save({ section_id: e.target.value || null })}>
                <option value="">Chưa có phần</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Dự án</span>
              <select value={tk.project_id ?? ''} onChange={(e) => e.target.value !== tk.project_id && void save({ project_id: e.target.value })}>
                {(projects.data ?? [{ id: project.id, name: project.name }]).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="pj-lab">
              <span>Khách hàng</span>
              <LinkPicker type="contact" label="Khách hàng" value={tk.contact_id ? { id: tk.contact_id, name: tk.contact_name || 'Khách hàng' } : null} onChange={(v) => void save({ contact_id: v?.id ?? null })} />
            </div>
            <div className="pj-lab pj-wide">
              <span>Thẻ</span>
              <TagInput value={tk.tags} onChange={(v) => void save({ tags: v })} />
            </div>
            <div className="pj-lab pj-wide">
              <span>Lặp lại</span>
              <RecurrenceEditor value={tk.recurrence} onChange={(r) => void save({ recurrence: r })} />
            </div>
            <label className="ct-check pj-wide">
              <input type="checkbox" checked={tk.milestone} onChange={(e) => void save({ milestone: e.target.checked })} /> Mốc (một ngày, ◆ trong Gantt)
            </label>
            <label className="ct-check pj-wide">
              <input type="checkbox" checked={tk.internal} onChange={(e) => void save({ internal: e.target.checked })} /> Chỉ nội bộ (ẩn trong cổng khách hàng)
            </label>
            {fields.map((f) => (
              <div key={f.id} className="pj-lab">
                <span>{f.label}</span>
                <FieldInput def={f} value={tk.custom[f.key]} onChange={(v) => void save({ custom: { ...tk.custom, [f.key]: v } })} />
              </div>
            ))}
          </div>
        </details>
        <details className="dl-more">
          <summary>
            Danh sách kiểm tra {tk.checklists.length > 0 && <span className="ct-soft num">{tk.checklists.reduce((n, c) => n + c.items.filter((i) => i.done).length, 0)}/{tk.checklists.reduce((n, c) => n + c.items.length, 0)}</span>}
          </summary>
          <ChecklistsPanel value={tk.checklists} onSave={(next) => save({ checklists: next })} />
          <button className="btn small secondary" onClick={() => void save({ checklists: [...tk.checklists, newChecklist()] })}>
            + Danh sách kiểm tra
          </button>
        </details>
        <details className="dl-more">
          <summary>Tệp đính kèm {d.data.attachments.length > 0 && <span className="ct-soft num">{d.data.attachments.length}</span>}</summary>
          <AttachmentsPanel task={tk} items={d.data.attachments} maxBytes={meta.max_file_bytes} onChange={() => void refresh()} />
        </details>
        <details className="dl-more">
          <summary>Phụ thuộc {tk.blocked_by.length + tk.blocking.length > 0 && <span className="ct-soft num">{tk.blocked_by.length + tk.blocking.length}</span>}</summary>
          <DependenciesPanel task={tk} deps={dependencies} meta={meta} tz={tz} onChange={() => void refresh()} openTask={onOpen} />
        </details>
        <details className="dl-more">
          <summary>Thời gian {tk.logged_seconds > 0 && <span className="ct-soft num">{fmtHM(tk.logged_seconds)}</span>}</summary>
          <TimePanel task={tk} billable={project.billable} tz={tz} onChange={() => void refresh()} />
        </details>
        <details className="dl-more">
          <summary>Liên kết</summary>
          <AssociationsPanel type="task" id={tk.id} compact title="Liên kết" />
        </details>
        <details className="dl-more">
          <summary>Lịch sử</summary>
          <ActivityList items={d.data.activity} tz={tz} />
        </details>
      </div>

      <footer className="dl-pfoot pj-meta">
        Tạo {dt(tk.created_at)}
        {tk.updated_at ? ` · sửa ${dt(tk.updated_at)}` : ''}
        {project.billable ? '' : ' · dự án không tính phí'}
      </footer>
    </>,
    `Công việc ${tk.title}`,
  );
}

function PanelClose({ onClose }: { onClose: () => void }) {
  return (
    <button className="icon-btn" onClick={onClose} aria-label="Đóng">
      <X size={18} />
    </button>
  );
}
