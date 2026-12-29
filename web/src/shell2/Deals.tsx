import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as KE, type PointerEvent as PE } from 'react';
import { MoreHorizontal, Search, SlidersHorizontal } from 'lucide-react';
import { api } from '../api';
import { defaultCurrency } from '../i18n/regional';
import { useSession, can } from '../session';
import { useTags } from '../tags';
import { act, useLoad } from '../ui';
import { PinDialog } from '../canvas/pin';
import { ElsewhereHint } from '../pages/AgencyLists';
import { lazyPages } from '../lazy';
import { PipelineOrder } from '../pages/DealBoard';
import { DealSmartChips, refreshSmartTags, SmartTagsModal } from '../pages/DealSmartTags';
import { cleanFilters, FilterRows, SmartListTabs, type ListField, type ListViewConfig } from '../pages/ListKit';
import { Avatar, DealPanel, LostReason, money, NewDeal, StagePill } from './DealPanel';
import { DealOutlook } from './DealOutlook';
import { DealTable, Pop } from './DealTable';
import { columns as stageColumns, daysInStage, daysLate, dealQuery, DEFAULT_COLS, neighbour, pickPipeline, STATUS_LABEL, type Deal, type Pipeline, type Status } from './deals-model';
import './deals.css';
// The pipeline editor lives with the classic page; loaded on demand so that page keeps its own chunk.
const { PipelineEditor } = lazyPages(() => import('../pages/Opportunities'), 'PipelineEditor');

/**
 * Cơ hội of shell v2 (Bán hàng → Cơ hội): how much money am I chasing, and where is it stuck?
 * One line of tools – pipeline, Bảng / Danh sách / Dự báo, search, one "Lọc", "+ Cơ hội" – then the board: a column per stage
 * with its count and sum, cards dragged between stages (dataTransfer) or moved with ← →, and while a card is dragged, drop zones
 * for won / lost / dropped at the bottom. A card opens the deal's side panel. On a phone one stage at a time (swipe or the stage
 * row). Rare things – editing, adding and ordering pipelines, Smart Tags, Canvas, CSV – sit in the ⋯ menu.
 * Data: GET /api/pipelines, GET /api/opportunities, PATCH /api/opportunities/:id, GET /api/deal-forecast.
 * The former full page stays at `opportunities?view=full`.
 */

type Mode = 'board' | 'list' | 'forecast';
const PIPE_KEY = 'pghl_pipeline';
const VIEW_KEY = 'pghl_opps_view';
const COLS_KEY = 'aif.deals.cols';
const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private window: the choice lasts this visit */
  }
};
const BASE: ListViewConfig = { columns: DEFAULT_COLS, filters: [], sort: '-updated_at', q: '' };

export function Deals() {
  const session = useSession();
  const url = new URLSearchParams(location.search);
  const pipes = useLoad<Pipeline[]>(() => api.get('/api/pipelines'), []);
  const users = useLoad<{ id: string; name: string }[]>(() => api.get<{ id: string; name: string }[]>('/api/location-users').catch(() => []), []).data ?? [];
  const props = useLoad(() => api.get<any>('/api/properties?object=opportunity').catch(() => ({ properties: [] })), []);
  const tags = useTags();
  const [mode, setModeState] = useState<Mode>(() => {
    const v = url.get('view') ?? read(VIEW_KEY);
    return v === 'list' || v === 'forecast' ? v : 'board';
  });
  const [pid, setPidState] = useState(url.get('pipeline') ?? read(PIPE_KEY) ?? '-');
  const [status, setStatus] = useState<Status>('open');
  const [view, setView] = useState<ListViewConfig>(() => {
    try {
      const c = JSON.parse(read(COLS_KEY) ?? 'null');
      return Array.isArray(c) && c.length ? { ...BASE, columns: c } : BASE;
    } catch {
      return BASE;
    }
  });
  const [smart, setSmart] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [modal, setModal] = useState<null | 'edit' | 'new-pipe' | 'order' | 'smart' | 'canvas' | 'deal'>(null);
  const [openId, setOpenId] = useState<string | null>(url.get('deal'));
  const [n, setN] = useState(0);
  const setMode = (m: Mode) => (setModeState(m), write(VIEW_KEY, m === 'forecast' ? 'board' : m));
  const setPid = (v: string) => (setPidState(v), write(PIPE_KEY, v));
  const setColumns = (columns: string[]) => (setView({ ...view, columns }), write(COLS_KEY, JSON.stringify(columns)));

  const all = pipes.data ?? [];
  // The board needs one pipeline; the list and the forecast may show every pipeline ('').
  const pipeline = pickPipeline(all, pid === '-' ? 'x' : pid, mode !== 'board') ?? (mode === 'board' ? pickPipeline(all, 'x', false) : null);
  const filters = cleanFilters(view.filters);
  const qs = dealQuery({ pipeline: pipeline?.id, status, q: view.q, sort: mode === 'list' ? view.sort : undefined, filters });
  const deals = useLoad<Deal[]>(() => (pipes.data && mode !== 'forecast' ? api.get(`/api/opportunities?${qs}`) : Promise.resolve([])), [qs, mode, !!pipes.data, n]);
  // Moves shown at once and kept until the next load; undone when the server says no.
  const [moved, setMoved] = useState<Record<string, Partial<Deal>>>({});
  useEffect(() => setMoved({}), [deals.data]);
  const list = useMemo(() => (deals.data ?? []).map((d) => (moved[d.id] ? { ...d, ...moved[d.id] } : d)).filter((d) => status === 'all' || (d.status ?? 'open') === status), [deals.data, moved, status]);
  // A deal opened by link (?deal=) or from the forecast may not be on the board: look it up among all.
  const lookup = useLoad<Deal[]>(() => (openId && !list.some((d) => d.id === openId) ? api.get('/api/opportunities?status=all') : Promise.resolve([])), [openId, n]);
  const opened = openId ? (list.find((d) => d.id === openId) ?? lookup.data?.find((d) => d.id === openId)) : undefined;
  const reload = () => (setN((x) => x + 1), void refreshSmartTags());

  const patch = async (d: Deal, body: Partial<Deal>) => {
    setMoved((m) => ({ ...m, [d.id]: { ...m[d.id], ...body, ...(body.stage_id ? { stage_changed_at: new Date().toISOString() } : {}) } }));
    const ok = await act(() => api.patch(`/api/opportunities/${d.id}`, body), body.status === 'won' ? 'Chúc mừng – đã thắng' : body.status === 'lost' ? 'Đã đánh dấu thua' : body.status === 'abandoned' ? 'Đã bỏ dở' : undefined);
    if (!ok) setMoved((m) => ({ ...m, [d.id]: {} }));
    else if (body.status) reload();
  };

  const fields: ListField[] = useMemo(
    () => [
      { key: 'name', label: 'Tên cơ hội', type: 'text' },
      { key: 'contact_name', label: 'Khách hàng', type: 'text' },
      { key: 'contact_email', label: 'Email', type: 'email' },
      { key: 'contact_phone', label: 'Điện thoại', type: 'phone' },
      { key: 'contact_company', label: 'Công ty', type: 'text' },
      { key: 'pipeline_id', label: 'Quy trình', type: 'select', options: all.map((p) => p.id), optionLabels: Object.fromEntries(all.map((p) => [p.id, p.name])) },
      { key: 'stage_id', label: 'Giai đoạn', type: 'select', options: all.flatMap((p) => p.stages.map((s) => s.id)), optionLabels: Object.fromEntries(all.flatMap((p) => p.stages.map((s) => [s.id, `${p.name} › ${s.name}`]))) },
      { key: 'value', label: 'Giá trị', type: 'number' },
      { key: 'currency', label: 'Loại tiền', type: 'select', options: ['VND', 'USD', 'EUR', 'CHF', 'GBP'] },
      { key: 'assigned_to', label: 'Người phụ trách', type: 'user' },
      { key: 'tags', label: 'Thẻ của khách', type: 'multiselect', options: tags },
      { key: 'expected_close_date', label: 'Ngày chốt dự kiến', type: 'date' },
      { key: 'source', label: 'Nguồn', type: 'text' },
      { key: 'lost_reason', label: 'Lý do thua', type: 'text' },
      { key: 'created_at', label: 'Ngày tạo', type: 'datetime' },
      { key: 'updated_at', label: 'Ngày sửa', type: 'datetime' },
      { key: 'stage_changed_at', label: 'Vào giai đoạn lúc', type: 'datetime' },
      ...((props.data?.properties ?? []) as any[]).filter((p) => p.type !== 'file').map((p) => ({ key: `props.${p.key}`, label: p.label, type: p.type, options: p.options })),
    ],
    [all, tags, props.data],
  );

  const loc = encodeURIComponent(read('pghl.location') ?? '');
  const exportHref = (ids?: string[]) => `/api/opportunities/export.csv?${dealQuery({ pipeline: pipeline?.id, status, q: view.q, sort: view.sort, filters })}${ids?.length ? `&ids=${ids.join(',')}` : ''}&locationId=${loc}`;
  const filterCount = filters.length + (status !== 'open' ? 1 : 0);
  const total = list.reduce((s, d) => s + ((d.currency || defaultCurrency()) === defaultCurrency() ? d.value || 0 : 0), 0);
  const today = new Date().toLocaleDateString('en-CA');
  const late = list.filter((d) => (d.status ?? 'open') === 'open' && daysLate(d, today) > 0).length;

  if (pipes.data && !all.length)
    return (
      <div className="s2-today dl-page">
        <h1>Cơ hội</h1>
        <p className="t2-empty">Chưa có quy trình bán hàng nào.</p>
        <button className="btn" onClick={() => setModal('new-pipe')}>
          Tạo quy trình
        </button>
        {modal === 'new-pipe' && <PipelineEditor onClose={() => setModal(null)} onSaved={() => (setModal(null), pipes.reload())} />}
      </div>
    );

  return (
    <div className="s2-today dl-page">
      <header className="t2-head">
        <div>
          <h1>Cơ hội</h1>
          <p>
            {!deals.data || mode === 'forecast' ? (
              ' '
            ) : list.length ? (
              <>
                {status === 'open' ? 'Đang theo đuổi' : STATUS_LABEL[status]} <b>{money(total)}</b> ở {list.length.toLocaleString('vi-VN')} cơ hội
                {late ? (
                  <>
                    , <b className="t2-bad">{late} quá hạn chốt</b>
                  </>
                ) : null}
                .
              </>
            ) : (
              'Chưa có cơ hội nào ở đây.'
            )}
          </p>
        </div>
        <div className="t2-acts">
          <button className="btn" data-tour="opps-new" onClick={() => setModal('deal')} disabled={!pipeline && !all[0]}>
            + Cơ hội
          </button>
        </div>
      </header>

      <div className="ct-tools dl-tools">
        <span className="dl-pipe">
          <select className="ct-sel" data-tour="opps-pipeline" value={pipeline?.id ?? ''} onChange={(e) => setPid(e.target.value)} aria-label="Quy trình bán hàng">
            {mode !== 'board' && <option value="">Mọi quy trình</option>}
            {all.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.open_count ?? 0})
              </option>
            ))}
          </select>
          <span className="ct-rel">
            <button className="btn secondary dl-ico" aria-label="Thêm thao tác với quy trình" aria-expanded={menu} data-tour-holds={menu ? undefined : 'opps-edit-pipeline'} onClick={() => setMenu(!menu)}>
              <MoreHorizontal size={16} />
            </button>
            {menu && (
              <Pop onClose={() => setMenu(false)}>
                {pipeline && (
                  <button role="menuitem" data-tour="opps-edit-pipeline" onClick={() => (setMenu(false), setModal('edit'))}>
                    Sửa quy trình
                  </button>
                )}
                <button role="menuitem" onClick={() => (setMenu(false), setModal('new-pipe'))}>
                  Thêm quy trình
                </button>
                {all.length > 1 && (
                  <button role="menuitem" onClick={() => (setMenu(false), setModal('order'))}>
                    Sắp xếp quy trình
                  </button>
                )}
                <button role="menuitem" onClick={() => (setMenu(false), setModal('smart'))}>
                  Smart Tags trên thẻ
                </button>
                {pipeline && can(session, 'canvas') && (
                  <button role="menuitem" onClick={() => (setMenu(false), setModal('canvas'))}>
                    Ghim lên Canvas
                  </button>
                )}
                <a role="menuitem" className="dl-mi" href={exportHref()} onClick={() => setMenu(false)}>
                  Xuất CSV
                </a>
              </Pop>
            )}
          </span>
        </span>
        <div className="ct-seg" role="group" aria-label="Cách xem">
          {(
            [
              ['board', 'Bảng'],
              ['list', 'Danh sách'],
              ['forecast', 'Dự báo'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} data-tour-holds={k === 'board' && mode !== 'board' ? 'opps-board' : undefined} aria-pressed={mode === k} onClick={() => setMode(k)}>
              {l}
            </button>
          ))}
        </div>
        {mode !== 'forecast' && (
          <>
            <label className="c2-search dl-search">
              <Search size={15} aria-hidden="true" />
              <input value={view.q} onChange={(e) => setView({ ...view, q: e.target.value })} placeholder="Tìm cơ hội, khách…" aria-label="Tìm cơ hội" />
            </label>
            <span className="ct-rel">
              <button className={`btn secondary dl-filterb${filterCount ? ' on' : ''}`} aria-expanded={filterOpen} data-tour-holds={filterOpen ? undefined : 'tab-open'} onClick={() => setFilterOpen(!filterOpen)}>
                <SlidersHorizontal size={15} aria-hidden="true" /> Lọc{filterCount ? ` · ${filterCount}` : ''}
              </button>
              {filterOpen && (
                <Pop onClose={() => setFilterOpen(false)} className="dl-filter" bare>
                  <fieldset className="dl-fsec">
                    <legend>Trạng thái</legend>
                    <div className="dl-chips" data-tour="tab-open">
                      {(['open', 'won', 'lost', 'all'] as Status[]).map((s) => (
                        <button key={s} className="dl-chip" aria-pressed={status === s} onClick={() => setStatus(s)}>
                          {STATUS_LABEL[s]}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset className="dl-fsec">
                    <legend>Điều kiện</legend>
                    <FilterRows fields={fields} value={view.filters} onChange={(f) => setView({ ...view, filters: f })} users={users} />
                  </fieldset>
                  <fieldset className="dl-fsec dl-smart">
                    <legend>Danh sách đã lưu</legend>
                    <SmartListTabs object="opportunity" allLabel="Mọi cơ hội" base={{ ...BASE, columns: view.columns }} current={view} active={smart} onApply={(id, c) => (setSmart(id), setView({ ...BASE, ...c, columns: c.columns?.length ? c.columns : view.columns }))} />
                  </fieldset>
                  <div className="dl-fend">
                    <button className="btn small ghost" disabled={!filterCount && !view.q} onClick={() => (setStatus('open'), setSmart(''), setView({ ...BASE, columns: view.columns }))}>
                      Bỏ lọc
                    </button>
                    <button className="btn small" onClick={() => setFilterOpen(false)}>
                      Xong
                    </button>
                  </div>
                </Pop>
              )}
            </span>
          </>
        )}
      </div>

      {all.length > 0 && all.every((p) => !p.open_count) && <ElsewhereHint kind="opportunities" />}

      {mode === 'forecast' ? (
        <DealOutlook pipelineId={pipeline?.id ?? ''} onOpen={setOpenId} />
      ) : !deals.data ? (
        <div className="ct-wait" aria-busy="true" />
      ) : mode === 'list' ? (
        list.length ? (
          <DealTable rows={list} pipelines={all} users={users} fields={fields} columns={view.columns} onColumns={setColumns} sort={view.sort} onSort={(sort) => setView({ ...view, sort })} exportHref={exportHref} onOpen={(d) => setOpenId(d.id)} reload={reload} />
        ) : (
          <p className="t2-empty">{filterCount || view.q ? 'Không có cơ hội nào khớp bộ lọc.' : 'Chưa có cơ hội nào.'}</p>
        )
      ) : (
        pipeline && <Board key={pipeline.id} pipeline={pipeline} deals={list} users={users} userId={session.user?.id ?? ''} onOpen={(d) => setOpenId(d.id)} onPatch={patch} />
      )}

      {opened && (
        <DealPanel
          deal={opened}
          pipelines={all}
          users={users}
          onClose={() => {
            setOpenId(null);
            if (url.get('deal')) history.replaceState(history.state, '', location.pathname + location.search.replace(/[?&]deal=[^&]*/, '').replace(/^&/, '?'));
          }}
          onChanged={reload}
        />
      )}
      {modal === 'deal' && (pipeline ?? all[0]) && <NewDeal pipeline={(pipeline ?? all[0])!} onClose={() => setModal(null)} onDone={() => (setModal(null), reload(), pipes.reload())} />}
      {(modal === 'edit' || modal === 'new-pipe') && <PipelineEditor pipeline={modal === 'edit' ? pipeline : undefined} onClose={() => setModal(null)} onSaved={() => (setModal(null), pipes.reload(), reload())} />}
      {modal === 'order' && <PipelineOrder pipelines={all} onClose={() => setModal(null)} onSaved={() => (setModal(null), pipes.reload())} />}
      {modal === 'smart' && <SmartTagsModal onClose={() => (setModal(null), void refreshSmartTags())} />}
      {modal === 'canvas' && pipeline && <PinDialog kind="pipeline" id={pipeline.id} name={pipeline.name} onClose={() => setModal(null)} />}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- board */

interface Prefs {
  collapsed: string[];
  widths: Record<string, number>;
}
const MIN_W = 220;
const MAX_W = 560;
const DEF_W = 280;
const clampW = (w: number) => Math.max(MIN_W, Math.min(MAX_W, Math.round(w)));
function loadPrefs(key: string): Prefs {
  try {
    const v = JSON.parse(read(key) ?? 'null');
    const widths: Record<string, number> = {};
    for (const [k, w] of Object.entries(v?.widths ?? {})) if (typeof w === 'number' && Number.isFinite(w)) widths[k] = clampW(w);
    return { collapsed: Array.isArray(v?.collapsed) ? v.collapsed.filter((x: unknown) => typeof x === 'string') : [], widths };
  } catch {
    return { collapsed: [], widths: {} };
  }
}

const OUTCOMES = [
  ['won', 'Thắng'],
  ['lost', 'Thua'],
  ['abandoned', 'Bỏ dở'],
] as const;

function Board({ pipeline, deals, users, userId, onOpen, onPatch }: { pipeline: Pipeline; deals: Deal[]; users: { id: string; name: string }[]; userId: string; onOpen: (d: Deal) => void; onPatch: (d: Deal, body: Partial<Deal>) => void }) {
  // Folded stages and widths are remembered per person and pipeline in this browser (same key as the former board).
  const key = `pghl.board.${userId}.${pipeline.id}`;
  const [prefs, setPrefsState] = useState<Prefs>(() => loadPrefs(key));
  const setPrefs = (p: Prefs, save = true) => (setPrefsState(p), save && write(key, JSON.stringify(p)));
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [losing, setLosing] = useState<Deal | null>(null);
  const [active, setActive] = useState(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chip = barRef.current?.children[active] as HTMLElement | undefined;
    const bar = barRef.current;
    if (chip && bar && bar.offsetParent) bar.scrollTo({ left: chip.offsetLeft - 16, behavior: 'smooth' });
  }, [active]);
  const currency = defaultCurrency();
  const today = new Date().toLocaleDateString('en-CA');
  const cols = stageColumns(pipeline.stages, deals, currency);
  const byId = (id: string) => deals.find((d) => d.id === id);
  const end = () => (setDrag(null), setOver(null));

  const moveTo = (d: Deal | undefined, stage: string) => d && stage && stage !== d.stage_id && onPatch(d, { stage_id: stage });
  const outcome = (d: Deal | undefined, s: string) => {
    if (!d) return;
    if (s === 'lost') setLosing(d);
    else onPatch(d, { status: s });
  };
  // Phone: one stage at a time – the stage row follows the swipe and scrolls the board to a stage.
  const onScroll = () => {
    const el = boardRef.current;
    if (el && el.clientWidth) setActive(Math.round(el.scrollLeft / el.clientWidth));
  };
  const show = (i: number) => {
    const el = boardRef.current?.children[i] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
    setActive(i);
  };

  return (
    <>
      <div className="dl-stagebar" role="tablist" aria-label="Giai đoạn" ref={barRef}>
        {cols.map((c, i) => (
          <button key={c.id} role="tab" aria-selected={active === i} onClick={() => show(i)}>
            {c.name} <span className="num">{c.deals.length}</span>
          </button>
        ))}
      </div>
      <div className="dl-board" data-tour="opps-board" ref={boardRef} onScroll={onScroll} aria-label="Cơ hội theo giai đoạn">
        {cols.map((c, i) => {
          const folded = prefs.collapsed.includes(c.id);
          const w = prefs.widths[c.id] ?? DEF_W;
          const otherSums = Object.entries(c.other).map(([cur, v]) => money(v, cur));
          return (
            <section
              key={c.id}
              className={`dl-col${folded ? ' folded' : ''}${over === c.id ? ' over' : ''}`}
              style={{ '--w': `${w}px` } as CSSProperties}
              aria-label={`${c.name}, ${c.deals.length} cơ hội`}
              onDragOver={(e) => (e.preventDefault(), (e.dataTransfer.dropEffect = 'move'), over !== c.id && setOver(c.id))}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                const d = byId(e.dataTransfer.getData('text/plain') || drag || '');
                end();
                moveTo(d, c.id);
              }}
            >
              <header>
                <StagePill name={c.name} index={i} color={c.color} />
                <span className="ct-soft num">{c.deals.length}</span>
                <button
                  className="dl-fold"
                  aria-expanded={!folded}
                  aria-label={folded ? `Mở cột ${c.name}` : `Thu gọn cột ${c.name}`}
                  title={folded ? 'Mở cột' : 'Thu gọn cột'}
                  onClick={() => setPrefs({ ...prefs, collapsed: folded ? prefs.collapsed.filter((x) => x !== c.id) : [...prefs.collapsed, c.id] })}
                >
                  {folded ? '»' : '«'}
                </button>
                <div className="dl-sum1 num">{[money(c.sum, currency), ...otherSums].join(' + ')}</div>
              </header>
              {c.deals.map((d) => {
                  const lateBy = (d.status ?? 'open') === 'open' ? daysLate(d, today) : 0;
                  const owner = users.find((u) => u.id === d.assigned_to);
                  return (
                    <article
                      key={d.id}
                      className={`dl-card${drag === d.id ? ' dragging' : ''}`}
                      data-tour-holds="deal-lines deal-quote-new"
                      draggable
                      tabIndex={0}
                      role="button"
                      aria-label={`${d.name}, ${d.contact_name ?? ''}, ${money(d.value, d.currency)}. Enter để mở, mũi tên trái phải để chuyển giai đoạn.`}
                      onDragStart={(e) => (e.dataTransfer.setData('text/plain', d.id), (e.dataTransfer.effectAllowed = 'move'), setDrag(d.id))}
                      onDragEnd={end}
                      onClick={() => onOpen(d)}
                      onKeyDown={(e: KE) => {
                        if (e.key === 'Enter' || e.key === ' ') return void (e.preventDefault(), onOpen(d));
                        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                        e.preventDefault();
                        const to = neighbour(pipeline.stages, d.stage_id, e.key === 'ArrowLeft' ? -1 : 1);
                        if (to) moveTo(d, to);
                      }}
                    >
                      <b className="dl-cname">{d.name || 'Cơ hội chưa có tên'}</b>
                      <span className="dl-cwho">{d.contact_name || 'Khách chưa có tên'}</span>
                      <div className="dl-crow">
                        <span className="num dl-val">{money(d.value, d.currency)}</span>
                        <span className="dl-days num" title="Số ngày ở giai đoạn này">
                          {daysInStage(d)} ngày
                        </span>
                        <Avatar name={owner?.name} small />
                      </div>
                      {(lateBy > 0 || (d.status && d.status !== 'open')) && (
                        <div className="dl-cflag">
                          {d.status && d.status !== 'open' ? <span className={`dl-st ${d.status}`}>{STATUS_LABEL[d.status]}</span> : null}
                          {d.status === 'lost' && d.lost_reason ? <span className="ct-soft">{d.lost_reason}</span> : null}
                          {lateBy > 0 && <span className="dl-late">Quá hạn chốt {lateBy} ngày</span>}
                        </div>
                      )}
                      {(d.status ?? 'open') === 'open' && <DealSmartChips dealId={d.id} pipelineId={pipeline.id} />}
                    </article>
                  );
                })}
              {!c.deals.length && <div className="dl-empty">Kéo thẻ vào đây</div>}
              {!folded && <Resizer name={c.name} width={w} onChange={(v, save) => setPrefs({ ...prefs, widths: v === null ? Object.fromEntries(Object.entries(prefs.widths).filter(([k]) => k !== c.id)) : { ...prefs.widths, [c.id]: clampW(v) } }, save)} />}
            </section>
          );
        })}
      </div>

      {drag && (
        <div className="dl-drop" aria-label="Thả để kết thúc cơ hội">
          {OUTCOMES.map(([s, l]) => (
            <div
              key={s}
              className={`dl-zone ${s}${over === s ? ' over' : ''}`}
              onDragOver={(e) => (e.preventDefault(), over !== s && setOver(s))}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                const d = byId(e.dataTransfer.getData('text/plain') || drag);
                end();
                outcome(d, s);
              }}
            >
              {l}
            </div>
          ))}
        </div>
      )}
      {losing && <LostReason pipeline={pipeline} onClose={() => setLosing(null)} onPick={(lost_reason) => (onPatch(losing, { status: 'lost', lost_reason }), setLosing(null))} />}
    </>
  );
}

/** The edge of a column: drag to make it wider or narrower, double-click or Home to reset, ← → step by 20. */
function Resizer({ name, width, onChange }: { name: string; width: number; onChange: (w: number | null, save: boolean) => void }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  return (
    <div
      className="dl-resize"
      role="separator"
      aria-orientation="vertical"
      aria-label={`Độ rộng cột ${name}`}
      aria-valuenow={width}
      aria-valuemin={MIN_W}
      aria-valuemax={MAX_W}
      tabIndex={0}
      title="Kéo để đổi độ rộng, nhấp đúp để đặt lại"
      onPointerDown={(e: PE<HTMLDivElement>) => (e.preventDefault(), e.currentTarget.setPointerCapture(e.pointerId), (start.current = { x: e.clientX, w: width }))}
      onPointerMove={(e) => start.current && onChange(start.current.w + e.clientX - start.current.x, false)}
      onPointerUp={(e) => start.current && (onChange(start.current.w + e.clientX - start.current.x, true), (start.current = null))}
      onPointerCancel={() => (start.current = null)}
      onDoubleClick={() => onChange(null, true)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 60 : 20;
        if (e.key === 'ArrowLeft') (e.preventDefault(), onChange(width - step, true));
        else if (e.key === 'ArrowRight') (e.preventDefault(), onChange(width + step, true));
        else if (e.key === 'Home' || e.key === 'Escape') (e.preventDefault(), onChange(null, true));
      }}
    />
  );
}
