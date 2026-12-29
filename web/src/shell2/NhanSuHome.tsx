import { useMemo, useState } from 'react';
import { localYmd } from '../format';
import { api, currentLocation } from '../api';
import { lazyPages } from '../lazy';
import { act, ActionMenu, navigate, pressable, useLoad } from '../ui';
import { A, dayMonth } from './parts';
import { num, Pill, Search, SidePanel } from './shop-parts';
import './shop2.css';
import './nhan-su.css';

/**
 * Nhân sự of shell v2 (route personal[/<tab>]), next to Chấm công & lợi nhuận. Three blocks: the figures (đang làm, chờ duyệt,
 * vắng hôm nay), the small tabs, and the tab. Nhân viên are cards; a card opens the person in a side panel (thông tin, phép năm,
 * nghỉ sắp tới, tài liệu with upload) and "hồ sơ đầy đủ" opens the classic five-tab record. Nghỉ phép lists the requests with
 * Duyệt / Từ chối. Tài liệu gathers everybody's documents. Quản trị keeps the classic parts behind small tabs (lịch nhóm, vắng
 * mặt, thời gian làm việc, danh sách kiểm tra, ngày lễ, cài đặt), and "Của tôi" is the classic own area. Names come from the
 * server through personName (family name first).
 */

const { EmployeeModal, HrAbsences, HrWorkingTime, HrChecklists } = lazyPages(() => import('../pages/HrAdmin'), 'EmployeeModal', 'HrAbsences', 'HrWorkingTime', 'HrChecklists');
const { AbsenceModal, DecideModal, TeamCalendar, Holidays, HrSettings, MyArea } = lazyPages(() => import('../pages/Hr'), 'AbsenceModal', 'DecideModal', 'TeamCalendar', 'Holidays', 'HrSettings', 'MyArea');

type Tab = 'employees' | 'leave' | 'docs' | 'admin' | 'me';
const TABS: [Tab, string][] = [
  ['employees', 'Nhân viên'],
  ['leave', 'Nghỉ phép'],
  ['docs', 'Tài liệu'],
  ['admin', 'Quản trị'],
  ['me', 'Của tôi'],
];
type Admin = 'calendar' | 'absences' | 'time' | 'checklists' | 'holidays' | 'settings';
const ADMIN: [Admin, string][] = [
  ['calendar', 'Lịch nhóm'],
  ['absences', 'Vắng mặt'],
  ['time', 'Thời gian làm việc'],
  ['checklists', 'Danh sách kiểm tra'],
  ['holidays', 'Ngày lễ'],
  ['settings', 'Cài đặt'],
];
/** Old tab names of the classic page land on their new place. */
function place(tab?: string): { t: Tab; sub: Admin } {
  if (tab && ADMIN.some(([k]) => k === tab)) return { t: 'admin', sub: tab as Admin };
  if (tab === 'overview' || tab === 'absences-requests') return { t: 'leave', sub: 'calendar' };
  return { t: TABS.find(([k]) => k === tab)?.[0] ?? 'employees', sub: 'calendar' };
}

const TYPE: Record<string, string> = { vacation: 'Nghỉ phép', sick: 'Nghỉ ốm', other: 'Việc riêng' };
const STATUS: Record<string, [string, 'ok' | 'wait' | 'bad' | 'none']> = { requested: ['Chờ duyệt', 'wait'], approved: ['Đã duyệt', 'ok'], rejected: ['Từ chối', 'bad'], cancelled: ['Đã rút', 'none'] };
const EMPLOYMENT: Record<string, string> = { full: 'Toàn thời gian', part: 'Bán thời gian', mini: 'Thời vụ', intern: 'Thực tập, học việc', freelance: 'Cộng tác viên' };
const DOC_CAT: Record<string, string> = { vertrag: 'Hợp đồng', zeugnis: 'Giấy chứng nhận', bescheinigung: 'Giấy xác nhận', abrechnung: 'Bảng lương', sonstiges: 'Khác' };
const DOC_VIS: Record<string, string> = { hr: 'Chỉ phòng nhân sự', employee: 'Nhân viên xem được', sensitive: 'Bảo mật' };
const absLabel = (a: any) => (a.type === 'other' && a.label ? a.label : (TYPE[a.type] ?? a.type));
const span = (a: { start_date: string; end_date: string }) => (a.start_date === a.end_date ? dayMonth(a.start_date) : `${dayMonth(a.start_date)} – ${dayMonth(a.end_date)}`);
const days = (n: number) => `${n.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ngày`;
const today = () => localYmd();
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
const dl = (path: string) => `${path}?locationId=${encodeURIComponent(currentLocation())}`;

export function NhanSuHome({ tab, me, reloadMe }: { tab?: string; me: any; reloadMe: () => void }) {
  const { t, sub } = place(tab);
  const st = useLoad<any>(() => api.get('/api/hr/status'), []);
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('active');
  const emps = useLoad<any[]>(() => api.get(`/api/hr/employees?status=${status}`), [status]);
  const absences = useLoad<any[]>(() => api.get('/api/hr/absences'), []);
  const [add, setAdd] = useState(false);
  const [leave, setLeave] = useState(false);
  const s = st.data;
  const away = s?.away_today ?? {};
  const awayN = (away.vacation ?? 0) + (away.sick ?? 0) + (away.other ?? 0);
  const refresh = () => (void st.reload(), void emps.reload(), void absences.reload());
  const go = (k: string) => navigate(`personal/${k}`);
  const label = (k: Tab, l: string) => (k === 'leave' && s?.pending_requests ? `${l} ${s.pending_requests}` : l);

  return (
    <div className="s2-today sp-page ns-page">
      <header className="t2-head">
        <div>
          <h1>Nhân sự</h1>
          <p>{s?.pending_requests ? <b>{num(s.pending_requests)} đơn nghỉ chờ anh chị duyệt.</b> : 'Nhân viên, nghỉ phép và tài liệu.'}</p>
        </div>
        <div className="t2-acts">
          <button className="btn" data-tour="hr-new-employee" onClick={() => setAdd(true)}>
            + Nhân viên
          </button>
          <ActionMenu label="Thêm thao tác">
            <button type="button" onClick={() => setLeave(true)}>
              Ghi nghỉ cho nhân viên
            </button>
            {ADMIN.map(([k, l]) => (
              <button key={k} type="button" onClick={() => go(k)}>
                {l}
              </button>
            ))}
            <A to="personal?view=full">Màn nhân sự cổ điển</A>
          </ActionMenu>
        </div>
      </header>
      {!me.can_sensitive && <p className="ns-lock">Lương, tài khoản ngân hàng, mã số thuế và dữ liệu nhạy cảm khác bị khóa với anh chị.</p>}

      <dl className="t2-kpis ns-kpis" data-tour="hr-stats">
        <div>
          <dt>Đang làm</dt>
          <dd className="num">{s ? num(s.employees) : '—'}</dd>
          <small className="ns-sub">nhân viên</small>
        </div>
        <div className="ns-click" {...pressable(() => go('leave'))} aria-label="Xem đơn chờ duyệt">
          <dt>Chờ duyệt</dt>
          <dd className={`num${s?.pending_requests ? ' ns-warn' : ''}`}>{s ? num(s.pending_requests) : '—'}</dd>
          <small className="ns-sub">đơn nghỉ</small>
        </div>
        <div>
          <dt>Vắng hôm nay</dt>
          <dd className="num">{s ? num(awayN) : '—'}</dd>
          <small className="ns-sub">{awayN ? `nghỉ phép ${num(away.vacation ?? 0)} · ốm ${num(away.sick ?? 0)} · khác ${num(away.other ?? 0)}` : 'cả nhóm đi làm'}</small>
        </div>
      </dl>

      <div className="c2-bar sp-bar ns-bar">
        <div className="c2-tabs" role="tablist" aria-label="Phần nhân sự">
          {TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={t === k} data-tour-holds={k === 'admin' && t === 'me' ? 'hr-calendar' : undefined} onClick={() => go(k === 'admin' ? sub : k)}>
              {label(k, l)}
            </button>
          ))}
        </div>
      </div>

      {t === 'employees' && <Staff emps={emps.data} absences={absences.data ?? []} status={status} onStatus={setStatus} me={me} onChange={refresh} />}
      {t === 'leave' && <Leave absences={absences.data} onAdd={() => setLeave(true)} onChange={refresh} />}
      {t === 'docs' && <Docs emps={emps.data ?? []} />}
      {t === 'admin' && (
        <>
          <div className="sp-chips ns-sub-tabs" role="tablist" aria-label="Quản trị nhân sự">
            {ADMIN.map(([k, l]) => (
              <button key={k} type="button" role="tab" className="sp-chip" aria-pressed={sub === k} aria-selected={sub === k} onClick={() => go(k)}>
                {l}
                {k === 'checklists' && s?.open_checklists ? <span className="num"> {num(s.open_checklists)}</span> : null}
              </button>
            ))}
          </div>
          <div className="ns-classic">
            {sub === 'calendar' && <TeamCalendar />}
            {sub === 'absences' && <HrAbsences />}
            {sub === 'time' && <HrWorkingTime />}
            {sub === 'checklists' && <HrChecklists />}
            {sub === 'holidays' && <Holidays states={me.states} defaultState={me.default_state} />}
            {sub === 'settings' && <HrSettings onChange={reloadMe} />}
          </div>
        </>
      )}
      {t === 'me' && (
        <div className="ns-classic">
          <MyArea me={me} onChange={reloadMe} />
        </div>
      )}

      {add && <EmployeeModal canSensitive={me.can_sensitive} defaultState={me.default_state} states={me.states} onClose={() => (setAdd(false), refresh())} />}
      {leave && <AbsenceModal mode="hr" employees={emps.data ?? []} onClose={() => setLeave(false)} onDone={() => (setLeave(false), refresh())} />}
    </div>
  );
}

// --- Nhân viên -----------------------------------------------------------------------------------------------------------------

function Staff({ emps, absences, status, onStatus, me, onChange }: { emps?: any[]; absences: any[]; status: string; onStatus: (s: 'active' | 'inactive' | 'all') => void; me: any; onChange: () => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<any>();
  const [full, setFull] = useState<any>();
  const needle = q.trim().toLowerCase();
  const rows = (emps ?? []).filter((e) => !needle || `${e.name} ${e.position} ${e.department} ${e.email} ${e.number}`.toLowerCase().includes(needle));
  const next = useMemo(() => {
    const m = new Map<string, any>();
    const now = today();
    for (const a of [...absences].filter((x) => (x.status === 'approved' || x.status === 'requested') && x.end_date >= now).sort((x, y) => (x.start_date < y.start_date ? -1 : 1))) if (!m.has(a.employee_id)) m.set(a.employee_id, a);
    return m;
  }, [absences]);

  return (
    <>
      <div className="sp-tools ns-tools">
        <Search value={q} onChange={setQ} placeholder="Tìm tên, vị trí, phòng ban" />
        <div className="sp-chips" role="group" aria-label="Trạng thái nhân viên">
          {(
            [
              ['active', 'Đang làm'],
              ['inactive', 'Đã nghỉ việc'],
              ['all', 'Tất cả'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" className="sp-chip" aria-pressed={status === k} onClick={() => onStatus(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {!emps ? (
        <div aria-busy="true" className="ns-wait" />
      ) : rows.length ? (
        <ul className="ns-cards" data-tour="hr-employees">
          {rows.map((e) => {
            const a = next.get(e.id);
            const now = today();
            const off = a && a.start_date <= now;
            return (
              <li key={e.id} className={`ns-card${e.status === 'inactive' ? ' ns-off' : ''}`} {...pressable(() => setOpen(e))} aria-label={`Mở ${e.name}`}>
                <span className="ns-av" aria-hidden="true">
                  {initials(e.name)}
                </span>
                <span className="ns-who">
                  <b>{e.name}</b>
                  <small>{[e.position, e.department].filter(Boolean).join(' · ') || '—'}</small>
                </span>
                <span className="ns-meta">
                  {a ? <Pill s={[`${off ? 'Đang nghỉ' : absLabel(a)} ${span(a)}`, a.status === 'requested' ? 'wait' : off ? 'bad' : 'ok']} /> : <span className="ns-in">Đi làm</span>}
                  {e.vacation && (
                    <small>
                      Phép còn {num(e.vacation.available)}/{num(e.vacation.entitlement + e.vacation.carryover)}
                    </small>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="t2-empty">{needle ? 'Không có nhân viên nào khớp.' : 'Chưa có nhân viên nào.'}</p>
      )}
      {open && !full && <PersonPanel e={open} absences={absences.filter((a) => a.employee_id === open.id)} me={me} onClose={() => setOpen(undefined)} onFull={() => setFull(open)} />}
      {full && <EmployeeModal employee={full} canSensitive={me.can_sensitive} defaultState={me.default_state} states={me.states} onClose={() => (setFull(undefined), setOpen(undefined), onChange())} />}
    </>
  );
}

function PersonPanel({ e, absences, me, onClose, onFull }: { e: any; absences: any[]; me: any; onClose: () => void; onFull: () => void }) {
  const docs = useLoad<any[]>(() => api.get(`/api/hr/employees/${e.id}/documents`), [e.id]);
  const [busy, setBusy] = useState(false);
  const [cat, setCat] = useState('vertrag');
  const now = today();
  const coming = absences.filter((a) => a.end_date >= now && a.status !== 'rejected' && a.status !== 'cancelled').sort((x, y) => (x.start_date < y.start_date ? -1 : 1));
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const file of [...files]) {
        const data = await new Promise<string>((res, rej) => {
          const rd = new FileReader();
          rd.onload = () => res(String(rd.result));
          rd.onerror = () => rej(new Error('Không đọc được tệp'));
          rd.readAsDataURL(file);
        });
        await act(() => api.post(`/api/hr/employees/${e.id}/documents`, { name: file.name, data, category: cat, visibility: 'hr' }), 'Đã tải lên');
      }
      void docs.reload();
    } finally {
      setBusy(false);
    }
  };
  const v = e.vacation;
  return (
    <SidePanel
      label={e.name}
      onClose={onClose}
      head={
        <>
          <span className="ns-av big" aria-hidden="true">
            {initials(e.name)}
          </span>
          <div className="c2-who">
            <h2>{e.name}</h2>
            <small>{[e.position, e.department].filter(Boolean).join(' · ') || e.number}</small>
          </div>
          <ActionMenu label="Thao tác với nhân viên">
            <button type="button" onClick={onFull}>
              Mở hồ sơ đầy đủ
            </button>
          </ActionMenu>
        </>
      }
    >
      <div className="sp-facts ns-facts">
        <span>{e.number}</span>
        <span>{EMPLOYMENT[e.employment_type] ?? e.employment_type}</span>
        <span>{num(e.weekly_hours)} giờ/tuần</span>
        {e.start_date && <span>Vào làm {e.start_date.slice(8, 10)}/{e.start_date.slice(5, 7)}/{e.start_date.slice(0, 4)}</span>}
        {e.email && <a href={`mailto:${e.email}`}>{e.email}</a>}
        {e.phone && <a href={`tel:${e.phone}`}>{e.phone}</a>}
      </div>

      {v && (
        <div className="sp-block">
          <h3>Phép năm {v.year}</h3>
          <div className="ns-bal">
            <div className="ns-balbar" role="img" aria-label={`Đã dùng ${v.taken ?? 0} trên ${v.entitlement + v.carryover} ngày`}>
              <i style={{ width: `${Math.min(100, Math.round(((v.taken ?? 0) / Math.max(1, v.entitlement + v.carryover)) * 100))}%` }} />
            </div>
            <small>
              Còn <b>{days(v.available)}</b> trên {days(v.entitlement + v.carryover)}
              {v.carryover ? ` (chuyển từ năm trước ${days(v.carryover)})` : ''}
            </small>
          </div>
        </div>
      )}

      <div className="sp-block">
        <h3>Nghỉ sắp tới</h3>
        {coming.length ? (
          <ul className="sp-lines">
            {coming.map((a) => (
              <li key={a.id}>
                <span>
                  {absLabel(a)}
                  <small>
                    {span(a)} · {days(a.days)}
                  </small>
                </span>
                <Pill s={STATUS[a.status] as [string, 'ok']} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="sp-note">Không có lịch nghỉ.</p>
        )}
      </div>

      <div className="sp-block">
        <h3>Tài liệu</h3>
        {docs.data?.length ? (
          <ul className="sp-lines">
            {docs.data.map((x) => (
              <li key={x.id}>
                <span>
                  <a href={dl(`/api/hr/documents/${x.id}`)} target="_blank" rel="noreferrer">
                    {x.name}
                  </a>
                  <small>
                    {DOC_CAT[x.category] ?? x.category} · {DOC_VIS[x.visibility] ?? x.visibility}
                  </small>
                </span>
                <span className="c2-muted num">{dayMonth(x.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sp-note">{docs.data ? 'Chưa có tài liệu.' : ''}</p>
        )}
        <div className="sp-row ns-up">
          <select className="sp-sel" aria-label="Loại tài liệu" value={cat} onChange={(ev) => setCat(ev.target.value)}>
            {Object.entries(DOC_CAT).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <label className={`btn secondary${busy ? ' disabled' : ''}`}>
            {busy ? 'Đang tải…' : 'Tải tài liệu lên'}
            <input type="file" hidden multiple disabled={busy} accept="application/pdf,image/*,text/plain,.docx,.xlsx,.odt,.ods" onChange={(ev) => (void upload(ev.target.files), (ev.target.value = ''))} />
          </label>
        </div>
        {me.can_sensitive && <p className="sp-note">Lương và dữ liệu nhạy cảm: trong hồ sơ đầy đủ.</p>}
      </div>
    </SidePanel>
  );
}

// --- Nghỉ phép -----------------------------------------------------------------------------------------------------------------

function Leave({ absences, onAdd, onChange }: { absences?: any[]; onAdd: () => void; onChange: () => void }) {
  const [filter, setFilter] = useState<'requested' | 'approved' | 'rejected' | 'all'>('requested');
  const [decide, setDecide] = useState<{ a: any; decision: 'approved' | 'rejected' }>();
  const list = absences ?? [];
  const n = (s: string) => list.filter((a) => a.status === s).length;
  const rows = list.filter((a) => filter === 'all' || a.status === filter).sort((x, y) => (filter === 'requested' ? (x.start_date < y.start_date ? -1 : 1) : x.start_date < y.start_date ? 1 : -1));
  return (
    <>
      <div className="sp-tools ns-tools">
        <div className="sp-chips" role="group" aria-label="Lọc đơn nghỉ">
          {(
            [
              ['requested', 'Chờ duyệt'],
              ['approved', 'Đã duyệt'],
              ['rejected', 'Từ chối'],
              ['all', 'Tất cả'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" className="sp-chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {l}
              {k !== 'all' && n(k) ? <span className="num"> {num(n(k))}</span> : null}
            </button>
          ))}
        </div>
        <span className="sp-grow" />
        <button className="btn secondary" onClick={onAdd}>
          + Ghi nghỉ
        </button>
      </div>
      {!absences ? (
        <div aria-busy="true" className="ns-wait" />
      ) : rows.length ? (
        <table className="t2-table sp-table ns-table" data-tour="hr-requests">
          <thead>
            <tr>
              <th>Nhân viên</th>
              <th className="sp-hm">Loại</th>
              <th>Thời gian</th>
              <th className="r sp-hm">Số ngày</th>
              <th className="r">{filter === 'requested' ? 'Quyết định' : 'Trạng thái'}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td>
                  <span className="sp-who">
                    <b>{a.employee_name}</b>
                    <small>{a.reason || a.decision_note || absLabel(a)}</small>
                  </span>
                </td>
                <td className="sp-hm">{absLabel(a)}</td>
                <td className="num ns-span">{span(a)}</td>
                <td className="r num sp-hm">{days(a.days)}</td>
                <td className="r ns-act">
                  {a.status === 'requested' && a.can_decide ? (
                    <span className="sp-acts ns-dec">
                      <button className="btn small" onClick={() => setDecide({ a, decision: 'approved' })}>
                        Duyệt
                      </button>
                      <button className="btn small secondary" onClick={() => setDecide({ a, decision: 'rejected' })}>
                        Từ chối
                      </button>
                    </span>
                  ) : a.status === 'requested' ? (
                    <span className="c2-muted">Đơn của anh chị</span>
                  ) : (
                    <Pill s={STATUS[a.status] as [string, 'ok']} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">{filter === 'requested' ? 'Không có đơn nào chờ duyệt.' : 'Không có đơn nào.'}</p>
      )}
      {decide && <DecideModal a={decide.a} decision={decide.decision} url={`/api/hr/absences/${decide.a.id}/${decide.decision === 'approved' ? 'approve' : 'reject'}`} onClose={() => setDecide(undefined)} onDone={() => (setDecide(undefined), onChange())} />}
    </>
  );
}

// --- Tài liệu ------------------------------------------------------------------------------------------------------------------

function Docs({ emps }: { emps: any[] }) {
  const ids = emps.map((e) => e.id).join(',');
  const all = useLoad<any[]>(async () => {
    const lists = await Promise.all(emps.slice(0, 60).map((e) => api.get(`/api/hr/employees/${e.id}/documents`).then((xs: any[]) => xs.map((x) => ({ ...x, who: e.name }))).catch(() => [])));
    return lists.flat().sort((x, y) => (x.created_at < y.created_at ? 1 : -1));
  }, [ids]);
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const rows = (all.data ?? []).filter((x) => !needle || `${x.name} ${x.who} ${DOC_CAT[x.category] ?? ''}`.toLowerCase().includes(needle));
  return (
    <>
      <div className="sp-tools ns-tools">
        <Search value={q} onChange={setQ} placeholder="Tìm tài liệu, nhân viên" />
      </div>
      {!all.data ? (
        <div aria-busy="true" className="ns-wait" />
      ) : rows.length ? (
        <table className="t2-table sp-table ns-table">
          <thead>
            <tr>
              <th>Tài liệu</th>
              <th>Nhân viên</th>
              <th className="sp-hm">Loại</th>
              <th className="sp-hm">Ai xem</th>
              <th className="r">Ngày</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.id}>
                <td>
                  <a href={dl(`/api/hr/documents/${x.id}`)} target="_blank" rel="noreferrer">
                    {x.name}
                  </a>
                </td>
                <td>{x.who}</td>
                <td className="sp-hm c2-muted">{DOC_CAT[x.category] ?? x.category}</td>
                <td className="sp-hm c2-muted">{DOC_VIS[x.visibility] ?? x.visibility}</td>
                <td className="r num c2-muted">{dayMonth(x.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">{needle ? 'Không có tài liệu nào khớp.' : 'Chưa có tài liệu. Mở một nhân viên để tải hợp đồng, giấy tờ lên.'}</p>
      )}
    </>
  );
}
