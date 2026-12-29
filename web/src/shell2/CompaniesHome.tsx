import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { fmtMoney } from '../i18n';
import { defaultCurrency } from '../i18n/regional';
import { act, Check, Field, Input, Modal, navigate, pressable, Select, toast, useLoad } from '../ui';
import { useSession } from '../session';
import { MoreFields } from '../areas/fields';
import { CsvImportModal, FilterRows, cleanFilters, useUsers, type Filter } from '../pages/ObjectKit';
import { CO_COMPUTED, CO_FIELDS, OPTIONAL_COLS, SIZES, SORTS, STAGE_VI, readCols, saveCols, siteLabel, stageTone, type CoCol } from './companies-model';
import { CoBadge, CoMenu } from './CompanyParts';
import { A } from './parts';
import './companies.css';

/**
 * Công ty of shell v2: a sibling of the Khách hàng table (CustomerTable.tsx) – five columns (company, industry/website, contacts,
 * open deals, owner), search, a filter panel and the sort; more columns behind "+". Import, export and the auto-link settings sit
 * in the ⋯ menu; saved views and the full column picker stay on the classic page (pages/Companies.tsx) under ?view=full.
 * On a phone the rows become cards. Data: GET /api/companies.
 */

interface Row {
  id: string;
  name: string;
  domain: string;
  industry: string;
  website: string;
  city: string;
  phone: string;
  size: string;
  lifecycle_stage: string;
  owner_name: string | null;
  contacts_count: number;
  open_deals_count: number;
  open_deals_value: number;
  deals_value: number;
  created_at: string;
}
type Tab = 'all' | 'mine' | 'open';
const TABS: [Tab, string][] = [
  ['all', 'Tất cả'],
  ['mine', 'Của tôi'],
  ['open', 'Có cơ hội mở'],
];
const VIEW_KEY = 'aif.companies.view';
const PAGE = 50;
const num = (n: number) => new Intl.NumberFormat('vi-VN').format(n || 0);
const money = (v: number) => fmtMoney((Number(v) || 0) * 100, defaultCurrency(), { maximumFractionDigits: 0 });
const day = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });

function loadView(): { tab: Tab; q: string; sort: string; filters: Filter[] } {
  const base = { tab: 'all' as Tab, q: '', sort: '', filters: [] as Filter[] };
  try {
    return { ...base, ...JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? '{}') };
  } catch {
    return base;
  }
}

/** "+ Thêm công ty": name, website/domain and industry; the rest behind "Thêm trường". A known domain updates that company. */
function NewCompany({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const users = useUsers();
  const [c, setC] = useState({ name: '', domain: '', industry: '', size: '', lifecycle_stage: 'lead', owner_id: '', city: '', phone: '' });
  const set = (k: keyof typeof c) => (v: string) => setC({ ...c, [k]: v });
  const save = async () => {
    const r = await act(() => api.post<{ id: string; created: boolean; domain: string }>('/api/companies', { ...c, owner_id: c.owner_id || null }));
    if (r) {
      toast(r.created ? 'Đã thêm công ty' : `Đã có công ty với tên miền ${r.domain} – đã cập nhật`);
      onSaved(r.id);
    }
  };
  return (
    <Modal
      title="Thêm công ty"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Hủy
          </button>
          <button className="btn" disabled={!c.name.trim() && !c.domain.trim()} onClick={() => void save()}>
            Thêm công ty
          </button>
        </>
      }
    >
      <div className="grid2">
        <Field label="Tên công ty *" tour="company-name">
          <Input value={c.name} onChange={set('name')} autoFocus placeholder="Công ty TNHH Phú Gia" />
        </Field>
        <Field label="Tên miền" hint="Liên hệ có email theo tên miền này sẽ tự gắn vào công ty" tour="company-domain">
          <Input value={c.domain} onChange={set('domain')} placeholder="phugia.vn" />
        </Field>
        <Field label="Ngành">
          <Input value={c.industry} onChange={set('industry')} />
        </Field>
        <MoreFields id="company-new" values={[c.size, c.lifecycle_stage === 'lead' ? '' : c.lifecycle_stage, c.owner_id, c.city, c.phone]} count={5}>
          <Field label="Quy mô">
            <Select value={c.size} onChange={set('size')} placeholder="–" options={SIZES} />
          </Field>
          <Field label="Giai đoạn">
            <Select value={c.lifecycle_stage} onChange={set('lifecycle_stage')} placeholder="–" options={Object.entries(STAGE_VI)} />
          </Field>
          <Field label="Phụ trách">
            <Select value={c.owner_id} onChange={set('owner_id')} placeholder="–" options={users.map((u) => [u.id, u.name] as [string, string])} />
          </Field>
          <Field label="Tỉnh/Thành phố">
            <Input value={c.city} onChange={set('city')} />
          </Field>
          <Field label="Điện thoại">
            <Input value={c.phone} onChange={set('phone')} inputMode="tel" />
          </Field>
        </MoreFields>
      </div>
    </Modal>
  );
}

/** The auto-link settings (server/modules/companies.ts CompanySettings) and "sync all contacts now". */
function CompanySettings({ onClose }: { onClose: () => void }) {
  const s = useLoad(() => api.get<{ auto_associate: boolean; create_from_domain: boolean; create_from_text: boolean }>('/api/companies/settings'), []);
  const [busy, setBusy] = useState(false);
  const set = async (patch: object) => {
    const r = await act(() => api.put<any>('/api/companies/settings', patch), 'Đã lưu');
    if (r) s.setData(r);
  };
  return (
    <Modal title="Tự liên kết công ty" onClose={onClose}>
      {!s.data ? (
        <div aria-busy="true" className="cty-wait-s" />
      ) : (
        <div className="cty-set">
          <Check tour="companies-auto" checked={s.data.auto_associate} onChange={(v) => set({ auto_associate: v })} label="Tự gắn liên hệ vào công ty theo tên miền email (không áp dụng gmail.com, yahoo.com…)" />
          <Check checked={s.data.create_from_domain} onChange={(v) => set({ create_from_domain: v })} label="Tự tạo công ty cho tên miền chưa có" />
          <Check checked={s.data.create_from_text} onChange={(v) => set({ create_from_text: v })} label="Tạo công ty từ ô “Công ty” của liên hệ và đặt làm công ty chính" />
          <p className="cty-muted">Ô “Công ty” của liên hệ luôn hiện tên công ty chính; đổi ô đó thì công ty khớp tên sẽ thành công ty chính.</p>
          <button
            className="btn secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await act(() => api.post<{ contacts: number; companies: number }>('/api/companies/sync'));
              setBusy(false);
              if (r) toast(`Đã xét ${num(r.contacts)} liên hệ · ${num(r.companies)} công ty`);
            }}
          >
            <Icon name="refresh" size={15} /> Đồng bộ mọi liên hệ ngay
          </button>
        </div>
      )}
    </Modal>
  );
}

export function CompaniesHome() {
  const session = useSession();
  const users = useUsers();
  const init = useMemo(loadView, []);
  const [tab, setTab] = useState<Tab>(init.tab);
  const [q, setQ] = useState(init.q);
  const [query, setQuery] = useState(init.q);
  const [sort, setSort] = useState(init.sort);
  const [filters, setFilters] = useState<Filter[]>(init.filters);
  const [showFilter, setShowFilter] = useState(false);
  const [offset, setOffset] = useState(0);
  const [cols, setCols] = useState<CoCol[]>(readCols);
  const [colMenu, setColMenu] = useState(false);
  const [modal, setModal] = useState<'' | 'new' | 'import' | 'settings'>('');
  const filterBox = useRef<HTMLDivElement>(null);
  const colBox = useRef<HTMLTableCellElement>(null);
  useEffect(() => {
    const t = setTimeout(() => (setQuery(q.trim()), setOffset(0)), 250);
    return () => clearTimeout(t);
  }, [q]);
  const active = cleanFilters(filters);
  useEffect(() => {
    try {
      sessionStorage.setItem(VIEW_KEY, JSON.stringify({ tab, q, sort, filters: active }));
    } catch {
      /* private window */
    }
  }, [tab, q, sort, JSON.stringify(active)]);
  // close the filter panel and the column menu on a click outside
  useEffect(() => {
    if (!showFilter && !colMenu) return;
    const out = (e: MouseEvent) => {
      if (showFilter && !filterBox.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.modal, [role="listbox"]')) setShowFilter(false);
      if (colMenu && !colBox.current?.contains(e.target as Node)) setColMenu(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (setShowFilter(false), setColMenu(false));
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('mousedown', out), document.removeEventListener('keydown', key));
  }, [showFilter, colMenu]);

  const all = [...active, ...(tab === 'open' ? [{ field: 'open_deals_count', op: 'gt', value: 0 }] : [])];
  const qs = `q=${encodeURIComponent(query)}&sort=${encodeURIComponent(sort)}${tab === 'mine' ? `&owner_id=${encodeURIComponent(session.user?.id ?? '')}` : ''}${all.length ? `&filters=${encodeURIComponent(JSON.stringify(all))}` : ''}`;
  const list = useLoad(() => api.get<{ total: number; companies: Row[] }>(`/api/companies?${qs}&limit=${PAGE}&offset=${offset}`), [qs, offset]);
  const data = list.data;
  const show = (c: CoCol) => cols.includes(c);
  const toggleCol = (c: CoCol) => {
    const next = show(c) ? cols.filter((x) => x !== c) : OPTIONAL_COLS.map(([k]) => k).filter((k) => k === c || cols.includes(k));
    setCols(next);
    saveCols(next);
  };
  const open = (id: string) => navigate(`companies/${id}`);
  const exportHref = `/api/companies/export.csv?${qs}&locationId=${encodeURIComponent(localStorage.getItem('pghl.location') ?? '')}`;
  const filterFields = [...CO_FIELDS.filter((f) => f.type !== 'textarea'), ...CO_COMPUTED];

  return (
    <div className="s2-today c2-page cty-page">
      <header className="t2-head">
        <div>
          <h1>Công ty</h1>
          <p>{data ? `${num(data.total)} công ty` : ' '}</p>
        </div>
        <div className="t2-acts cty-acts">
          <CoMenu label="Thêm thao tác" holds="companies-settings">
            {(close) => (
              <>
                <button role="menuitem" onClick={close(() => setModal('import'))}>
                  <Icon name="upload" size={15} /> Nhập từ CSV
                </button>
                <a role="menuitem" href={exportHref} onClick={close()}>
                  <Icon name="download" size={15} /> Xuất CSV
                </a>
                <button role="menuitem" data-tour="companies-settings" onClick={close(() => setModal('settings'))}>
                  <Icon name="settings" size={15} /> Tự liên kết công ty
                </button>
                <hr />
                <A to="companies?view=full" className="cty-mi">
                  <Icon name="columns" size={15} /> Danh sách nâng cao
                </A>
              </>
            )}
          </CoMenu>
          <button className="btn" data-tour="companies-new" onClick={() => setModal('new')}>
            Thêm công ty
          </button>
        </div>
      </header>

      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Kiểu xem" data-tour="views-bar">
          {TABS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => (setTab(k), setOffset(0))}>
              {label}
            </button>
          ))}
        </div>
        <div className="ct-tools cty-tools" data-tour="companies-tools">
          <select className="ct-sel" value={sort} onChange={(e) => (setSort(e.target.value), setOffset(0))} aria-label="Sắp xếp">
            {SORTS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
          <div className="cty-fwrap" ref={filterBox}>
            <button className={`btn secondary cty-fbtn${active.length ? ' on' : ''}`} aria-expanded={showFilter} onClick={() => setShowFilter(!showFilter)}>
              <Icon name="filter" size={15} /> Lọc{active.length ? ` · ${active.length}` : ''}
            </button>
            {showFilter && (
              <div className="cty-filter" role="dialog" aria-label="Lọc công ty">
                <FilterRows fields={filterFields} value={filters} onChange={(f) => (setFilters(f), setOffset(0))} users={users} />
                {filters.length > 0 && (
                  <button className="btn small ghost" onClick={() => (setFilters([]), setOffset(0))}>
                    Bỏ lọc
                  </button>
                )}
              </div>
            )}
          </div>
          <label className="c2-search">
            <Icon name="search" size={15} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tên, tên miền, ngành, thành phố" aria-label="Tìm công ty" />
          </label>
        </div>
      </div>

      {!data ? (
        <div aria-busy="true" className="ct-wait" />
      ) : data.companies.length === 0 ? (
        <div className="t2-empty cty-empty">
          {query || all.length || tab === 'mine' ? (
            <p>Không có công ty nào khớp.</p>
          ) : (
            <>
              <p>Chưa có công ty. Liên hệ có tên công ty hoặc email tên miền riêng sẽ tự được gắn vào.</p>
              <button className="btn" onClick={() => setModal('new')}>
                Thêm công ty đầu tiên
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="ct-wrap cty-wrap">
            <table className="ct-table cty-table">
              <thead>
                <tr>
                  <th className="ct-who">Công ty</th>
                  <th>Ngành · website</th>
                  <th className="ct-r">Liên hệ</th>
                  <th className="ct-r">Cơ hội đang mở</th>
                  <th>Phụ trách</th>
                  {OPTIONAL_COLS.filter(([k]) => show(k)).map(([k, label]) => (
                    <th key={k} className={k === 'value' ? 'ct-r' : undefined}>
                      {label}
                    </th>
                  ))}
                  <th className="ct-add" ref={colBox}>
                    <button className="ct-plus" aria-label="Hiện thêm cột" aria-expanded={colMenu} onClick={() => setColMenu(!colMenu)}>
                      +
                    </button>
                    {colMenu && (
                      <div className="ct-pop cty-cols" role="menu">
                        <div className="ct-pop-h">Hiện thêm cột</div>
                        {OPTIONAL_COLS.map(([k, label]) => (
                          <label key={k} className="ct-check">
                            <input type="checkbox" checked={show(k)} onChange={() => toggleCol(k)} /> {label}
                          </label>
                        ))}
                      </div>
                    )}
                  </th>
                </tr>
              </thead>
              <tbody data-tour="record-table">
                {data.companies.map((r) => {
                  const site = siteLabel(r.website, r.domain);
                  return (
                    <tr key={r.id} className="cty-row" {...pressable(() => open(r.id))} aria-label={r.name}>
                      <td className="ct-who">
                        <span className="cty-name">
                          <CoBadge name={r.name} />
                          <span className="cty-nt">
                            <span className="ct-ell">{r.name}</span>
                            {r.city && <small>{r.city}</small>}
                          </span>
                        </span>
                      </td>
                      <td className="ct-txt cty-ind">
                        <span>{r.industry || <span className="ct-soft">—</span>}</span>
                        {site && <small>{site}</small>}
                      </td>
                      <td className="ct-txt ct-r num" data-label="Liên hệ">
                        {r.contacts_count ? num(r.contacts_count) : <span className="ct-soft">—</span>}
                      </td>
                      <td className="ct-txt ct-r num" data-label="Cơ hội mở">
                        {r.open_deals_count ? (
                          <>
                            <b className="cty-val">{money(r.open_deals_value)}</b>
                            <small className="ct-soft cty-n">{r.open_deals_count} cơ hội</small>
                          </>
                        ) : (
                          <span className="ct-soft">—</span>
                        )}
                      </td>
                      <td className="ct-txt cty-owner" data-label="Phụ trách">
                        {r.owner_name || <span className="ct-soft">Chưa giao</span>}
                      </td>
                      {show('stage') && <td className="ct-txt">{r.lifecycle_stage ? <span className={`t2-st ${stageTone(r.lifecycle_stage)}`}>{STAGE_VI[r.lifecycle_stage] ?? r.lifecycle_stage}</span> : <span className="ct-soft">—</span>}</td>}
                      {show('city') && <td className="ct-txt">{r.city || <span className="ct-soft">—</span>}</td>}
                      {show('phone') && <td className="ct-txt num">{r.phone || <span className="ct-soft">—</span>}</td>}
                      {show('size') && <td className="ct-txt num">{r.size || <span className="ct-soft">—</span>}</td>}
                      {show('value') && <td className="ct-txt ct-r num">{r.deals_value ? money(r.deals_value) : <span className="ct-soft">—</span>}</td>}
                      {show('created') && <td className="ct-txt num ct-soft">{day(r.created_at)}</td>}
                      <td className="ct-add" />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="c2-pager ct-foot">
            <span className="num">{data.total > PAGE ? `${num(offset + 1)}–${num(Math.min(offset + PAGE, data.total))} / ${num(data.total)}` : `${num(data.total)} công ty`}</span>
            {data.total > PAGE && (
              <>
                <button className="btn secondary small" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
                  Trước
                </button>
                <button className="btn secondary small" disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)}>
                  Sau
                </button>
              </>
            )}
          </div>
        </>
      )}

      {modal === 'new' && <NewCompany onClose={() => setModal('')} onSaved={open} />}
      {modal === 'import' && (
        <CsvImportModal
          title="Nhập công ty từ CSV"
          url="/api/companies/import"
          hint="Dòng đầu là tên cột, ví dụ Name, Domain, Industry, Phone, Website, City – trường riêng theo tên của nó. Trùng tên miền (hoặc trùng tên) thì cập nhật, không tạo thêm."
          placeholder="Name;Domain;Industry"
          onClose={() => setModal('')}
          onDone={list.reload}
        />
      )}
      {modal === 'settings' && <CompanySettings onClose={() => setModal('')} />}
    </div>
  );
}
