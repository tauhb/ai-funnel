import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api, dt } from '../api';
import { Icon, OBJECT_ICONS } from '../icons';
import { act, ActionMenu, Check, confirmAsk, navigate, pressable, toast, useLoad } from '../ui';
import { AssociationsPanel, ColumnsModal, CsvImportModal, FilterRows, Notes, PropInput, PropValue, PropertyCard, Timeline, ViewsBar, cleanFilters, objIcon, refreshAssocTypes, useUsers, type FieldDef, type Filter, type ViewConfig } from '../pages/ObjectKit';
import { MoreFields, useSimple } from '../areas/fields';
import { recordColumns, splitFields } from '../areas/easy-core';
import { A, dayMonth } from './parts';
import { FilterButton, Search, SidePanel } from './shop-parts';
import { BUILTIN, PRIMARY_TYPES, canUnique, dayText, hasOptions, num, splitOptions, typeName, typeOrder, type ObjType } from './objects-model';
import './shop2.css';
import './objects2.css';

/**
 * Đối tượng of shell v2 (route objects[/key[/id]], an `also` route of Khách hàng; classic page under ?view=full).
 * objects: one calm list of every object – the three standard ones (they open their own pages) and the custom ones with their
 * numbers of records and fields; "+ Đối tượng" and the pen open the object panel (names, description, display field, icon,
 * fields, delete). objects/<key>: the records in a table of at most five columns (saved views, search, Lọc, Cột, sort, pages,
 * CSV import/export in "⋯"); a row opens the record in a side panel (fields, activity, notes, links, delete) and the URL
 * objects/<key>/<id> opens it directly. Data: /api/objects, /api/object-types, /api/objects/<key>/records.
 */

const refreshNav = () => window.dispatchEvent(new Event('pghl:objects'));
const typeFields = (t?: ObjType): FieldDef[] => (t?.properties ?? []).map((p) => ({ ...p }) as FieldDef);
const SYSTEM: FieldDef[] = [
  { key: 'owner_id', label: 'Phụ trách', type: 'user' },
  { key: 'created_at', label: 'Ngày tạo', type: 'datetime' },
  { key: 'updated_at', label: 'Cập nhật', type: 'datetime' },
];

export function ObjectsHome({ path }: { path: string[] }) {
  const [key, id] = path;
  return key ? <Records key={key} objKey={key} id={id} /> : <ObjectList />;
}

// --- the list of objects ---------------------------------------------------------------------------------------------------

/** Totals of the standard objects (one small request each; a missing number shows "—"). */
function useBuiltinCounts() {
  return useLoad(async () => {
    const total = (url: string) =>
      api
        .get<any>(url)
        .then((r) => (typeof r?.total === 'number' ? r.total : Array.isArray(r) ? r.length : null))
        .catch(() => null);
    const [contact, company, opportunity] = await Promise.all([total('/api/contacts?limit=1'), total('/api/companies?limit=1'), total('/api/opportunities?status=all&limit=2000')]);
    return { contact, company, opportunity } as Record<string, number | null>;
  }, []);
}

function ObjectList() {
  const types = useLoad<ObjType[]>(() => api.get('/api/objects'), []);
  const meta = useLoad<any>(() => api.get('/api/properties'), []);
  const counts = useBuiltinCounts();
  const [panel, setPanel] = useState<ObjType | 'new' | null>(null);
  if (!types.data) return <div className="s2-today" aria-busy="true" />;
  const own = types.data;
  const fieldsOf = (k: string) => (meta.data?.properties ?? []).filter((p: any) => p.object_key === k).length;
  const records = own.reduce((s, t) => s + t.records, 0);
  const reload = () => (types.reload(), meta.reload(), refreshNav());
  return (
    <div className="s2-today sp-page ob-page">
      <header className="t2-head">
        <div>
          <h1>Đối tượng</h1>
          <p>{own.length ? `${num(own.length)} đối tượng riêng · ${num(records)} bản ghi` : 'Tạo loại dữ liệu riêng bên cạnh khách hàng, công ty và cơ hội – ví dụ học viên, hợp đồng thuê.'}</p>
        </div>
        <div className="t2-acts">
          <button className="btn" data-tour="obj-add" onClick={() => setPanel('new')}>
            + Đối tượng
          </button>
          <ActionMenu label="Thêm thao tác">
            <A to="properties" className="btn">Trường dữ liệu</A>
            <A to="objects?view=full" className="btn">Màn đối tượng cổ điển</A>
          </ActionMenu>
        </div>
      </header>

      <table className="t2-table sp-table ob-table" data-tour="obj-cards">
        <thead>
          <tr>
            <th>Đối tượng</th>
            <th className="r">Bản ghi</th>
            <th className="r">Trường</th>
            <th className="ob-act">
              <span className="sr-only">Sửa</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(BUILTIN).map(([k, b]) => (
            <tr key={k} {...pressable(() => navigate(b.to))} aria-label={`Mở ${b.name}`}>
              <td>
                <span className="ob-name">
                  <span className="ob-ic" aria-hidden="true">
                    <Icon name={b.icon as any} size={16} />
                  </span>
                  <span className="sp-who">
                    <b>{b.name}</b>
                    <small>Đối tượng chuẩn</small>
                  </span>
                </span>
              </td>
              <td className="r num ob-n">
                {counts.data?.[k] != null ? num(counts.data[k]!) : '—'}
                <small className="ob-unit"> bản ghi</small>
              </td>
              <td className="r num ob-n">
                <A to={`properties/${k}`} className="ob-flink">
                  {meta.data ? num(fieldsOf(k)) : '—'}
                </A>
                <small className="ob-unit"> trường</small>
              </td>
              <td className="ob-act" />
            </tr>
          ))}
          {own.map((t, i) => (
            <tr key={t.key} data-tour={i === 0 ? 'obj-custom' : undefined} {...pressable(() => navigate(`objects/${t.key}`))} aria-label={`Mở ${t.plural}`}>
              <td>
                <span className="ob-name">
                  <span className="ob-ic own" aria-hidden="true">
                    <Icon name={objIcon(t.icon)} size={16} />
                  </span>
                  <span className="sp-who">
                    <b>{t.plural}</b>
                    <small>{t.description || 'Đối tượng riêng'}</small>
                  </span>
                </span>
              </td>
              <td className="r num ob-n">
                {num(t.records)}
                <small className="ob-unit"> bản ghi</small>
              </td>
              <td className="r num ob-n">
                {num(t.properties.length)}
                <small className="ob-unit"> trường</small>
              </td>
              <td className="ob-act" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                <button className="icon-btn" onClick={() => setPanel(t)} aria-label={`Sửa ${t.plural}`}>
                  <Icon name="edit" size={15} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!own.length && (
        <p className="t2-empty">
          Chưa có đối tượng riêng.{' '}
          <button className="sp-link" onClick={() => setPanel('new')}>
            Tạo đối tượng đầu tiên
          </button>
        </p>
      )}

      {panel && (
        <ObjectPanel
          type={panel === 'new' ? undefined : panel}
          onClose={() => setPanel(null)}
          onSaved={(t, created) => {
            setPanel(null);
            reload();
            if (t && created) navigate(`objects/${t.key}`);
          }}
        />
      )}
    </div>
  );
}

// --- create / edit an object ----------------------------------------------------------------------------------------------

interface NewField {
  label: string;
  type: string;
  options: string;
  required: boolean;
  unique: boolean;
}
const blank = (): NewField => ({ label: '', type: 'text', options: '', required: false, unique: false });
const toApi = (p: NewField) => ({ label: p.label.trim(), type: p.type, options: splitOptions(p.options), required: p.required, unique: canUnique(p.type) && p.unique });
const TYPES = typeOrder(['text', 'textarea', 'number', 'currency', 'date', 'datetime', 'select', 'multiselect', 'checkbox', 'url', 'email', 'phone', 'user', 'file']);

function NewFieldRow({ p, onChange, onRemove }: { p: NewField; onChange: (p: NewField) => void; onRemove?: () => void }) {
  return (
    <div className="ob-nf">
      <input value={p.label} onChange={(e) => onChange({ ...p, label: e.target.value })} placeholder="Tên trường, ví dụ Biển số" aria-label="Tên trường" />
      <select value={p.type} onChange={(e) => onChange({ ...p, type: e.target.value })} aria-label="Kiểu dữ liệu">
        {TYPES.map((t) => (
          <option key={t} value={t}>
            {typeName(t)}
          </option>
        ))}
      </select>
      {onRemove && (
        <button type="button" className="icon-btn" onClick={onRemove} aria-label="Bỏ trường này">
          <X size={15} />
        </button>
      )}
      {hasOptions(p.type) && <input className="ob-wide" value={p.options} onChange={(e) => onChange({ ...p, options: e.target.value })} placeholder="Các lựa chọn, cách nhau bằng dấu phẩy" aria-label="Các lựa chọn" />}
      <div className="ob-wide sp-row">
        <Check checked={p.required} onChange={(v) => onChange({ ...p, required: v })} label="Bắt buộc" />
        {canUnique(p.type) && <Check checked={p.unique} onChange={(v) => onChange({ ...p, unique: v })} label="Không trùng" />}
      </div>
    </div>
  );
}

function ObjectPanel({ type, onClose, onSaved }: { type?: ObjType; onClose: () => void; onSaved: (t: ObjType | null, created?: boolean) => void }) {
  const [f, setF] = useState<any>(() => (type ? { singular: type.singular, plural: type.plural, icon: type.icon, description: type.description ?? '', primary_property: type.primary_property } : { singular: '', plural: '', icon: 'layers', description: '', primary_label: 'Tên', primary_unique: false }));
  const [fields, setFields] = useState<NewField[]>(type ? [] : [blank()]);
  const [extra, setExtra] = useState<NewField>(blank());
  const [cur, setCur] = useState<ObjType | undefined>(type);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    if (!type) {
      const r = await act(() => api.post<any>('/api/object-types', { ...f, plural: f.plural.trim() || f.singular.trim(), properties: fields.filter((p) => p.label.trim()).map(toApi) }));
      setBusy(false);
      if (!r) return;
      toast(r.errors?.length ? `Đã tạo – chưa nhận: ${r.errors.join('; ')}` : `Đã tạo ${r.plural}`);
      refreshAssocTypes();
      onSaved(r, true);
      return;
    }
    const r = await act(() => api.patch<ObjType>(`/api/object-types/${type.id}`, f), 'Đã lưu');
    setBusy(false);
    if (r) (refreshAssocTypes(), onSaved(r));
  };
  const addExtra = async () => {
    if (!cur) return;
    const r = await act(() => api.post<any>('/api/properties', { object: cur.key, ...toApi(extra) }), 'Đã thêm trường');
    if (r) (setExtra(blank()), setCur({ ...cur, properties: [...cur.properties, r] }), refreshNav());
  };
  const remove = async () => {
    if (!type || !confirmAsk(`Xóa đối tượng “${type.plural}” cùng ${num(type.records)} bản ghi? Không hoàn tác được.`)) return;
    if (await act(() => api.del(`/api/object-types/${type.id}?force=1`), 'Đã xóa')) (refreshAssocTypes(), onSaved(null));
  };
  const eligible = (cur?.properties ?? []).filter((p) => PRIMARY_TYPES.includes(p.type));
  return (
    <SidePanel
      label={type ? `Sửa ${type.plural}` : 'Đối tượng mới'}
      wide
      onClose={onClose}
      head={
        <div className="c2-who ob-who">
          <span className="ob-ic big own" aria-hidden="true">
            <Icon name={objIcon(f.icon)} size={22} />
          </span>
          <div>
            <h2>{type ? type.plural : 'Đối tượng mới'}</h2>
            <small>{type ? `${num(type.records)} bản ghi · ${num(cur?.properties.length ?? 0)} trường` : 'Tên, biểu tượng và các trường'}</small>
          </div>
        </div>
      }
      foot={
        <>
          <button className="btn" disabled={!f.singular?.trim() || busy} onClick={save}>
            {type ? 'Lưu' : 'Tạo đối tượng'}
          </button>
          <span className="sp-grow" />
          {type && (
            <button className="btn ghost sp-del" onClick={remove}>
              Xóa đối tượng
            </button>
          )}
        </>
      }
    >
      <div className="sp-fields">
        <label data-tour="obj-singular">
          <span>Tên (một bản ghi) *</span>
          <input value={f.singular} onChange={(e) => setF({ ...f, singular: e.target.value })} placeholder="Học viên" autoFocus />
        </label>
        <label>
          <span>Tên danh sách</span>
          <input value={f.plural} onChange={(e) => setF({ ...f, plural: e.target.value })} placeholder={f.singular || 'Học viên'} />
        </label>
        <label className="sp-wide">
          <span>Mô tả</span>
          <textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Đối tượng này dùng để làm gì?" />
        </label>
        {type ? (
          <label className="sp-wide">
            <span>Trường hiển thị (tên của mỗi bản ghi)</span>
            <select value={f.primary_property} onChange={(e) => setF({ ...f, primary_property: e.target.value })}>
              {eligible.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <label>
              <span>Trường hiển thị</span>
              <input value={f.primary_label} onChange={(e) => setF({ ...f, primary_label: e.target.value })} placeholder="Tên" />
            </label>
            <div className="ob-check">
              <Check checked={f.primary_unique} onChange={(v) => setF({ ...f, primary_unique: v })} label="Không trùng (ví dụ mã hợp đồng)" />
            </div>
          </>
        )}
      </div>

      <details className="sp-more" open={!type} data-tour="obj-icon">
        <summary>Biểu tượng</summary>
        <div className="ob-icons">
          {OBJECT_ICONS.map((n) => (
            <button type="button" key={n} className={f.icon === n ? 'on' : ''} onClick={() => setF({ ...f, icon: n })} aria-label={`Biểu tượng ${n}`} aria-pressed={f.icon === n}>
              <Icon name={n} size={18} />
            </button>
          ))}
        </div>
      </details>

      <section className="sp-block" data-tour="obj-props">
        <h3>Trường</h3>
        {cur ? (
          <>
            <ul className="sp-list">
              {cur.properties.map((p) => (
                <li key={p.key}>
                  <span>
                    <b>{p.label}</b>
                    <small>
                      {typeName(p.type)}
                      {p.key === cur.primary_property ? ' · hiển thị' : ''}
                      {p.required ? ' · bắt buộc' : ''}
                      {p.unique ? ' · không trùng' : ''}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
            <div className="ob-add">
              <NewFieldRow p={extra} onChange={setExtra} />
              <div className="sp-row">
                <button className="btn small secondary" disabled={!extra.label.trim()} onClick={addExtra}>
                  + Thêm trường
                </button>
                <A to={`properties/${cur.key}`} className="sp-link">
                  Nhóm, mô tả, thứ tự → Trường dữ liệu
                </A>
              </div>
            </div>
          </>
        ) : (
          <>
            <p className="sp-note">Trường hiển thị ({f.primary_label || 'Tên'}) luôn có. Thêm trường khác ngay hoặc sau.</p>
            <div className="ob-nfs">
              {fields.map((p, i) => (
                <NewFieldRow key={i} p={p} onChange={(x) => setFields(fields.map((y, j) => (j === i ? x : y)))} onRemove={() => setFields(fields.filter((_, j) => j !== i))} />
              ))}
            </div>
            <button className="btn small secondary" onClick={() => setFields([...fields, blank()])}>
              + Thêm trường
            </button>
          </>
        )}
      </section>
    </SidePanel>
  );
}

// --- the records of one object ---------------------------------------------------------------------------------------------

function Records({ objKey, id }: { objKey: string; id?: string }) {
  const types = useLoad<ObjType[]>(() => api.get('/api/objects'), [objKey]);
  const type = types.data?.find((t) => t.key === objKey);
  const users = useUsers();
  const fields = useMemo(() => [...typeFields(type), ...SYSTEM], [type]);
  const simple = useSimple();
  const defaults = useMemo(
    () =>
      type
        ? recordColumns(
            type.primary_property,
            typeFields(type)
              .filter((f) => f.type !== 'textarea')
              .map((f) => f.key),
            simple,
          ).slice(0, 5)
        : [],
    [type, simple],
  );
  const [q, setQ] = useState('');
  const [deb, setDeb] = useState('');
  const [filters, setFilters] = useState<Filter[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [sort, setSort] = useState('');
  const [view, setView] = useState('');
  const [page, setPage] = useState(0);
  const [modal, setModal] = useState<'' | 'new' | 'import' | 'columns' | 'object'>('');
  useEffect(() => {
    const t = setTimeout(() => setDeb(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  const active = cleanFilters(filters);
  const qs = `q=${encodeURIComponent(deb)}&sort=${encodeURIComponent(sort)}${active.length ? `&filters=${encodeURIComponent(JSON.stringify(active))}` : ''}`;
  const list = useLoad<any>(() => (type ? api.get(`/api/objects/${objKey}/records?${qs}&limit=50&offset=${page * 50}`) : Promise.resolve(null)), [qs, page, type?.id]);
  if (types.data && !type)
    return (
      <div className="s2-today sp-page ob-page">
        <p className="t2-empty">
          Không tìm thấy đối tượng này. <A to="objects">Về danh sách đối tượng</A>
        </p>
      </div>
    );
  if (!type) return <div className="s2-today" aria-busy="true" />;
  const cols = columns.length ? columns : defaults;
  const defs = cols.map((c) => fields.find((f) => f.key === c)).filter(Boolean) as FieldDef[];
  const current: ViewConfig = { columns: cols, filters: active, sort, q };
  const rows: any[] = list.data?.records ?? [];
  const total: number = list.data?.total ?? 0;
  const open = (rid: string) => navigate(`objects/${objKey}/${rid}`);
  const close = () => navigate(`objects/${objKey}`);
  const reloadAll = () => (list.reload(), types.reload());
  const exportUrl = `/api/objects/${objKey}/export.csv?${qs}&locationId=${encodeURIComponent(localStorage.getItem('pghl.location') ?? '')}`;
  const cell = (r: any, f: FieldDef) => {
    if (f.key === 'owner_id') return r.owner_name ?? <span className="c2-muted">—</span>;
    if (f.key === 'created_at' || f.key === 'updated_at') return <span className="c2-muted num">{dayMonth(r[f.key])}</span>;
    if (f.type === 'date' && r.properties?.[f.key]) return <span className="num">{dayText(r.properties[f.key])}</span>;
    if (f.key === type.primary_property) return <b className="ob-prim">{r.display || <span className="c2-muted">Chưa đặt tên</span>}</b>;
    return <PropValue def={f} value={r.properties?.[f.key]} users={users} />;
  };
  const numeric = (f: FieldDef) => f.type === 'number' || f.type === 'currency';
  return (
    <div className="s2-today sp-page ob-page">
      <header className="t2-head">
        <div>
          <A to="objects" className="ob-back">
            ← Đối tượng
          </A>
          <h1>{type.plural}</h1>
          <p>
            {list.data ? `${num(total)} bản ghi` : '…'}
            {type.description ? ` · ${type.description}` : ''}
          </p>
        </div>
        <div className="t2-acts">
          <button className="btn" data-tour="records-new" onClick={() => setModal('new')}>
            + {type.singular}
          </button>
          <ActionMenu label="Thêm thao tác">
            <button type="button" onClick={() => setModal('object')}>
              Sửa đối tượng
            </button>
            <button type="button" onClick={() => setModal('import')}>
              Nhập từ CSV
            </button>
            <a href={exportUrl} className="btn">Xuất CSV</a>
            <A to={`properties/${objKey}`} className="btn">Trường dữ liệu</A>
            <A to={`objects/${objKey}?view=full`} className="btn">Màn cổ điển</A>
          </ActionMenu>
        </div>
      </header>

      <div className="c2-bar sp-bar ob-bar" data-tour="records-tools">
        <ViewsBar
          object={type.key}
          current={current}
          active={view}
          onApply={(vid, c) => {
            setView(vid);
            setPage(0);
            setQ(c?.q ?? '');
            setFilters(c?.filters ?? []);
            setColumns(c?.columns ?? []);
            setSort(c?.sort ?? '');
          }}
        />
        <div className="sp-tools">
          <Search value={q} onChange={(v) => (setQ(v), setPage(0))} placeholder={`Tìm ${type.plural.toLowerCase()}`} />
          <div className="ob-filter">
            <FilterButton count={active.length} onClear={() => (setFilters([]), setPage(0))}>
              <FilterRows fields={fields.filter((f) => f.type !== 'textarea' && f.type !== 'file')} value={filters} onChange={(x) => (setFilters(x), setPage(0))} users={users} />
            </FilterButton>
          </div>
          <button className="btn secondary ob-colb" onClick={() => setModal('columns')}>
            Cột
          </button>
        </div>
      </div>

      {!list.data ? (
        <div aria-busy="true" />
      ) : rows.length ? (
        <table className="t2-table sp-table ob-table ob-recs">
          <thead>
            <tr>
              {defs.map((f) => {
                const on = sort === f.key || sort === `-${f.key}`;
                return (
                  <th key={f.key} className={numeric(f) ? 'r' : undefined} aria-sort={on ? (sort.startsWith('-') ? 'descending' : 'ascending') : undefined}>
                    <button type="button" className={`ob-sort${on ? ' on' : ''}`} onClick={() => (setSort(sort === f.key ? `-${f.key}` : f.key), setPage(0))}>
                      {f.label}
                      {on ? (sort.startsWith('-') ? ' ↓' : ' ↑') : ''}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody data-tour="record-table">
            {rows.map((r) => (
              <tr key={r.id} {...pressable(() => open(r.id))} aria-label={`Mở ${r.display || type.singular}`} className={r.id === id ? 'on' : undefined}>
                {defs.map((f, i) => (
                  <td key={f.key} className={`${numeric(f) ? 'r num' : ''}${i === 0 ? ' ob-first' : ''}`} data-label={i ? f.label : undefined}>
                    {cell(r, f)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">
          {deb || active.length ? (
            'Không có bản ghi nào khớp tìm kiếm và bộ lọc.'
          ) : (
            <>
              Chưa có {type.plural.toLowerCase()}.{' '}
              <button className="sp-link" onClick={() => setModal('new')}>
                Tạo {type.singular.toLowerCase()} đầu tiên
              </button>{' '}
              hoặc{' '}
              <button className="sp-link" onClick={() => setModal('import')}>
                nhập từ CSV
              </button>
            </>
          )}
        </p>
      )}
      {list.data && total > 50 && (
        <div className="ob-pager">
          <button className="btn small secondary" disabled={!page} onClick={() => setPage(page - 1)}>
            ← Trước
          </button>
          <span className="c2-muted num">
            Trang {page + 1} / {Math.ceil(total / 50)}
          </span>
          <button className="btn small secondary" disabled={(page + 1) * 50 >= total} onClick={() => setPage(page + 1)}>
            Sau →
          </button>
        </div>
      )}

      {id && <RecordPanel key={id} objKey={objKey} id={id} onClose={close} onChanged={list.reload} />}
      {modal === 'new' && <NewRecordPanel type={type} onClose={() => setModal('')} onSaved={(r) => (setModal(''), reloadAll(), open(r.id))} />}
      {modal === 'import' && (
        <CsvImportModal
          title={`Nhập ${type.plural} từ CSV`}
          url={`/api/objects/${type.key}/import`}
          hint={<>Dòng đầu là tên các trường ({typeFields(type).map((f) => f.label).join(', ')}). Giá trị trùng ở trường “không trùng” sẽ cập nhật bản ghi có sẵn thay vì tạo bản mới.</>}
          placeholder={typeFields(type)
            .map((f) => f.label)
            .join(',')}
          onClose={() => setModal('')}
          onDone={reloadAll}
        />
      )}
      {modal === 'columns' && <ColumnsModal fields={fields} value={cols} onChange={setColumns} onClose={() => setModal('')} />}
      {modal === 'object' && <ObjectPanel type={type} onClose={() => setModal('')} onSaved={(t) => (setModal(''), refreshNav(), t ? types.reload() : navigate('objects'))} />}
    </div>
  );
}

// --- a new record -------------------------------------------------------------------------------------------------------------

function NewRecordPanel({ type, onClose, onSaved }: { type: ObjType; onClose: () => void; onSaved: (r: any) => void }) {
  const users = useUsers();
  const fields = typeFields(type);
  const [v, setV] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const { main, more } = splitFields(fields, { primary: type.primary_property });
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => form.current?.querySelector<HTMLElement>('input, select, textarea')?.focus(), 30);
    return () => clearTimeout(t);
  }, []);
  const input = (f: FieldDef) =>
    f.type === 'checkbox' ? (
      <div key={f.key} className="field ob-wide">
        <PropInput def={f} value={v[f.key]} onChange={(x) => setV({ ...v, [f.key]: x })} users={users} />
      </div>
    ) : (
      <label key={f.key} className={f.type === 'textarea' || f.type === 'multiselect' ? 'sp-wide' : undefined}>
        <span>
          {f.label}
          {f.required ? ' *' : ''}
        </span>
        <PropInput def={f} value={v[f.key]} onChange={(x) => setV({ ...v, [f.key]: x })} users={users} />
        {f.description && <small className="sp-cap">{f.description}</small>}
      </label>
    );
  const save = async () => {
    setBusy(true);
    const r = await act(() => api.post<any>(`/api/objects/${type.key}/records`, { properties: v }));
    setBusy(false);
    if (r) (toast(r.created ? `Đã tạo ${type.singular.toLowerCase()}` : 'Đã có sẵn – đã cập nhật'), onSaved(r));
  };
  return (
    <SidePanel
      label={`${type.singular} mới`}
      onClose={onClose}
      head={
        <div className="c2-who ob-who">
          <span className="ob-ic big own" aria-hidden="true">
            <Icon name={objIcon(type.icon)} size={22} />
          </span>
          <div>
            <h2>{type.singular} mới</h2>
          </div>
        </div>
      }
      foot={
        <button className="btn" disabled={busy} onClick={save}>
          Lưu
        </button>
      }
    >
      <div className="sp-fields ob-form" ref={form}>
        {main.map(input)}
        {more.length > 0 && (
          <div className="sp-wide">
            <MoreFields id={`record-new-${type.key}`} values={more.map((f) => v[f.key])} count={more.length}>
              <div className="sp-fields ob-form">{more.map(input)}</div>
            </MoreFields>
          </div>
        )}
      </div>
    </SidePanel>
  );
}

// --- one record in the side panel -----------------------------------------------------------------------------------------------

function RecordPanel({ objKey, id, onClose, onChanged }: { objKey: string; id: string; onClose: () => void; onChanged: () => void }) {
  const r = useLoad<any>(() => api.get(`/api/objects/${objKey}/records/${id}`), [objKey, id]);
  const users = useUsers();
  const [edit, setEdit] = useState<Record<string, any> | null>(null);
  const [tab, setTab] = useState<'activity' | 'notes'>('activity');
  const rec = r.data;
  if (!rec)
    return (
      <SidePanel label="Bản ghi" onClose={onClose} head={<div className="c2-who" />}>
        {r.error ? <p className="t2-empty">{r.error}</p> : <div aria-busy="true" />}
      </SidePanel>
    );
  const type: ObjType = rec.type;
  const fields: FieldDef[] = [...typeFields(type), { key: 'owner_id', label: 'Phụ trách', type: 'user' }];
  const values = { ...rec.properties, owner_id: rec.owner_id };
  const done = () => (r.reload(), onChanged());
  const save = async (v: Record<string, any>) => {
    const { owner_id, ...properties } = v;
    const out = await act(() => api.patch(`/api/objects/${objKey}/records/${id}`, { properties, owner_id: owner_id || null }), 'Đã lưu');
    if (out) done();
    return out;
  };
  const remove = async () => {
    if (!confirmAsk(`Xóa ${type.singular.toLowerCase()} “${rec.display || 'chưa đặt tên'}”? Liên kết và ghi chú cũng bị xóa.`)) return;
    if (await act(() => api.del(`/api/objects/${objKey}/records/${id}`), 'Đã xóa')) (onChanged(), onClose());
  };
  return (
    <SidePanel
      label={rec.display || type.singular}
      wide
      onClose={onClose}
      head={
        <div className="c2-who ob-who">
          <span className="ob-ic big own" aria-hidden="true">
            <Icon name={objIcon(type.icon)} size={22} />
          </span>
          <div>
            <h2>{rec.display || <span className="c2-muted">Chưa đặt tên</span>}</h2>
            <small>
              {type.singular} · tạo {dt(rec.created_at)}
            </small>
          </div>
          <ActionMenu label="Thao tác với bản ghi">
            <A to={`objects/${objKey}/${id}?view=full`} className="btn">Mở trang đầy đủ</A>
            <button type="button" className="btn danger" onClick={remove}>
              Xóa bản ghi
            </button>
          </ActionMenu>
        </div>
      }
    >
      <div className="ob-props">
        <PropertyCard id={`record-${objKey}`} title="Thông tin" fields={fields} groups={type.groups ?? []} values={values} edit={edit} setEdit={setEdit} users={users} onSave={save} />
      </div>
      <section className="sp-block">
        <div className="c2-tabs ob-tabs" role="tablist" aria-label="Hoạt động và ghi chú">
          <button role="tab" aria-selected={tab === 'activity'} onClick={() => setTab('activity')}>
            Hoạt động
          </button>
          <button role="tab" aria-selected={tab === 'notes'} onClick={() => setTab('notes')}>
            Ghi chú <span className="num">{num(rec.notes.length)}</span>
          </button>
        </div>
        <div className="ob-tabbody">
          {tab === 'activity' ? (
            <Timeline items={rec.activities.map((a: any) => ({ id: a.id, at: a.created_at, summary: a.summary, by: a.user_name }))} />
          ) : (
            <Notes notes={rec.notes} onAdd={(body) => act(() => api.post(`/api/objects/${objKey}/records/${id}/notes`, { body })).then((x) => (r.reload(), x))} onDelete={(nid) => act(() => api.del(`/api/record-notes/${nid}`)).then(r.reload)} />
          )}
        </div>
      </section>
      <div className="ob-assoc">
        <AssociationsPanel type={objKey} id={id} title="Liên kết" onChange={r.reload} compact />
      </div>
    </SidePanel>
  );
}
