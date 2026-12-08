import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_SCHEDULE, upcomingSessions, type Schedule } from '../../../server/services/webinar-schedule';
import { webinarMoreValues } from '../areas/marketing-fields';
import { anyFilled } from '../areas/fields-model';
import { api } from '../api';
import { defaultTimezone } from '../i18n/regional';
import { useTags } from '../tags';
import { Badge, Check, CodeBox, Empty, Field, Input, PageHead, Select, Spinner, TagInput, Textarea, act, navigate, useLoad } from '../ui';
import { fmtDuration, fmtSession, parseDuration, parseMoment, setIn, zones } from '../pages/WebinarKit';
import { ListEditor, VideoPicker, WeekdayChips, type TabProps } from '../pages/WebinarTabs';
import { MERGE, MomentInput, UNITS, split } from '../pages/WebinarRoomTab';
import { StatsTab } from '../pages/WebinarStats';
import { RESULTS, STEPS, checklist, fieldId, isStep, missing, publishReason, stepDone, type CheckItem, type StepKey } from './webinar-steps-model';
import './webinar-steps.css';

/**
 * The webinar editor in shell v2: steps (Video → Lịch → Trang đăng ký → Phòng & ưu đãi → Nhắc hẹn, then Kết quả) with a check
 * mark when done, one step's form at a time (frequent fields open, the rest folded), and a panel that always shows what is
 * still missing to publish – each item jumps to the field that fixes it. Same data and saving as the classic editor
 * (pages/WebinarEditor.tsx): the whole form is saved at once and the server validates it.
 */

const FIELDS = ['title', 'slug', 'description', 'presenter_name', 'presenter_photo', 'video', 'duration_s', 'schedule', 'settings'] as const;
const pick = (w: any) => Object.fromEntries(FIELDS.map((k) => [k, w[k]]));

/** A folded group of rarer fields; open from the start when something in it differs from the defaults. */
function Fold({ title, values, children, tour }: { title: string; values?: readonly unknown[]; children: ReactNode; tour?: string }) {
  const [open] = useState(() => (values ? anyFilled(values) : false));
  return (
    <details className="wbs-fold" open={open} data-tour={tour}>
      <summary>{title}</summary>
      <div className="wbs-fold-body">{children}</div>
    </details>
  );
}

/** A spot a checklist item can jump to. */
const Spot = ({ k, children }: { k: string; children: ReactNode }) => (
  <div id={fieldId(k)} className="wbs-spot">
    {children}
  </div>
);

// --- Video -----------------------------------------------------------------------------------------------------

function VideoStep({ form, set, w, reload }: TabProps & { reload: () => void }) {
  const [dur, setDur] = useState<string | null>(null);
  const shown = dur ?? (form.duration_s ? fmtDuration(form.duration_s) : '');
  const bad = dur !== null && dur.trim() !== '' && parseDuration(dur) === null;
  return (
    <>
      <Spot k="title">
        <Field label="Tên webinar" tour="webinar-title">
          <Input value={form.title} onChange={(v) => set('title', v)} maxLength={160} />
        </Field>
      </Spot>
      <Spot k="video">
        <div data-tour="webinar-source">
          <VideoPicker form={form} set={set} w={w} reload={reload} />
        </div>
      </Spot>
      <Spot k="duration">
        <Field label="Thời lượng" hint="Phút hoặc mm:ss, ví dụ 45 hoặc 45:30.">
          <div data-tour="webinar-duration">
            <Input
              value={shown}
              placeholder="45:00"
              aria-invalid={bad}
              className={bad ? 'wb-bad' : undefined}
              onChange={(v) => {
                setDur(v);
                const n = parseDuration(v);
                if (n !== null) set('duration_s', n);
                else if (v.trim() === '') set('duration_s', 0);
              }}
            />
          </div>
        </Field>
      </Spot>
    </>
  );
}

// --- Lịch --------------------------------------------------------------------------------------------------------

const LATE: [string, string][] = [
  ['0', 'Chỉ đúng giờ'],
  ['5', 'Đến 5 phút sau khi bắt đầu'],
  ['15', 'Đến 15 phút sau khi bắt đầu'],
  ['30', 'Đến 30 phút sau khi bắt đầu'],
  ['60', 'Đến 60 phút sau khi bắt đầu'],
  ['9999', 'Đến khi kết thúc'],
];
const KIND: Record<string, string> = { fixed: 'cố định', date: 'riêng lẻ', jit: 'just in time', ondemand: 'ngay' };

function ScheduleStep({ form, set, w }: TabProps) {
  const s: Schedule = form.schedule;
  const tz = s.tz || w.tz || defaultTimezone();
  const all = useMemo(zones, []);
  const more = webinarMoreValues(form, DEFAULT_SCHEDULE).schedule;
  const preview = useMemo(() => {
    try {
      return upcomingSessions(s, tz, new Date(), { limit: 5 });
    } catch {
      return [];
    }
  }, [s, tz]);
  return (
    <>
      <Spot k="schedule">
        <div data-tour="webinar-schedule" className="wbs-stack">
          <Check checked={s.fixed.enabled} onChange={(v) => set('schedule.fixed.enabled', v)} label="Giờ cố định mỗi tuần" />
          {s.fixed.enabled && (
            <div className="wbs-sub">
              <Field label="Thứ">
                <WeekdayChips value={s.fixed.weekdays} onChange={(v) => set('schedule.fixed.weekdays', v)} />
              </Field>
              <Field label="Giờ">
                <ListEditor items={s.fixed.times} onChange={(v) => set('schedule.fixed.times', v)} blank="19:00" add="+ Giờ" render={(v, c) => <input type="time" value={v} onChange={(e) => c(e.target.value)} aria-label="Giờ" />} />
              </Field>
            </div>
          )}
          <Field label="Buổi riêng lẻ">
            <ListEditor items={s.dates} onChange={(v) => set('schedule.dates', v)} blank={`${new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)}T19:00`} add="+ Buổi" render={(v, c) => <input type="datetime-local" value={v} onChange={(e) => c(e.target.value)} aria-label="Ngày và giờ" />} />
          </Field>
        </div>
      </Spot>
      <div className="wbs-next" data-tour="webinar-sessions-preview">
        <span className="muted">Sắp tới</span>
        {preview.length ? (
          preview.map((p) => (
            <span key={p.start} className="wbs-pill">
              {p.kind === 'ondemand' ? 'Bắt đầu ngay' : fmtSession(p.start, tz)} <small className="muted">{KIND[p.kind]}</small>
            </span>
          ))
        ) : (
          <span className="muted">chưa có buổi nào</span>
        )}
      </div>
      <Fold title="Just in time & bắt đầu ngay" values={[!!s.jit.enabled, !!s.ondemand.enabled]}>
        <Check checked={s.jit.enabled} onChange={(v) => set('schedule.jit.enabled', v)} label="Bắt đầu đều đặn (ví dụ mỗi 15 phút)" />
        {s.jit.enabled && (
          <div className="wbs-sub">
            <div className="grid3">
              <Field label="Mỗi">
                <Select value={String(s.jit.every_min)} onChange={(v) => set('schedule.jit.every_min', Number(v))} options={['5', '10', '15', '20', '30', '45', '60', '90', '120'].map((m) => [m, `${m} phút`] as [string, string])} />
              </Field>
              <Field label="Từ">
                <input type="time" value={s.jit.from} onChange={(e) => set('schedule.jit.from', e.target.value)} />
              </Field>
              <Field label="Đến">
                <input type="time" value={s.jit.to === '24:00' ? '23:59' : s.jit.to} onChange={(e) => set('schedule.jit.to', e.target.value)} />
              </Field>
            </div>
            <Field label="Vào các thứ">
              <WeekdayChips value={s.jit.weekdays} onChange={(v) => set('schedule.jit.weekdays', v)} />
            </Field>
          </div>
        )}
        <Check checked={s.ondemand.enabled} onChange={(v) => set('schedule.ondemand.enabled', v)} label="Cho “Bắt đầu ngay” – đăng ký xong vào phòng luôn" />
      </Fold>
      <Fold title="Múi giờ, ngày nghỉ & mở trước" values={[s.tz, s.blackout, s.horizon_days !== DEFAULT_SCHEDULE.horizon_days]}>
        <Field label="Múi giờ của lịch">
          <Select value={s.tz} onChange={(v) => set('schedule.tz', v)} placeholder={`Theo doanh nghiệp (${w.tz ?? defaultTimezone()})`} options={all} />
        </Field>
        <Field label="Mở đăng ký trước (ngày)">
          <Input type="number" min={1} max={90} value={s.horizon_days} onChange={(v) => set('schedule.horizon_days', Number(v) || 14)} />
        </Field>
        <Field label="Ngày nghỉ (không có buổi)">
          <ListEditor
            items={s.blackout}
            onChange={(v) => set('schedule.blackout', v)}
            blank={new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10)}
            add="+ Ngày nghỉ"
            render={(v, c) => {
              const [a, z] = v.split('..');
              return (
                <span className="row wbs-range">
                  <input type="date" value={a} onChange={(e) => c(z ? `${e.target.value}..${z}` : e.target.value)} aria-label="Từ ngày" />
                  <span className="muted">đến</span>
                  <input type="date" value={z ?? ''} min={a} onChange={(e) => c(e.target.value ? `${a}..${e.target.value}` : a)} aria-label="Đến ngày (không bắt buộc)" />
                </span>
              );
            }}
          />
        </Field>
      </Fold>
      <Fold title="Số chỗ & vào muộn" values={more.slice(4)}>
        <div className="grid2">
          <Field label="Số chỗ mỗi buổi" hint="0 = không giới hạn.">
            <Input type="number" min={0} value={s.max_per_session} onChange={(v) => set('schedule.max_per_session', Math.max(0, Number(v) || 0))} />
          </Field>
          <Field label="Cho vào muộn">
            <Select value={String(s.late_join_min)} onChange={(v) => set('schedule.late_join_min', Number(v))} options={LATE} />
          </Field>
        </div>
      </Fold>
    </>
  );
}

// --- Trang đăng ký ---------------------------------------------------------------------------------------------

const TAGS: [string, string][] = [
  ['attended', 'Đã tham gia'],
  ['missed', 'Vắng mặt'],
  ['cta', 'Bấm vào ưu đãi'],
  ['purchased', 'Mua sau ưu đãi'],
  ['replay', 'Xem lại'],
];

function RegistrationStep({ form, set, w }: TabProps) {
  const r = form.settings.registration;
  const t = form.settings.tags;
  const tags = useTags();
  const forms = useLoad(() => api.get<any[]>('/api/forms').catch(() => []), []);
  const more = webinarMoreValues(form, DEFAULT_SCHEDULE);
  return (
    <>
      <div data-tour="webinar-registration">
        <Spot k="description">
          <Field label="Mô tả">
            <Textarea value={form.description} onChange={(v) => set('description', v)} rows={4} />
          </Field>
        </Spot>
        <Field label="Diễn giả">
          <Input value={form.presenter_name} onChange={(v) => set('presenter_name', v)} placeholder="Nguyễn Thị Lan" />
        </Field>
        <Spot k="consent">
          <Field label="Chữ đồng ý">
            <Textarea value={r.consent_text} onChange={(v) => set('settings.registration.consent_text', v)} rows={3} />
          </Field>
        </Spot>
      </div>
      <Fold title="Trang & sau khi đăng ký" values={[form.presenter_photo, r.headline, r.redirect_url, r.notify_team]}>
        <Field label="Tiêu đề lớn (không bắt buộc)" hint="Không dùng chữ “live”: webinar này là tự động.">
          <Input value={r.headline} onChange={(v) => set('settings.registration.headline', v)} />
        </Field>
        <div className="grid2">
          <Field label="Chữ trên nút">
            <Input value={r.button_text} onChange={(v) => set('settings.registration.button_text', v)} />
          </Field>
          <Field label="Ảnh diễn giả (link)">
            <Input value={form.presenter_photo} onChange={(v) => set('presenter_photo', v)} placeholder="https://…/anh.jpg" />
          </Field>
        </div>
        <Field label="Địa chỉ trang">
          <div className="row wbs-slug">
            <span className="muted">{location.origin}/w/</span>
            <Input value={form.slug} onChange={(v) => set('slug', v)} />
          </div>
        </Field>
        <Field label="Lời cảm ơn sau khi đăng ký">
          <Textarea value={r.thanks_text} onChange={(v) => set('settings.registration.thanks_text', v)} rows={2} />
        </Field>
        <Field label="Chuyển tới trang (không bắt buộc)">
          <Input value={r.redirect_url} placeholder="https://…" onChange={(v) => set('settings.registration.redirect_url', v)} />
        </Field>
        <Check checked={r.notify_team} onChange={(v) => set('settings.registration.notify_team', v)} label="Báo nhóm qua email mỗi lượt đăng ký" />
      </Fold>
      <Fold title="Số điện thoại & SMS" values={[r.ask_phone]}>
        <Check checked={r.ask_phone} onChange={(v) => set('settings.registration.ask_phone', v)} label="Hỏi số điện thoại (để nhắc qua SMS)" />
        {r.ask_phone && (
          <div className="wbs-sub">
            <Check checked={r.phone_required} onChange={(v) => set('settings.registration.phone_required', v)} label="Bắt buộc nhập số" />
            <Field label="Chữ đồng ý nhận SMS">
              <Input value={r.sms_consent_text} onChange={(v) => set('settings.registration.sms_consent_text', v)} />
            </Field>
          </div>
        )}
      </Fold>
      <Fold title="Gắn tag" values={more.tags}>
        <Field label="Khi đăng ký">
          <TagInput value={r.tags} onChange={(v) => set('settings.registration.tags', v)} suggestions={tags} />
        </Field>
        {TAGS.map(([k, label]) => (
          <Field key={k} label={label}>
            <TagInput value={t[k]} onChange={(v) => set(`settings.tags.${k}`, v)} suggestions={tags} />
          </Field>
        ))}
      </Fold>
      <Fold title="Form tự đăng ký" values={[r.form_ids]}>
        {(forms.data ?? []).length ? (
          (forms.data ?? []).map((f: any) => (
            <Check key={f.id} checked={r.form_ids.includes(f.id)} onChange={(on) => set('settings.registration.form_ids', on ? [...r.form_ids, f.id] : r.form_ids.filter((x: string) => x !== f.id))} label={f.name} />
          ))
        ) : (
          <p className="muted">Chưa có form nào.</p>
        )}
      </Fold>
      <Fold title="Liên kết & mã nhúng">
        <Field label="Liên kết">
          <CodeBox text={w.urls?.page ?? ''} />
        </Field>
        <Field label="Mã nhúng vào trang phễu">
          <CodeBox text={w.urls?.embed ?? ''} />
        </Field>
      </Fold>
    </>
  );
}

// --- Phòng & ưu đãi --------------------------------------------------------------------------------------------

function RoomStep({ form, set, w }: TabProps) {
  const room = form.settings.room;
  const offer = form.settings.offer;
  const replay = form.settings.replay;
  const dur = form.duration_s ?? 0;
  const products = useLoad(() => api.get<any[]>('/api/products').catch(() => []), []);
  const forms = useLoad(() => api.get<any[]>('/api/forms').catch(() => []), []);
  const [offset, setOffset] = useState('0:00');
  const target = offer.target ?? { type: 'url', url: '' };
  const newId = () => Math.random().toString(36).slice(2, 10);
  const preview = async () => {
    const r = await act(() => api.post(`/api/webinars/${w.id}/preview-link`, { offset_s: parseMoment(offset) ?? 0 }));
    if (r?.url) window.open(r.url, '_blank', 'noopener');
  };
  return (
    <>
      <div data-tour="webinar-offer" className="wbs-stack">
        <Check checked={offer.enabled} onChange={(v) => set('settings.offer.enabled', v)} label="Hiện ưu đãi trong phòng" />
        {offer.enabled && (
          <div className="wbs-sub">
            <div className="grid2">
              <Field label="Hiện lúc (mm:ss)">
                <MomentInput label="Thời điểm hiện ưu đãi" value={offer.at_s} max={dur} onChange={(s) => set('settings.offer.at_s', s)} />
              </Field>
              <Field label="Chữ trên nút">
                <Input value={offer.button_text} onChange={(v) => set('settings.offer.button_text', v)} />
              </Field>
            </div>
            <Spot k="offer-target">
              <div className="grid2">
                <Field label="Dẫn tới">
                  <Select value={target.type} onChange={(v) => set('settings.offer.target', v === 'product' ? { type: 'product', product_id: '' } : v === 'form' ? { type: 'form', form_id: '' } : { type: 'url', url: '' })} options={[['product', 'Sản phẩm (trang mua)'], ['form', 'Form / form đặt hàng'], ['url', 'Liên kết']]} />
                </Field>
                <Field label={target.type === 'product' ? 'Sản phẩm' : target.type === 'form' ? 'Form' : 'Địa chỉ'}>
                  {target.type === 'product' && <Select value={target.product_id} placeholder="Chọn sản phẩm…" onChange={(v) => set('settings.offer.target.product_id', v)} options={(products.data ?? []).map((p: any) => [p.id, p.name] as [string, string])} />}
                  {target.type === 'form' && <Select value={target.form_id} placeholder="Chọn form…" onChange={(v) => set('settings.offer.target.form_id', v)} options={(forms.data ?? []).map((f: any) => [f.id, f.name] as [string, string])} />}
                  {target.type === 'url' && <Input value={target.url} placeholder="https://…" onChange={(v) => set('settings.offer.target.url', v)} />}
                </Field>
              </div>
            </Spot>
            <Fold title="Nội dung & hạn ưu đãi" values={[offer.title, offer.text, offer.countdown_s]}>
              <Field label="Tiêu đề">
                <Input value={offer.title} onChange={(v) => set('settings.offer.title', v)} />
              </Field>
              <Field label="Mô tả">
                <Textarea value={offer.text} onChange={(v) => set('settings.offer.text', v)} rows={2} />
              </Field>
              <Field label="Hạn (phút, 0 = không hạn)" hint="Hết hạn thì nút không bấm được nữa, kể cả khi xem lại.">
                <Input type="number" min={0} value={Math.round((offer.countdown_s ?? 0) / 60)} onChange={(v) => set('settings.offer.countdown_s', Math.max(0, Number(v) || 0) * 60)} />
              </Field>
              <Check checked={offer.show_in_replay} onChange={(v) => set('settings.offer.show_in_replay', v)} label="Hiện cả khi xem lại (khi còn hạn)" />
            </Fold>
          </div>
        )}
      </div>
      <div className="wbs-preview" data-tour="webinar-preview">
        <span className="muted">Xem thử phòng từ</span>
        <input value={offset} onChange={(e) => setOffset(e.target.value)} placeholder="mm:ss" aria-label="Phút bắt đầu xem thử" />
        <button type="button" className="btn secondary small" onClick={preview}>
          Mở xem thử ↗
        </button>
      </div>
      <Fold title="Hỏi đáp & bộ đếm" tour="webinar-room" values={[room.show_counter, !room.questions]}>
        <Check checked={room.questions} onChange={(v) => set('settings.room.questions', v)} label="Người xem được đặt câu hỏi (vào Tin nhắn)" />
        <Check checked={room.show_counter} onChange={(v) => set('settings.room.show_counter', v)} label="Hiện số người trong phòng (luôn là số thật)" />
      </Fold>
      <Fold title={`Tin nhắn tự động${room.scripted.length ? ` (${room.scripted.length})` : ''}`} values={[room.scripted_enabled]}>
        <Check checked={room.scripted_enabled} onChange={(v) => set('settings.room.scripted_enabled', v)} label="Hiện tin nhắn tự động theo thời điểm" />
        {room.scripted_enabled && (
          <div className="wb-list">
            <p className="muted small">Mỗi tin luôn có nhãn “Tin nhắn tự động”.</p>
            {room.scripted.map((m: any, i: number) => (
              <div className="wb-line wb-top" key={m.id ?? i}>
                <MomentInput label="Thời điểm" value={m.at_s} max={dur} onChange={(s) => set(`settings.room.scripted.${i}.at_s`, s)} />
                <input value={m.name} placeholder="Tên" aria-label="Tên" className="wbs-name" onChange={(e) => set(`settings.room.scripted.${i}.name`, e.target.value)} />
                <input className="grow" value={m.text} placeholder="Tin nhắn" aria-label="Tin nhắn" onChange={(e) => set(`settings.room.scripted.${i}.text`, e.target.value)} />
                <button type="button" className="icon-btn" aria-label="Xoá tin nhắn" onClick={() => set('settings.room.scripted', room.scripted.filter((_: any, j: number) => j !== i))}>
                  ✕
                </button>
              </div>
            ))}
            <button type="button" className="btn small secondary" onClick={() => set('settings.room.scripted', [...room.scripted, { id: newId(), at_s: 0, name: 'Đội ngũ', text: '' }])}>
              + Tin nhắn
            </button>
          </div>
        )}
      </Fold>
      <Fold title={`Bình chọn${room.polls.length ? ` (${room.polls.length})` : ''}`} values={[room.polls]}>
        <div className="wb-list">
          {room.polls.map((p: any, i: number) => (
            <div className="wbs-poll" key={p.id ?? i}>
              <div className="wb-line wb-top">
                <MomentInput label="Thời điểm" value={p.at_s} max={dur} onChange={(s) => set(`settings.room.polls.${i}.at_s`, s)} />
                <input className="grow" value={p.question} placeholder="Câu hỏi" aria-label="Câu hỏi" onChange={(e) => set(`settings.room.polls.${i}.question`, e.target.value)} />
                <button type="button" className="icon-btn" aria-label="Xoá bình chọn" onClick={() => set('settings.room.polls', room.polls.filter((_: any, j: number) => j !== i))}>
                  ✕
                </button>
              </div>
              <Field label="Đáp án (mỗi dòng một)">
                <Textarea value={(p.options ?? []).join('\n')} rows={3} onChange={(v) => set(`settings.room.polls.${i}.options`, v.split('\n'))} />
              </Field>
              <div className="row">
                <Check checked={p.multiple} onChange={(v) => set(`settings.room.polls.${i}.multiple`, v)} label="Chọn nhiều đáp án" />
                <Check checked={p.show_results} onChange={(v) => set(`settings.room.polls.${i}.show_results`, v)} label="Hiện kết quả sau khi trả lời" />
              </div>
            </div>
          ))}
          <button type="button" className="btn small secondary" onClick={() => set('settings.room.polls', [...room.polls, { id: newId(), at_s: 0, question: '', options: ['', ''], multiple: false, show_results: true }])}>
            + Bình chọn
          </button>
        </div>
      </Fold>
      <Fold title="Xem lại" values={[!replay.enabled, replay.hours !== 48]}>
        <Check checked={replay.enabled} onChange={(v) => set('settings.replay.enabled', v)} label="Cho xem lại sau khi kết thúc" />
        {replay.enabled && (
          <Field label="Xem lại được trong (giờ)">
            <Input type="number" min={1} value={replay.hours} onChange={(v) => set('settings.replay.hours', Math.max(1, Number(v) || 48))} />
          </Field>
        )}
      </Fold>
      <Fold title="Chữ trong phòng">
        <div className="grid2">
          <Field label="Nhãn phòng">
            <Input value={room.label} onChange={(v) => set('settings.room.label', v)} placeholder="Webinar tự động" />
          </Field>
          <Field label="Nhãn bản xem lại">
            <Input value={room.replay_label} onChange={(v) => set('settings.room.replay_label', v)} placeholder="Xem lại" />
          </Field>
        </div>
        <p className="muted small">Không đổi thành “live”: webinar này là tự động.</p>
        <Field label="Chữ ở phòng chờ">
          <Textarea value={room.waiting_text} onChange={(v) => set('settings.room.waiting_text', v)} rows={2} />
        </Field>
        <Field label="Chữ sau khi kết thúc">
          <Textarea value={room.ended_text} onChange={(v) => set('settings.room.ended_text', v)} rows={2} />
        </Field>
      </Fold>
    </>
  );
}

// --- Nhắc hẹn ------------------------------------------------------------------------------------------------------

const UNIT_VI: Record<string, string> = { m: 'phút', h: 'giờ', d: 'ngày' };

function RemindersStep({ form, set }: TabProps) {
  const rem = form.settings.reminders;
  return (
    <>
      <Spot k="reminders">
        <div className="wbs-rems" data-tour="webinar-reminders">
          {rem.items.map((r: any, i: number) => {
            const [n, unit] = split(r.offset_min);
            const put = (patch: Record<string, unknown>) => Object.entries(patch).forEach(([k, v]) => set(`settings.reminders.items.${i}.${k}`, v));
            return (
              <div className="wbs-rem" key={r.key}>
                <div className="wbs-rem-row">
                  <span className="wbs-rem-when">{r.offset_min === 0 ? 'Lúc bắt đầu' : 'Trước'}</span>
                  <input type="number" min={0} value={n} aria-label="Số" className="wbs-num" onChange={(e) => put({ offset_min: Math.max(0, Number(e.target.value) || 0) * (UNITS.find((u) => u[0] === unit)?.[2] ?? 1) })} />
                  <Select value={unit} onChange={(u) => put({ offset_min: n * (UNITS.find((x) => x[0] === u)?.[2] ?? 1) })} options={UNITS.map(([k]) => [k, UNIT_VI[k]] as [string, string])} />
                  <Check checked={r.email} onChange={(v) => put({ email: v })} label="Email" />
                  <Check checked={r.sms} onChange={(v) => put({ sms: v })} label="SMS" />
                  <span className="grow" />
                  <button type="button" className="icon-btn" aria-label="Xoá nhắc hẹn" onClick={() => set('settings.reminders.items', rem.items.filter((_: any, j: number) => j !== i))}>
                    ✕
                  </button>
                </div>
                <details className="wbs-fold wbs-fold-in">
                  <summary>Nội dung</summary>
                  <div className="wbs-fold-body">
                    <Field label="Tiêu đề email">
                      <Input value={r.subject} onChange={(v) => put({ subject: v })} />
                    </Field>
                    <Field label="Nội dung email">
                      <Textarea value={r.body} rows={6} onChange={(v) => put({ body: v })} />
                    </Field>
                    <Field label="SMS (tối đa 320 ký tự)">
                      <Textarea value={r.sms_text} rows={2} onChange={(v) => put({ sms_text: v })} />
                    </Field>
                  </div>
                </details>
              </div>
            );
          })}
          <button
            type="button"
            className="btn small secondary"
            disabled={rem.items.length >= 8}
            onClick={() => {
              const base = rem.items[1] ?? rem.items[0];
              set('settings.reminders.items', [...rem.items, { key: `r${Date.now().toString(36)}`, offset_min: 30, email: true, sms: false, subject: base?.subject ?? '', body: base?.body ?? '', sms_text: base?.sms_text ?? '' }]);
            }}
          >
            + Nhắc hẹn
          </button>
        </div>
      </Spot>
      <Fold title="Email xác nhận đăng ký">
        <Field label="Tiêu đề">
          <Input value={rem.confirmation_subject} onChange={(v) => set('settings.reminders.confirmation_subject', v)} />
        </Field>
        <Field label="Nội dung" hint="Gửi ngay khi đăng ký, kèm tệp lịch (.ics) và link vào phòng.">
          <Textarea value={rem.confirmation_body} rows={10} onChange={(v) => set('settings.reminders.confirmation_body', v)} />
        </Field>
      </Fold>
      <Fold title="Biến có thể chèn">
        <p className="muted small wbs-merge">{MERGE.replace('|du}}', '|bạn}}')}</p>
        <p className="muted small">Mỗi nhắc hẹn gửi một lần cho mỗi lượt đăng ký; SMS chỉ gửi cho người đồng ý nhận SMS.</p>
      </Fold>
    </>
  );
}

// --- the panel and the editor --------------------------------------------------------------------------------------

function MissingPanel({ items, onGo, published }: { items: CheckItem[]; onGo: (i: CheckItem) => void; published: boolean }) {
  const need = items.filter((i) => i.required);
  const nice = items.filter((i) => !i.required);
  const left = need.filter((i) => !i.ok).length;
  const row = (i: CheckItem) => (
    <li key={i.key} className={i.ok ? 'ok' : undefined}>
      {i.ok ? (
        <span className="wbs-ok">
          <span aria-hidden>✓</span> {i.label}
        </span>
      ) : (
        <button type="button" className={`wbs-go${i.required ? ' need' : ''}`} onClick={() => onGo(i)}>
          <span aria-hidden>○</span> {i.label} <span aria-hidden>→</span>
        </button>
      )}
    </li>
  );
  return (
    <aside className="wbs-panel" aria-label="Để xuất bản">
      <h3>{published ? 'Đã xuất bản' : left ? `Để xuất bản · còn ${left}` : 'Sẵn sàng xuất bản'}</h3>
      <ul>{need.map(row)}</ul>
      <h4 className={nice.every((i) => i.ok) ? 'all-ok' : undefined}>Nên có</h4>
      <ul className={nice.every((i) => i.ok) ? 'all-ok' : undefined}>{nice.map(row)}</ul>
    </aside>
  );
}

export function WebinarSteps({ id, tab }: { id: string; tab?: string }) {
  const step: StepKey = isStep(tab) ? tab : 'basics';
  const { data, error, loading } = useLoad(() => api.get(`/api/webinars/${id}`), [id]);
  const [w, setW] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [saved, setSaved] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [jump, setJump] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setW(data);
    setForm(pick(data));
    setSaved(pick(data));
  }, [data]);

  const set = useCallback((path: string, value: unknown) => setForm((f: any) => setIn(f, path, value)), []);
  const dirty = useMemo(() => !!form && !!saved && JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);

  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => (e.preventDefault(), (e.returnValue = ''));
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  // After a jump from the panel: open the folds around the field, scroll to it, focus it and flash it once.
  useEffect(() => {
    if (!jump) return;
    const t = setTimeout(() => {
      const el = document.getElementById(fieldId(jump));
      setJump(null);
      if (!el) return;
      for (let p = el.parentElement; p; p = p.parentElement) if (p instanceof HTMLDetailsElement) p.open = true;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el.querySelector('input:not([type=hidden]), select, textarea') as HTMLElement | null)?.focus({ preventScroll: true });
      el.classList.remove('wbs-flash');
      void el.offsetWidth;
      el.classList.add('wbs-flash');
    }, 60);
    return () => clearTimeout(t);
  }, [jump, step]);

  if (loading && !w) return <Spinner />;
  if (error && !w) return <Empty>{error}</Empty>;
  if (!w || !form) return <Spinner />;

  const apply = (fresh: any) => {
    setW(fresh);
    setForm(pick(fresh));
    setSaved(pick(fresh));
  };
  const save = async (extra: Record<string, unknown> = {}, ok = 'Đã lưu') => {
    setBusy(true);
    const r = await act(() => api.patch(`/api/webinars/${id}`, { ...(extra.status === 'draft' ? {} : form), ...extra }), ok);
    setBusy(false);
    if (r) apply(r);
    return r;
  };
  const reloadVideo = async () => {
    const fresh = await api.get(`/api/webinars/${id}`);
    setW(fresh);
    setForm((f: any) => ({ ...f, video: fresh.video, duration_s: f.duration_s || fresh.duration_s }));
    setSaved((s: any) => ({ ...s, video: fresh.video }));
  };
  const go = (k: StepKey) => navigate(`webinars/${id}/${k}`);
  const onGo = (i: CheckItem) => {
    if (i.step !== step) go(i.step);
    setJump(i.key);
  };

  const items = checklist(form);
  const blocked = missing(form);
  const reason = publishReason(form);
  const published = w.status === 'published';
  const props = { form, set, w };

  return (
    <div className="wbs">
      <PageHead
        title={form.title || 'Webinar'}
        sub={
          <span className="wbs-sub-head">
            <Badge tone={published ? 'green' : 'gray'}>{published ? 'Đã xuất bản' : 'Bản nháp'}</Badge>
            <a href={w.urls.page} target="_blank" rel="noreferrer">
              Trang đăng ký ↗
            </a>
            {!published && reason && <span className="wbs-reason" id="wbs-reason">{reason}</span>}
          </span>
        }
      >
        {published ? (
          <button className="btn secondary" disabled={busy} onClick={() => save({ status: 'draft' }, 'Đã về bản nháp – trang không còn mở được')}>
            Về bản nháp
          </button>
        ) : (
          <button className="btn" data-tour="webinar-publish" disabled={busy || blocked.length > 0} title={reason || undefined} aria-describedby={reason ? 'wbs-reason' : undefined} onClick={() => save({ status: 'published' }, 'Đã xuất bản')}>
            Xuất bản
          </button>
        )}
        <button className="btn secondary" data-tour="webinar-save" disabled={!dirty || busy} onClick={() => save()}>
          {dirty ? 'Lưu' : 'Đã lưu ✓'}
        </button>
        <button className="btn secondary" onClick={() => navigate('webinars')}>
          ← Tất cả webinar
        </button>
      </PageHead>

      <nav className="wbs-steps" aria-label="Các bước">
        {STEPS.map((s, i) => {
          const done = stepDone(form, s.key);
          return (
            <button key={s.key} type="button" data-tour={`tab-${s.key}`} className={`wbs-step${step === s.key ? ' on' : ''}${done ? ' done' : ''}`} aria-current={step === s.key ? 'step' : undefined} onClick={() => go(s.key)}>
              <span className="wbs-dot" aria-hidden>
                {done ? '✓' : i + 1}
              </span>
              {s.label}
              {done && <span className="sr-only"> (xong)</span>}
            </button>
          );
        })}
        <span className="wbs-gap" />
        <button type="button" data-tour={`tab-${RESULTS.key}`} className={`wbs-step wbs-results${step === RESULTS.key ? ' on' : ''}`} aria-current={step === RESULTS.key ? 'step' : undefined} onClick={() => go(RESULTS.key)}>
          {RESULTS.label}
          {w.counts?.registrations ? <span className="wbs-count">{w.counts.registrations}</span> : null}
        </button>
      </nav>

      <div className={`wbs-body${step === 'stats' ? ' wide' : ''}`}>
        <section className="wbs-form" aria-label={step === 'stats' ? RESULTS.label : STEPS.find((s) => s.key === step)?.label}>
          {step === 'basics' && <VideoStep {...props} reload={reloadVideo} />}
          {step === 'schedule' && <ScheduleStep {...props} />}
          {step === 'registration' && <RegistrationStep {...props} />}
          {step === 'room' && <RoomStep {...props} />}
          {step === 'reminders' && <RemindersStep {...props} />}
          {step === 'stats' && (
            <div data-tour="webinar-stats">
              <StatsTab {...props} />
            </div>
          )}
          {step !== 'stats' && (
            <div className="wbs-foot">
              {STEPS.findIndex((s) => s.key === step) > 0 && (
                <button type="button" className="btn secondary" onClick={() => go(STEPS[STEPS.findIndex((s) => s.key === step) - 1].key)}>
                  ← Bước trước
                </button>
              )}
              <span className="grow" />
              {STEPS.findIndex((s) => s.key === step) < STEPS.length - 1 && (
                <button type="button" className="btn secondary" onClick={() => go(STEPS[STEPS.findIndex((s) => s.key === step) + 1].key)}>
                  Bước tiếp →
                </button>
              )}
            </div>
          )}
        </section>
        {step !== 'stats' && <MissingPanel items={items} onGo={onGo} published={published} />}
      </div>

      {dirty && step !== 'stats' && (
        <div className="wbs-savebar" role="status">
          <span>Có thay đổi chưa lưu</span>
          <button className="btn" disabled={busy} onClick={() => save()}>
            Lưu
          </button>
        </div>
      )}
    </div>
  );
}
