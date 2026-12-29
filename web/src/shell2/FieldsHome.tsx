import { useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../api';
import { Icon } from '../icons';
import { act, ActionMenu, Check, confirmAsk, navigate, pressable, useLoad } from '../ui';
import { objIcon, refreshAssocTypes, useAssocTypes } from '../pages/ObjectKit';
import { A } from './parts';
import { Search, SidePanel } from './shop-parts';
import { BUILTIN, byGroup, canUnique, hasOptions, num, objName, splitOptions, typeName, typeOrder, type FieldRow } from './objects-model';
import './shop2.css';
import './objects2.css';

/**
 * Trường dữ liệu of shell v2 (route properties[/object], an `also` route of Khách hàng; classic page under ?view=full): the own
 * fields of Khách hàng, Công ty, Cơ hội and every custom object, one object at a time (segmented control, URL properties/<key>).
 * Each field is a row – tên, kiểu, bắt buộc, nhóm – sorted by group and order; a row or "+ Trường" opens the field panel (name,
 * the type by its Vietnamese name, choices, group, description, required/unique, internal name, order, delete). The standard
 * fields fold out below; groups and association labels have their own panels behind "⋯". Data: /api/properties,
 * /api/property-groups, /api/association-labels.
 */

interface Group {
  id: string;
  key: string;
  label: string;
  object_key: string;
}
interface Obj {
  key: string;
  label?: string;
  plural?: string;
  icon?: string;
  builtin?: boolean;
}
interface Meta {
  objects: Obj[];
  types: Record<string, string>;
  contact_types: string[];
  standard: Record<string, { key: string; label: string; type: string }[]>;
  groups: Group[];
  properties: (FieldRow & { id: string; object_key: string })[];
}

export function FieldsHome({ object }: { object?: string }) {
  const meta = useLoad<Meta>(() => api.get('/api/properties'), []);
  const [q, setQ] = useState('');
  const [panel, setPanel] = useState<null | { kind: 'field'; field?: FieldRow } | { kind: 'groups' } | { kind: 'labels' }>(null);
  if (!meta.data) return <div className="s2-today" aria-busy="true" />;
  const m = meta.data;
  const obj = m.objects.find((o) => o.key === (object || 'contact')) ?? m.objects[0];
  const contact = obj.key === 'contact';
  const groups = m.groups.filter((g) => g.object_key === obj.key);
  const mine = byGroup(
    m.properties.filter((p) => p.object_key === obj.key),
    groups,
  );
  const needle = q.trim().toLowerCase();
  const shown = needle ? mine.filter((p) => `${p.label} ${p.key} ${p.description ?? ''}`.toLowerCase().includes(needle)) : mine;
  const standard = m.standard[obj.key] ?? [];
  const types = typeOrder(contact ? m.contact_types : Object.keys(m.types));
  const groupName = (k?: string) => (k ? groups.find((g) => g.key === k)?.label ?? k : '');
  const reload = () => (meta.reload(), refreshAssocTypes());
  const listTo = BUILTIN[obj.key]?.to ?? `objects/${obj.key}`;

  /** Moves a field one place up or down among the fields of its group and stores the new order. */
  const move = async (f: FieldRow, dir: -1 | 1) => {
    const sib = mine.filter((p) => (p.group_key ?? '') === (f.group_key ?? ''));
    const i = sib.findIndex((p) => p.id === f.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= sib.length) return;
    const next = [...sib];
    [next[i], next[j]] = [next[j], next[i]];
    await act(() =>
      Promise.all(
        next.map((p, n) => (p.position === n + 1 ? null : api.patch(`/api/properties/${p.id}`, { label: p.label, type: p.type, options: p.options ?? [], group_key: p.group_key ?? '', description: p.description ?? '', required: !!p.required, unique: !!p.unique, position: n + 1 }))),
      ),
    );
    reload();
  };

  return (
    <div className="s2-today sp-page ob-page fd-page">
      <header className="t2-head">
        <div>
          <h1>Trường dữ liệu</h1>
          <p>
            {obj.builtin ? 'Đối tượng chuẩn' : `Đối tượng riêng · ${obj.key}`} · {num(mine.length)} trường riêng{groups.length ? ` · ${num(groups.length)} nhóm` : ''} ·{' '}
            <A to={listTo} className="sp-link">
              Xem {objName(obj).toLowerCase()} →
            </A>
          </p>
        </div>
        <div className="t2-acts">
          <button className="btn" data-tour="props-new" onClick={() => setPanel({ kind: 'field' })}>
            + Trường
          </button>
          <ActionMenu label="Thêm thao tác" holds="props-new-group props-labels">
            <button type="button" data-tour="props-new-group" onClick={() => setPanel({ kind: 'groups' })}>
              Nhóm trường
            </button>
            <button type="button" data-tour="props-labels" onClick={() => setPanel({ kind: 'labels' })}>
              Nhãn liên kết
            </button>
            <A to="objects" className="btn">Đối tượng</A>
            <A to={`properties/${obj.key}?view=full`} className="btn">Màn trường dữ liệu cổ điển</A>
          </ActionMenu>
        </div>
      </header>

      <div className="c2-bar sp-bar fd-bar">
        <div className="c2-tabs fd-tabs" data-tour="props-object" role="tablist" aria-label="Đối tượng">
          {m.objects.map((o) => (
            <button key={o.key} role="tab" aria-selected={o.key === obj.key} onClick={() => (setQ(''), navigate(`properties/${o.key}`))}>
              {objName(o)} <span className="num">{num(m.properties.filter((p) => p.object_key === o.key).length)}</span>
            </button>
          ))}
        </div>
        <div className="sp-tools" data-tour="props-tools">
          <Search value={q} onChange={setQ} placeholder="Tìm trường" />
        </div>
      </div>

      {shown.length ? (
        <table className="t2-table sp-table ob-table fd-table" data-tour="props-table">
          <thead>
            <tr>
              <th>Tên</th>
              <th>Kiểu</th>
              <th>Bắt buộc</th>
              <th className="fd-gh">Nhóm</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} {...pressable(() => setPanel({ kind: 'field', field: p }))} aria-label={`Sửa trường ${p.label}`}>
                <td>
                  <span className="sp-who">
                    <b>{p.label}</b>
                    {p.description && <small>{p.description}</small>}
                  </span>
                </td>
                <td className="fd-type">
                  {typeName(p.type)}
                  {p.options?.length ? <small className="c2-muted"> · {num(p.options.length)} lựa chọn</small> : null}
                </td>
                <td className="fd-req">
                  {p.required ? <span className="sp-pill wait">Bắt buộc</span> : !p.unique && <span className="c2-muted">—</span>}
                  {p.unique && <span className="sp-pill fd-uni">Không trùng</span>}
                </td>
                <td className="fd-grp">{groupName(p.group_key) || <span className="c2-muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty" data-tour="props-table">
          {needle ? (
            'Không có trường nào khớp.'
          ) : (
            <>
              {objName(obj)} chưa có trường riêng.{' '}
              <button className="sp-link" onClick={() => setPanel({ kind: 'field' })}>
                Thêm trường đầu tiên
              </button>
            </>
          )}
        </p>
      )}

      {standard.length > 0 && (
        <details className="sp-more fd-std">
          <summary>
            Trường chuẩn <span className="num c2-muted">{num(standard.length)}</span>
          </summary>
          <ul className="fd-stdl">
            {standard.map((s) => (
              <li key={s.key}>
                <b>{s.label}</b>
                <small>{typeName(s.type)}</small>
              </li>
            ))}
          </ul>
        </details>
      )}

      {panel?.kind === 'field' && (
        <FieldPanel
          key={panel.field?.id ?? 'new'}
          obj={obj}
          field={panel.field}
          groups={groups}
          types={types}
          siblings={mine.filter((p) => (p.group_key ?? '') === (panel.field?.group_key ?? ''))}
          onMove={(dir) => panel.field && move(panel.field, dir)}
          onClose={() => setPanel(null)}
          onSaved={() => (setPanel(null), reload())}
        />
      )}
      {panel?.kind === 'groups' && <GroupsPanel obj={obj} groups={groups} fields={mine} onClose={() => setPanel(null)} onChanged={reload} />}
      {panel?.kind === 'labels' && <LabelsPanel obj={obj} objects={m.objects} onClose={() => setPanel(null)} />}
    </div>
  );
}

// --- one field ------------------------------------------------------------------------------------------------------------------

function FieldPanel({ obj, field, groups, types, siblings, onMove, onClose, onSaved }: { obj: Obj; field?: FieldRow; groups: Group[]; types: string[]; siblings: FieldRow[]; onMove: (dir: -1 | 1) => void; onClose: () => void; onSaved: () => void }) {
  const contact = obj.key === 'contact';
  const [p, setP] = useState(() => ({ label: field?.label ?? '', key: field?.key ?? '', type: field?.type ?? 'text', options: (field?.options ?? []).join('\n'), group_key: field?.group_key ?? '', description: field?.description ?? '', required: !!field?.required, unique: !!field?.unique }));
  const [busy, setBusy] = useState(false);
  const at = field ? siblings.findIndex((s) => s.id === field.id) : -1;
  const save = async () => {
    setBusy(true);
    const body = { object: obj.key, label: p.label.trim(), ...(field ? {} : { key: p.key.trim() || undefined }), type: p.type, options: splitOptions(p.options), group_key: p.group_key, description: p.description, required: p.required, unique: canUnique(p.type) && p.unique };
    const r = await act(() => (field ? api.patch(`/api/properties/${field.id}`, body) : api.post('/api/properties', body)), field ? 'Đã lưu' : 'Đã thêm trường');
    setBusy(false);
    if (r) onSaved();
  };
  const remove = async () => {
    if (!field) return;
    if (!confirmAsk(contact ? `Xóa trường “${field.label}”? Giá trị đã nhập vẫn được giữ ở hồ sơ khách.` : `Xóa trường “${field.label}”? Các giá trị đã lưu cũng bị xóa.`)) return;
    if (await act(() => api.del(`/api/properties/${field.id}`), 'Đã xóa trường')) onSaved();
  };
  return (
    <SidePanel
      label={field ? `Trường ${field.label}` : 'Trường mới'}
      onClose={onClose}
      head={
        <div className="c2-who ob-who">
          <span className="ob-ic big own" aria-hidden="true">
            <Icon name={objIcon(BUILTIN[obj.key]?.icon ?? obj.icon)} size={22} />
          </span>
          <div>
            <h2>{field ? field.label : 'Trường mới'}</h2>
            <small>{objName(obj)}</small>
          </div>
        </div>
      }
      foot={
        <>
          <button className="btn" disabled={!p.label.trim() || busy} onClick={save}>
            {field ? 'Lưu' : 'Thêm trường'}
          </button>
          <span className="sp-grow" />
          {field && (
            <button className="btn ghost sp-del" onClick={remove}>
              Xóa trường
            </button>
          )}
        </>
      }
    >
      <div className="sp-fields">
        <label className="sp-wide" data-tour="prop-label">
          <span>Tên trường *</span>
          <input value={p.label} onChange={(e) => setP({ ...p, label: e.target.value })} placeholder="Ví dụ: Ngày hết hạn hợp đồng" autoFocus={!field} />
        </label>
      </div>

      <fieldset className="fd-types" data-tour="prop-type">
        <legend>Kiểu dữ liệu</legend>
        <div className="sp-chips" role="radiogroup" aria-label="Kiểu dữ liệu">
          {types.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={p.type === t} className="sp-chip" aria-pressed={p.type === t} onClick={() => setP({ ...p, type: t })}>
              {typeName(t)}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="sp-fields">
        {hasOptions(p.type) && (
          <label className="sp-wide">
            <span>Các lựa chọn (mỗi dòng một)</span>
            <textarea rows={Math.min(10, Math.max(4, splitOptions(p.options).length + 1))} value={p.options} onChange={(e) => setP({ ...p, options: e.target.value })} placeholder={'Facebook\nZalo\nBạn bè giới thiệu'} />
          </label>
        )}
        <label data-tour="prop-group">
          <span>Nhóm</span>
          <select value={p.group_key} onChange={(e) => setP({ ...p, group_key: e.target.value })}>
            <option value="">Không nhóm</option>
            {groups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Mô tả</span>
          <input value={p.description} onChange={(e) => setP({ ...p, description: e.target.value })} placeholder="Hiện dưới ô nhập" />
        </label>
      </div>

      {!contact && (
        <div className="sp-row">
          <Check checked={p.required} onChange={(v) => setP({ ...p, required: v })} label="Bắt buộc" />
          {canUnique(p.type) && <Check checked={p.unique} onChange={(v) => setP({ ...p, unique: v })} label="Không trùng giữa các bản ghi" />}
        </div>
      )}

      {field && siblings.length > 1 && (
        <div className="sp-row fd-order">
          <span className="sp-cap">
            Thứ tự {num(at + 1)}/{num(siblings.length)}
          </span>
          <button className="btn small secondary" disabled={at <= 0} onClick={() => onMove(-1)}>
            ↑ Lên
          </button>
          <button className="btn small secondary" disabled={at < 0 || at >= siblings.length - 1} onClick={() => onMove(1)}>
            ↓ Xuống
          </button>
        </div>
      )}

      <details className="sp-more">
        <summary>Nâng cao</summary>
        <div className="sp-more-in sp-fields">
          <label className="sp-wide">
            <span>Tên nội bộ {field ? '(không đổi được)' : '(để trống = tạo từ tên)'}</span>
            <input className="fd-key" value={p.key} disabled={!!field} onChange={(e) => setP({ ...p, key: e.target.value })} placeholder="ngay_het_han" />
          </label>
          {contact && (
            <p className="sp-note sp-wide">
              Giá trị nằm ở hồ sơ khách và trong biến <code>{`{{contact.custom.${p.key || '…'}}}`}</code>.
            </p>
          )}
          {obj.key === 'opportunity' && <p className="sp-note sp-wide">Giá trị được sửa trong hộp cơ hội ở bảng cơ hội.</p>}
        </div>
      </details>
    </SidePanel>
  );
}

// --- groups ---------------------------------------------------------------------------------------------------------------------

function GroupsPanel({ obj, groups, fields, onClose, onChanged }: { obj: Obj; groups: Group[]; fields: FieldRow[]; onClose: () => void; onChanged: () => void }) {
  const [name, setName] = useState('');
  const [names, setNames] = useState<Record<string, string>>({});
  const rename = async (g: Group) => {
    const v = (names[g.id] ?? g.label).trim();
    if (!v || v === g.label) return;
    if (await act(() => api.patch(`/api/property-groups/${g.id}`, { label: v }), 'Đã đổi tên nhóm')) onChanged();
  };
  return (
    <SidePanel
      label="Nhóm trường"
      onClose={onClose}
      head={
        <div className="c2-who">
          <h2>Nhóm trường</h2>
          <small>{objName(obj)}</small>
        </div>
      }
    >
      <div className="sp-addrow">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên nhóm, ví dụ Tiếp thị" aria-label="Tên nhóm mới" onKeyDown={(e) => e.key === 'Enter' && name.trim() && document.getElementById('fd-addg')?.click()} />
        <button id="fd-addg" className="btn" disabled={!name.trim()} onClick={async () => (await act(() => api.post('/api/property-groups', { object: obj.key, label: name.trim() }), 'Đã tạo nhóm')) && (setName(''), onChanged())}>
          + Nhóm
        </button>
      </div>
      {groups.length ? (
        <ul className="sp-list">
          {groups.map((g) => (
            <li key={g.id}>
              <span>
                <input className="fd-gname" value={names[g.id] ?? g.label} onChange={(e) => setNames({ ...names, [g.id]: e.target.value })} onBlur={() => rename(g)} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} aria-label={`Tên nhóm ${g.label}`} />
                <small>{num(fields.filter((f) => f.group_key === g.key).length)} trường</small>
              </span>
              <button className="icon-btn" aria-label={`Xóa nhóm ${g.label}`} onClick={async () => confirmAsk(`Xóa nhóm “${g.label}”? Các trường vẫn giữ, chỉ không còn nhóm.`) && (await act(() => api.del(`/api/property-groups/${g.id}`), 'Đã xóa nhóm')) && onChanged()}>
                <X size={15} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sp-note">Chưa có nhóm. Nhóm giúp xếp các trường thành từng phần trên hồ sơ.</p>
      )}
    </SidePanel>
  );
}

// --- association labels ---------------------------------------------------------------------------------------------------------

function LabelsPanel({ obj, objects, onClose }: { obj: Obj; objects: Obj[]; onClose: () => void }) {
  const types = useAssocTypes();
  const all = useLoad<any[]>(() => api.get('/api/association-labels'), [obj.key]);
  const mine = (all.data ?? []).filter((l) => l.a_type === obj.key || l.b_type === obj.key);
  const [other, setOther] = useState('');
  const [name, setName] = useState('');
  const nameOf = (t: string) => {
    const o = objects.find((x) => x.key === t);
    return o ? objName(o) : (types.find((x) => x.type === t)?.label ?? t);
  };
  const add = async () => {
    if (await act(() => api.post('/api/association-labels', { a_type: obj.key, b_type: other, name: name.trim() }), 'Đã tạo nhãn')) (setName(''), all.reload());
  };
  return (
    <SidePanel
      label="Nhãn liên kết"
      onClose={onClose}
      head={
        <div className="c2-who">
          <h2>Nhãn liên kết</h2>
          <small>{objName(obj)} · cách các bản ghi gắn với nhau, ví dụ “Người quyết định”</small>
        </div>
      }
    >
      <div className="sp-fields">
        <label>
          <span>Với</span>
          <select value={other} onChange={(e) => setOther(e.target.value)}>
            <option value="">Chọn…</option>
            {types
              .filter((t) => t.type !== 'task')
              .map((t) => (
                <option key={t.type} value={t.type}>
                  {nameOf(t.type)}
                </option>
              ))}
          </select>
        </label>
        <label>
          <span>Tên nhãn</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: Phụ huynh" />
        </label>
      </div>
      <div className="sp-row">
        <button className="btn" disabled={!other || !name.trim()} onClick={add}>
          + Nhãn
        </button>
      </div>
      {mine.length ? (
        <ul className="sp-list">
          {mine.map((l) => (
            <li key={l.id}>
              <span>
                <b>{l.name}</b>
                <small>với {nameOf(l.a_type === obj.key ? l.b_type : l.a_type)}</small>
              </span>
              <button className="icon-btn" aria-label={`Xóa nhãn ${l.name}`} onClick={async () => confirmAsk(`Xóa nhãn “${l.name}”? Nhãn biến mất khỏi mọi liên kết.`) && (await act(() => api.del(`/api/association-labels/${l.id}`), 'Đã xóa nhãn')) && all.reload()}>
                <X size={15} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sp-note">Chưa có nhãn nào.</p>
      )}
    </SidePanel>
  );
}
