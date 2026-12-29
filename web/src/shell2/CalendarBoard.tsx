import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, MessageCircle, Plus, Settings } from 'lucide-react';
import { ApiError, api, money } from '../api';
import { ActionMenu, Check, Empty, Modal, Spinner, Textarea, act, navigate, toast, toastError, useLoad } from '../ui';
import { useCalendarView } from '../pages/CalendarView';
import { AgendaList, MonthGrid, TimeGrid } from '../pages/CalendarGrid';
import { BookDialog, ConflictDialog, IssueList, ScopeDialog, SeriesDialog, type Scope, type Slot } from '../pages/CalendarDrawer';
import { CancelModal, MoveModal } from '../pages/TeamCalendarKit';
import { shift, todayIn, wall, zoned, type Appt, type Cal, type Issue } from '../pages/calview-model';
import { splitVietName } from './customers-model';
import { W2 } from './words';
import { QUARTERS, STATUS_V2, WEEKDAY_SHORT, addDay, colLabel, dayLong, dm, flip, hhmm, isOn, monthCells, rangeTitle, shiftMonth, toneOf } from './calendar-board-model';
import '../pages/calview.css';
import './calendar-board.css';

/**
 * Lịch hẹn in shell v2: a narrow left column (mini month, calendars and staff as coloured toggles), the week (or day, month)
 * as the one main block, a small popover to book an empty slot (click or drag), and a side drawer per appointment with
 * Dời lịch / Hủy / Nhắn tin. Data, moving, series and the keyboard are those of the classic view (useCalendarView); the
 * calendars' setup and the rarer tools sit behind "Cài đặt lịch" and ⋯ (pages/Calendars.tsx shows them).
 */

export type CalTab = 'calendars' | 'appointments' | 'routing' | 'menus' | 'events' | 'rentals';

/** Calendar colour: its place in the list, turned from the accent (like the stage pills). */
const colorOf = (a: Appt, cals: Cal[]) => toneOf(Math.max(0, cals.findIndex((c) => c.id === a.calendar_id)));

// --- mini month ---------------------------------------------------------------------------------------------------------------------

function MiniMonth({ anchor, today, days, onPick }: { anchor: string; today: string; days: string[]; onPick: (ymd: string) => void }) {
  const [month, setMonth] = useState(anchor.slice(0, 7) + '-01');
  useEffect(() => setMonth(anchor.slice(0, 7) + '-01'), [anchor.slice(0, 7)]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = new Set(days);
  return (
    <div className="cb-mini" aria-label="Chọn ngày">
      <div className="cb-mini-head">
        <strong>
          Tháng {Number(month.slice(5, 7))}/{month.slice(0, 4)}
        </strong>
        <button type="button" className="cb-ico" aria-label="Tháng trước" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft size={15} aria-hidden="true" />
        </button>
        <button type="button" className="cb-ico" aria-label="Tháng sau" onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="cb-mini-grid">
        {WEEKDAY_SHORT.map((w) => (
          <span key={w} className="cb-mini-wd">
            {w}
          </span>
        ))}
        {monthCells(month).map((c) => (
          <button
            key={c.ymd}
            type="button"
            className={`cb-mini-d${c.inMonth ? '' : ' out'}${c.ymd === today ? ' today' : ''}${shown.has(c.ymd) ? ' shown' : ''}`}
            aria-label={dayLong(c.ymd)}
            aria-current={c.ymd === today ? 'date' : undefined}
            onClick={() => onPick(c.ymd)}
          >
            {Number(c.ymd.slice(8))}
          </button>
        ))}
      </div>
    </div>
  );
}

// --- booking popover ----------------------------------------------------------------------------------------------------------------

function QuickBook({ slot, cals, tz, at, onClose, onDone, onMore }: { slot: Slot; cals: Cal[]; tz: string; at: { x: number; y: number } | null; onClose: () => void; onDone: () => void; onMore: (s: Slot) => void }) {
  const first = cals.find((c) => c.id === slot.calendarId) ?? cals[0];
  const [calId, setCalId] = useState(first?.id ?? '');
  const [day, setDay] = useState(slot.ymd);
  const [from, setFrom] = useState(Math.floor(slot.min / 15) * 15);
  const [to, setTo] = useState(Math.min(1440 - 15, slot.end ?? slot.min + (first?.duration ?? 30)));
  const [q, setQ] = useState('');
  const [found, setFound] = useState<any[]>([]);
  const [contact, setContact] = useState<any>(null);
  const [fresh, setFresh] = useState<{ name: string; phone: string } | null>(null);
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => search.current?.focus(), []);
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    const id = window.setTimeout(
      () =>
        api
          .get(`/api/contacts?q=${encodeURIComponent(q.trim())}&limit=6`)
          .then((r) => setFound((r?.contacts ?? r ?? []).slice(0, 6)))
          .catch(() => setFound([])),
      200,
    );
    return () => window.clearTimeout(id);
  }, [q]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[aria-modal="true"]') && onClose();
    const off = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('[aria-modal="true"]') && (!(e.target as HTMLElement).closest?.('.cv-col, .cv-mday') || !!(e.target as HTMLElement).closest?.('.cv-ev, .cv-mchip')) && onClose();
    window.addEventListener('keydown', esc);
    document.addEventListener('pointerdown', off);
    return () => (window.removeEventListener('keydown', esc), document.removeEventListener('pointerdown', off));
  }, [onClose]);

  const changeCal = (id: string) => {
    setCalId(id);
    const d = cals.find((c) => c.id === id)?.duration;
    if (d && slot.end === undefined) setTo(Math.min(1440 - 15, from + d));
  };
  const save = async (force = false) => {
    if (to <= from) return toastError(new Error('Giờ kết thúc phải sau giờ bắt đầu'));
    const who = contact ? { contact_id: contact.id } : fresh?.name.trim() && fresh.phone.trim() ? { contact: { ...splitVietName(fresh.name), phone: fresh.phone.trim() } } : null;
    if (!who) return toastError(new Error(fresh ? 'Nhập họ tên và số điện thoại' : 'Chọn một khách hàng'));
    setBusy(true);
    try {
      await api.post('/api/calendar-view/book', { calendar_id: calId, start: zoned(day, from, tz), end: zoned(day, to, tz), force, ...who });
      toast('Đã đặt lịch');
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.data?.issues) setIssues(e.data.issues);
      else toastError(e);
    } finally {
      setBusy(false);
    }
  };
  // Next to the click, kept inside the window; centred when opened from a button. On a phone a sheet from below (CSS).
  const style: CSSProperties | undefined = at
    ? { left: Math.max(12, Math.min(at.x + 12, window.innerWidth - 352)), top: Math.max(12, Math.min(at.y - 40, window.innerHeight - 440)) }
    : undefined;
  return (
    <div ref={box} className={`cb-pop${at ? '' : ' center'}`} style={style} role="dialog" aria-label="Đặt lịch">
      <div className="cb-pop-day">
        <button type="button" className="cb-ico" aria-label="Ngày trước" onClick={() => setDay(addDay(day, -1))}>
          <ChevronLeft size={15} aria-hidden="true" />
        </button>
        <strong>{dayLong(day)}</strong>
        <button type="button" className="cb-ico" aria-label="Ngày sau" onClick={() => setDay(addDay(day, 1))}>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
        <button type="button" className="cb-ico cb-pop-x" aria-label="Đóng" onClick={onClose}>
          ✕
        </button>
      </div>
      {contact ? (
        <div className="cb-picked">
          <span className="cb-av" aria-hidden="true">
            {(contact.first_name || contact.name || '?').slice(0, 1)}
          </span>
          <span className="cb-picked-who">
            <strong translate="no">{contact.name}</strong>
            <small>{contact.phone || contact.email}</small>
          </span>
          <button type="button" className="btn ghost small" onClick={() => (setContact(null), window.setTimeout(() => search.current?.focus(), 0))}>
            Đổi
          </button>
        </div>
      ) : fresh ? (
        <div className="cb-fresh">
          <input aria-label="Họ và tên" placeholder="Họ và tên" value={fresh.name} onChange={(e) => setFresh({ ...fresh, name: e.target.value })} />
          <input aria-label="Số điện thoại" placeholder="Số điện thoại" type="tel" value={fresh.phone} onChange={(e) => setFresh({ ...fresh, phone: e.target.value })} autoFocus />
          <button type="button" className="btn ghost small" onClick={() => setFresh(null)}>
            Tìm khách có sẵn
          </button>
        </div>
      ) : (
        <div className="cb-search">
          <input ref={search} aria-label="Tìm khách hàng" placeholder="Tìm khách: tên, SĐT, email" value={q} onChange={(e) => setQ(e.target.value)} />
          {(found.length > 0 || q.trim().length >= 2) && (
            <div className="cb-found" role="listbox" aria-label="Khách hàng">
              {found.map((c) => (
                <button key={c.id} type="button" role="option" aria-selected={false} onClick={() => (setContact(c), setQ(''))}>
                  <strong translate="no">{c.name}</strong>
                  <small>{c.phone || c.email}</small>
                </button>
              ))}
              <button type="button" className="cb-new" onClick={() => setFresh({ name: q.trim(), phone: /^[+\d\s]{6,}$/.test(q.trim()) ? q.trim() : '' })}>
                <Plus size={14} aria-hidden="true" /> Khách mới{q.trim() && !/^[+\d\s]+$/.test(q.trim()) ? `: ${q.trim()}` : ''}
              </button>
            </div>
          )}
        </div>
      )}
      <div className="cb-pop-row">
        <select aria-label="Dịch vụ" value={calId} onChange={(e) => changeCal(e.target.value)}>
          {cals.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="cb-pop-row cb-pop-time">
        <select aria-label="Bắt đầu" value={from} onChange={(e) => {
          const n = Number(e.target.value);
          setTo(Math.min(1440 - 15, n + (to - from)));
          setFrom(n);
        }}>
          {QUARTERS.map((m) => (
            <option key={m} value={m}>
              {hhmm(m)}
            </option>
          ))}
        </select>
        <span aria-hidden="true">–</span>
        <select aria-label="Kết thúc" value={to} onChange={(e) => setTo(Number(e.target.value))}>
          {QUARTERS.filter((m) => m > from).map((m) => (
            <option key={m} value={m}>
              {hhmm(m)}
            </option>
          ))}
        </select>
      </div>
      {issues && (
        <div className="cb-issues">
          <strong>Giờ này không trống:</strong>
          <IssueList issues={issues} />
        </div>
      )}
      <div className="cb-pop-foot">
        <button type="button" className="btn ghost small" onClick={() => onMore({ ymd: day, min: from, end: to, calendarId: calId })}>
          Thêm tùy chọn
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => save(!!issues)}>
          {issues ? 'Vẫn đặt' : 'Đặt lịch'}
        </button>
      </div>
    </div>
  );
}

// --- the appointment drawer ---------------------------------------------------------------------------------------------------------

const PAY: Record<string, string> = { paid: 'Đã thanh toán', waived: 'Đặt không cần thanh toán', refunded: 'Đã hoàn tiền', refund_pending: 'Chờ hoàn tiền', pending: 'Chờ thanh toán' };
const INV: Record<string, string> = { draft: 'nháp', sent: 'đã gửi', paid: 'đã thanh toán', void: 'đã hủy', overdue: 'quá hạn' };

function ApptPanel({ id, tz, tone, onClose, onChanged }: { id: string; tz: string; tone: string; onClose: () => void; onChanged: () => void }) {
  const d = useLoad(() => api.get<any>(`/api/calendar-view/appointments/${id}`), [id]);
  const [notes, setNotes] = useState<string | null>(null);
  const [step, setStep] = useState<null | 'move' | 'cancel' | 'scope' | 'series' | { scope: Scope; reason: string }>(null);
  const data = d.data;
  const a = data?.appointment;
  const c = data?.contact;
  const changed = () => (d.reload(), onChanged());

  const setStatus = async (status: string) => {
    if (status === a.status) return;
    if (await act(() => api.patch(`/api/appointments/${a.id}`, { status }), 'Đã lưu trạng thái')) changed();
  };
  const cancel = () => (a.series_id ? setStep('scope') : a.status === 'confirmed' ? setStep('cancel') : void setStatus('cancelled'));
  const cancelSeries = async (s: { scope: Scope; reason: string }) => {
    const r = await act(() => api.post(`/api/appointment-series/${a.series_id}/cancel`, { scope: s.scope, appointment_id: a.id, reason: s.reason }), 'Đã hủy');
    setStep(null);
    if (r) changed();
  };
  const copy = (text: string) =>
    navigator.clipboard?.writeText(text).then(
      () => toast('Đã sao chép link'),
      () => toast(text),
    );
  const invoice = async () => {
    const r = await act(() => api.post<any>(`/api/calendar-view/appointments/${a.id}/invoice`), 'Đã tạo hóa đơn nháp');
    if (r) navigate(`invoices/${r.invoice_id}`);
  };

  if (step === 'scope') return <ScopeDialog title="Hủy lịch hẹn" onCancel={() => setStep(null)} onPick={(scope) => setStep({ scope, reason: '' })} />;
  if (step === 'series' && data?.series) return <SeriesDialog series={data.series} appt={{ ...a, people: [] }} tz={tz} onClose={() => setStep(null)} onDone={() => (setStep(null), changed())} />;
  if (step === 'cancel') return <CancelModal a={{ ...a, title: c?.name ?? a.title, payment: data.payment }} onClose={() => setStep(null)} onDone={() => (setStep(null), changed())} />;
  if (step === 'move') return <MoveModal a={{ ...a, title: c?.name ?? a.title }} onClose={() => setStep(null)} onDone={() => (setStep(null), changed())} />;
  if (step && typeof step === 'object')
    return (
      <Modal
        title="Hủy lịch hẹn"
        onClose={() => setStep(null)}
        footer={
          <>
            <button className="btn secondary" onClick={() => setStep(null)}>
              Quay lại
            </button>
            <button className="btn danger" onClick={() => cancelSeries(step)}>
              {step.scope === 'all' ? 'Hủy cả chuỗi' : step.scope === 'following' ? 'Hủy lịch này và các lịch sau' : 'Hủy lịch hẹn'}
            </button>
          </>
        }
      >
        <p className="muted small">Khách nhận email, giờ này trống lại.</p>
        <label className="field">
          <span>Lý do (không bắt buộc)</span>
          <Textarea value={step.reason} onChange={(v) => setStep({ ...step, reason: v })} rows={3} />
        </label>
      </Modal>
    );

  const st = a ? STATUS_V2[a.status] ?? [a.status, 'none'] : null;
  const w = a ? wall(a.start_at, tz) : null;
  const we = a ? wall(a.end_at, tz) : null;
  const canMove = a && a.status === 'confirmed' && a.contact_id && Date.parse(a.end_at) > Date.now();
  const title = c?.name || a?.title || 'Lịch hẹn';
  return (
    <Modal title={title} onClose={onClose} className="drawer cv-drawer cb-drawer">
      {!data ? (
        d.error ? <p className="cv-warn">{d.error}</p> : <Spinner />
      ) : (
        <>
          <div className="cb-dhead" style={{ ['--ev' as string]: tone } as CSSProperties}>
            <span className="cb-dot" aria-hidden="true" />
            <div>
              <strong>{data.calendar.name}</strong>
              <div className="cb-when num">
                {dayLong(w!.ymd)}/{w!.ymd.slice(0, 4)} · {hhmm(w!.min)}–{hhmm(we!.min)}
              </div>
            </div>
            <span className={`t2-st ${st![1]}`}>{st![0]}</span>
          </div>

          {a.status === 'blocked' ? (
            <div className="cb-acts">
              <button className="btn danger" onClick={async () => (await act(() => api.del(`/api/appointments/${a.id}`), 'Đã bỏ chặn giờ')) && (onChanged(), onClose())}>
                Bỏ chặn giờ
              </button>
            </div>
          ) : (
            <div className="cb-acts">
              <button className="btn secondary" disabled={!canMove} title={canMove ? undefined : 'Chỉ dời được lịch sắp tới đã xác nhận'} onClick={() => setStep('move')}>
                Dời lịch
              </button>
              <button className="btn secondary" disabled={a.status === 'cancelled'} onClick={cancel}>
                Hủy
              </button>
              {c && (
                <button className="btn" onClick={() => navigate(data.conversation_id ? `conversations/${data.conversation_id}` : `contacts/${c.id}`)}>
                  <MessageCircle size={15} aria-hidden="true" /> Nhắn tin
                </button>
              )}
            </div>
          )}

          {c && (
            <section className="cb-dsec">
              <h4>Khách hàng</h4>
              <p>
                <a
                  href={`contacts/${c.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`contacts/${c.id}`);
                  }}
                  translate="no"
                >
                  {c.name}
                </a>
                {c.dnd ? <span className="cb-dnd">Không làm phiền</span> : null}
              </p>
              <p className="cb-contact num">
                {c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>}
                {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}
              </p>
            </section>
          )}

          {a.status !== 'blocked' && (
            <section className="cb-dsec">
              <h4>Trạng thái</h4>
              <div className="cb-seg" role="group" aria-label="Trạng thái">
                {(['confirmed', 'showed', 'noshow'] as const).map((s) => (
                  <button key={s} type="button" className={a.status === s ? 'on' : ''} aria-pressed={a.status === s} disabled={a.status === 'cancelled'} onClick={() => setStatus(s)}>
                    {STATUS_V2[s][0]}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="cb-dsec">
            <h4>Ghi chú</h4>
            <Textarea value={notes ?? a.notes ?? ''} onChange={setNotes} rows={3} />
            {notes !== null && notes !== (a.notes ?? '') && (
              <button className="btn small" onClick={async () => (await act(() => api.patch(`/api/appointments/${a.id}`, { notes }), 'Đã lưu ghi chú')) && (setNotes(null), changed())}>
                Lưu ghi chú
              </button>
            )}
          </section>

          {(data.people.length > 0 || data.series || data.payment || data.invoice || data.can_invoice || (a.status === 'confirmed' && a.contact_id)) && (
            <details className="cb-more">
              <summary>Thêm</summary>
              {data.people.length > 0 && (
                <p className="small">
                  Phụ trách: <span translate="no">{data.people.map((p: any) => p.name).join(', ')}</span>
                </p>
              )}
              {data.series && (
                <div className="cb-dsec">
                  <h4>↻ Lịch lặp lại{a.series_exception ? <span className="muted small"> · đã sửa riêng</span> : null}</h4>
                  <p className="small">{data.series.description}</p>
                  {data.series.status !== 'cancelled' && (
                    <button className="btn small secondary" onClick={() => setStep('series')}>
                      Sửa chuỗi
                    </button>
                  )}
                </div>
              )}
              {a.status !== 'blocked' && (data.payment || data.invoice || data.can_invoice) && (
                <div className="cb-dsec">
                  <h4>Thanh toán</h4>
                  {data.payment && (
                    <p className="small">
                      {PAY[data.payment.status] ?? 'Thanh toán'}
                      {data.payment.amount_cents ? ` · ${money(data.payment.due_cents ?? data.payment.amount_cents, data.payment.currency)}` : ''}
                    </p>
                  )}
                  {data.invoice ? (
                    <p className="small">
                      <a
                        href={`invoices/${data.invoice.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(`invoices/${data.invoice.id}`);
                        }}
                      >
                        Hóa đơn {data.invoice.number}
                      </a>{' '}
                      · {money(data.invoice.total_cents, data.invoice.currency)} · {INV[data.invoice.status] ?? data.invoice.status}
                    </p>
                  ) : data.can_invoice ? (
                    <button className="btn small secondary" onClick={invoice}>
                      Tạo hóa đơn
                    </button>
                  ) : null}
                </div>
              )}
              {a.status === 'confirmed' && a.contact_id && data.links && (
                <div className="cb-dsec">
                  <h4>Link cho khách</h4>
                  <div className="cb-links">
                    <button className="btn small ghost" onClick={() => copy(data.links.reschedule_url)}>
                      Sao chép link dời lịch
                    </button>
                    <button className="btn small ghost" onClick={() => copy(data.links.cancel_url)}>
                      Sao chép link hủy
                    </button>
                  </div>
                </div>
              )}
            </details>
          )}
        </>
      )}
    </Modal>
  );
}

// --- the screen ---------------------------------------------------------------------------------------------------------------------

const STATUS_KEYS = ['confirmed', 'showed', 'noshow', 'cancelled', 'blocked'] as const;

export function CalendarBoard({ calendars, onTab }: { calendars?: Cal[]; onTab: (t: CalTab) => void }) {
  const cv = useCalendarView(calendars, { colorOf, labelOf: colLabel });
  const { tz, prefs, setPrefs, anchor, setAnchor, open, setOpen, slot, setSlot, pending, setPending, help, setHelp, box, view, range, mayTasks, data, v, cals, today, nowW, openTask, byDay, columns, hours, move, scoped, onDrop, onKeyMove, moveDay, book, browserTz } = cv;
  const [full, setFull] = useState<Slot | null>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const lastPt = useRef<{ x: number; y: number; t: number } | null>(null);
  const ids = useMemo(() => cals.map((c) => c.id), [cals]);
  const users = v?.users ?? [];
  const nextHour = Math.min(23 * 60, (Math.floor(nowW.min / 60) + 1) * 60);

  // Where the popover opens: next to the click that asked for it (a slot of the grid), else in the middle.
  useEffect(() => {
    if (!slot) return;
    const p = lastPt.current;
    setAt(p && Date.now() - p.t < 1500 ? { x: p.x, y: p.y } : null);
  }, [slot]);
  // "Đặt lịch" from elsewhere (quick create, Hồ sơ khách): calendars?new=1
  useEffect(() => {
    if (!cals.length || !new URLSearchParams(location.search).has('new')) return;
    history.replaceState(history.state, '', location.pathname);
    book(anchor < today ? today : anchor, nextHour);
  }, [cals.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (dir: -1 | 1) => setAnchor((x) => shift(view, x, dir));
  const bookNow = () => {
    lastPt.current = null;
    book(view === 'month' ? (anchor.slice(0, 7) === today.slice(0, 7) ? today : anchor) : anchor < today && range.days.includes(today) ? today : anchor, nextHour);
  };
  const VIEWS: [typeof view, string][] = [
    ['agenda', 'Danh sách'],
    ['day', 'Ngày'],
    ['week', 'Tuần'],
    ['month', 'Tháng'],
  ];
  const tone = (calId: string) => toneOf(Math.max(0, ids.indexOf(calId)));
  // An appointment opens its drawer; an open booking popover goes.
  const openA = (a: Appt) => (setSlot(null), setOpen(a.id));
  const openAppt = open ? v?.appointments.find((a) => a.id === open) : null;

  return (
    <div
      className="cb"
      ref={box}
      data-presence-surface="calendar-view"
      onPointerDownCapture={(e) => (lastPt.current = { x: e.clientX, y: e.clientY, t: Date.now() })}
    >
      <header className="cb-head">
        <h1>Lịch hẹn</h1>
        <div className="cb-nav">
          <button type="button" className="btn secondary small" onClick={() => setAnchor(todayIn(tz))} data-tour="calview-today">
            Hôm nay
          </button>
          <button type="button" className="cb-ico" onClick={() => go(-1)} aria-label="Trước">
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button type="button" className="cb-ico" onClick={() => go(1)} aria-label="Sau">
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <h2 className="cb-title num" aria-live="polite">
            {view === 'agenda' ? `${dm(range.days[0])} – ${dm(range.days[range.days.length - 1])}` : rangeTitle(view, range.days, anchor)}
          </h2>
        </div>
        <div className="cb-views" role="group" aria-label="Kiểu xem" data-tour="calview-views">
          {VIEWS.map(([k, label]) => (
            <button key={k} type="button" className={`cb-v-${k}${view === k ? ' on' : ''}`} aria-pressed={view === k} onClick={() => setPrefs({ view: k })}>
              {label}
            </button>
          ))}
        </div>
        <div className="cb-acts-head">
          <button type="button" className="btn secondary cb-setup" onClick={() => onTab('calendars')} data-tour="tab-calendars" data-tour-holds="calendars-new calendar-link calendar-edit">
            <Settings size={15} aria-hidden="true" /> <span>Cài đặt lịch</span>
          </button>
          <ActionMenu label="Thêm" holds="tab-appointments tab-routing">
            <button className="btn secondary" aria-pressed={view === 'team'} onClick={() => setPrefs({ view: 'team' })}>
              Xem theo nhân viên
            </button>
            <button className="btn secondary" data-tour="tab-appointments" onClick={() => onTab('appointments')}>
              {W2.apptList}
            </button>
            <button className="btn secondary" data-tour="tab-routing" onClick={() => onTab('routing')}>
              {W2.routing}
            </button>
            <button className="btn secondary" onClick={() => onTab('menus')}>
              {W2.menus}
            </button>
            <button className="btn secondary" onClick={() => onTab('events')}>
              {W2.events}
            </button>
            <button className="btn secondary" onClick={() => onTab('rentals')}>
              {W2.rentals}
            </button>
            <button className="btn secondary" onClick={() => setHelp(!help)}>
              Phím tắt
            </button>
          </ActionMenu>
          <button type="button" className="btn cb-book" onClick={bookNow} data-tour="calview-book calendars-book">
            <Plus size={16} aria-hidden="true" /> <span>Đặt lịch</span>
          </button>
        </div>
      </header>
      {help && (
        <p className="cb-help">
          ← → lật trang · T hôm nay · D ngày · W tuần · M tháng · P theo nhân viên · A danh sách · N đặt lịch · Tab tới lịch hẹn, Enter mở, Alt+↑/↓ dời 15 phút, Alt+Shift+↑/↓
          đổi độ dài, Alt+←/→ dời một ngày
        </p>
      )}

      <div className="cb-body">
        <aside className="cb-side" data-tour="calview-filters">
          <MiniMonth anchor={anchor} today={today} days={range.days} onPick={setAnchor} />
          {cals.length > 0 && (
            <section className="cb-list" aria-label="Lịch">
              <h3>Lịch</h3>
              {cals.map((c, i) => (
                <label key={c.id} className={`cb-tog${c.active ? '' : ' off'}`} style={{ ['--ev' as string]: toneOf(i) } as CSSProperties}>
                  <input type="checkbox" checked={isOn(prefs.calendars, c.id)} onChange={() => setPrefs({ calendars: flip(prefs.calendars, ids, c.id) })} />
                  <span className="cb-sw" aria-hidden="true" />
                  <span className="cb-tog-name">{c.name}</span>
                </label>
              ))}
            </section>
          )}
          {users.length > 1 && (
            <section className="cb-list" aria-label="Nhân viên">
              <h3>Nhân viên</h3>
              {users.map((u) => (
                <label key={u.id} className="cb-tog person">
                  <input type="checkbox" checked={prefs.users.includes(u.id)} onChange={() => setPrefs({ users: prefs.users.includes(u.id) ? prefs.users.filter((x) => x !== u.id) : [...prefs.users, u.id] })} />
                  <span className="cb-sw" aria-hidden="true" />
                  <span className="cb-tog-name" translate="no">
                    {u.name}
                  </span>
                </label>
              ))}
            </section>
          )}
          <details className="cb-layers">
            <summary>Hiển thị</summary>
            {STATUS_KEYS.map((k) => (
              <Check key={k} checked={prefs.statuses.includes(k)} onChange={() => setPrefs({ statuses: prefs.statuses.includes(k) ? prefs.statuses.filter((x) => x !== k) : [...prefs.statuses, k] })} label={STATUS_V2[k][0]} />
            ))}
            <hr />
            {mayTasks && <Check checked={prefs.tasks} onChange={(x) => setPrefs({ tasks: x })} label="Công việc có hạn" />}
            <Check checked={prefs.busy} onChange={(x) => setPrefs({ busy: x })} label="Giờ bận (Google/Outlook/iCal)" />
            <Check checked={prefs.absences} onChange={(x) => setPrefs({ absences: x })} label="Nghỉ phép" />
            <Check checked={prefs.buffers} onChange={(x) => setPrefs({ buffers: x })} label="Thời gian đệm" />
          </details>
        </aside>

        <main className={`cb-main v-${view}`}>
          {browserTz !== tz && <p className="cb-tz">Giờ theo múi giờ của tài khoản: {tz}</p>}
          {!v && data.loading ? (
            <Spinner />
          ) : data.error && !v ? (
            <p className="cv-warn">{data.error}</p>
          ) : !cals.length ? (
            <Empty
              action={
                <button className="btn" onClick={() => onTab('calendars')}>
                  Tạo lịch đầu tiên
                </button>
              }
            >
              Chưa có lịch nào – tạo một lịch để khách đặt hẹn online.
            </Empty>
          ) : view === 'month' ? (
            <MonthGrid
              days={range.days}
              month={anchor.slice(0, 7)}
              today={today}
              tz={tz}
              byDay={byDay}
              colorOf={cv.colorOf}
              onDay={(d) => (setAnchor(d), setPrefs({ view: 'day' }))}
              onSlot={(d) => book(d, 9 * 60)}
              onOpen={openA}
              onMoveDay={moveDay}
              openTask={openTask}
            />
          ) : view === 'agenda' ? (
            <AgendaList
              days={range.days}
              tz={tz}
              today={today}
              byDay={byDay}
              colorOf={cv.colorOf}
              dayLabel={(d) => (d === today ? `Hôm nay · ${dayLong(d)}` : dayLong(d))}
              onOpen={openA}
              onSlot={(d) => book(d, d === today ? nextHour : 9 * 60)}
              openTask={openTask}
            />
          ) : (
            <TimeGrid
              columns={columns}
              hours={hours}
              nowMin={range.days.includes(today) ? nowW.min : null}
              colorOf={cv.colorOf}
              lockColumns={view === 'team'}
              onSlot={(ci, min) => book(columns[ci].ymd, min)}
              onRange={(ci, from, to) => book(columns[ci].ymd, from, to)}
              onOpen={openA}
              onDrop={onDrop}
              onKeyMove={onKeyMove}
              openTask={openTask}
            />
          )}
        </main>
      </div>

      <button type="button" className="cb-fab" onClick={bookNow} aria-label="Đặt lịch">
        <Plus size={22} aria-hidden="true" />
      </button>
      {open && <ApptPanel id={open} tz={tz} tone={openAppt ? tone(openAppt.calendar_id) : toneOf(0)} onClose={() => setOpen(null)} onChanged={data.reload} />}
      {slot && !full && (
        <QuickBook
          key={`${slot.ymd}${slot.min}${slot.end ?? ''}`}
          slot={slot}
          cals={cals.filter((c) => c.active)}
          tz={tz}
          at={at}
          onClose={() => setSlot(null)}
          onDone={() => (setSlot(null), data.reload())}
          onMore={(s) => (setSlot(null), setFull(s))}
        />
      )}
      {full && <BookDialog slot={full} calendars={cals.filter((c) => c.active)} tz={tz} onClose={() => setFull(null)} onDone={() => (setFull(null), data.reload())} />}
      {pending?.kind === 'conflict' && (
        <ConflictDialog
          issues={pending.issues}
          title="Vẫn dời lịch?"
          confirm="Vẫn dời"
          onCancel={() => setPending(null)}
          onConfirm={() => {
            const p = pending;
            setPending(null);
            void move(p.appt, p.start, p.end, true);
          }}
        />
      )}
      {pending?.kind === 'scope' && <ScopeDialog title="Dời lịch hẹn" allowWide={pending.sameDay} onCancel={() => setPending(null)} onPick={(s) => scoped(pending, s)} />}
    </div>
  );
}
