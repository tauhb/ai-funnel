import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { PageSuspense, lazyPages } from '../lazy';
import { ActionMenu, Field, Input, Modal, Select, act, confirmAsk, navigate, pressable, useLoad } from '../ui';
import type { ReportResult } from '../charts/core';
import { A, dayMonth } from './parts';
import { Delta, RangeChooser, TrendChart, fmtValue, runReport } from './ReportParts';
import { KPIS, OVERVIEW_REPORTS, STANDARD, VISIBLE, bucketFor, scheduleText, type Kpi, type Range } from './reports-model';
import './reports.css';

/**
 * Báo cáo of shell v2: three blocks – the key numbers of the chosen range (with the change against the period before),
 * one chart of the number picked, and the list of reports, dashboards and e-mail schedules. Everything else stays one
 * click away: a report opens at `reports/s/<key>` or `reports/r/<id>` (ReportDetail), the builder at `reports/new`, a
 * dashboard and the templates on the classic page (`reports/d/<id>`, `reports/templates`), Living Boards at `boards`.
 */

const { ScheduleForm } = lazyPages(() => import('../pages/ReportDashboard'), 'ScheduleForm');

const RANGE_KEY = 'pghl.r2.range';
export function savedRange(): Range {
  try {
    const v = JSON.parse(sessionStorage.getItem(RANGE_KEY) ?? 'null');
    if (typeof v === 'string' || (v && typeof v.from === 'string')) return v;
  } catch {
    /* storage blocked */
  }
  return 'last_30_days';
}
export function keepRange(r: Range) {
  try {
    sessionStorage.setItem(RANGE_KEY, JSON.stringify(r));
  } catch {
    /* storage blocked */
  }
}

interface KpiData {
  kpi: Kpi;
  cur: number | null;
  prev: number | null;
}

function useKpis(range: Range) {
  const [list, setList] = useState<KpiData[] | null>(null);
  const [dates, setDates] = useState<{ cur: string; prev: string } | null>(null);
  useEffect(() => {
    let live = true;
    setList(null);
    void Promise.all(
      KPIS.map((kpi) =>
        runReport({ source: kpi.source, measures: [kpi.measure], group_by: [], filters: [], date_field: kpi.date, range, compare: true })
          .then((r) => ({ kpi, r }))
          .catch(() => null),
      ),
    ).then((all) => {
      if (!live) return;
      const ok = all.filter((x): x is { kpi: Kpi; r: ReportResult } => !!x);
      setList(ok.map(({ kpi, r }) => ({ kpi, cur: r.totals.v[0] ?? 0, prev: r.totals.p?.[0] ?? null })));
      const first = ok[0]?.r;
      setDates(first ? { cur: datesVi(first.range.dates), prev: first.previous ? datesVi(first.previous.dates) : '' } : null);
    });
    return () => void (live = false);
  }, [JSON.stringify(range)]);
  return { list, dates };
}

/** "01.11.2026 – 30.11.2026" (the engine's) as "01/11 – 30/11". */
export const datesVi = (s: string) => s.replace(/\b(\d{2})[./](\d{2})[./]\d{4}\b/g, '$1/$2');

function Trend({ kpi, range }: { kpi: Kpi; range: Range }) {
  const [r, setR] = useState<ReportResult | null>(null);
  const bucket = bucketFor(range);
  useEffect(() => {
    let live = true;
    setR(null);
    void runReport({ source: kpi.source, measures: [kpi.measure], group_by: [`${kpi.date ?? defaultDate(kpi.source)}:${bucket}`], filters: [], date_field: kpi.date, range })
      .then((x) => live && setR(x))
      .catch(() => undefined);
    return () => void (live = false);
  }, [kpi.key, JSON.stringify(range)]);
  if (!r) return <div className="r2-trend r2-wait" aria-busy="true" />;
  const keys = r.axis?.map((a) => a.k) ?? r.rows.map((x) => String(x.k[0]));
  const by = new Map(r.rows.map((x) => [String(x.k[0]), x.v[0]]));
  return <TrendChart keys={keys} values={keys.map((k) => by.get(k) ?? 0)} fmt={kpi.fmt} label={kpi.label} />;
}

/** The date field a source counts by when a key number names none (report-sources.ts). */
const defaultDate = (source: string) => ({ appointments: 'start_at', calls: 'started_at', invoices: 'issued_at' })[source] ?? 'created_at';

type Tab = 'reports' | 'dashboards' | 'schedules';

export function ReportsHome() {
  const [range, setRangeState] = useState<Range>(savedRange);
  const setRange = (r: Range) => (setRangeState(r), keepRange(r));
  const { list, dates } = useKpis(range);
  const [pick, setPick] = useState('revenue');
  const [tab, setTab] = useState<Tab>('reports');
  const kpi = list?.find((k) => k.kpi.key === pick)?.kpi ?? list?.[0]?.kpi;
  const bucket = bucketFor(range);

  return (
    <div className="s2-today r2">
      <header className="t2-head r2-head">
        <div>
          <h1>Báo cáo</h1>
          <p>{dates ? `${dates.cur}${dates.prev ? ` · so với ${dates.prev}` : ''}` : ' '}</p>
        </div>
        <div className="t2-acts r2-acts">
          <RangeChooser value={range} onChange={setRange} />
          <A to="reports/new" className="btn">
            Tạo báo cáo
          </A>
        </div>
      </header>

      {/* 1 – key numbers */}
      <div className="r2-kpis" role="tablist" aria-label="Số liệu chính">
        {(list ?? KPIS.map((k) => ({ kpi: k, cur: null, prev: null }))).map(({ kpi: k, cur, prev }) => (
          <button key={k.key} type="button" role="tab" aria-selected={kpi?.key === k.key} className="r2-kpi" onClick={() => setPick(k.key)} aria-busy={!list || undefined}>
            <span className="r2-kpi-l">{k.label}</span>
            <b className="num">{list ? fmtValue(cur, k.fmt) : '…'}</b>
            <span className="r2-kpi-d">{list ? <Delta cur={cur} prev={prev} down={k.down} /> : null}</span>
          </button>
        ))}
      </div>

      {/* 2 – the chart of the picked number */}
      {kpi && (
        <section className="t2-sec r2-main">
          <div className="t2-sech">
            <h2>
              {kpi.label} theo {bucket === 'day' ? 'ngày' : bucket === 'week' ? 'tuần' : 'tháng'}
            </h2>
            <A to={`reports/s/${kpi.report}`}>Xem báo cáo</A>
          </div>
          <Trend kpi={kpi} range={range} />
        </section>
      )}

      {/* 3 – reports, dashboards, schedules */}
      <section className="t2-sec r2-lists">
        <div className="c2-bar r2-bar">
          <div className="c2-tabs" role="tablist" aria-label="Danh sách" data-tour="reports-tabs">
            {(
              [
                ['reports', 'Báo cáo'],
                ['dashboards', 'Bảng tổng hợp'],
                ['schedules', 'Gửi định kỳ'],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {tab === 'reports' && <ReportList />}
        {tab === 'dashboards' && <DashboardList />}
        {tab === 'schedules' && <ScheduleList />}
      </section>
    </div>
  );
}

// --- the lists ------------------------------------------------------------------------------------------------------------

interface Saved {
  id: string;
  name: string;
  description: string;
  visibility: string;
  updated_at: string;
  can_edit: boolean;
  config: { viz: string; query: { source: string } };
}

function ReportList() {
  const { data, reload } = useLoad<Saved[]>(() => api.get('/api/reports/library'), []);
  const rows = [
    ...STANDARD.map((s) => ({ key: `s/${s.key}`, icon: s.icon, name: s.label, kind: 'Có sẵn', vis: '', at: '', saved: null as Saved | null })),
    ...OVERVIEW_REPORTS.map(([k, label, icon]) => ({ key: `s/${k}`, icon, name: label, kind: 'Có sẵn · 30 ngày', vis: '', at: '', saved: null as Saved | null })),
    ...(data ?? []).map((r) => ({ key: `r/${r.id}`, icon: 'bookmark' as const, name: r.name, kind: 'Đã lưu', vis: VISIBLE[r.visibility] ?? '', at: r.updated_at, saved: r })),
  ];
  return (
    <div className="r2-list">
      <table className="t2-table r2-table">
        <thead>
          <tr>
            <th>Tên</th>
            <th className="t2-hm">Loại</th>
            <th className="t2-hm">Ai xem</th>
            <th className="t2-hm">Sửa lần cuối</th>
            <th className="r2-act">
              <span className="sr-only">Thao tác</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="r2-row" {...pressable(() => navigate(`reports/${r.key}`))}>
              <td>
                <span className="r2-name">
                  <Icon name={r.icon} size={16} />
                  {r.name}
                </span>
              </td>
              <td className="t2-hm r2-muted">{r.kind}</td>
              <td className="t2-hm r2-muted">{r.vis || '—'}</td>
              <td className="t2-hm r2-muted">{r.at ? dayMonth(r.at) : '—'}</td>
              <td className="r2-act" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                {r.saved?.can_edit && (
                  <ActionMenu label={`Thao tác với ${r.name}`}>
                    <button className="btn secondary" onClick={() => navigate(`reports/new/${r.saved!.id}`)}>
                      Sửa trong trình dựng
                    </button>
                    <button className="btn secondary" onClick={async () => confirmAsk(`Xóa báo cáo “${r.name}”?`) && (await act(() => api.del(`/api/reports/library/${r.saved!.id}`), 'Đã xóa')) && reload()}>
                      Xóa
                    </button>
                  </ActionMenu>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface Dash {
  id: string;
  name: string;
  visibility: string;
  updated_at: string;
  widgets?: unknown[];
  widget_count?: number;
}

function DashboardList() {
  const { data } = useLoad<{ dashboards: Dash[]; default_id: string | null }>(() => api.get('/api/reports/dashboards'), []);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <div className="r2-tools">
        <button className="btn secondary" onClick={() => setCreating(true)}>
          <Icon name="plus" size={15} /> Bảng mới
        </button>
        <A to="reports/templates" className="btn secondary">
          <Icon name="layers" size={15} /> Từ mẫu
        </A>
        <A to="boards" className="btn secondary">
          <Icon name="boards" size={15} /> Bảng làm việc
        </A>
      </div>
      {!data ? null : data.dashboards.length ? (
        <div className="r2-list">
          <table className="t2-table r2-table">
            <thead>
              <tr>
                <th>Tên</th>
                <th className="t2-hm">Ai xem</th>
                <th className="t2-hm">Sửa lần cuối</th>
              </tr>
            </thead>
            <tbody>
              {data.dashboards.map((d) => (
                <tr key={d.id} className="r2-row" {...pressable(() => navigate(`reports/d/${d.id}`))}>
                  <td>
                    <span className="r2-name">
                      <Icon name="grid" size={16} />
                      {d.name}
                      {data.default_id === d.id && <span className="t2-st r2-tag">Mặc định</span>}
                    </span>
                  </td>
                  <td className="t2-hm r2-muted">{VISIBLE[d.visibility] ?? '—'}</td>
                  <td className="t2-hm r2-muted">{dayMonth(d.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="t2-empty">Chưa có bảng tổng hợp nào. Tạo từ mẫu chỉ với một nhấp.</p>
      )}
      {creating && <NewDashboard onClose={() => setCreating(false)} />}
    </>
  );
}

function NewDashboard({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState('private');
  return (
    <Modal
      title="Bảng tổng hợp mới"
      onClose={onClose}
      footer={
        <button
          className="btn"
          disabled={!name.trim()}
          onClick={async () => {
            const r = await act(() => api.post<{ id: string }>('/api/reports/dashboards', { name, visibility, widgets: [] }));
            if (r) navigate(`reports/d/${r.id}`);
          }}
        >
          Tạo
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

interface Schedule {
  id: string;
  target_name: string;
  frequency: string;
  weekday: number;
  monthday: number;
  hour: number;
  recipients: string[];
  range: string;
  active: number;
  next_at: string;
  last_sent_at: string | null;
}

function ScheduleList() {
  const { data, reload } = useLoad<Schedule[]>(() => api.get('/api/reports/schedules'), []);
  const [editing, setEditing] = useState<any>(null);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  if (!data) return null;
  return (
    <>
      {data.length ? (
        <div className="r2-list">
          <table className="t2-table r2-table">
            <thead>
              <tr>
                <th>Báo cáo</th>
                <th>Khi nào</th>
                <th className="t2-hm">Người nhận</th>
                <th className="t2-hm">Lần gửi gần nhất</th>
                <th className="r2-act">
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((s) => (
                <tr key={s.id} className={s.active ? '' : 'r2-off'}>
                  <td>
                    <span className="r2-name">
                      <Icon name="schedule" size={16} />
                      {s.target_name}
                      {!s.active && <span className="t2-st r2-tag">Tạm dừng</span>}
                    </span>
                  </td>
                  <td className="r2-muted">{scheduleText(s)}</td>
                  <td className="t2-hm r2-muted r2-clip">{s.recipients.join(', ')}</td>
                  <td className="t2-hm r2-muted">{s.last_sent_at ? dayMonth(s.last_sent_at) : '—'}</td>
                  <td className="r2-act">
                    <ActionMenu label={`Thao tác với ${s.target_name}`}>
                      <button className="btn secondary" onClick={async () => setPreview(await api.get(`/api/reports/schedules/${s.id}/preview`).catch((e) => (void act(() => Promise.reject(e)), null)))}>
                        Xem trước
                      </button>
                      <button className="btn secondary" onClick={async () => (await act(() => api.post(`/api/reports/schedules/${s.id}/send`), 'Đã gửi')) && reload()}>
                        Gửi ngay
                      </button>
                      <button className="btn secondary" onClick={() => setEditing({ ...s, weekday: String(s.weekday), monthday: String(s.monthday), hour: String(s.hour), recipients: s.recipients.join(', ') })}>
                        Sửa
                      </button>
                      <button className="btn secondary" onClick={async () => (await act(() => api.patch(`/api/reports/schedules/${s.id}`, { active: !s.active }))) && reload()}>
                        {s.active ? 'Tạm dừng' : 'Tiếp tục'}
                      </button>
                      <button className="btn secondary" onClick={async () => confirmAsk('Xóa lịch gửi này?') && (await act(() => api.del(`/api/reports/schedules/${s.id}`))) && reload()}>
                        Xóa
                      </button>
                    </ActionMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="t2-empty">Chưa có lịch gửi. Mở một báo cáo, chọn ⋯ → Gửi email định kỳ.</p>
      )}
      {editing && (
        <PageSuspense>
          <ScheduleForm
            title={`Lịch gửi: ${editing.target_name}`}
            s={editing}
            setS={setEditing}
            onClose={() => setEditing(null)}
            onSave={async () => {
              const { frequency, weekday, monthday, hour, recipients, range } = editing;
              if (await act(() => api.patch(`/api/reports/schedules/${editing.id}`, { frequency, weekday: Number(weekday), monthday: Number(monthday), hour: Number(hour), recipients, range }), 'Đã lưu')) {
                setEditing(null);
                reload();
              }
            }}
          />
        </PageSuspense>
      )}
      {preview && (
        <Modal title={preview.subject} onClose={() => setPreview(null)} wide>
          <iframe className="rpt-mail-preview" title="Xem trước email" sandbox="" srcDoc={preview.html} />
        </Modal>
      )}
    </>
  );
}
