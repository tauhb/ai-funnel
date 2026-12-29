import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { fmtMoney } from '../i18n';
import { act } from '../ui';
import { colsOf, followLabel, stageTone, toggleCol, OPTIONAL_COLS, type ColKey } from './customer-table-model';
import { initial, splitVietName, STAGE_LABEL, type Stage } from './customers-model';

/**
 * The customer table of Khách hàng (shell v2, approved design research/mau-ho-so BangKhtn): every cell is edited where it is,
 * like a Notion table – the name, the stage of the open deal (or a new deal at a stage), the owner, the follow-up date and the
 * expected value. Writes go through the usual routes and the page reloads its rows. Data: GET /api/customers/table.
 */

export interface Deal {
  id: string;
  pipeline_id: string;
  stage_id: string;
  value: number;
  currency: string;
  name: string;
}
export interface TRow {
  id: string;
  name: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  source: string;
  tags: string[];
  created_at: string;
  stage: Stage;
  owner_id: string | null;
  owner: string;
  follow_at: string | null;
  deal: Deal | null;
}
export interface Pipeline {
  id: string;
  name: string;
  stages: { id: string; name: string; color: string | null }[];
}
export interface TableData {
  view: 'all' | 'due' | 'mine';
  counts: Record<'all' | 'due' | 'mine', number>;
  total: number;
  page: number;
  today: string;
  sum: number | null;
  currency: string;
  deals: boolean;
  pipelines: Pipeline[];
  pipeline_id: string | null;
  users: { id: string; name: string }[];
  me: string | null;
  rows: TRow[];
}

export const money = (v: number | null | undefined, currency: string) => (v == null ? '—' : fmtMoney(v * 100, currency, { maximumFractionDigits: 0 }));

/** Write helpers shared by the table and the board. */
export function useWrites(data: TableData | undefined, reload: () => void) {
  const pipeOf = (r: TRow) => data?.pipelines.find((p) => p.id === (r.deal?.pipeline_id ?? data?.pipeline_id)) ?? null;
  const run = async (fn: () => Promise<unknown>) => {
    const ok = await act(fn);
    reload();
    return ok;
  };
  return {
    pipeOf,
    setStage: (r: TRow, stageId: string, pipelineId?: string) =>
      run(() =>
        r.deal && (!pipelineId || pipelineId === r.deal.pipeline_id)
          ? api.patch(`/api/opportunities/${r.deal.id}`, { stage_id: stageId })
          : api.post('/api/opportunities', { pipeline_id: pipelineId ?? data?.pipeline_id, stage_id: stageId, contact_id: r.id, name: r.name }),
      ),
    setValue: (r: TRow, value: number | null) =>
      run(() =>
        r.deal
          ? api.patch(`/api/opportunities/${r.deal.id}`, { value: value ?? 0 })
          : api.post('/api/opportunities', { pipeline_id: data?.pipeline_id, contact_id: r.id, name: r.name, value: value ?? 0 }),
      ),
    setName: (r: TRow, full: string) => run(() => api.patch(`/api/contacts/${r.id}`, splitVietName(full))),
    setOwner: (r: TRow, id: string | null) => run(() => api.patch(`/api/contacts/${r.id}`, { assigned_to: id })),
    setFollow: (r: TRow, day: string | null) => run(() => (day ? api.put(`/api/contacts/${r.id}/follow-up`, { at: day }) : api.del(`/api/contacts/${r.id}/follow-up`))),
  };
}

/** A small menu under a cell; closes on a click elsewhere or Escape. */
function Pop({ onClose, children, right }: { onClose: () => void; children: ReactNode; right?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    setTimeout(() => document.addEventListener('mousedown', down));
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [onClose]);
  return (
    <div className={`ct-pop${right ? ' right' : ''}`} ref={box} role="menu">
      {children}
    </div>
  );
}

/** A text cell that turns into an input; Enter or leaving saves, Escape cancels. */
function EditText({ value, onSave, onDone, label, numeric }: { value: string; onSave: (v: string) => void; onDone: () => void; label: string; numeric?: boolean }) {
  const [v, setV] = useState(value);
  const done = useRef(false);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (save && v.trim() !== value.trim()) onSave(v);
    onDone();
  };
  return (
    <input
      className={`ct-ed${numeric ? ' num' : ''}`}
      aria-label={label}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      inputMode={numeric ? 'numeric' : undefined}
      value={v}
      onChange={(e) => setV(numeric ? e.target.value.replace(/[^\d]/g, '') : e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      }}
    />
  );
}

export function StagePill({ name, tone }: { name: string; tone: number }) {
  return <span className={`ct-pill ct-p${tone}`}>{name}</span>;
}

export function CustomerTable({ data, reload, onOpen, onAdd }: { data: TableData; reload: () => void; onOpen: (id: string) => void; onAdd: () => void }) {
  const [edit, setEdit] = useState<{ id: string; col: string } | null>(null);
  const [cols, setCols] = useState<ColKey[]>(colsOf);
  const [colMenu, setColMenu] = useState(false);
  const w = useWrites(data, reload);
  const close = () => setEdit(null);
  const is = (r: TRow, col: string) => edit?.id === r.id && edit.col === col;
  const open = (r: TRow, col: string) => () => setEdit(is(r, col) ? null : { id: r.id, col });
  const show = (k: ColKey) => cols.includes(k);

  return (
    <div className="ct-wrap" data-tour="contacts-list">
      <table className="ct-table">
        <thead>
          <tr>
            <th className="ct-who">Khách hàng</th>
            <th>Giai đoạn</th>
            <th>Phụ trách</th>
            <th>Theo dõi lại</th>
            <th className="ct-r">Giá trị dự kiến</th>
            {OPTIONAL_COLS.filter(([k]) => show(k)).map(([k, label]) => (
              <th key={k}>{label}</th>
            ))}
            <th className="ct-add">
              <button className="ct-plus" aria-label="Hiện thêm cột" aria-expanded={colMenu} onClick={() => setColMenu(!colMenu)}>
                +
              </button>
              {colMenu && (
                <Pop onClose={() => setColMenu(false)} right>
                  <div className="ct-pop-h">Hiện thêm cột</div>
                  {OPTIONAL_COLS.map(([k, label]) => (
                    <label key={k} className="ct-check">
                      <input type="checkbox" checked={show(k)} onChange={() => setCols(toggleCol(cols, k))} /> {label}
                    </label>
                  ))}
                </Pop>
              )}
            </th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, ri) => {
            const pipe = w.pipeOf(r);
            const stageIdx = r.deal && pipe ? pipe.stages.findIndex((s) => s.id === r.deal!.stage_id) : -1;
            const f = followLabel(r.follow_at, data.today);
            return (
              <tr key={r.id}>
                <td className="ct-who">
                  {is(r, 'name') ? (
                    <EditText label="Tên khách" value={r.name} onSave={(v) => void w.setName(r, v)} onDone={close} />
                  ) : (
                    <div className="ct-name">
                      <button className="ct-cell" onClick={open(r, 'name')} title="Bấm để sửa tên">
                        <span className="ct-av" aria-hidden="true">
                          {initial(r.first_name, r.name)}
                        </span>
                        <span className="ct-ell">{r.name || '—'}</span>
                      </button>
                      <button className="ct-open" data-tour={ri === 0 ? 'contacts-table' : undefined} onClick={() => onOpen(r.id)}>
                        Mở
                      </button>
                    </div>
                  )}
                </td>
                <td className="ct-rel">
                  <button className="ct-cell" onClick={data.deals ? open(r, 'stage') : undefined} disabled={!data.deals}>
                    {r.deal && stageIdx >= 0 ? <StagePill name={pipe!.stages[stageIdx].name} tone={stageTone(stageIdx)} /> : <span className="ct-soft">{STAGE_LABEL[r.stage]}</span>}
                  </button>
                  {is(r, 'stage') && (
                    <Pop onClose={close}>
                      {!pipe ? (
                        <div className="ct-pop-h">Chưa có quy trình bán hàng. Tạo ở Bán hàng.</div>
                      ) : (
                        <>
                          <div className="ct-pop-h">{r.deal ? pipe.name : `Tạo cơ hội · ${pipe.name}`}</div>
                          {pipe.stages.map((s, i) => (
                            <button key={s.id} role="menuitem" aria-label={s.name} onClick={() => (close(), void w.setStage(r, s.id, pipe.id))}>
                              <StagePill name={s.name} tone={stageTone(i)} />
                            </button>
                          ))}
                        </>
                      )}
                    </Pop>
                  )}
                </td>
                <td className="ct-rel">
                  <button className={`ct-cell${r.owner ? '' : ' ct-soft'}`} onClick={open(r, 'owner')}>
                    {r.owner || '—'}
                  </button>
                  {is(r, 'owner') && (
                    <Pop onClose={close}>
                      {data.users.map((u) => (
                        <button key={u.id} role="menuitem" onClick={() => (close(), void w.setOwner(r, u.id))} aria-current={u.id === r.owner_id}>
                          {u.name}
                          {u.id === data.me ? ' (tôi)' : ''}
                        </button>
                      ))}
                      <button role="menuitem" className="ct-soft" onClick={() => (close(), void w.setOwner(r, null))}>
                        Không ai
                      </button>
                    </Pop>
                  )}
                </td>
                <td className="ct-rel">
                  <button className={`ct-cell num ct-f-${f.tone}`} onClick={open(r, 'follow')}>
                    {f.text}
                  </button>
                  {is(r, 'follow') && (
                    <Pop onClose={close}>
                      <div className="ct-pop-h">Theo dõi lại vào</div>
                      <input
                        type="date"
                        className="ct-date"
                        autoFocus
                        defaultValue={r.follow_at ? new Date(r.follow_at).toLocaleDateString('en-CA') : ''}
                        onChange={(e) => e.target.value && (close(), void w.setFollow(r, e.target.value))}
                        aria-label="Ngày theo dõi lại"
                      />
                      {r.follow_at && (
                        <button role="menuitem" className="ct-soft" onClick={() => (close(), void w.setFollow(r, null))}>
                          Bỏ ngày theo dõi
                        </button>
                      )}
                    </Pop>
                  )}
                </td>
                <td className="ct-r">
                  {is(r, 'value') ? (
                    <EditText label="Giá trị dự kiến" numeric value={r.deal ? String(r.deal.value) : ''} onSave={(v) => void w.setValue(r, v ? Number(v) : null)} onDone={close} />
                  ) : (
                    <button className={`ct-cell num ct-r${r.deal ? '' : ' ct-soft'}`} onClick={data.deals ? open(r, 'value') : undefined} disabled={!data.deals}>
                      {r.deal ? money(r.deal.value, r.deal.currency) : '—'}
                    </button>
                  )}
                </td>
                {show('source') && <td className="ct-txt ct-soft">{r.source || '—'}</td>}
                {show('phone') && <td className="ct-txt num">{r.phone || '—'}</td>}
                {show('email') && <td className="ct-txt">{r.email || '—'}</td>}
                {show('tags') && <td className="ct-txt">{r.tags.length ? r.tags.slice(0, 2).map((t) => <span key={t} className="ct-tag">{t}</span>) : <span className="ct-soft">—</span>}</td>}
                {show('created') && <td className="ct-txt num ct-soft">{new Date(r.created_at).toLocaleDateString('vi-VN')}</td>}
                <td className="ct-add" />
              </tr>
            );
          })}
          <tr>
            <td colSpan={6 + cols.length} className="ct-new">
              <button className="ct-cell ct-soft" onClick={onAdd}>
                + Khách mới
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** The board: one column per stage of a pipeline, plus the customers without an open deal there. Drag a card, or "→". */
export function CustomerBoard({ data, reload, onOpen }: { data: TableData; reload: () => void; onOpen: (id: string) => void }) {
  const [pid, setPid] = useState(data.pipeline_id);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const w = useWrites(data, reload);
  const pipe = data.pipelines.find((p) => p.id === pid) ?? data.pipelines[0];
  if (!data.deals) return <p className="t2-empty">Bạn không có quyền xem cơ hội bán hàng, nên không có bảng thẻ.</p>;
  if (!pipe) return <p className="t2-empty">Chưa có quy trình bán hàng. Tạo một quy trình ở Bán hàng để xem khách theo giai đoạn.</p>;
  const inPipe = (r: TRow) => r.deal?.pipeline_id === pipe.id;
  const cols = [
    { id: '', name: 'Chưa có cơ hội', tone: -1, rows: data.rows.filter((r) => !inPipe(r)) },
    ...pipe.stages.map((s, i) => ({ id: s.id, name: s.name, tone: stageTone(i), rows: data.rows.filter((r) => inPipe(r) && r.deal!.stage_id === s.id) })),
  ].filter((c) => c.id || c.rows.length); // the no-deal column only while someone is in it
  const move = (r: TRow, stageId: string) => stageId && stageId !== (inPipe(r) ? r.deal!.stage_id : '') && void w.setStage(r, stageId, pipe.id);

  return (
    <>
      {data.pipelines.length > 1 && (
        <label className="ct-pipe">
          Quy trình
          <select value={pipe.id} onChange={(e) => setPid(e.target.value)}>
            {data.pipelines.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="ct-board" data-tour="contacts-list">
        {cols.map((c, ci) => {
          const sum = c.rows.reduce((a, r) => a + (inPipe(r) ? r.deal!.value : 0), 0);
          return (
            <section
              key={c.id || 'none'}
              className={`ct-col${over === c.id && drag ? ' over' : ''}`}
              aria-label={c.name}
              onDragOver={(e) => c.id && (e.preventDefault(), setOver(c.id))}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/plain') || drag;
                const r = data.rows.find((x) => x.id === id);
                setDrag(null);
                setOver(null);
                if (r) move(r, c.id);
              }}
            >
              <header>
                {c.tone < 0 ? <span className="ct-soft">{c.name}</span> : <StagePill name={c.name} tone={c.tone} />}
                <span className="ct-soft num">{c.rows.length}</span>
                {c.tone >= 0 && <span className="ct-sum num">{money(sum, data.currency)}</span>}
              </header>
              {c.rows.map((r) => {
                const f = followLabel(r.follow_at, data.today);
                const next = cols[ci + 1]?.id;
                return (
                  <article key={r.id} className="ct-card" draggable onDragStart={(e) => (e.dataTransfer.setData('text/plain', r.id), (e.dataTransfer.effectAllowed = 'move'), setDrag(r.id))} onDragEnd={() => (setDrag(null), setOver(null))}>
                    <button className="ct-card-name" data-tour="contacts-table" onClick={() => onOpen(r.id)}>
                      {r.name || '—'}
                    </button>
                    <div className="ct-card-row">
                      <span className={`ct-f-${f.tone}`}>{f.text}</span>
                      <span className="num">{inPipe(r) ? money(r.deal!.value, r.deal!.currency) : '—'}</span>
                    </div>
                    <div className="ct-card-row">
                      <span className="ct-soft">{r.owner || '—'}</span>
                      {next && (
                        <button className="ct-next" onClick={() => move(r, next)} aria-label={`Chuyển ${r.name} sang ${cols[ci + 1].name}`}>
                          {cols[ci + 1].name} →
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
    </>
  );
}
