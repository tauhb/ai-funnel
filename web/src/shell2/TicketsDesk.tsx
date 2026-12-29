import { ArrowLeft, ChevronRight, Lock, PanelRight, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { channelIcon, Icon } from '../icons';
import { CanvasPin } from '../canvas/pin';
import { lazyPages } from '../lazy';
import { act, ActionMenu, confirmAsk, Field, Input, Modal, navigate, pressable, Select, Spinner, TagInput, Textarea, toast, useLoad } from '../ui';
import { useTags } from '../tags';
import { A } from './parts';
import { initials } from './profile-model';
import { RankList, TrendChart } from './ReportParts';
import {
  CHANNELS,
  channelWord,
  eventText,
  FACES,
  FILTER_KEYS,
  filterCount,
  filtersFromSearch,
  listTime,
  mergedBody,
  minutesText,
  PRIORITY_ORDER,
  prioWord,
  slaInfo,
  slaLines,
  SLA_FILTERS,
  SORTS,
  sourceWord,
  TABS,
  tabOf,
  tabOfState,
  tabQuery,
  viaWord,
  type Filters,
  type TabKey,
} from './tickets-model';
import './inbox.css';
import './reports.css';
import './tickets.css';

const { NewTicket, MergeModal } = lazyPages(() => import('../pages/Tickets'), 'NewTicket', 'MergeModal');
const { BugTriagePanel } = lazyPages(() => import('../pages/FeedbackAdmin'), 'BugTriagePanel');
const { HealthBadge } = lazyPages(() => import('../pages/HealthScore'), 'HealthBadge');

type Meta = {
  pipelines: { id: string; name: string; stages: { id: string; name: string; kind: string; pause_sla?: boolean }[] }[];
  agents: { id: string; name: string; email: string }[];
  teams: { id: string; name: string }[];
  categories: string[];
  priorities: [string, string][];
  sources: string[];
  me: string | null;
};

const useMeta = () => useLoad(() => api.get<Meta>('/api/tickets/meta'), []);
const prioOptions = () => PRIORITY_ORDER.map((p) => [p, prioWord(p)] as [string, string]);
/** "07/12 09:25". */
const when = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** Re-renders every 30 s so the SLA timers count down. */
function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(i);
  }, [ms]);
  return now;
}

function SlaChip({ tk }: { tk: any }) {
  const now = useNow();
  const s = slaInfo(tk, now);
  if (!s) return null;
  return <span className={`tk3-sla ${s.tone}`}>{s.text}</span>;
}

/** Hộp thư · Tổng quan · Khối lượng – the three views of Hỗ trợ khách (addresses `tickets`, `/uebersicht`, `/auslastung`). */
function Views({ on }: { on: 'desk' | 'overview' | 'workload' }) {
  return (
    <nav className="tk3-views" aria-label="Chế độ xem hỗ trợ khách">
      <A to="tickets" className={on === 'desk' ? 'on' : ''}>
        Hộp thư
      </A>
      <A to="tickets/uebersicht" className={on === 'overview' ? 'on' : ''}>
        Tổng quan
      </A>
      <A to="tickets/auslastung" className={on === 'workload' ? 'on' : ''}>
        Khối lượng
      </A>
    </nav>
  );
}

/**
 * Hỗ trợ khách of shell v2: the tickets in three columns like Tin nhắn – the list with the status tabs, the conversation
 * with the reply box and a slim details column. Tổng quan and Khối lượng are small views beside it. Every tool of the
 * classic page (pages/Tickets.tsx, still under ?view=full) is here; the rare ones sit in "⋯" menus.
 */
export function TicketsDesk({ id, tab }: { id?: string; tab?: string }) {
  if (tab === 'uebersicht') return <Overview />;
  if (tab === 'auslastung') return <Workload />;
  return <Desk initial={id} />;
}

// --- the desk ------------------------------------------------------------------------------------------------------

function Desk({ initial }: { initial?: string }) {
  const meta = useMeta();
  const fromUrl = useMemo(() => filtersFromSearch(location.search), []);
  const [sel, setSel] = useState(initial ?? '');
  const [pane, setPane] = useState<'list' | 'thread' | 'panel'>(initial ? 'thread' : 'list');
  const [side, setSide] = useState(true);
  const [tab, setTab] = useState<TabKey>(fromUrl.tab ?? (fromUrl.f.owner || fromUrl.f.sla ? 'all' : 'new'));
  const [f, setF] = useState<Filters>(fromUrl.f);
  const [qText, setQText] = useState(fromUrl.q ?? '');
  const [q, setQ] = useState(fromUrl.q ?? '');
  const [look, setLook] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const tabFollowed = useRef(!initial);
  useEffect(() => {
    const t = setTimeout(() => setQ(qText), 250);
    return () => clearTimeout(t);
  }, [qText]);
  // The address follows the open ticket (tickets/<id>); back/forward and links open another one.
  useEffect(() => {
    if (initial && initial !== sel) (setSel(initial), setPane('thread'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const fq = FILTER_KEYS.filter((k) => f[k]).map((k) => `&${k}=${encodeURIComponent(f[k]!)}`).join('') + (q ? `&q=${encodeURIComponent(q)}` : '');
  const list = useLoad(() => api.get<{ total: number; tickets: any[] }>(`/api/tickets?${tabQuery(tab)}${fq}&limit=200`), [tab, fq]);
  const counts = useLoad(() => Promise.all(TABS.map(([k]) => api.get<{ total: number }>(`/api/tickets?${tabQuery(k)}${fq}&limit=1`).then((r) => [k, r.total] as const))).then((r) => Object.fromEntries(r) as Record<string, number>), [fq, list.data]);
  const rows = list.data?.tickets ?? [];
  const narrowed = filterCount(f) + (tab === 'all' ? 1 : 0);
  const open = (tid: string) => (setSel(tid), setPane('thread'), navigate(`tickets/${tid}`));
  const toggle = (tid: string) => setChecked((c) => (c.has(tid) ? new Set([...c].filter((x) => x !== tid)) : new Set([...c, tid])));
  const reloadAll = () => (list.reload(), counts.reload());
  // Opened from an address: show the tab the ticket is in.
  const followTab = (kind: string) => {
    if (tabFollowed.current) return;
    tabFollowed.current = true;
    if (tab !== 'all') setTab(tabOf(kind));
  };

  return (
    <>
      <div className={`ib3 tk3 pane-${pane}${sel ? ' has-sel' : ''}${side ? '' : ' no-side'}`} data-tour="tickets">
        {/* ---------- list ---------- */}
        <section className="ib3-list" aria-label="Danh sách phiếu" data-tour="tickets-filters">
          <header className="ib3-head">
            <h1>Hỗ trợ khách</h1>
            <span className="tk3-head-acts">
              <button type="button" className="btn tk3-new" data-tour="tickets-new" onClick={() => setCreating(true)} aria-label="Tạo phiếu" title="Tạo phiếu">
                <Plus size={16} aria-hidden /> Tạo
              </button>
              <ActionMenu label="Thêm">
                <button type="button" className="btn secondary" onClick={() => setChecked(new Set(rows.map((r) => r.id)))} disabled={!rows.length}>
                  <Icon name="ok" size={16} /> Chọn cả danh sách
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => {
                    try {
                      localStorage.setItem('pghl.tickets.layout', 'kanban');
                    } catch {
                      /* private mode */
                    }
                    navigate('tickets?view=full');
                  }}
                >
                  <Icon name="kanban" size={16} /> Bảng Kanban
                </button>
                <A to="help-center" className="btn secondary">
                  <Icon name="kb" size={16} /> Kho kiến thức
                </A>
                <A to="tickets?view=full" className="btn secondary">
                  <Icon name="columns3" size={16} /> Bản đầy đủ
                </A>
              </ActionMenu>
            </span>
          </header>
          <Views on="desk" />
          <div className="ib3-find">
            <label className="ib3-search">
              <Search size={16} aria-hidden />
              <input value={qText} onChange={(e) => setQText(e.target.value)} placeholder="Tìm phiếu…" aria-label="Tìm phiếu" />
              {qText && (
                <button type="button" className="ib3-x" aria-label="Xóa tìm kiếm" onClick={() => setQText('')}>
                  <X size={14} />
                </button>
              )}
            </label>
            <button type="button" className={`btn secondary ib3-filter${narrowed ? ' on' : ''}`} aria-expanded={look} data-tour-holds={look ? undefined : 'tickets-views'} onClick={() => setLook(!look)}>
              <SlidersHorizontal size={16} aria-hidden /> Lọc
              {narrowed > 0 && <span className="ib3-count">{narrowed}</span>}
            </button>
            {look && meta.data && (
              <FilterPanel
                meta={meta.data}
                f={f}
                tab={tab}
                q={q}
                onChange={(next) => (setF(next), setChecked(new Set()))}
                onTab={(t) => (setTab(t), setChecked(new Set()))}
                onApply={(filters) => {
                  const { q: vq, state, layout: _layout, ...rest } = filters ?? {};
                  setF(Object.fromEntries(Object.entries(rest).filter(([k]) => (FILTER_KEYS as readonly string[]).includes(k))) as Filters);
                  setQText(vq ?? '');
                  setTab(tabOfState(state) ?? 'new');
                }}
                onReset={() => (setF({}), setQText(''), tab === 'all' && setTab('new'))}
                onClose={() => setLook(false)}
              />
            )}
          </div>
          <div className="tk3-tabs" role="tablist" aria-label="Trạng thái">
            {tab === 'all' ? (
              <button type="button" role="tab" aria-selected className="tk3-tab">
                Tất cả <span>{list.data?.total ?? ''}</span>
              </button>
            ) : null}
            {TABS.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className="tk3-tab" onClick={() => (setTab(k), setChecked(new Set()))}>
                {label}
                {counts.data && counts.data[k] > 0 ? <span>{counts.data[k]}</span> : null}
              </button>
            ))}
          </div>
          <div className="ib3-rows" data-tour="tickets-table">
            {list.loading && !list.data ? (
              <Spinner />
            ) : rows.length ? (
              rows.map((tk) => <Row key={tk.id} tk={tk} on={tk.id === sel} checked={checked.has(tk.id)} onToggle={() => toggle(tk.id)} onOpen={() => open(tk.id)} />)
            ) : (
              <div className="ib3-empty">
                <p>{q || narrowed ? 'Không có phiếu khớp bộ lọc.' : tab === 'new' ? 'Không có phiếu mới – đã xử lý hết.' : 'Chưa có phiếu nào ở đây.'}</p>
                {!q && !narrowed && (
                  <button type="button" className="btn secondary small" onClick={() => setCreating(true)}>
                    Tạo phiếu
                  </button>
                )}
              </div>
            )}
          </div>
          {checked.size > 0 && meta.data && <BulkBar ids={[...checked]} meta={meta.data} onClear={() => setChecked(new Set())} onDone={() => (setChecked(new Set()), reloadAll())} />}
        </section>

        {/* ---------- conversation + details ---------- */}
        {sel && meta.data ? (
          <Ticket
            key={sel}
            id={sel}
            meta={meta.data}
            side={side}
            onKind={followTab}
            onBack={() => setPane('list')}
            onPanel={() => (setPane('panel'), setSide(true))}
            onThread={() => setPane('thread')}
            onSide={setSide}
            onChanged={reloadAll}
            onGone={() => (setSel(''), setPane('list'), reloadAll(), navigate('tickets'))}
          />
        ) : (
          <section className="ib3-thread">
            <div className="ib3-none">{sel ? <Spinner /> : <p>Chọn một phiếu để đọc và trả lời.</p>}</div>
          </section>
        )}
      </div>
      {creating && <NewTicket onClose={() => setCreating(false)} onSaved={(tk: any) => (setCreating(false), reloadAll(), open(tk.id))} />}
    </>
  );
}

// --- one row ---------------------------------------------------------------------------------------------------------

function Row({ tk, on, checked, onToggle, onOpen }: { tk: any; on: boolean; checked: boolean; onToggle: () => void; onOpen: () => void }) {
  const now = useNow();
  const sla = slaInfo(tk, now);
  const who = tk.owner_name as string | null;
  const contact = (tk.contact_name as string) || 'Chưa gắn khách';
  return (
    <div className={`ib3-row tk3-row${on ? ' on' : ''}${tk.status_kind === 'new' ? ' unread' : ''}`} aria-current={on || undefined} {...pressable(onOpen)}>
      <span className="ib3-row-main">
        <span className="ib3-row-top">
          <strong>{tk.subject}</strong>
          <time dateTime={tk.updated_at}>{listTime(tk.updated_at)}</time>
        </span>
        <span className="ib3-row-bottom">
          <span className="ib3-prev">
            #{tk.number} · {contact}
          </span>
          {(tk.priority === 'dringend' || tk.priority === 'hoch') && <span className={`ib3-flag prio-${tk.priority === 'dringend' ? 'urgent' : 'high'}`} title={prioWord(tk.priority)} aria-label={prioWord(tk.priority)} />}
          {sla && (sla.tone === 'bad' || sla.tone === 'warn') && <span className={`tk3-dot ${sla.tone}`} title={sla.text} aria-label={sla.text} />}
          {who ? (
            <span className="ib3-who-mark" title={`Phụ trách: ${who}`} aria-label={`Phụ trách: ${who}`}>
              {initials(who)}
            </span>
          ) : null}
        </span>
        {tk.tags?.length > 0 && (
          <span className="tk3-row-tags">
            {tk.tags.slice(0, 3).map((x: string) => (
              <span key={x}>{x}</span>
            ))}
          </span>
        )}
      </span>
      <label className="ib3-check" onClick={(e) => e.stopPropagation()} title="Chọn để làm hàng loạt">
        <input type="checkbox" checked={checked} onChange={onToggle} aria-label={`Chọn phiếu #${tk.number}`} />
      </label>
    </div>
  );
}

// --- the "Lọc" panel -------------------------------------------------------------------------------------------------

function FilterPanel({ meta, f, tab, q, onChange, onTab, onApply, onReset, onClose }: { meta: Meta; f: Filters; tab: TabKey; q: string; onChange: (f: Filters) => void; onTab: (t: TabKey) => void; onApply: (filters: any) => void; onReset: () => void; onClose: () => void }) {
  const tags = useTags();
  const views = useLoad(() => api.get<any[]>('/api/helpdesk/views'), []);
  const [more, setMore] = useState(!!(f.team_id || f.category || f.tag || f.source || f.pipeline_id || f.sort));
  const set = (patch: Filters) => onChange({ ...f, ...patch });
  const pill = (on: boolean, label: string, click: () => void, key?: string) => (
    <button key={key ?? label} type="button" className="ib3-pill" aria-pressed={on} onClick={click}>
      {label}
    </button>
  );
  const save = async () => {
    const n = prompt('Tên chế độ xem');
    if (!n) return;
    const shared = confirmAsk('Cho cả nhóm cùng thấy? (Hủy = chỉ mình tôi)');
    if (await act(() => api.post('/api/helpdesk/views', { name: n, shared, filters: { ...f, q, state: tab === 'all' ? 'all' : tab === 'done' ? 'resolved' : 'open' } }), 'Đã lưu chế độ xem')) views.reload();
  };
  return (
    <div className="ib3-look" data-tour="tickets-views">
      <div className="ib3-group" role="group" aria-label="Phạm vi">
        {pill(tab !== 'all', 'Theo tab trạng thái', () => onTab('new'))}
        {pill(tab === 'all', 'Mọi trạng thái', () => onTab('all'))}
      </div>
      <div className="ib3-group" role="group" aria-label="Ưu tiên">
        {pill(!f.priority, 'Mọi ưu tiên', () => set({ priority: '' }), 'p-all')}
        {PRIORITY_ORDER.map((p) => pill(f.priority === p, prioWord(p), () => set({ priority: p }), p))}
      </div>
      <div className="ib3-group" role="group" aria-label="SLA">
        {pill(!f.sla, 'Mọi SLA', () => set({ sla: '' }), 's-all')}
        {SLA_FILTERS.map(([k, l]) => pill(f.sla === k, l, () => set({ sla: k }), k))}
      </div>
      <Select value={f.owner} onChange={(v) => set({ owner: v })} placeholder="Mọi người phụ trách" aria="Lọc theo người phụ trách" options={[['me', 'Của tôi'], ['none', 'Chưa giao'], ...meta.agents.map((a) => [a.id, a.name] as [string, string])]} />
      <button type="button" className="ib3-link" aria-expanded={more} onClick={() => setMore(!more)}>
        <ChevronRight size={14} className={more ? 'turn' : ''} aria-hidden /> Nhóm, danh mục, thẻ, nguồn, sắp xếp
      </button>
      {more && (
        <div className="ib3-more">
          {meta.teams.length > 0 && <Select value={f.team_id} onChange={(v) => set({ team_id: v })} placeholder="Mọi nhóm" aria="Lọc theo nhóm" options={[['none', 'Chưa có nhóm'], ...meta.teams.map((x) => [x.id, x.name] as [string, string])]} />}
          <Select value={f.category} onChange={(v) => set({ category: v })} placeholder="Mọi danh mục" aria="Lọc theo danh mục" options={meta.categories} />
          <Select value={f.tag} onChange={(v) => set({ tag: v })} placeholder="Mọi thẻ" aria="Lọc theo thẻ" options={tags.map((x) => [x, x] as [string, string])} />
          <Select value={f.source} onChange={(v) => set({ source: v })} placeholder="Mọi nguồn" aria="Lọc theo nguồn" options={meta.sources.map((s) => [s, sourceWord(s)] as [string, string])} />
          {meta.pipelines.length > 1 && <Select value={f.pipeline_id} onChange={(v) => set({ pipeline_id: v })} placeholder="Mọi pipeline" aria="Pipeline" options={meta.pipelines.map((p) => [p.id, p.name] as [string, string])} />}
          <Select value={f.sort ?? ''} onChange={(v) => set({ sort: v })} aria="Sắp xếp" options={SORTS} />
        </div>
      )}
      <div className="ib3-group tk3-saved" role="group" aria-label="Chế độ xem đã lưu">
        {(views.data ?? []).map((v) => (
          <span key={v.id} className="tk3-view">
            <button type="button" className="ib3-pill" onClick={() => onApply(v.filters)}>
              <Icon name="bookmark" size={13} /> {v.name}
              {!v.user_id && <span>· chung</span>}
            </button>
            <button type="button" className="ib3-x" aria-label={`Xóa chế độ xem ${v.name}`} onClick={async () => confirmAsk(`Xóa chế độ xem “${v.name}”?`) && (await act(() => api.del(`/api/helpdesk/views/${v.id}`))) && views.reload()}>
              <X size={13} />
            </button>
          </span>
        ))}
        {(filterCount(f) > 0 || q) && (
          <button type="button" className="ib3-link" onClick={save}>
            ☆ Lưu chế độ xem này
          </button>
        )}
      </div>
      <div className="ib3-look-foot">
        <button type="button" className="btn secondary small" onClick={onReset}>
          Xóa lọc
        </button>
        <button type="button" className="btn small" onClick={onClose}>
          Xong
        </button>
      </div>
    </div>
  );
}

// --- bulk actions ----------------------------------------------------------------------------------------------------

function BulkBar({ ids, meta, onClear, onDone }: { ids: string[]; meta: Meta; onClear: () => void; onDone: () => void }) {
  const [tag, setTag] = useState('');
  const [tagOpen, setTagOpen] = useState(false);
  const run = async (action: string, value?: string) => {
    if (action === 'delete' && !confirmAsk(`Xóa ${ids.length} phiếu?`)) return;
    if (action === 'merge' && !confirmAsk(`Ghép ${ids.length} phiếu thành một? Phiếu chọn đầu tiên được giữ lại.`)) return;
    const r = await act(() => api.post<{ count: number }>('/api/tickets/bulk', { ids, action, value }));
    if (r) (toast(action === 'merge' ? 'Đã ghép' : `Đã đổi ${r.count} phiếu`), onDone());
  };
  const stages = meta.pipelines.flatMap((p) => p.stages.map((s) => [s.id, meta.pipelines.length > 1 ? `${p.name}: ${s.name}` : s.name] as [string, string]));
  return (
    <div className="tk3-bulk" role="region" aria-label="Làm hàng loạt">
      <div className="tk3-bulk-top">
        <strong>{ids.length} đã chọn</strong>
        <button type="button" className="ib3-x" aria-label="Bỏ chọn" onClick={onClear}>
          <X size={14} />
        </button>
      </div>
      <div className="tk3-bulk-row">
        <Select value="" onChange={(v) => v && run('status', v)} placeholder="Trạng thái…" aria="Đặt trạng thái" options={stages} />
        <Select value="" onChange={(v) => v && run('owner', v === '__none' ? '' : v)} placeholder="Giao cho…" aria="Giao cho" options={[['__none', '– không ai –'], ...meta.agents.map((a) => [a.id, a.name] as [string, string])]} />
        <ActionMenu label="Thao tác khác">
          <label className="ib3-menu-field">
            Ưu tiên
            <select value="" onChange={(e) => e.target.value && run('priority', e.target.value)}>
              <option value="">…</option>
              {prioOptions().map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          {meta.teams.length > 0 && (
            <label className="ib3-menu-field">
              Nhóm
              <select value="" onChange={(e) => e.target.value && run('team', e.target.value === '__none' ? '' : e.target.value)}>
                <option value="">…</option>
                <option value="__none">– không nhóm –</option>
                {meta.teams.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="button" className="btn secondary" onClick={() => setTagOpen(true)}>
            <Icon name="tag" size={16} /> Thêm thẻ
          </button>
          {ids.length > 1 && (
            <button type="button" className="btn secondary" onClick={() => run('merge', ids[0])}>
              <Icon name="merge" size={16} /> Ghép thành một
            </button>
          )}
          <button type="button" className="btn secondary danger-text" onClick={() => run('delete')}>
            <Icon name="trash" size={16} /> Xóa
          </button>
        </ActionMenu>
      </div>
      {tagOpen && (
        <div className="tk3-bulk-row">
          <Input value={tag} onChange={setTag} placeholder="Tên thẻ" aria-label="Thẻ cần thêm" autoFocus />
          <button type="button" className="btn small" disabled={!tag.trim()} onClick={() => (run('add_tag', tag.trim()), setTag(''), setTagOpen(false))}>
            Thêm
          </button>
        </div>
      )}
    </div>
  );
}

// --- one ticket: conversation + details -------------------------------------------------------------------------------

function Ticket({ id, meta, side, onKind, onBack, onPanel, onThread, onSide, onChanged, onGone }: { id: string; meta: Meta; side: boolean; onKind: (kind: string) => void; onBack: () => void; onPanel: () => void; onThread: () => void; onSide: (v: boolean) => void; onChanged: () => void; onGone: () => void }) {
  const { data, reload, error } = useLoad(() => api.get<any>(`/api/tickets/${id}`), [id]);
  const [edit, setEdit] = useState<{ subject: string; description: string } | null>(null);
  const [merge, setMerge] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => void (data?.ticket && onKind(data.ticket.status_kind)), [data?.ticket?.status_kind]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [data?.timeline?.length]);
  const changed = () => (reload(), onChanged());
  const patch = async (p: any) => (await act(() => api.patch(`/api/tickets/${id}`, p))) && changed();
  if (error)
    return (
      <section className="ib3-thread">
        <div className="ib3-none">
          <p>{error}</p>
        </div>
      </section>
    );
  if (!data)
    return (
      <section className="ib3-thread">
        <div className="ib3-none">
          <Spinner />
        </div>
      </section>
    );
  const tk = data.ticket;
  const contact = data.contact;
  const done = tk.status_kind === 'resolved' || tk.status_kind === 'closed';
  const stage = meta.pipelines.find((p) => p.id === tk.pipeline_id)?.stages.find((s) => s.id === tk.stage_id);
  return (
    <>
      <section className="ib3-thread" aria-label="Trao đổi của phiếu">
        <header className="ib3-thead">
          <button type="button" className="ib3-icon ib3-back" onClick={onBack} aria-label="Về danh sách">
            <ArrowLeft size={18} />
          </button>
          <button type="button" className="ib3-who" onClick={onPanel} title="Chi tiết phiếu">
            <span className="ib3-who-text">
              <strong>{tk.subject}</strong>
              <small>
                #{tk.number} · {contact?.name || 'Chưa gắn khách'} · {sourceWord(tk.source)} · tạo {when(tk.created_at)}
              </small>
            </span>
          </button>
          <div className="ib3-tacts">
            {!done && !data.merged_into && (
              <button type="button" className="btn secondary tk3-solve" data-tour="ticket-resolve" aria-label="Đánh dấu đã giải quyết" title="Đánh dấu đã giải quyết" onClick={() => patch({ status: 'resolved' })}>
                <Icon name="ok" size={15} /> <span className="tk3-solve-l">Đã giải quyết</span>
              </button>
            )}
            <ActionMenu label="Thêm thao tác">
              <button type="button" className="btn secondary" onClick={() => setEdit({ subject: tk.subject, description: tk.description ?? '' })}>
                <Icon name="edit" size={16} /> Sửa tiêu đề, mô tả
              </button>
              <button type="button" className="btn secondary" data-tour="ticket-merge" onClick={() => setMerge(true)}>
                <Icon name="merge" size={16} /> Ghép phiếu khác vào
              </button>
              <CanvasPin kind="ticket" id={tk.id} name={`#${tk.number} ${tk.subject}`} />
              {contact && (
                <A to={`contacts/${contact.id}`} className="btn secondary">
                  <Icon name="contact" size={16} /> Hồ sơ khách
                </A>
              )}
              <A to={`tickets/${tk.id}?view=full`} className="btn secondary">
                <Icon name="columns3" size={16} /> Bản đầy đủ
              </A>
              <button type="button" className="btn secondary danger-text" onClick={async () => confirmAsk(`Xóa hẳn phiếu #${tk.number}?`) && (await act(() => api.del(`/api/tickets/${tk.id}`))) && onGone()}>
                <Icon name="trash" size={16} /> Xóa phiếu
              </button>
            </ActionMenu>
            <button type="button" className="ib3-icon ib3-side-btn" aria-pressed={side} aria-label="Chi tiết phiếu" title="Chi tiết phiếu" data-tour-holds={side ? undefined : 'ticket-props ticket-sla'} onClick={() => onSide(!side)}>
              <PanelRight size={18} />
            </button>
          </div>
        </header>
        <div className="tk3-state">
          <span className={`tk3-st k-${tk.status_kind}`}>{stage?.name ?? tk.status}</span>
          <span className={`tk3-prio p-${tk.priority}`}>{prioWord(tk.priority)}</span>
          <SlaChip tk={tk} />
        </div>
        {data.merged_into && (
          <div className="tk3-merged">
            Đã ghép vào{' '}
            <A to={`tickets/${data.merged_into.id}`}>
              #{data.merged_into.number} {data.merged_into.subject}
            </A>
          </div>
        )}
        <div className="ib3-msgs" ref={box} tabIndex={0} role="log" aria-label="Diễn biến phiếu" data-tour="ticket-timeline">
          <BugTriagePanel ticketId={tk.id} onChanged={reload} />
          <Timeline data={data} meta={meta} />
        </div>
        {!data.merged_into && <ReplyBox key={tk.id} data={data} meta={meta} onDone={changed} />}
      </section>
      <aside className="ib3-side tk3-side" aria-label="Chi tiết phiếu" data-tour="ticket-props">
        <Details data={data} meta={meta} onPatch={patch} onReload={changed} onBack={onThread} onClose={() => onSide(false)} />
      </aside>
      {edit && (
        <Modal
          title="Sửa phiếu"
          onClose={() => setEdit(null)}
          footer={
            <button type="button" className="btn" onClick={async () => (await act(() => api.patch(`/api/tickets/${id}`, edit), 'Đã lưu')) && (setEdit(null), changed())}>
              Lưu
            </button>
          }
        >
          <Field label="Tiêu đề">
            <Input value={edit.subject} onChange={(v) => setEdit({ ...edit, subject: v })} />
          </Field>
          <Field label="Mô tả">
            <Textarea value={edit.description} onChange={(v) => setEdit({ ...edit, description: v })} rows={6} />
          </Field>
        </Modal>
      )}
      {merge && <MergeModal ticket={tk} onClose={() => setMerge(false)} onDone={() => (setMerge(false), changed())} />}
    </>
  );
}

function dayWord(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Hôm nay';
  if (d.toDateString() === y.toDateString()) return 'Hôm qua';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}
const hm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function Timeline({ data, meta }: { data: any; meta: Meta }) {
  const tk = data.ticket;
  const items: any[] = data.timeline;
  const hasOrigin = items.some((x) => x.type === 'customer_reply' && x.data?.origin);
  return (
    <>
      {items.map((e, i) => {
        const d = e.data ?? {};
        const sep = i === 0 || new Date(items[i - 1].created_at).toDateString() !== new Date(e.created_at).toDateString();
        let body: React.ReactNode;
        if (e.type === 'created')
          body = (
            <>
              <div className="tk3-sys">
                <Icon name="ticket" size={13} /> Tạo phiếu · {sourceWord(tk.source)}
                {d.via && d.via !== 'user' ? ` (${viaWord(d.via)})` : ''}
                {e.user_name ? ` · ${e.user_name}` : ''} · {hm(e.created_at)}
              </div>
              {e.body && !hasOrigin && (
                <div className="bubble in">
                  {e.body}
                  <div className="meta">
                    {data.contact?.name ?? ''} · {hm(e.created_at)}
                  </div>
                </div>
              )}
            </>
          );
        else if (e.type === 'customer_reply')
          body = (
            <div className="bubble in">
              {d.subject && !d.origin && <strong className="ib3-subject">{d.subject}</strong>}
              {e.body}
              <div className="meta">
                <Icon name={d.channel === 'portal' ? 'inbox' : channelIcon(e.channel ?? d.channel ?? 'email')} size={12} /> {d.user_name ?? data.contact?.name ?? ''} · {d.channel === 'portal' || d.via === 'portal' ? 'Cổng khách · ' : ''}
                {hm(e.created_at)}
              </div>
            </div>
          );
        else if (e.type === 'reply' || e.type === 'auto_reply')
          body = (
            <div className={`bubble out${d.status === 'failed' ? ' failed' : ''}`}>
              {String(e.body).replace(/<[^>]+>/g, '')}
              <div className="meta">
                <Icon name={channelIcon(d.channel ?? 'email')} size={12} /> {e.type === 'auto_reply' ? 'Trả lời tự động' : (e.user_name ?? 'Đội hỗ trợ')} · {channelWord(d.channel ?? 'email')} · {hm(e.created_at)} ·{' '}
                {d.status === 'failed' ? `chưa gửi được${d.error ? `: ${d.error}` : ''}` : d.status === 'logged' ? 'chỉ lưu (chưa có nhà cung cấp gửi)' : 'đã gửi'}
              </div>
            </div>
          );
        else if (e.type === 'note')
          body = (
            <div className="tk3-note">
              <div className="tk3-note-head">
                <Lock size={12} aria-hidden /> Ghi chú nội bộ · {e.user_name ?? 'Tự động'} · {hm(e.created_at)}
              </div>
              <div className="tk3-pre">{mergedBody(e.body)}</div>
            </div>
          );
        else if (e.type === 'merged' && d.from)
          body = (
            <div className="tk3-note merged">
              <div className="tk3-note-head">
                <Icon name="merge" size={12} /> {hm(e.created_at)}
              </div>
              <div className="tk3-pre">{mergedBody(e.body)}</div>
            </div>
          );
        else body = <div className={`tk3-sys${e.type === 'sla_breached' ? ' bad' : e.type === 'sla_warning' ? ' warn' : ''}`}>{eventText(e, meta.agents, meta.teams)} · {hm(e.created_at)}</div>;
        return (
          <Fragment key={e.id}>
            {sep && <div className="ib3-day">{dayWord(e.created_at)}</div>}
            {body}
          </Fragment>
        );
      })}
    </>
  );
}

function ReplyBox({ data, meta, onDone }: { data: any; meta: Meta; onDone: () => void }) {
  const tk = data.ticket;
  const [mode, setMode] = useState<'reply' | 'note'>(tk.contact_id ? 'reply' : 'note');
  const [channel, setChannel] = useState<string>(tk.channel || (data.contact?.email ? 'email' : 'sms'));
  const [body, setBody] = useState('');
  const [after, setAfter] = useState('');
  const [busy, setBusy] = useState(false);
  const canned = useLoad(() => api.get<any[]>('/api/helpdesk/canned'), []);
  const [kbQ, setKbQ] = useState('');
  useEffect(() => {
    const tm = setTimeout(() => setKbQ(`${tk.subject} ${body.slice(-300)}`), 500);
    return () => clearTimeout(tm);
  }, [body, tk.subject]);
  const kb = useLoad(() => (kbQ.trim() && mode === 'reply' ? api.get<any[]>(`/api/kb/search?q=${encodeURIComponent(kbQ)}&limit=3`).catch(() => []) : Promise.resolve([] as any[])), [kbQ, mode]);
  const pipe = meta.pipelines.find((p) => p.id === tk.pipeline_id);
  const send = async () => {
    setBusy(true);
    const r = await act(() => (mode === 'note' ? api.post<any>(`/api/tickets/${tk.id}/notes`, { body }) : api.post<any>(`/api/tickets/${tk.id}/reply`, { body, channel, status: after || undefined })));
    setBusy(false);
    if (!r) return;
    if (mode === 'reply' && r.message?.status === 'failed') toast(`Chưa gửi được: ${r.message.error}`);
    else toast(mode === 'note' ? 'Đã lưu ghi chú' : r.message?.status === 'logged' ? 'Đã lưu (chưa cài nhà cung cấp gửi)' : 'Đã gửi');
    setBody('');
    setAfter('');
    onDone();
  };
  return (
    <div className={`ib3-reply tk3-reply mode-${mode}`} data-tour="ticket-reply">
      <div className="tk3-reply-bar">
        <div className="tk3-seg" role="radiogroup" aria-label="Loại tin">
          {tk.contact_id && (
            <button type="button" role="radio" aria-checked={mode === 'reply'} onClick={() => setMode('reply')}>
              Trả lời khách
            </button>
          )}
          <button type="button" role="radio" aria-checked={mode === 'note'} onClick={() => setMode('note')}>
            <Lock size={13} aria-hidden /> Ghi chú nội bộ
          </button>
        </div>
        {mode === 'reply' && (
          <select className="tk3-mini" value={channel} onChange={(e) => setChannel(e.target.value)} aria-label="Kênh gửi">
            {CHANNELS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        )}
        {(canned.data ?? []).length > 0 && (
          <select
            className="tk3-mini"
            value=""
            aria-label="Mẫu trả lời"
            onChange={async (e) => {
              const v = e.target.value;
              if (!v) return;
              const r = await act(() => api.post<any>(`/api/helpdesk/canned/${v}/render`, { ticket_id: tk.id }));
              if (r) setBody((b) => (b ? `${b}\n\n${r.body}` : r.body));
            }}
          >
            <option value="">Mẫu trả lời…</option>
            {(canned.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.shortcut ? `${c.name} (/${c.shortcut})` : c.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} aria-label={mode === 'note' ? 'Ghi chú nội bộ' : 'Nội dung trả lời'} placeholder={mode === 'note' ? 'Chỉ nhóm thấy – khách không thấy…' : `Trả lời ${data.contact?.name ?? ''}…`} />
      {mode === 'reply' && (kb.data ?? []).length > 0 && (
        <div className="tk3-kb">
          <span>
            <Icon name="kb" size={12} /> Bài viết phù hợp:
          </span>
          {(kb.data ?? []).map((a) => (
            <button key={a.id} type="button" className="ib3-pill" title={a.excerpt} onClick={() => setBody((b) => `${b}${b && !b.endsWith('\n') ? '\n\n' : ''}${a.title}: ${a.url}`)}>
              {a.title}
              {a.status !== 'published' && <span>(nháp)</span>} +
            </button>
          ))}
        </div>
      )}
      <div className="tk3-reply-foot">
        {mode === 'reply' && pipe ? (
          <select className="tk3-mini" value={after} onChange={(e) => setAfter(e.target.value)} aria-label="Trạng thái sau khi gửi">
            <option value="">Giữ trạng thái</option>
            {pipe.stages
              .filter((s) => s.id !== tk.stage_id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  Gửi xong → {s.name}
                </option>
              ))}
          </select>
        ) : (
          <span />
        )}
        <button type="button" className="btn" disabled={!body.trim() || busy} onClick={send}>
          <Icon name={mode === 'note' ? 'note' : 'send'} size={14} /> {mode === 'note' ? 'Lưu ghi chú' : 'Gửi'}
        </button>
      </div>
    </div>
  );
}

// --- the details column -------------------------------------------------------------------------------------------------

function Details({ data, meta, onPatch, onReload, onBack, onClose }: { data: any; meta: Meta; onPatch: (p: any) => void; onReload: () => void; onBack: () => void; onClose: () => void }) {
  const tk = data.ticket;
  const contact = data.contact;
  const tags = useTags();
  const [more, setMore] = useState(false);
  const [pick, setPick] = useState(false);
  const health = useLoad(() => (contact?.id ? api.get<any>(`/api/health/scores?ids=${contact.id}`).catch(() => ({})) : Promise.resolve({} as any)), [contact?.id]);
  const stages = meta.pipelines.find((p) => p.id === tk.pipeline_id)?.stages ?? [];
  const done = tk.status_kind === 'resolved' || tk.status_kind === 'closed';
  const hs = contact ? health.data?.[contact.id] : null;
  return (
    <>
      <div className="ib3-side-top">
        <button type="button" className="ib3-icon ib3-side-back" onClick={onBack} aria-label="Về trao đổi">
          <ArrowLeft size={18} />
        </button>
        <button type="button" className="ib3-icon ib3-side-close" onClick={onClose} aria-label="Ẩn chi tiết">
          <X size={16} />
        </button>
      </div>
      {contact ? (
        <div className="ib3-card">
          <span className="ib3-avatar big" aria-hidden>
            {initials(contact.name)}
          </span>
          <h2>
            <A to={`contacts/${contact.id}`}>{contact.name}</A>
          </h2>
          {contact.phone && <a href={`tel:${contact.phone}`}>{contact.phone}</a>}
          {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
          {contact.company && <span className="ib3-muted">{contact.company}</span>}
          {hs && (
            <span className="tk3-health">
              <HealthBadge {...hs} compact />
            </span>
          )}
          {tk.conversation_id && (
            <A to={`conversations/${tk.conversation_id}`} className="tk3-link">
              <Icon name="conversations" size={13} /> Mở hội thoại
            </A>
          )}
        </div>
      ) : (
        <div className="tk3-nocontact">
          <span className="ib3-muted">Chưa gắn khách</span>
          {pick ? <ContactPicker onPick={(cid) => (setPick(false), onPatch({ contact_id: cid }))} /> : (
            <button type="button" className="btn secondary small" onClick={() => setPick(true)}>
              Gắn khách
            </button>
          )}
        </div>
      )}
      <dl className="ib3-facts tk3-facts">
        <div>
          <dt>Trạng thái</dt>
          <dd>
            <Select value={tk.stage_id} onChange={(v) => onPatch({ status: v })} aria="Trạng thái" options={stages.map((s) => [s.id, s.name] as [string, string])} />
          </dd>
        </div>
        <div>
          <dt>Ưu tiên</dt>
          <dd>
            <Select value={tk.priority} onChange={(v) => onPatch({ priority: v })} aria="Ưu tiên" options={prioOptions()} />
          </dd>
        </div>
        <div>
          <dt>Người phụ trách</dt>
          <dd>
            <Select value={tk.owner_id} onChange={(v) => onPatch({ owner_id: v })} placeholder="– chưa giao –" aria="Người phụ trách" options={[...meta.agents.map((a) => [a.id, a.name] as [string, string]), ...(tk.team_id ? ([['round_robin', '↻ Người kế tiếp trong nhóm']] as [string, string][]) : [])]} />
          </dd>
        </div>
        <div data-tour="ticket-sla">
          <dt>
            SLA <SlaChip tk={tk} />
          </dt>
          <dd className="tk3-sla-rows">
            {slaLines(tk, when).map(([k, v]) => (
              <span key={k}>
                <small>{k}</small> {v}
              </span>
            ))}
          </dd>
        </div>
        <div>
          <dt>Thẻ</dt>
          <dd>
            <TagInput value={tk.tags ?? []} onChange={(v) => onPatch({ tags: v })} suggestions={tags} placeholder="Thêm thẻ" />
          </dd>
        </div>
      </dl>
      <button type="button" className="ib3-link" aria-expanded={more} onClick={() => setMore(!more)}>
        <ChevronRight size={14} className={more ? 'turn' : ''} aria-hidden /> Danh mục, nhóm, hạn, đánh giá
      </button>
      {more && (
        <dl className="ib3-facts tk3-facts tk3-more">
          <div>
            <dt>Danh mục</dt>
            <dd>
              <Select value={tk.category} onChange={(v) => onPatch({ category: v })} placeholder="–" aria="Danh mục" options={[...new Set([...meta.categories, ...(tk.category ? [tk.category] : [])])]} />
            </dd>
          </div>
          {meta.teams.length > 0 && (
            <div>
              <dt>Nhóm / hàng đợi</dt>
              <dd>
                <Select value={tk.team_id} onChange={(v) => onPatch({ team_id: v })} placeholder="– không nhóm –" aria="Nhóm" options={meta.teams.map((x) => [x.id, x.name] as [string, string])} />
              </dd>
            </div>
          )}
          <div>
            <dt>Hạn xử lý</dt>
            <dd>
              <Input type="date" value={tk.due_at?.slice(0, 10)} onChange={(v) => onPatch({ due_at: v || null })} aria-label="Hạn xử lý" />
            </dd>
          </div>
          {meta.pipelines.length > 1 && (
            <div>
              <dt>Pipeline</dt>
              <dd>
                <Select value={tk.pipeline_id} onChange={(v) => onPatch({ pipeline_id: v })} aria="Pipeline" options={meta.pipelines.map((p) => [p.id, p.name] as [string, string])} />
              </dd>
            </div>
          )}
          <div data-tour="ticket-csat">
            <dt>Hài lòng (CSAT)</dt>
            <dd>
              {tk.csat_score ? (
                <span>
                  <span className="tk3-face">{FACES[tk.csat_score - 1]}</span> <strong>{tk.csat_score}/5</strong>
                  {tk.csat_comment && <span className="ib3-muted"> – “{tk.csat_comment}”</span>}
                </span>
              ) : tk.csat_sent_at ? (
                <span className="ib3-muted">Đã gửi khảo sát {when(tk.csat_sent_at)} – chưa có trả lời.</span>
              ) : (
                <span className="ib3-muted">Tự gửi khi phiếu được giải quyết.</span>
              )}
              {done && tk.contact_id && !tk.csat_score && (
                <button type="button" className="btn secondary small tk3-csat-btn" onClick={() => act(() => api.post(`/api/surveys/csat/${tk.id}/send`), 'Đã gửi khảo sát').then(onReload)}>
                  {tk.csat_sent_at ? 'Gửi lại khảo sát' : 'Gửi khảo sát'}
                </button>
              )}
            </dd>
          </div>
          <div>
            <dt>Tạo lúc</dt>
            <dd>
              {when(tk.created_at)} · {sourceWord(tk.source)}
            </dd>
          </div>
        </dl>
      )}
      {data.others.length > 0 && (
        <div className="tk3-others">
          <h3>Phiếu khác của khách</h3>
          {data.others.slice(0, 6).map((o: any) => (
            <A key={o.id} to={`tickets/${o.id}`} className="tk3-other">
              <span>
                #{o.number} {o.subject}
              </span>
              <small>{['resolved', 'closed'].includes(o.status_kind) ? 'xong' : 'đang mở'}</small>
            </A>
          ))}
        </div>
      )}
    </>
  );
}

function ContactPicker({ onPick }: { onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<any[]>([]);
  useEffect(() => {
    if (q.length < 2) return setFound([]);
    const t = setTimeout(() => api.get<any>(`/api/contacts?q=${encodeURIComponent(q)}&limit=6`).then((r) => setFound(r.contacts)).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="tk3-picker">
      <Input value={q} onChange={setQ} placeholder="Tên, email hoặc số điện thoại…" aria-label="Tìm khách" autoFocus />
      {found.map((c) => (
        <button type="button" key={c.id} onClick={() => onPick(c.id)}>
          {c.name || [c.last_name, c.first_name].filter(Boolean).join(' ')} <small>{c.email || c.phone}</small>
        </button>
      ))}
    </div>
  );
}

// --- Tổng quan --------------------------------------------------------------------------------------------------------------

const RANGES: [string, string][] = [
  ['7', '7 ngày'],
  ['30', '30 ngày'],
  ['90', '90 ngày'],
];
const SERIES: [string, string][] = [
  ['created', 'Mới'],
  ['resolved', 'Đã giải quyết'],
  ['backlog', 'Đang tồn'],
];

function PageHead({ on, children }: { on: 'overview' | 'workload'; children?: React.ReactNode }) {
  return (
    <header className="t2-head tk3-page-head">
      <div>
        <h1>Hỗ trợ khách</h1>
        <Views on={on} />
      </div>
      {children && <div className="t2-acts">{children}</div>}
    </header>
  );
}

function Overview() {
  const [days, setDays] = useState('30');
  const [series, setSeries] = useState('created');
  const { data } = useLoad(() => api.get<any>(`/api/helpdesk/dashboard?days=${days}`), [days]);
  const pct = (x?: { pct: number | null }) => (x?.pct == null ? '—' : `${x.pct}%`);
  const tiles: [string, React.ReactNode, string, string?][] = data
    ? [
        ['Đang mở', data.open_total, `${data.unassigned} chưa giao`],
        ['Quá hạn SLA', data.breached_open, `${data.warning_open} sắp hết hạn`, data.breached_open ? 'bad' : ''],
        ['Đạt SLA phản hồi', pct(data.sla.first_response), `${data.sla.first_response.met} đạt · ${data.sla.first_response.missed} trượt`],
        ['Đạt SLA giải quyết', pct(data.sla.resolution), `${data.sla.resolution.met} đạt · ${data.sla.resolution.missed} trượt`],
        ['TB phản hồi đầu', minutesText(data.avg_first_response_min), `${data.created} phiếu mới`],
        ['TB giải quyết', minutesText(data.avg_resolution_min), `${data.resolved} đã giải quyết`],
        ['Hài lòng (CSAT)', data.csat.avg != null ? `${String(data.csat.avg).replace('.', ',')}/5` : '—', data.csat.count ? `${data.csat.satisfied_pct}% hài lòng · ${data.csat.count} đánh giá` : 'chưa có đánh giá'],
        ['NPS', data.nps?.score ?? '—', data.nps?.count ? `${data.nps.promoters} ủng hộ · ${data.nps.detractors} chê` : 'chưa có trả lời'],
      ]
    : [];
  return (
    <div className="s2-today r2 tk3-page">
      <PageHead on="overview">
        <div className="r2-seg" role="radiogroup" aria-label="Khoảng thời gian">
          {RANGES.map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={days === k} onClick={() => setDays(k)}>
              {l}
            </button>
          ))}
        </div>
      </PageHead>
      {!data ? (
        <Spinner />
      ) : (
        <>
          <div className="tk3-tiles" data-tour="tickets-stats">
            {tiles.map(([l, v, sub, tone]) => (
              <div key={l} className={`tk3-tile ${tone ?? ''}`}>
                <span className="r2-kpi-l">{l}</span>
                <b className="num">{v}</b>
                <small>{sub}</small>
              </div>
            ))}
          </div>
          <section className="t2-sec tk3-sec" data-tour="tickets-trend">
            <div className="t2-sech tk3-sech">
              <h2>Diễn biến theo ngày</h2>
              <div className="r2-seg" role="radiogroup" aria-label="Chuỗi số liệu">
                {SERIES.map(([k, l]) => (
                  <button key={k} type="button" role="radio" aria-checked={series === k} onClick={() => setSeries(k)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <TrendChart keys={data.trend.map((d: any) => d.day)} values={data.trend.map((d: any) => d[series])} fmt="number" level={series === 'backlog'} label={SERIES.find(([k]) => k === series)![1]} />
          </section>
          <div className="tk3-ranks">
            <section className="t2-sec tk3-sec">
              <h2>Đang mở theo trạng thái</h2>
              <RankList rows={data.by_status.map((s: any) => ({ label: s.name, n: s.n }))} fmt="number" empty="Không có phiếu đang mở." />
            </section>
            <section className="t2-sec tk3-sec">
              <h2>Theo ưu tiên</h2>
              <RankList rows={PRIORITY_ORDER.filter((p) => data.by_priority[p]).map((p) => ({ label: prioWord(p), n: data.by_priority[p] }))} fmt="number" empty="Không có phiếu đang mở." />
            </section>
            <section className="t2-sec tk3-sec">
              <h2>Theo người phụ trách</h2>
              <RankList rows={data.by_owner.map((o: any) => ({ label: o.owner_id ? o.name : 'Chưa giao', n: o.n }))} fmt="number" empty="Không có phiếu đang mở." />
            </section>
          </div>
        </>
      )}
    </div>
  );
}

// --- Khối lượng ---------------------------------------------------------------------------------------------------------------

function Workload() {
  const { data } = useLoad(() => api.get<any>('/api/helpdesk/workload'), []);
  const max = Math.max(1, ...(data?.people ?? []).map((p: any) => p.open));
  return (
    <div className="s2-today r2 tk3-page">
      <PageHead on="workload" />
      {!data ? (
        <Spinner />
      ) : (
        <>
          <div className="tk3-tiles three" data-tour="tickets-workload">
            <div className="tk3-tile" {...pressable(() => navigate('tickets?owner=none'))}>
              <span className="r2-kpi-l">Chưa giao</span>
              <b className="num">{data.unassigned.open}</b>
              <small>
                {data.unassigned.urgent} cao/khẩn cấp · {data.unassigned.overdue} quá hạn
              </small>
            </div>
          </div>
          <div className="r2-list tk3-work">
            <table className="t">
              <thead>
                <tr>
                  <th>Nhân viên</th>
                  <th className="tk3-bar-col">Đang mở</th>
                  <th>Chờ khách</th>
                  <th>Gấp · quá hạn</th>
                  <th>Xong 7 ngày</th>
                </tr>
              </thead>
              <tbody>
                {data.people.map((p: any) => (
                  <tr key={p.owner_id} className="r2-row" {...pressable(() => navigate(`tickets?owner=${p.owner_id}`))}>
                    <td>
                      <span className="r2-name">
                        <strong>{p.name}</strong>
                        <small>{[p.email, p.teams.join(', ')].filter(Boolean).join(' · ')}</small>
                      </span>
                    </td>
                    <td>
                      <span className="tk3-meter">
                        <span className="num">{p.open}</span>
                        <i>
                          <i style={{ width: `${(p.open / max) * 100}%` }} />
                        </i>
                      </span>
                    </td>
                    <td className="num">{p.waiting}</td>
                    <td>
                      <span className="tk3-pair">
                        <span className={p.urgent ? 'warn' : ''} title="Cao / khẩn cấp">
                          {p.urgent}
                        </span>
                        ·
                        <span className={p.overdue ? 'bad' : ''} title="Quá hạn">
                          {p.overdue}
                        </span>
                      </span>
                    </td>
                    <td className="num">{p.resolved_week}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
