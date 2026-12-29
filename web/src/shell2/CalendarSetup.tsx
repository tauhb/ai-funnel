import { type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { api, money } from '../api';
import { ActionMenu, CodeBox, Empty, act, confirmAsk, toast } from '../ui';
import { ShareLink } from '../QrCode';
import { KIND_TEXT } from '../pages/TeamCalendarKit';
import { toneOf } from './calendar-board-model';
import './calendar-board.css';

/**
 * Shell v2 head of the pages behind the calendar (Cài đặt lịch, the appointment list, the rarer tools): back to the calendar,
 * a title and at most one button. `holds`: the data-tour keys on the calendar (tour/engine.tsx).
 */
export function SubHead({ title, onBack, action, holds }: { title: string; onBack: () => void; action?: ReactNode; holds?: string }) {
  return (
    <header className="cb-sub">
      <button type="button" className="btn ghost cb-back" data-tour-holds={holds} onClick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" /> Lịch hẹn
      </button>
      <h1>{title}</h1>
      {action}
    </header>
  );
}

const KIND_VI: Record<string, string> = { round_robin: 'Luân phiên', collective: 'Tập thể', group: 'Nhóm / lớp' };

/** One short line: duration, days, notice; then team, price, video, questions. */
function meta(c: any, type: any): string {
  const bits = [`${c.duration} phút`, `${Object.keys(c.availability ?? {}).length} ngày/tuần`, `báo trước ${c.min_notice} giờ`];
  if (type?.kind && type.kind !== 'single') bits.push(KIND_VI[type.kind] ?? KIND_TEXT[type.kind] ?? type.kind);
  if (type?.kind !== 'single' && type?.members?.length) bits.push(type.members.map((m: any) => m.name).join(', '));
  if (type?.kind === 'group') bits.push(`${type.capacity} chỗ${type.waitlist ? ' + danh sách chờ' : ''}`);
  if (type?.payment) bits.push(type.payment.mode === 'deposit' ? `cọc ${money(type.payment.deposit_cents, type.payment.currency)}` : `trả trước ${money(type.payment.amount_cents, type.payment.currency)}`);
  if (type?.video && type.video !== 'none') bits.push(({ meet: 'Google Meet', zoom: 'Zoom', teams: 'Teams', static: 'địa điểm cố định' } as Record<string, string>)[type.video] ?? type.video);
  if (type?.questions) bits.push(`${type.questions} câu hỏi`);
  return bits.join(' · ');
}

/** Cài đặt lịch: the calendars (booking pages) as quiet rows; link, QR and embed code fold open per row. */
export function CalendarSetup({ cals, typeOf, onEdit, onNew, onReload }: { cals: any[]; typeOf: (id: string) => any; onEdit: (c: any) => void; onNew: () => void; onReload: () => void }) {
  const copy = (url: string) => navigator.clipboard?.writeText(url).then(() => toast('Đã sao chép link'), () => toast(url));
  if (!cals.length)
    return (
      <Empty learn action={<button className="btn" onClick={onNew}>Tạo lịch</button>}>
        Chưa có lịch nào – khách đặt hẹn online qua trang đặt lịch.
      </Empty>
    );
  return (
    <div className="cb-setup-list">
      {cals.map((c, i) => (
        <article key={c.id} className={`cb-cal${c.active ? '' : ' off'}`} data-tour="calendar-card" style={{ ['--ev' as string]: toneOf(i) } as CSSProperties}>
          <div className="cb-cal-row">
            <span className="cb-dot" aria-hidden="true" />
            <div className="cb-cal-who">
              <strong>
                {c.name}
                {!c.active && <span className="cb-off">đã tắt</span>}
              </strong>
              <small>{meta(c, typeOf(c.id))}</small>
            </div>
            <div className="cb-cal-acts">
              <button className="btn secondary small" onClick={() => copy(c.url)}>
                Sao chép link
              </button>
              <button className="btn secondary small" data-tour="calendar-edit" onClick={() => onEdit(c)}>
                Sửa
              </button>
              <ActionMenu label={`Thêm cho ${c.name}`}>
                <a className="btn secondary" href={c.url} target="_blank" rel="noreferrer">
                  Mở trang đặt lịch <ExternalLink size={13} aria-hidden="true" />
                </a>
                <button className="btn secondary" onClick={() => act(() => api.patch(`/api/calendars/${c.id}`, { active: !c.active })).then(onReload)}>
                  {c.active ? 'Tắt lịch' : 'Bật lịch'}
                </button>
                <button className="btn secondary danger" onClick={() => confirmAsk('Xóa lịch này và mọi lịch hẹn của nó?') && act(() => api.del(`/api/calendars/${c.id}`)).then(onReload)}>
                  Xóa lịch
                </button>
              </ActionMenu>
            </div>
          </div>
          <details className="cb-cal-link" data-tour="calendar-link">
            <summary>Link, mã QR và mã nhúng</summary>
            <ShareLink url={c.url} title={`Trang đặt lịch ${c.name}`} />
            <CodeBox text={`<iframe src="${c.url}?embed=1" style="width:100%;min-height:720px;border:0"></iframe>`} />
          </details>
        </article>
      ))}
    </div>
  );
}
