import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { PageSuspense, lazyPages } from '../lazy';
import { ActionMenu, Check, Field, Input, Modal, Select, act, confirmAsk, navigate, pressable, tileLink, toast, useLoad } from '../ui';
import { useT } from '../i18n';
import { ReportView } from '../charts/ReportView';
import { useHeight, useWidth, type ReportResult, type Viz } from '../charts/core';
import { RangePicker, downloadCsv, localResult, useReportMeta, widgetSize, type Meta, type Query } from '../pages/ReportKit';
import { A, dayMonth } from './parts';
import { Delta, RangeChooser, fmtValue } from './ReportParts';
import { datesVi } from './ReportsHome';
import { VISIBLE, bucketText, type Fmt, type Range } from './reports-model';
import { COLS, bottom, moved, place, reading, resized, step, type Cell } from './dash-grid';
import './reports.css';
import './dashboards.css';

/**
 * Bảng tổng hợp of shell v2 – the own dashboards of the Báo cáo area.
 *   reports/d        the list: dashboards as cards, Living Boards ("Bảng làm việc") below; new, from a template
 *   reports/d/<id>   one dashboard: name, range and ⋯ on top, the widgets in a 12-column grid (one column on a phone);
 *                    "Sửa bảng" adds, removes, renames, moves and resizes widgets
 * Everything of the classic page (pages/ReportDashboard.tsx) stays: sub-account scope, comparison, auto refresh and the
 * full range list behind "Lọc"; share, default, e-mail schedule, TV mode, PDF, rename, duplicate and delete behind ⋯;
 * a widget's chart/table switch, builder, saved report and CSV behind its own ⋯. Charts are the classic ones with their
 * colours mapped onto the theme (reports.css), key numbers the tiles of the Báo cáo home.
 */

const { ScheduleForm } = lazyPages(() => import('../pages/ReportDashboard'), 'ScheduleForm');

interface Dash {
  id: string;
  name: string;
  visibility: string;
  owner_id: string;
  widgets: Widget[];
  settings?: { range?: Range; scope?: string; compare?: boolean; refresh?: number };
  can_edit?: boolean;
  is_owner?: boolean;
  updated_at: string;
}

interface Widget extends Cell {
  title: string;
  config?: { viz: Viz; query: Query; fixed_range?: boolean };
  report_id?: string;
}

interface WidgetData {
  id: string;
  viz?: Viz;
  result?: ReportResult;
  error?: string;
}

interface Board {
  id: string;
  name: string;
  scope: string;
  updated_at?: string;
  widget_count?: number;
}

export function DashboardBoard({ id }: { id?: string }) {
  return id ? <DashView key={id} id={id} /> : <DashList />;
}

// --- the list -------------------------------------------------------------------------------------------------------

function useDashboards() {
  return useLoad<{ dashboards: Dash[]; default_id: string | null }>(() => api.get('/api/reports/dashboards'), []);
}

function DashList() {
  const { data } = useDashboards();
  const boards = useLoad<{ boards: Board[] }>(() => api.get<{ boards: Board[] }>('/api/boards').catch(() => ({ boards: [] })), []);
  const [dialog, setDialog] = useState<'' | 'new' | 'templates'>('');
  return (
    <div className="s2-today r2 db2">
      <A to="reports" className="r2-back">
        <Icon name="back" size={15} /> Báo cáo
      </A>
      <header className="t2-head r2-head">
        <div>
          <h1>Bảng tổng hợp</h1>
          <p>{data ? `${data.dashboards.length} bảng` : ' '}</p>
        </div>
        <div className="t2-acts r2-acts">
          <button className="btn secondary" onClick={() => setDialog('templates')}>
            <Icon name="layers" size={15} /> Từ mẫu
          </button>
          <button className="btn" onClick={() => setDialog('new')}>
            <Icon name="plus" size={15} /> Bảng mới
          </button>
        </div>
      </header>

      {/* 1 – own dashboards */}
      {!data ? (
        <div className="db2-cards" aria-busy="true" />
      ) : data.dashboards.length ? (
        <div className="db2-cards">
          {data.dashboards.map((d) => (
            <article key={d.id} className="db2-card" {...pressable(() => navigate(`reports/d/${d.id}`))} aria-label={d.name}>
              <Thumb widgets={d.widgets} />
              <div className="db2-card-b">
                <h2>
                  {d.name}
                  {data.default_id === d.id && <span className="db2-tag">Mặc định</span>}
                </h2>
                <p>
                  {d.widgets.length} widget · {VISIBLE[d.visibility] ?? '—'} · {dayMonth(d.updated_at)}
                </p>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <section className="t2-sec">
          <p className="t2-empty">Chưa có bảng tổng hợp nào. Bắt đầu từ một mẫu – chỉ một nhấp.</p>
          <Templates />
        </section>
      )}

      {/* 2 – Living Boards */}
      {!!boards.data?.boards.length && (
        <section className="t2-sec db2-boards">
          <div className="t2-sech">
            <h2>Bảng làm việc</h2>
            <A to="boards">Tất cả</A>
          </div>
          <ul className="db2-blist">
            {boards.data.boards.slice(0, 6).map((b) => (
              <li key={b.id} {...pressable(() => navigate(`boards/${b.id}`))}>
                <Icon name="boards" size={16} />
                <span>{b.name}</span>
                <span className="r2-muted">{b.scope === 'shared' ? 'Cả nhóm' : 'Chỉ tôi'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dialog === 'new' && <NewDash onClose={() => setDialog('')} />}
      {dialog === 'templates' && (
        <Modal title="Tạo bảng từ mẫu" onClose={() => setDialog('')} wide>
          <Templates />
        </Modal>
      )}
    </div>
  );
}

/** A small picture of the arrangement: the widgets as blocks of the 12-column grid. */
function Thumb({ widgets }: { widgets: Widget[] }) {
  const rows = Math.max(4, bottom(widgets));
  return (
    <div className="db2-thumb" aria-hidden="true" style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
      {widgets.slice(0, 24).map((w) => (
        <i key={w.id} className={w.config?.viz === 'kpi' ? 'k' : ''} style={{ gridColumn: `${w.x + 1} / span ${w.w}`, gridRow: `${w.y + 1} / span ${w.h}` }} />
      ))}
    </div>
  );
}

function NewDash({ onClose, copyOf }: { onClose: () => void; copyOf?: Dash }) {
  const [name, setName] = useState(copyOf ? `${copyOf.name} (bản sao)` : '');
  const [visibility, setVisibility] = useState('private');
  return (
    <Modal
      title={copyOf ? 'Nhân bản bảng' : 'Bảng tổng hợp mới'}
      onClose={onClose}
      footer={
        <button
          className="btn"
          disabled={!name.trim()}
          onClick={async () => {
            const body = copyOf ? { name, visibility, widgets: copyOf.widgets.map((w) => ({ ...w, id: '' })), settings: copyOf.settings } : { name, visibility, widgets: [] };
            const r = await act(() => api.post<{ id: string }>('/api/reports/dashboards', body), copyOf ? 'Đã nhân bản' : undefined);
            if (r) navigate(`reports/d/${r.id}`);
          }}
        >
          {copyOf ? 'Nhân bản' : 'Tạo'}
        </button>
      }
    >
      <Field label="Tên">
        <Input value={name} onChange={setName} autoFocus placeholder="Ví dụ: Tổng quan tuần" />
      </Field>
      <Field label="Ai xem">
        <Select value={visibility} onChange={setVisibility} options={Object.entries(VISIBLE)} />
      </Field>
    </Modal>
  );
}

/** The prebuilt dashboards of the server (services/report-templates.ts, German names shown through the reports catalog). */
function Templates() {
  const t = useT('reports');
  const { data } = useLoad<{ key: string; name: string; description: string; widgets: string[] }[]>(() => api.get('/api/reports/templates'), []);
  const [busy, setBusy] = useState('');
  if (!data) return <div className="db2-tpls" aria-busy="true" />;
  return (
    <div className="db2-tpls">
      {data.map((tpl) => (
        <div key={tpl.key} className="db2-tpl">
          <h3>{t(tpl.name)}</h3>
          <p>{t(tpl.description)}</p>
          <p className="r2-muted">{tpl.widgets.length} widget</p>
          <button
            className="btn secondary"
            disabled={!!busy}
            onClick={async () => {
              setBusy(tpl.key);
              const r = await act(() => api.post<{ id: string }>(`/api/reports/templates/${tpl.key}`, { name: t(tpl.name) }), `Đã tạo bảng “${t(tpl.name)}”`);
              setBusy('');
              if (r) navigate(`reports/d/${r.id}`);
            }}
          >
            {busy === tpl.key ? 'Đang tạo…' : 'Dùng mẫu này'}
          </button>
        </div>
      ))}
    </div>
  );
}

// --- one dashboard --------------------------------------------------------------------------------------------------

interface Filters {
  range: Range;
  scope: string;
  compare: boolean;
}

const REFRESH: [string, string][] = [
  ['0', 'Tắt'],
  ['60', 'Mỗi phút'],
  ['300', 'Mỗi 5 phút'],
  ['900', 'Mỗi 15 phút'],
  ['3600', 'Mỗi giờ'],
];

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** The page a widget's data lives on (report source → app area): a click on the widget outside "Sửa bảng" opens it. */
const SOURCE_PAGE: Record<string, string> = {
  contacts: 'contacts', opportunities: 'opportunities', tasks: 'tasks', appointments: 'calendars', messages: 'conversations', conversations: 'conversations',
  calls: 'calls', invoices: 'invoices', invoice_items: 'invoices', campaigns: 'campaigns', form_submissions: 'forms', attribution: 'attribution',
  affiliate_commissions: 'affiliates', course_enrollments: 'courses', subscriptions: 'invoices', tickets: 'tickets',
};

type Dialog = '' | 'share' | 'schedule' | 'add' | 'rename' | 'copy';

function DashView({ id }: { id: string }) {
  const { meta } = useReportMeta();
  const list = useDashboards();
  const [dash, setDash] = useState<Dash | null>(null);
  const [missing, setMissing] = useState(false);
  const [filters, setFilters] = useState<Filters>({ range: 'last_30_days', scope: 'location', compare: false });
  const [data, setData] = useState<Record<string, WidgetData>>({});
  const [loading, setLoading] = useState(false);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [edit, setEdit] = useState(false);
  const [tv, setTv] = useState(false);
  const [panel, setPanel] = useState(false);
  const [dialog, setDialog] = useState<Dialog>('');
  const tvRef = useRef<HTMLDivElement>(null);
  const renameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const d = await api.get<Dash>(`/api/reports/dashboards/${id}`).catch(() => null);
    if (!d) return setMissing(true);
    setDash(d);
    setFilters({ range: d.settings?.range ?? 'last_30_days', scope: d.settings?.scope ?? 'location', compare: !!d.settings?.compare });
  }, [id]);
  useEffect(() => void load(), [load]);

  const refresh = useCallback(async () => {
    if (!dash) return;
    setLoading(true);
    const qs = new URLSearchParams({ range: typeof filters.range === 'object' ? JSON.stringify(filters.range) : filters.range, scope: filters.scope });
    if (filters.compare) qs.set('compare', '1');
    try {
      const r = await api.get<{ widgets: WidgetData[] }>(`/api/reports/dashboards/${id}/data?${qs}`);
      setData(Object.fromEntries(r.widgets.map((w) => [w.id, w])));
      setUpdated(new Date());
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [dash?.id, dash?.updated_at, JSON.stringify(filters)]);
  useEffect(() => void refresh(), [refresh]);

  // Auto refresh; TV mode at least every minute.
  const every = tv ? Math.min(dash?.settings?.refresh || 60, 60) : dash?.settings?.refresh || 0;
  useEffect(() => {
    if (!every) return;
    const timer = setInterval(() => void refresh(), every * 1000);
    return () => clearInterval(timer);
  }, [every, refresh]);

  // TV mode = full screen; leaving full screen (Esc) ends it.
  useEffect(() => {
    if (!tv) return;
    void tvRef.current?.requestFullscreen?.().catch(() => {});
    const onFs = () => !document.fullscreenElement && setTv(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setTv(false);
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('keydown', onKey);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, [tv]);

  if (missing)
    return (
      <div className="s2-today r2 db2">
        <A to="reports/d" className="r2-back">
          <Icon name="back" size={15} /> Bảng tổng hợp
        </A>
        <p className="t2-empty">Bảng này không còn hoặc chưa được chia sẻ với bạn.</p>
      </div>
    );
  if (!dash || !meta) return <div className="s2-today r2 db2" aria-busy="true" />;

  const isDefault = list.data?.default_id === dash.id;
  const canEdit = !!dash.can_edit;
  const editing = edit && canEdit && !tv;
  const first = Object.values(data).find((w) => w.result)?.result;

  const saveWidgets = async (widgets: Widget[]) => {
    setDash({ ...dash, widgets });
    const r = await act(() => api.patch<Dash>(`/api/reports/dashboards/${dash.id}`, { widgets }));
    if (r) setDash(r);
  };
  const setFilter = (patch: Partial<Filters>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    if (canEdit) void api.patch(`/api/reports/dashboards/${dash.id}`, { settings: next }).catch(() => {});
  };
  const renameWidget = (wid: string, title: string) => {
    const widgets = dash.widgets.map((w) => (w.id === wid ? { ...w, title } : w));
    setDash({ ...dash, widgets });
    if (renameTimer.current) clearTimeout(renameTimer.current);
    renameTimer.current = setTimeout(() => void api.patch(`/api/reports/dashboards/${dash.id}`, { widgets }).catch(() => {}), 600);
  };
  const exportCsv = async (w: Widget) => {
    let config = w.config;
    if (!config && w.report_id) config = (await api.get<{ config: Widget['config'] }>(`/api/reports/library/${w.report_id}`)).config;
    if (!config) return;
    const query = { ...config.query, ...(config.fixed_range ? {} : { range: filters.range }), compare: filters.compare };
    await downloadCsv(w.title, query as Query, filters.scope);
  };
  const setDefault = async () => (await act(() => api.put('/api/reports/default', { dashboard_id: isDefault ? null : dash.id }), isDefault ? 'Đã bỏ bảng mặc định' : 'Đã đặt làm bảng mặc định')) && list.reload();

  const grid = (
    <Grid
      cells={dash.widgets}
      edit={editing}
      onChange={(cells) => void saveWidgets(cells)}
      render={(w, tools) => (
        <WidgetCard
          w={w}
          d={data[w.id]}
          tools={tools}
          edit={editing}
          loading={loading}
          onRename={(title) => renameWidget(w.id, title)}
          onRemove={() => void saveWidgets(dash.widgets.filter((x) => x.id !== w.id))}
          onCsv={() => void act(() => exportCsv(w), 'Đã tạo file CSV')}
          dashId={dash.id}
        />
      )}
    />
  );

  if (tv) {
    return (
      <div ref={tvRef} className="r2 db2 db2-tv">
        <header className="db2-tv-head">
          <h1>{dash.name}</h1>
          <span className="r2-muted">
            {first ? datesVi(first.range.dates) : ''}
            {updated ? ` · cập nhật ${hhmm(updated)}` : ''}
          </span>
          <button className="icon-btn" onClick={() => setTv(false)} aria-label="Thoát chế độ TV">
            ✕
          </button>
        </header>
        {grid}
      </div>
    );
  }

  const switcher = (list.data?.dashboards.length ?? 0) > 1 && (
    <details className="db2-sw">
      <summary aria-label="Chuyển sang bảng khác">
        <Icon name="down" size={18} />
      </summary>
      <div className="db2-sw-pop">
        {list.data!.dashboards.map((d) => (
          <A key={d.id} to={`reports/d/${d.id}`} className={d.id === dash.id ? 'on' : undefined}>
            {d.name}
          </A>
        ))}
        <A to="reports/d" className="db2-sw-all">
          Tất cả bảng
        </A>
      </div>
    </details>
  );

  return (
    <div className={`s2-today r2 db2${editing ? ' db2-editing' : ''}`}>
      <A to="reports/d" className="r2-back">
        <Icon name="back" size={15} /> Bảng tổng hợp
      </A>
      <header className="t2-head r2-head db2-head" data-tour="report-dash-head">
        <div>
          <h1 className="db2-title">
            <span>{dash.name}</span>
            {switcher}
          </h1>
          <p className="db2-sub">
            {first ? datesVi(first.range.dates) : ' '}
            {first?.previous && filters.compare ? ` · so với ${datesVi(first.previous.dates)}` : ''}
            {isDefault && <span className="db2-tag">Mặc định</span>}
            {dash.visibility !== 'private' && <span className="db2-tag">{VISIBLE[dash.visibility]}</span>}
            <button className="db2-refresh" onClick={() => void refresh()} aria-label="Tải lại số liệu" title="Tải lại số liệu" aria-busy={loading || undefined}>
              <Icon name="refresh" size={14} />
              {updated ? hhmm(updated) : ''}
            </button>
          </p>
        </div>
        <div className="t2-acts r2-acts">
          {editing ? (
            <>
              <button className="btn secondary" onClick={() => setDialog('add')}>
                <Icon name="plus" size={15} /> Thêm widget
              </button>
              <button className="btn" onClick={() => setEdit(false)}>
                <Icon name="ok" size={15} /> Xong
              </button>
            </>
          ) : (
            <>
              <RangeChooser value={filters.range} onChange={(range) => setFilter({ range })} />
              <button type="button" className={`btn secondary r2-loc${panel ? ' on' : ''}`} aria-expanded={panel} data-tour-holds={panel ? undefined : 'report-filters'} onClick={() => setPanel(!panel)}>
                <Icon name="filter" size={15} /> Lọc
              </button>
              {canEdit && (
                <button className="btn secondary" onClick={() => setEdit(true)}>
                  <Icon name="edit" size={15} /> Sửa bảng
                </button>
              )}
              <ActionMenu label="Thêm thao tác với bảng" holds="report-share report-schedule">
                <button className="btn secondary" data-tour="report-share" onClick={() => setDialog('share')}>
                  <Icon name="social" size={15} /> Chia sẻ
                </button>
                <button className="btn secondary" onClick={() => void setDefault()}>
                  <Icon name="pin" size={15} /> {isDefault ? 'Bỏ làm bảng mặc định' : 'Đặt làm bảng mặc định'}
                </button>
                <button className="btn secondary" data-tour="report-schedule" onClick={() => setDialog('schedule')}>
                  <Icon name="schedule" size={15} /> Gửi email định kỳ
                </button>
                <button className="btn secondary" onClick={() => setTv(true)}>
                  <Icon name="tv" size={15} /> Chế độ TV
                </button>
                <button className="btn secondary" onClick={() => window.print()}>
                  <Icon name="printer" size={15} /> Xuất PDF
                </button>
                {canEdit && (
                  <button className="btn secondary" onClick={() => setDialog('rename')}>
                    <Icon name="edit" size={15} /> Đổi tên
                  </button>
                )}
                <button className="btn secondary" onClick={() => setDialog('copy')}>
                  <Icon name="copy" size={15} /> Nhân bản
                </button>
                {(dash.is_owner || canEdit) && (
                  <button
                    className="btn secondary"
                    onClick={async () => {
                      if (!confirmAsk(`Xóa bảng “${dash.name}”?`)) return;
                      if (await act(() => api.del(`/api/reports/dashboards/${dash.id}`), 'Đã xóa bảng')) navigate('reports/d');
                    }}
                  >
                    <Icon name="trash" size={15} /> Xóa
                  </button>
                )}
              </ActionMenu>
            </>
          )}
        </div>
      </header>

      {panel && !editing && <FilterPanel f={filters} set={setFilter} meta={meta} dash={dash} onRefresh={(r) => setDash({ ...dash, settings: { ...dash.settings, refresh: r } })} />}
      {editing && (
        <p className="db2-hint">
          <span className="db2-wide">Kéo tay nắm để dời, kéo góc dưới phải để đổi cỡ. Bàn phím: mũi tên dời, Shift + mũi tên đổi cỡ.</span>
          <span className="db2-narrow">Dùng ↑ ↓ để đổi thứ tự.</span>
        </p>
      )}

      {dash.widgets.length ? (
        grid
      ) : (
        <section className="t2-sec db2-empty">
          <p className="t2-empty">Bảng này chưa có widget nào.</p>
          {canEdit && (
            <button className="btn" onClick={() => (setEdit(true), setDialog('add'))}>
              <Icon name="plus" size={15} /> Thêm widget
            </button>
          )}
        </section>
      )}

      {dialog === 'share' && <ShareDialog dash={dash} isDefault={isDefault} onClose={() => setDialog('')} onSaved={() => (void load(), list.reload())} onDefault={() => void setDefault()} />}
      {dialog === 'schedule' && <ScheduleDialog dash={dash} onClose={() => setDialog('')} />}
      {dialog === 'rename' && (
        <RenameDialog
          name={dash.name}
          onClose={() => setDialog('')}
          onSave={async (name) => {
            const r = await act(() => api.patch<Dash>(`/api/reports/dashboards/${dash.id}`, { name }), 'Đã đổi tên');
            if (r) (setDash(r), setDialog(''), list.reload());
          }}
        />
      )}
      {dialog === 'copy' && <NewDash copyOf={dash} onClose={() => setDialog('')} />}
      {dialog === 'add' && (
        <AddWidget
          dashId={dash.id}
          onClose={() => setDialog('')}
          onAdd={(w) => {
            setDialog('');
            void saveWidgets([...dash.widgets, { id: '', title: w.title, report_id: w.report_id, x: 0, y: bottom(dash.widgets), ...widgetSize(w.viz) }]);
          }}
        />
      )}
    </div>
  );
}

/** "Lọc": the full range list, the sub-account scope (agency), the comparison and the auto refresh. */
function FilterPanel({ f, set, meta, dash, onRefresh }: { f: Filters; set: (p: Partial<Filters>) => void; meta: Meta; dash: Dash; onRefresh: (r: number) => void }) {
  return (
    <div className="r2-filter" role="region" aria-label="Lọc" data-tour="report-filters">
      <div className="r2-filter-row">
        <Field label="Khoảng thời gian">
          <RangePicker value={f.range} onChange={(range) => set({ range })} ranges={meta.ranges} />
        </Field>
        {meta.canAgency && (
          <Field label="Tài khoản">
            <Select
              value={f.scope}
              onChange={(scope) => set({ scope })}
              options={[
                ['location', 'Chỉ tài khoản này'],
                ['all', 'Mọi tài khoản con (agency)'],
              ]}
            />
          </Field>
        )}
        {dash.can_edit && (
          <Field label="Tự làm mới">
            <Select
              value={String(dash.settings?.refresh ?? 0)}
              onChange={async (v) => {
                const r = await act(() => api.patch(`/api/reports/dashboards/${dash.id}`, { settings: { refresh: Number(v) } }));
                if (r) onRefresh(Number(v));
              }}
              options={REFRESH}
            />
          </Field>
        )}
        <Check checked={f.compare} onChange={(compare) => set({ compare })} label="So với kỳ trước" />
      </div>
    </div>
  );
}

// --- the grid -------------------------------------------------------------------------------------------------------

/**
 * 12 columns of rows that grow with the chosen font size (dashboards.css). In "Sửa bảng" a widget moves by its handle
 * and grows by its corner; arrow keys on the handle move it, with Shift they resize it. Below 640 px of width the widgets
 * stack in one column in reading order, and ▲ ▼ reorder them.
 */
function Grid({ cells, edit, onChange, render }: { cells: Widget[]; edit: boolean; onChange: (c: Widget[]) => void; render: (w: Widget, tools: ReactNode) => ReactNode }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [live, setLive] = useState<Widget[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const narrow = width > 0 && width < 640;
  const shown = live ?? cells;

  const unit = () => {
    const el = ref.current;
    if (!el) return { col: 1, row: 1 };
    const cs = getComputedStyle(el);
    const gap = parseFloat(cs.columnGap) || 0;
    const row = parseFloat(cs.gridAutoRows) || 76;
    return { col: (el.clientWidth - gap * (COLS - 1)) / COLS + gap, row: row + (parseFloat(cs.rowGap) || 0) };
  };

  const start = (e: React.PointerEvent, cell: Widget, mode: 'move' | 'size') => {
    if (!edit || narrow) return;
    e.preventDefault();
    const { col, row } = unit();
    const sx = e.clientX;
    const sy = e.clientY;
    let cur = cells;
    setActive(cell.id);
    const move = (ev: PointerEvent) => {
      const dx = Math.round((ev.clientX - sx) / col);
      const dy = Math.round((ev.clientY - sy) / row);
      cur = place(cells, mode === 'move' ? moved(cell, dx, dy) : resized(cell, dx, dy));
      setLive(cur);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setActive(null);
      setLive(null);
      if (JSON.stringify(cur) !== JSON.stringify(cells)) onChange(cur);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const key = (e: React.KeyboardEvent, cell: Widget) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (!d) return;
    e.preventDefault();
    onChange(place(cells, e.shiftKey ? resized(cell, d[0], d[1]) : moved(cell, d[0], d[1])));
  };

  if (narrow) {
    const order = reading(shown);
    return (
      <div ref={ref} className="db2-stack">
        {order.map((c, i) => (
          <div key={c.id || i} className={`db2-cell${c.config?.viz === 'kpi' ? ' kpi' : ''}`}>
            {render(
              c,
              edit ? (
                <span className="db2-steps">
                  <button type="button" className="icon-btn" disabled={i === 0} onClick={() => onChange(step(cells, c.id, -1))} aria-label={`Đưa “${c.title}” lên`}>
                    <Icon name="up" size={16} />
                  </button>
                  <button type="button" className="icon-btn" disabled={i === order.length - 1} onClick={() => onChange(step(cells, c.id, 1))} aria-label={`Đưa “${c.title}” xuống`}>
                    <Icon name="down" size={16} />
                  </button>
                </span>
              ) : null,
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div ref={ref} className={`db2-grid${edit ? ' edit' : ''}`}>
      {width > 0 &&
        shown.map((c, i) => (
          <div key={c.id || i} className={`db2-cell${active === c.id ? ' active' : ''}`} style={{ gridColumn: `${c.x + 1} / span ${c.w}`, gridRow: `${c.y + 1} / span ${c.h}` }}>
            {render(
              c,
              edit ? (
                <button type="button" className="db2-handle" aria-label={`Dời “${c.title}” (mũi tên: dời, Shift + mũi tên: đổi cỡ)`} onPointerDown={(e) => start(e, c, 'move')} onKeyDown={(e) => key(e, c)}>
                  <Icon name="grip" size={15} />
                </button>
              ) : null,
            )}
            {edit && <span className="db2-resize" onPointerDown={(e) => start(e, c, 'size')} aria-hidden="true" />}
          </div>
        ))}
    </div>
  );
}

// --- a widget -------------------------------------------------------------------------------------------------------

const fmtOf = (f?: string): Fmt => (f === 'money' || f === 'percent' || f === 'minutes' ? f : 'number');

function WidgetCard({ w, d, tools, edit, loading, onRename, onRemove, onCsv, dashId }: { w: Widget; d?: WidgetData; tools: ReactNode; edit: boolean; loading: boolean; onRename: (t: string) => void; onRemove: () => void; onCsv: () => void; dashId: string }) {
  const t = useT('reports');
  const [asTable, setAsTable] = useState(false);
  const viz = (d?.viz ?? w.config?.viz ?? 'table') as Viz;
  const r = useMemo(() => (d?.result ? localResult(d.result) : undefined), [d?.result]);
  const page = !edit && r ? SOURCE_PAGE[r.source.key] : undefined;
  const title = t(w.title);
  return (
    <div className={`db2-w${viz === 'kpi' ? ' kpi' : ''}${loading ? ' loading' : ''}${page ? ' tile-link' : ''}`} {...(page ? tileLink(page) : {})}>
      <div className="db2-w-head">
        {tools}
        {edit ? <input className="db2-w-title" value={w.title} onChange={(e) => onRename(e.target.value)} aria-label="Tên widget" /> : <h3 title={title}>{title}</h3>}
        {edit ? (
          <button type="button" className="icon-btn db2-x" onClick={onRemove} aria-label={`Xóa widget “${w.title}”`}>
            ✕
          </button>
        ) : (
          <ActionMenu label={`Thao tác với ${title}`}>
            {viz !== 'kpi' && viz !== 'table' && r && (
              <button className="btn secondary" onClick={() => setAsTable(!asTable)}>
                <Icon name={asTable ? 'vizBar' : 'vizTable'} size={15} /> {asTable ? 'Xem biểu đồ' : 'Xem dạng bảng'}
              </button>
            )}
            {w.config && (
              <button className="btn secondary" onClick={() => navigate(`reports/new?dashboard=${dashId}&widget=${w.id}`)}>
                <Icon name="edit" size={15} /> Sửa trong trình dựng
              </button>
            )}
            {w.report_id && !w.config && (
              <button className="btn secondary" onClick={() => navigate(`reports/r/${w.report_id}`)}>
                <Icon name="external" size={15} /> Mở báo cáo
              </button>
            )}
            <button className="btn secondary" onClick={onCsv}>
              <Icon name="csv" size={15} /> Xuất CSV
            </button>
          </ActionMenu>
        )}
      </div>
      <WidgetBody r={r} d={d} viz={viz} asTable={asTable} />
    </div>
  );
}

function WidgetBody({ r, d, viz, asTable }: { r?: ReportResult; d?: WidgetData; viz: Viz; asTable: boolean }) {
  if (!d) return <div className="db2-w-body r2-wait" aria-busy="true" />;
  if (d.error) return <p className="db2-err">{d.error}</p>;
  if (!r) return null;
  if (viz === 'kpi' && !r.dims.length) {
    const fmt = fmtOf(r.measures[0]?.format);
    return (
      <div className="db2-kpi">
        <b className="num">{fmtValue(r.totals.v[0], fmt)}</b>
        <span className="r2-kpi-d">{r.totals.p ? <Delta cur={r.totals.v[0]} prev={r.totals.p[0]} title={`Kỳ trước: ${fmtValue(r.totals.p[0], fmt)}`} /> : null}</span>
        <span className="db2-foot">{datesVi(r.range.dates)}</span>
      </div>
    );
  }
  return <ChartBody r={r} viz={viz} asTable={asTable} />;
}

/** A chart (or the table) at the height the widget leaves it – measured once mounted, so the chart fills its cell. The range
 * stands in the dashboard's head; only a key number repeats its dates. */
function ChartBody({ r, viz, asTable }: { r: ReportResult; viz: Viz; asTable: boolean }) {
  const [ref, height] = useHeight<HTMLDivElement>();
  return (
    <div className="db2-w-body" ref={ref}>
      {height > 0 && (viz === 'table' || asTable ? <DataTable r={r} /> : <ReportView r={r} viz={viz} height={height} />)}
    </div>
  );
}

/** A widget as a table: its groups and at most four figures (five columns), the rest of the rows scroll. */
function DataTable({ r }: { r: ReportResult }) {
  const dims = r.dims.slice(0, 1);
  const ms = r.measures.slice(0, 5 - dims.length);
  return (
    <div className="db2-table">
      <table className="t2-table r2-data">
        <thead>
          <tr>
            {dims.map((x) => (
              <th key={x.field}>{x.label}</th>
            ))}
            {ms.map((m) => (
              <th key={m.key} className="num">
                {m.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.rows.map((row, i) => (
            <tr key={i}>
              {dims.map((x, j) => (
                <td key={x.field}>{x.type === 'date' && row.k[j] ? bucketText(String(row.k[j])) : (row.l[j] ?? '—')}</td>
              ))}
              {ms.map((m, j) => (
                <td key={m.key} className="num">
                  {fmtValue(row.v[j], fmtOf(m.format))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {r.rows.length > 1 && (
          <tfoot>
            <tr>
              {dims.length > 0 && <td>Tổng</td>}
              {ms.map((m, j) => (
                <td key={m.key} className="num">
                  {fmtValue(r.totals.v[j], fmtOf(m.format))}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

// --- dialogs --------------------------------------------------------------------------------------------------------

function ShareDialog({ dash, isDefault, onClose, onSaved, onDefault }: { dash: Dash; isDefault: boolean; onClose: () => void; onSaved: () => void; onDefault: () => void }) {
  const [vis, setVis] = useState(dash.visibility);
  return (
    <Modal
      title="Chia sẻ bảng"
      onClose={onClose}
      footer={
        <button className="btn" disabled={!dash.is_owner} onClick={async () => (await act(() => api.patch(`/api/reports/dashboards/${dash.id}`, { visibility: vis }), 'Đã lưu quyền xem')) && (onSaved(), onClose())}>
          Lưu
        </button>
      }
    >
      <Field label="Ai được xem bảng này?" hint="Mỗi người chỉ thấy số liệu của những tài khoản và khu vực mình được quyền xem.">
        <Select value={vis} onChange={setVis} options={Object.entries(VISIBLE)} />
      </Field>
      {!dash.is_owner && <p className="r2-muted">Chỉ người tạo bảng mới đổi được quyền xem.</p>}
      <Check checked={isDefault} onChange={onDefault} label="Bảng mặc định của tôi (mở đầu tiên)" />
    </Modal>
  );
}

function ScheduleDialog({ dash, onClose }: { dash: Dash; onClose: () => void }) {
  const [s, setS] = useState({ frequency: 'weekly', weekday: '1', monthday: '1', hour: '8', recipients: '', range: '' });
  return (
    <PageSuspense>
      <ScheduleForm
        title={`Gửi email định kỳ: ${dash.name}`}
        s={s}
        setS={setS}
        onClose={onClose}
        onSave={async () => {
          const r = await act(() => api.post('/api/reports/schedules', { dashboard_id: dash.id, ...s, weekday: Number(s.weekday), monthday: Number(s.monthday), hour: Number(s.hour) }), 'Đã tạo lịch gửi');
          if (r) onClose();
        }}
      />
    </PageSuspense>
  );
}

function RenameDialog({ name, onClose, onSave }: { name: string; onClose: () => void; onSave: (n: string) => void }) {
  const [v, setV] = useState(name);
  return (
    <Modal
      title="Đổi tên bảng"
      onClose={onClose}
      footer={
        <button className="btn" disabled={!v.trim() || v === name} onClick={() => onSave(v.trim())}>
          Lưu
        </button>
      }
    >
      <Field label="Tên">
        <Input value={v} onChange={setV} autoFocus />
      </Field>
    </Modal>
  );
}

function AddWidget({ dashId, onClose, onAdd }: { dashId: string; onClose: () => void; onAdd: (w: { title: string; report_id: string; viz: Viz }) => void }) {
  const { data } = useLoad<{ id: string; name: string; description?: string; config: { viz: Viz; query: { source: string } } }[]>(() => api.get('/api/reports/library'), []);
  return (
    <Modal title="Thêm widget" onClose={onClose}>
      <button className="btn" onClick={() => navigate(`reports/new?dashboard=${dashId}`)}>
        <Icon name="vizBar" size={15} /> Dựng báo cáo mới
      </button>
      <h3 className="db2-pick-h">Từ thư viện báo cáo</h3>
      {!data ? (
        <div aria-busy="true" />
      ) : data.length ? (
        <ul className="db2-pick">
          {data.map((r) => (
            <li key={r.id} {...pressable(() => onAdd({ title: r.name, report_id: r.id, viz: r.config.viz }))}>
              <b>{r.name}</b>
              {r.description && <span className="r2-muted">{r.description}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="t2-empty">Chưa có báo cáo nào được lưu.</p>
      )}
    </Modal>
  );
}
