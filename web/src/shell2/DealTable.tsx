import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { useTags } from '../tags';
import { act, confirmAsk, pressable } from '../ui';
import type { ListField } from '../pages/ListKit';
import { dayMonth } from './parts';
import { Avatar, money, StagePill } from './DealPanel';
import { daysInStage, daysLate, EXTRA_COLS, STATUS_LABEL, toggleColumn, type Deal, type Pipeline } from './deals-model';

/**
 * Danh sách of Cơ hội (shell v2): the deals as a quiet table like Khách hàng – five columns, the rest behind "+", sorted on the
 * server by a click on a header, rows ticked for the bulk actions (stage, owner, tags of the customers, CSV, delete with undo).
 * Data comes from the screen (GET /api/opportunities with the same search, status and filters as the board).
 */

const PAGE = 50;
const HEAD: Record<string, string> = { name: 'Cơ hội', contact_name: 'Khách hàng', stage_id: 'Giai đoạn', value: 'Giá trị', assigned_to: 'Phụ trách', ...Object.fromEntries(EXTRA_COLS) };

export function Pop({ onClose, children, right, className = '', bare }: { onClose: () => void; children: ReactNode; right?: boolean; className?: string; bare?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.modal, .modal-backdrop') && onClose();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const t = setTimeout(() => document.addEventListener('mousedown', down));
    document.addEventListener('keydown', key);
    return () => {
      clearTimeout(t);
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [onClose]);
  return (
    <div className={`${bare ? '' : 'ct-pop'}${right ? ' right' : ''} ${className}`} ref={box} role={bare ? 'dialog' : 'menu'}>
      <Suspense fallback={null}>{children}</Suspense>
    </div>
  );
}

export function DealTable({
  rows,
  pipelines,
  users,
  fields,
  columns,
  onColumns,
  sort,
  onSort,
  exportHref,
  onOpen,
  reload,
}: {
  rows: Deal[];
  pipelines: Pipeline[];
  users: { id: string; name: string }[];
  fields: ListField[];
  columns: string[];
  onColumns: (c: string[]) => void;
  sort: string;
  onSort: (s: string) => void;
  exportHref: (ids?: string[]) => string;
  onOpen: (d: Deal) => void;
  reload: () => void;
}) {
  const tags = useTags();
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState<string[]>([]);
  const [colMenu, setColMenu] = useState(false);
  const [tag, setTag] = useState('');
  useEffect(() => setPage(0), [rows.length, sort]);
  const shown = rows.slice(page * PAGE, (page + 1) * PAGE);
  const pipeOf = (d: Deal) => pipelines.find((p) => p.id === d.pipeline_id);
  const today = new Date().toLocaleDateString('en-CA');
  const extra = [...EXTRA_COLS, ...fields.filter((f) => f.key.startsWith('props.')).map((f) => [f.key, f.label] as [string, string])];
  const label = (k: string) => HEAD[k] ?? fields.find((f) => f.key === k)?.label ?? k;

  const cell = (d: Deal & Record<string, any>, k: string): ReactNode => {
    const soft = (v: ReactNode) => <span className="ct-soft">{v}</span>;
    if (k.startsWith('props.')) {
      const v = d.props?.[k.slice(6)];
      return v === undefined || v === null || v === '' ? soft('—') : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Có' : 'Không') : String(v);
    }
    switch (k) {
      case 'name':
        return <span className="ct-ell">{d.name || '—'}</span>;
      case 'contact_name':
        return d.contact_name || soft('—');
      case 'stage_id': {
        const p = pipeOf(d);
        const i = p?.stages.findIndex((s) => s.id === d.stage_id) ?? -1;
        return p && i >= 0 ? <StagePill name={p.stages[i].name} index={i} color={p.stages[i].color} /> : soft('—');
      }
      case 'value':
        return <span className="num">{money(d.value, d.currency)}</span>;
      case 'assigned_to': {
        const u = users.find((x) => x.id === d.assigned_to);
        return u ? (
          <span className="dl-owner">
            <Avatar name={u.name} small /> {u.name}
          </span>
        ) : (
          soft('—')
        );
      }
      case 'pipeline_id':
        return pipeOf(d)?.name ?? '—';
      case 'status':
        return d.status === 'open' ? soft(STATUS_LABEL.open) : <span className={`dl-st ${d.status}`}>{STATUS_LABEL[d.status ?? ''] ?? d.status}</span>;
      case 'expected_close_date': {
        const late = d.status === 'open' ? daysLate(d, today) : 0;
        return d.expected_close_date ? <span className={`num${late ? ' dl-late' : ''}`}>{dayMonth(d.expected_close_date)}</span> : soft('—');
      }
      case 'stage_changed_at':
        return <span className="num">{daysInStage(d)} ngày</span>;
      case 'contact_phone':
        return d.phone ? <span className="num">{d.phone}</span> : soft('—');
      case 'contact_email':
        return d.email || soft('—');
      case 'contact_company':
        return d.contact_company || soft('—');
      case 'tags':
        return d.contact_tags?.length ? (d.contact_tags as string[]).slice(0, 2).map((t) => <span key={t} className="ct-tag">{t}</span>) : soft('—');
      case 'created_at':
      case 'updated_at':
        return d[k] ? <span className="num">{dayMonth(d[k])}</span> : soft('—');
      default:
        return d[k] || soft('—');
    }
  };

  const done = () => (setSel([]), reload());
  const bulk = async (body: Record<string, unknown>, ok: string) => (await act(() => api.post('/api/opportunities/bulk', { ids: sel, ...body }), ok)) && done();
  const tagContacts = async (action: 'add_tag' | 'remove_tag') => {
    const ids = [...new Set(rows.filter((d) => sel.includes(d.id)).map((d) => d.contact_id))];
    if (tag.trim() && (await act(() => api.post('/api/contacts/bulk', { action, tag: tag.trim(), ids }), action === 'add_tag' ? 'Đã gắn thẻ' : 'Đã bỏ thẻ'))) (setTag(''), done());
  };
  const allOn = shown.length > 0 && shown.every((d) => sel.includes(d.id));

  return (
    <>
      {sel.length > 0 && (
        <div className="dl-bulk" role="toolbar" aria-label="Thao tác với cơ hội đã chọn">
          <b>{sel.length} đã chọn</b>
          <select
            value=""
            aria-label="Đổi giai đoạn"
            onChange={(e) => {
              const [pipeline_id, stage_id] = e.target.value.split(':');
              if (stage_id) void bulk({ action: 'stage', pipeline_id, stage_id }, 'Đã đổi giai đoạn');
            }}
          >
            <option value="">Đổi giai đoạn…</option>
            {pipelines.map((p) => (
              <optgroup key={p.id} label={p.name}>
                {p.stages.map((s) => (
                  <option key={s.id} value={`${p.id}:${s.id}`}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <select value="" aria-label="Đổi người phụ trách" onChange={(e) => e.target.value && void bulk({ action: 'owner', assigned_to: e.target.value === '-' ? null : e.target.value }, 'Đã đổi người phụ trách')}>
            <option value="">Người phụ trách…</option>
            <option value="-">Không ai</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <span className="dl-tagbox">
            <input value={tag} onChange={(e) => setTag(e.target.value)} list="dl-tags" placeholder="Thẻ của khách" aria-label="Thẻ cho khách của các cơ hội đã chọn" />
            <datalist id="dl-tags">
              {tags.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            <button className="btn small secondary" disabled={!tag.trim()} onClick={() => void tagContacts('add_tag')}>
              + Thẻ
            </button>
            <button className="btn small secondary" disabled={!tag.trim()} onClick={() => void tagContacts('remove_tag')}>
              − Thẻ
            </button>
          </span>
          <a className="btn small secondary" href={exportHref(sel)}>
            Xuất CSV
          </a>
          <button className="btn small danger" onClick={() => confirmAsk(`Xoá ${sel.length} cơ hội?`) && void bulk({ action: 'delete' }, 'Đã xoá – hoàn tác được trong Lịch sử')}>
            Xoá
          </button>
          <button className="icon-btn" aria-label="Bỏ chọn" onClick={() => setSel([])}>
            ✕
          </button>
        </div>
      )}
      <div className="ct-wrap dl-list">
        <table className="ct-table">
          <thead>
            <tr>
              <th className="dl-tick">
                <input type="checkbox" aria-label="Chọn cả trang" checked={allOn} onChange={() => setSel(allOn ? sel.filter((id) => !shown.some((d) => d.id === id)) : [...new Set([...sel, ...shown.map((d) => d.id)])])} />
              </th>
              {columns.map((k) => {
                const on = sort === k ? 'asc' : sort === `-${k}` ? 'desc' : null;
                const right = k === 'value';
                return (
                  <th key={k} className={`${k === 'name' ? 'ct-who' : ''}${right ? ' ct-r' : ''}`} aria-sort={on === 'asc' ? 'ascending' : on === 'desc' ? 'descending' : undefined}>
                    <button className="dl-sort" onClick={() => onSort(on === 'desc' ? k : `-${k}`)}>
                      {label(k)}
                      {on && <span aria-hidden="true">{on === 'asc' ? ' ↑' : ' ↓'}</span>}
                    </button>
                  </th>
                );
              })}
              <th className="ct-add">
                <button className="ct-plus" aria-label="Hiện thêm cột" aria-expanded={colMenu} onClick={() => setColMenu(!colMenu)}>
                  +
                </button>
                {colMenu && (
                  <Pop onClose={() => setColMenu(false)} right className="dl-cols">
                    <div className="ct-pop-h">Hiện thêm cột</div>
                    {extra.map(([k, l]) => (
                      <label key={k} className="ct-check">
                        <input type="checkbox" checked={columns.includes(k)} onChange={() => onColumns(toggleColumn(columns, k))} /> {l}
                      </label>
                    ))}
                  </Pop>
                )}
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((d) => (
              <tr key={d.id} className={sel.includes(d.id) ? 'on' : undefined}>
                <td className="dl-tick">
                  <input type="checkbox" aria-label={`Chọn ${d.name}`} checked={sel.includes(d.id)} onChange={() => setSel(sel.includes(d.id) ? sel.filter((x) => x !== d.id) : [...sel, d.id])} />
                </td>
                {columns.map((k) => (
                  <td key={k} className={`${k === 'name' ? 'ct-who' : ''}${k === 'value' ? ' ct-r' : ''}`}>
                    {k === 'name' ? (
                      <button className="ct-cell" onClick={() => onOpen(d)}>
                        {cell(d, k)}
                      </button>
                    ) : (
                      <div className={`ct-txt dl-td${k === 'value' ? ' ct-r' : ''}`} {...pressable(() => onOpen(d))}>
                        {cell(d, k)}
                      </div>
                    )}
                  </td>
                ))}
                <td className="ct-add" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > PAGE && (
        <nav className="dl-pager" aria-label="Trang">
          <button className="btn small secondary" disabled={!page} onClick={() => setPage(page - 1)} aria-label="Trang trước">
            ‹
          </button>
          <span className="num">
            {page * PAGE + 1}–{Math.min(rows.length, (page + 1) * PAGE)} / {rows.length.toLocaleString('vi-VN')}
          </span>
          <button className="btn small secondary" disabled={(page + 1) * PAGE >= rows.length} onClick={() => setPage(page + 1)} aria-label="Trang sau">
            ›
          </button>
        </nav>
      )}
      {rows.length >= 2000 && <p className="ct-soft">Chỉ hiện 2.000 cơ hội đầu – hãy lọc hẹp lại.</p>}
    </>
  );
}
