import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { singleBusiness } from '../single-business';
import { Icon } from '../icons';
import { PageSuspense, lazyPages } from '../lazy';
import { ActionMenu, Check, Field, Input, Modal, Select, Spinner, act, confirmAsk, navigate, useLoad } from '../ui';
import { fmtMoney } from '../i18n';
import { ReportView } from '../charts/ReportView';
import type { ReportResult, Viz } from '../charts/core';
import { RangePicker, downloadCsv, localResult, nextSlot, useReportMeta, widgetSize, type Filter, type Meta } from '../pages/ReportKit';
import { A } from './parts';
import { Delta, RangeChooser, RankList, TrendChart, fmtValue, runReport, type RunQuery } from './ReportParts';
import { datesVi, keepRange, savedRange } from './ReportsHome';
import { STANDARD, VISIBLE, bucketFor, setBuilderDraft, type Fmt, type Range, type Standard } from './reports-model';
import './reports.css';

/**
 * One report in shell v2: chart above, a table of at most five columns below (more behind "+"). The range sits at the top;
 * filters, the full range list, the comparison with the period before and the sub-account scope behind "Lọc"; export
 * (CSV, PDF), e-mail schedule, sharing, saving, adding to a dashboard and deleting behind ⋯.
 *   reports/s/<key>   a ready-made report (reports-model STANDARD) – trend of its first measure + breakdown by one field
 *   reports/s/staff, reports/s/payers   the 30-day tables of /api/reports/overview
 *   reports/r/<id>    a saved report of the library, drawn as saved (any of the eleven chart types)
 */

const { FilterRow } = lazyPages(() => import('../pages/ReportBuilder'), 'FilterRow');
const { ScheduleForm } = lazyPages(() => import('../pages/ReportDashboard'), 'ScheduleForm');

interface Saved {
  id: string;
  name: string;
  description: string;
  visibility: string;
  can_edit: boolean;
  config: { viz: Viz; query: RunQuery & { filters: Filter[] }; fixed_range?: boolean; title?: string };
}

export function ReportDetail({ kind, id }: { kind: 's' | 'r'; id: string }) {
  const { meta, error } = useReportMeta();
  if (kind === 's' && (id === 'staff' || id === 'payers')) return <OverviewReport which={id} />;
  if (error) return <Shell title="Báo cáo">{<p className="t2-empty">{error}</p>}</Shell>;
  if (!meta) return <div className="s2-today r2" aria-busy="true" />;
  if (kind === 's') {
    const std = STANDARD.find((s) => s.key === id);
    if (!std) return <Shell title="Báo cáo">{<p className="t2-empty">Không có báo cáo này.</p>}</Shell>;
    if (!meta.sources.some((s) => s.key === std.source)) return <Shell title={std.label}>{<p className="t2-empty">Bạn chưa có quyền xem phần này.</p>}</Shell>;
    return <StandardReport key={id} std={std} meta={meta} />;
  }
  return <SavedReport key={id} id={id} meta={meta} />;
}

function Shell({ title, sub, tools, children }: { title: string; sub?: React.ReactNode; tools?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="s2-today r2 r2-detail">
      <A to="reports" className="r2-back">
        <Icon name="back" size={15} /> Báo cáo
      </A>
      <header className="t2-head r2-head">
        <div>
          <h1>{title}</h1>
          {sub && <p>{sub}</p>}
        </div>
        {tools && <div className="t2-acts r2-acts">{tools}</div>}
      </header>
      {children}
    </div>
  );
}

// --- filters, range, comparison ("Lọc") -----------------------------------------------------------------------------------

interface View {
  range: Range;
  compare: boolean;
  scope: string;
  filters: Filter[];
}

function FilterPanel({ v, setV, meta, source }: { v: View; setV: (v: View) => void; meta: Meta; source: string }) {
  const src = meta.sources.find((s) => s.key === source);
  if (!src) return null;
  const first = src.fields[0];
  return (
    <div className="r2-filter" role="region" aria-label="Lọc">
      <div className="r2-filter-row">
        <Field label="Khoảng thời gian">
          <RangePicker value={v.range} onChange={(range) => setV({ ...v, range })} ranges={meta.ranges} />
        </Field>
        {meta.canAgency && !singleBusiness() && (
          <Field label="Tài khoản">
            <Select
              value={v.scope}
              onChange={(scope) => setV({ ...v, scope })}
              options={[
                ['location', 'Chỉ tài khoản này'],
                ['all', 'Mọi tài khoản con (agency)'],
              ]}
            />
          </Field>
        )}
        <Check checked={v.compare} onChange={(compare) => setV({ ...v, compare })} label="So với kỳ trước" />
      </div>
      <div className="r2-conds">
        <PageSuspense>
          {v.filters.map((f, i) => (
            <FilterRow
              key={i}
              src={src}
              f={f}
              scope={v.scope}
              ranges={meta.ranges}
              onChange={(nf) => setV({ ...v, filters: v.filters.map((x, j) => (j === i ? nf : x)) })}
              onRemove={() => setV({ ...v, filters: v.filters.filter((_, j) => j !== i) })}
            />
          ))}
        </PageSuspense>
        <button type="button" className="btn secondary" onClick={() => setV({ ...v, filters: [...v.filters, { field: first.key, op: first.ops[0], value: first.type === 'date' ? 'last_30_days' : undefined }] })}>
          <Icon name="plus" size={15} /> Thêm điều kiện
        </button>
      </div>
    </div>
  );
}

function LocButton({ open, setOpen, count }: { open: boolean; setOpen: (b: boolean) => void; count: number }) {
  return (
    <button type="button" className={`btn secondary r2-loc${open ? ' on' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
      <Icon name="filter" size={15} /> Lọc{count ? <span className="r2-count">{count}</span> : null}
    </button>
  );
}

// --- the menu (⋯) -------------------------------------------------------------------------------------------------------

type Dialog = '' | 'schedule' | 'share' | 'save' | 'dash';

function useMenu() {
  const [dialog, setDialog] = useState<Dialog>('');
  return { dialog, setDialog };
}

const printPage = () => window.print();

/** Saves a report config to the library and returns its id. */
async function saveToLibrary(name: string, config: Saved['config'], visibility = 'private', description = '') {
  const r = await act(() => api.post<{ id: string }>('/api/reports/library', { name, description, visibility, config }), 'Đã lưu báo cáo');
  return r?.id;
}

function ScheduleDialog({ reportId, name, onClose }: { reportId: () => Promise<string | undefined>; name: string; onClose: () => void }) {
  const [s, setS] = useState({ frequency: 'weekly', weekday: '1', monthday: '1', hour: '8', recipients: '', range: '' });
  return (
    <PageSuspense>
      <ScheduleForm
        title={`Gửi email định kỳ: ${name}`}
        s={s}
        setS={setS}
        onClose={onClose}
        onSave={async () => {
          const rid = await reportId();
          if (!rid) return;
          const r = await act(() => api.post('/api/reports/schedules', { report_id: rid, ...s, weekday: Number(s.weekday), monthday: Number(s.monthday), hour: Number(s.hour) }), 'Đã tạo lịch gửi');
          if (r) onClose();
        }}
      />
    </PageSuspense>
  );
}

function SaveDialog({ title, initial, onClose, onSave }: { title: string; initial: { name: string; visibility: string }; onClose: () => void; onSave: (v: { name: string; visibility: string; description: string }) => void }) {
  const [v, setV] = useState({ ...initial, description: '' });
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <button className="btn" disabled={!v.name.trim()} onClick={() => onSave(v)}>
          Lưu
        </button>
      }
    >
      <Field label="Tên">
        <Input value={v.name} onChange={(name) => setV({ ...v, name })} autoFocus />
      </Field>
      <Field label="Mô tả">
        <Input value={v.description} onChange={(description) => setV({ ...v, description })} />
      </Field>
      <Field label="Ai xem">
        <Select value={v.visibility} onChange={(visibility) => setV({ ...v, visibility })} options={Object.entries(VISIBLE)} />
      </Field>
    </Modal>
  );
}

function ShareDialog({ saved, onClose, onSaved }: { saved: Saved; onClose: () => void; onSaved: () => void }) {
  const [vis, setVis] = useState(saved.visibility);
  return (
    <Modal
      title="Chia sẻ"
      onClose={onClose}
      footer={
        <button className="btn" onClick={async () => (await act(() => api.patch(`/api/reports/library/${saved.id}`, { visibility: vis }), 'Đã lưu')) && (onSaved(), onClose())}>
          Lưu
        </button>
      }
    >
      <Field label="Ai được xem báo cáo này?" hint="Mỗi người chỉ thấy số liệu của tài khoản và khu vực họ được phép xem.">
        <Select value={vis} onChange={setVis} options={Object.entries(VISIBLE)} />
      </Field>
    </Modal>
  );
}

function DashDialog({ title, config, onClose }: { title: string; config: Saved['config']; onClose: () => void }) {
  const { data } = useLoad<{ dashboards: { id: string; name: string; can_edit?: boolean }[] }>(() => api.get('/api/reports/dashboards'), []);
  const mine = data?.dashboards.filter((d) => d.can_edit !== false) ?? [];
  const [target, setTarget] = useState('');
  const [name, setName] = useState('Bảng của tôi');
  const pick = target || mine[0]?.id || 'new';
  const add = async () => {
    let dashId = pick;
    if (pick === 'new') {
      const d = await act(() => api.post<{ id: string }>('/api/reports/dashboards', { name, widgets: [] }));
      if (!d) return;
      dashId = d.id;
    }
    const d = await api.get<{ widgets: { y: number; h: number }[] }>(`/api/reports/dashboards/${dashId}`);
    const widgets = [...d.widgets, { title, config, x: 0, y: nextSlot(d.widgets), ...widgetSize(config.viz) }];
    if (await act(() => api.patch(`/api/reports/dashboards/${dashId}`, { widgets }), 'Đã thêm vào bảng tổng hợp')) navigate(`reports/d/${dashId}`);
  };
  return (
    <Modal
      title="Thêm vào bảng tổng hợp"
      onClose={onClose}
      footer={
        <button className="btn" onClick={add} disabled={!data}>
          Thêm
        </button>
      }
    >
      {!data ? (
        <Spinner />
      ) : (
        <>
          <Field label="Bảng tổng hợp">
            <Select value={pick} onChange={setTarget} options={[...mine.map((d) => [d.id, d.name] as [string, string]), ['new', '+ Bảng mới']]} />
          </Field>
          {pick === 'new' && (
            <Field label="Tên bảng mới">
              <Input value={name} onChange={setName} />
            </Field>
          )}
        </>
      )}
    </Modal>
  );
}

// --- tables ---------------------------------------------------------------------------------------------------------------

const fmtOf = (f: string): Fmt => (f === 'money' || f === 'percent' || f === 'minutes' ? f : 'number');

/** The rows of a result: the groups, the measures, with the period before its own column and the change. At most five
 * columns are shown until "+" opens the rest. */
function ResultTable({ r, compare, names }: { r: ReportResult; compare: boolean; names?: string[] }) {
  const [all, setAll] = useState(false);
  // A previous value per row only means something for groups that are not time buckets.
  const cmp = compare && !!r.previous && r.dims[0]?.type !== 'date' && r.rows.some((x) => x.p);
  type R = ReportResult['rows'][number];
  type Col = { label: string; num?: boolean; cell: (row: R) => React.ReactNode; total: React.ReactNode };
  const cols: Col[] = [
    ...r.dims.map((d, i) => ({ label: d.label, cell: (row: R) => row.l[i], total: i ? '' : 'Tổng' })),
    ...r.measures.map((m, i) => ({ label: names?.[i] ?? m.label, num: true, cell: (row: R) => fmtValue(row.v[i], fmtOf(m.format)), total: fmtValue(r.totals.v[i], fmtOf(m.format)) })),
  ];
  if (cmp) {
    const f = fmtOf(r.measures[0].format);
    cols.splice(
      r.dims.length + 1,
      0,
      { label: 'Kỳ trước', num: true, cell: (row) => fmtValue(row.p?.[0], f), total: fmtValue(r.totals.p?.[0], f) },
      { label: '±', num: true, cell: (row) => <Delta cur={row.v[0]} prev={row.p?.[0]} />, total: <Delta cur={r.totals.v[0]} prev={r.totals.p?.[0]} /> },
    );
  }
  if (!r.dims.length) {
    return (
      <div className="r2-totals">
        {r.measures.map((m, i) => (
          <div key={m.key}>
            <span>{m.label}</span>
            <b className="num">{fmtValue(r.totals.v[i], fmtOf(m.format))}</b>
            {compare && r.totals.p ? <Delta cur={r.totals.v[i]} prev={r.totals.p[i]} /> : null}
          </div>
        ))}
      </div>
    );
  }
  const shown = all ? cols : cols.slice(0, 5);
  const rows = r.rows.filter((x) => r.dims[0]?.type !== 'date' || x.v.some((v) => v));
  return (
    <div className="r2-scroll">
      <table className="t2-table r2-table r2-data">
        <thead>
          <tr>
            {shown.map((c, i) => (
              <th key={i} className={c.num ? 'num' : undefined}>
                {c.label}
              </th>
            ))}
            {cols.length > 5 && (
              <th className="r2-act">
                <button type="button" className="icon-btn" onClick={() => setAll(!all)} aria-label={all ? 'Bớt cột' : `Thêm ${cols.length - 5} cột`} title={all ? 'Bớt cột' : `Thêm ${cols.length - 5} cột`}>
                  <Icon name={all ? 'minimize' : 'plus'} size={15} />
                </button>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri}>
              {shown.map((c, i) => (
                <td key={i} className={c.num ? 'num' : undefined}>
                  {c.cell(row)}
                </td>
              ))}
              {cols.length > 5 && <td />}
            </tr>
          ))}
        </tbody>
        {r.dims.length === 1 && rows.length > 1 && (
          <tfoot>
            <tr>
              {shown.map((c, i) => (
                <td key={i} className={c.num ? 'num' : undefined}>
                  {c.total}
                </td>
              ))}
              {cols.length > 5 && <td />}
            </tr>
          </tfoot>
        )}
      </table>
      {!rows.length && <p className="t2-empty">Không có số liệu trong khoảng này.</p>}
    </div>
  );
}

// --- a ready-made report --------------------------------------------------------------------------------------------------

function StandardReport({ std, meta }: { std: Standard; meta: Meta }) {
  const [v, setV0] = useState<View>({ range: savedRange(), compare: true, scope: 'location', filters: [] });
  const setV = (n: View) => (setV0(n), keepRange(n.range));
  const [open, setOpen] = useState(false);
  const { dialog, setDialog } = useMenu();
  const [trend, setTrend] = useState<ReportResult | null>(null);
  const [table, setTable] = useState<ReportResult | null>(null);
  const [err, setErr] = useState('');
  const src = meta.sources.find((s) => s.key === std.source)!;
  const date = std.date ?? src.dateField;
  const bucket = bucketFor(v.range);
  const filters = v.filters.filter((f) => f.field);
  const tb = std.table;
  const breakdown: RunQuery = tb
    ? { source: tb.source, measures: tb.measures, group_by: [tb.dim], filters: (tb.filters ?? []) as Filter[], date_field: tb.date, range: v.range, compare: v.compare }
    : { source: std.source, measures: std.measures, group_by: [std.dim], filters, date_field: date, range: v.range, compare: v.compare };
  const trendQ: RunQuery = { source: std.source, measures: [std.measures[0]], group_by: [`${date}:${bucket}`], filters, date_field: date, range: v.range };
  useEffect(() => {
    let live = true;
    setErr('');
    const t = setTimeout(() => {
      void Promise.all([runReport(trendQ, v.scope), runReport(breakdown, v.scope)])
        .then(([a, b]) => live && (setTrend(localResult(a)), setTable(localResult(b))))
        .catch((e) => live && setErr((e as Error).message));
    }, 250);
    return () => (clearTimeout(t), void (live = false));
  }, [JSON.stringify(v), bucket]);
  const config: Saved['config'] = { viz: 'bar', query: { ...breakdown, filters } as Saved['config']['query'] };
  const shown = table ?? null;
  const keys = trend?.axis?.map((a) => a.k) ?? [];
  const by = new Map((trend?.rows ?? []).map((x) => [String(x.k[0]), x.v[0]]));

  return (
    <Shell
      title={std.label}
      sub={shown ? `${datesVi(shown.range.dates)}${shown.previous && v.compare ? ` · so với ${datesVi(shown.previous.dates)}` : ''}` : ' '}
      tools={
        <>
          <RangeChooser value={v.range} onChange={(range) => setV({ ...v, range })} />
          <LocButton open={open} setOpen={setOpen} count={filters.length} />
          <ActionMenu label="Thêm thao tác">
            <button className="btn secondary" onClick={() => (setBuilderDraft({ config, title: std.label }), navigate('reports/new'))}>
              <Icon name="edit" size={15} /> Sửa trong trình dựng
            </button>
            <button className="btn secondary" onClick={() => act(() => downloadCsv(std.label, breakdown as never, v.scope), 'Đã tạo file CSV')}>
              <Icon name="csv" size={15} /> Xuất CSV
            </button>
            <button className="btn secondary" onClick={printPage}>
              <Icon name="printer" size={15} /> Xuất PDF
            </button>
            <button className="btn secondary" onClick={() => setDialog('schedule')}>
              <Icon name="schedule" size={15} /> Gửi email định kỳ
            </button>
            <button className="btn secondary" onClick={() => setDialog('save')}>
              <Icon name="bookmark" size={15} /> Lưu vào thư viện
            </button>
            <button className="btn secondary" onClick={() => setDialog('dash')}>
              <Icon name="grid" size={15} /> Thêm vào bảng tổng hợp
            </button>
          </ActionMenu>
        </>
      }
    >
      {open && <FilterPanel v={v} setV={setV} meta={meta} source={std.source} />}
      {err ? (
        <p className="t2-empty">{err}</p>
      ) : (
        <>
          <section className="t2-sec r2-main">
            <div className="t2-sech">
              <h2>
                {trend?.measures[0]?.label ?? ''} theo {bucket === 'day' ? 'ngày' : bucket === 'week' ? 'tuần' : 'tháng'}
              </h2>
            </div>
            {trend ? <TrendChart keys={keys} values={keys.map((k) => by.get(k) ?? 0)} fmt={std.fmts[0]} label={std.label} /> : <div className="r2-trend r2-wait" aria-busy="true" />}
          </section>
          <section className="t2-sec">
            <div className="t2-sech">
              <h2>{std.by}</h2>
            </div>
            {shown ? <ResultTable r={shown} compare={v.compare} names={std.cols} /> : null}
          </section>
        </>
      )}
      {dialog === 'schedule' && <ScheduleDialog name={std.label} reportId={() => saveToLibrary(std.label, config)} onClose={() => setDialog('')} />}
      {dialog === 'save' && (
        <SaveDialog
          title="Lưu vào thư viện"
          initial={{ name: std.label, visibility: 'private' }}
          onClose={() => setDialog('')}
          onSave={async (x) => {
            const rid = await saveToLibrary(x.name, config, x.visibility, x.description);
            if (rid) navigate(`reports/r/${rid}`);
          }}
        />
      )}
      {dialog === 'dash' && <DashDialog title={std.label} config={config} onClose={() => setDialog('')} />}
    </Shell>
  );
}

// --- a saved report -------------------------------------------------------------------------------------------------------

function SavedReport({ id, meta }: { id: string; meta: Meta }) {
  const { data: saved, reload, error } = useLoad<Saved>(() => api.get(`/api/reports/library/${id}`), [id]);
  if (error) return <Shell title="Báo cáo">{<p className="t2-empty">Báo cáo này không còn hoặc chưa được chia sẻ với bạn.</p>}</Shell>;
  if (!saved) return <div className="s2-today r2" aria-busy="true" />;
  return <SavedView saved={saved} meta={meta} reload={reload} />;
}

function SavedView({ saved, meta, reload }: { saved: Saved; meta: Meta; reload: () => void }) {
  const q = saved.config.query;
  const [v, setV] = useState<View>({ range: q.range ?? 'last_30_days', compare: !!q.compare, scope: 'location', filters: q.filters ?? [] });
  const [open, setOpen] = useState(false);
  const [asTable, setAsTable] = useState(false);
  const { dialog, setDialog } = useMenu();
  const [res, setRes] = useState<ReportResult | null>(null);
  const [err, setErr] = useState('');
  const query = { ...q, filters: v.filters.filter((f) => f.field), range: v.range, compare: v.compare };
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      void runReport(query, v.scope)
        .then((r) => live && (setRes(r), setErr('')))
        .catch((e) => live && setErr((e as Error).message));
    }, 250);
    return () => (clearTimeout(t), void (live = false));
  }, [JSON.stringify(v)]);
  const shown = useMemo(() => res && localResult(res), [res]);
  const viz = saved.config.viz;
  const config = { ...saved.config, query };
  const src = meta.sources.find((s) => s.key === q.source);

  return (
    <Shell
      title={saved.name}
      sub={shown ? `${src?.label ?? ''} · ${datesVi(shown.range.dates)}${shown.previous && v.compare ? ` · so với ${datesVi(shown.previous.dates)}` : ''}` : ' '}
      tools={
        <>
          <RangeChooser value={v.range} onChange={(range) => setV({ ...v, range })} />
          <LocButton open={open} setOpen={setOpen} count={v.filters.length} />
          <ActionMenu label="Thêm thao tác">
            <button className="btn secondary" onClick={() => navigate(`reports/new/${saved.id}`)}>
              <Icon name="edit" size={15} /> Sửa trong trình dựng
            </button>
            {viz !== 'table' && viz !== 'kpi' && (
              <button className="btn secondary" onClick={() => setAsTable(!asTable)}>
                <Icon name={asTable ? 'vizBar' : 'vizTable'} size={15} /> {asTable ? 'Xem biểu đồ' : 'Chỉ xem bảng'}
              </button>
            )}
            <button className="btn secondary" onClick={() => act(() => downloadCsv(saved.name, query as never, v.scope), 'Đã tạo file CSV')}>
              <Icon name="csv" size={15} /> Xuất CSV
            </button>
            <button className="btn secondary" onClick={printPage}>
              <Icon name="printer" size={15} /> Xuất PDF
            </button>
            <button className="btn secondary" onClick={() => setDialog('schedule')}>
              <Icon name="schedule" size={15} /> Gửi email định kỳ
            </button>
            {saved.can_edit && (
              <button className="btn secondary" onClick={() => setDialog('share')}>
                <Icon name="social" size={15} /> Chia sẻ
              </button>
            )}
            <button className="btn secondary" onClick={() => setDialog('save')}>
              <Icon name="copy" size={15} /> Lưu bản sao
            </button>
            <button className="btn secondary" onClick={() => setDialog('dash')}>
              <Icon name="grid" size={15} /> Thêm vào bảng tổng hợp
            </button>
            {saved.can_edit && (
              <button
                className="btn secondary"
                onClick={async () => {
                  if (!confirmAsk(`Xóa báo cáo “${saved.name}”?`)) return;
                  if (await act(() => api.del(`/api/reports/library/${saved.id}`), 'Đã xóa')) navigate('reports');
                }}
              >
                <Icon name="trash" size={15} /> Xóa
              </button>
            )}
          </ActionMenu>
        </>
      }
    >
      {open && <FilterPanel v={v} setV={setV} meta={meta} source={q.source} />}
      {saved.description && <p className="r2-desc">{saved.description}</p>}
      {err ? (
        <p className="t2-empty">{err}</p>
      ) : !shown ? (
        <div className="r2-trend r2-wait" aria-busy="true" />
      ) : (
        <>
          {!asTable && viz !== 'table' && (
            <section className="t2-sec r2-main r2-viz">
              <ReportView r={shown} viz={viz} height={viz === 'kpi' ? 140 : 320} />
            </section>
          )}
          <section className="t2-sec">
            <ResultTable r={shown} compare={v.compare} />
          </section>
        </>
      )}
      {dialog === 'schedule' && <ScheduleDialog name={saved.name} reportId={async () => saved.id} onClose={() => setDialog('')} />}
      {dialog === 'share' && <ShareDialog saved={saved} onClose={() => setDialog('')} onSaved={reload} />}
      {dialog === 'save' && (
        <SaveDialog
          title="Lưu bản sao"
          initial={{ name: `${saved.name} (bản sao)`, visibility: 'private' }}
          onClose={() => setDialog('')}
          onSave={async (x) => {
            const rid = await saveToLibrary(x.name, config, x.visibility, x.description);
            if (rid) navigate(`reports/r/${rid}`);
          }}
        />
      )}
      {dialog === 'dash' && <DashDialog title={saved.name} config={config} onClose={() => setDialog('')} />}
    </Shell>
  );
}

// --- the two 30-day reports of the overview -------------------------------------------------------------------------------

interface Overview {
  revenue: { currency: string; list: { label: string; n: number }[] } | null;
  staff: { id: string; name: string; replied: number | null; appointments: number | null; won: number | null; won_value: { currency: string; cents: number } | null }[] | null;
}

function OverviewReport({ which }: { which: 'staff' | 'payers' }) {
  const { data } = useLoad<Overview>(() => api.get('/api/reports/overview'), []);
  const title = which === 'staff' ? 'Nhân viên' : 'Khách trả nhiều nhất';
  const num = (n: number | null) => (n ?? 0).toLocaleString('vi-VN');
  const show = (k: 'replied' | 'appointments' | 'won' | 'won_value') => !!data?.staff?.some((s) => s[k] !== null);
  return (
    <Shell
      title={title}
      sub="30 ngày qua"
      tools={
        <button type="button" className="btn secondary" onClick={printPage}>
          <Icon name="printer" size={15} /> Xuất PDF
        </button>
      }
    >
      {!data ? (
        <div className="r2-trend r2-wait" aria-busy="true" />
      ) : which === 'payers' ? (
        data.revenue ? (
          <section className="t2-sec">
            <RankList rows={data.revenue.list.map((r) => ({ label: r.label, n: r.n / 100 }))} fmt="money" empty="Chưa có khoản thu nào trong 30 ngày." />
          </section>
        ) : (
          <p className="t2-empty">Bạn chưa có quyền xem doanh thu.</p>
        )
      ) : data.staff?.length ? (
        <section className="t2-sec">
          <div className="r2-scroll">
            <table className="t2-table r2-table r2-data">
              <thead>
                <tr>
                  <th>Nhân viên</th>
                  {show('replied') && <th className="num">Khách đã trả lời</th>}
                  {show('appointments') && <th className="num">Lịch hẹn</th>}
                  {show('won') && <th className="num">Cơ hội thắng</th>}
                  {show('won_value') && <th className="num">Giá trị thắng</th>}
                </tr>
              </thead>
              <tbody>
                {data.staff.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    {show('replied') && <td className="num">{num(s.replied)}</td>}
                    {show('appointments') && <td className="num">{num(s.appointments)}</td>}
                    {show('won') && <td className="num">{num(s.won)}</td>}
                    {show('won_value') && <td className="num">{s.won_value ? fmtMoney(s.won_value.cents, s.won_value.currency, { maximumFractionDigits: 0 }) : '—'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <p className="t2-empty">Chưa có việc nào ghi tên nhân viên trong 30 ngày. Hãy giao khách, lịch hẹn và cơ hội cho từng người để xem ở đây.</p>
      )}
    </Shell>
  );
}
