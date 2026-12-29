import { ArrowLeft, ChevronRight, Clock, MoreHorizontal } from 'lucide-react';
import { Suspense, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, msgStatus } from '../api';
import { channelIcon, Icon } from '../icons';
import { fmtMoney } from '../i18n';
import { defaultCurrency } from '../i18n/regional';
import { act, Check, confirmAsk, Field, Input, navigate, RouteScope, Select, Textarea, useLoad } from '../ui';
import { can, useSession } from '../session';
import { MoreFields } from '../areas/fields';
import { Later, PageSuspense, lazyPages } from '../lazy';
import { useTags } from '../tags';
import { ContactTagInput } from '../tag-chip';
import { PinDialog } from '../canvas/pin';
import { messageText } from '../pages/EmailBuilder';
import { MessageMedia, useMetaComposer } from '../pages/MetaInbox';
import { AiComposerAddon } from '../pages/AiAssistant';
import { CallButton, CallInfo } from '../pages/Calls';
import { MailEngagement } from '../pages/MailEngagement';
import { NotesPanel } from '../pages/NotesPlus';
import { AssociationsPanel } from '../pages/ObjectKit';
import { ContactScore, ScoreChip } from './ScoreCard';
import { ContactService } from '../pages/HealthScore';
import { ContactCourses } from '../pages/Courses';
import { ContactAttribution } from '../pages/Attribution';
import { PluginPanels } from '../werkstatt/PluginFrame';
import { STAGE_LABEL, STAGE_TONE, type Stage } from './customers-model';
import { changed, dayYear, followText, HEALTH_WORD, inDays, initials, shortDate, when, type FollowUp } from './profile-model';
import { ProfileList } from './ProfileList';
import './profile.css';

const { ContactConsent } = lazyPages(() => import('../pages/ConsentContact'), 'ContactConsent');
// the composer and the GDPR erasure live with the classic page: loaded from its chunk, so that page stays a chunk of its own
const { Composer, PrivacyErase } = lazyPages(() => import('../pages/Contacts'), 'Composer', 'PrivacyErase');
const { ContactDupeBanner, ContactSequences } = lazyPages(() => import('../pages/ContactSales'), 'ContactDupeBanner', 'ContactSequences');

/**
 * Hồ sơ khách hàng of shell v2 (research/mau-ho-so/canvas/project/Main.dc.html): who the person is and the three frequent
 * actions in the head, the facts people look up first in one strip, everything else in six tabs – so no part of the page
 * falls below another on a narrow screen; the contact list beside it folds away. Rare actions sit in the ⋯ menu.
 * Everything the classic page (pages/Contacts.tsx ContactDetail) can do is here – that page stays for the other frames.
 */

/** [field, label] of the contact card, in the order of the classic page. */
const FIELDS: [string, string][] = [
  ['last_name', 'Họ và tên đệm'],
  ['first_name', 'Tên'],
  ['phone', 'Điện thoại'],
  ['email', 'Email'],
  ['company', 'Công ty'],
  ['website', 'Website'],
  ['address', 'Địa chỉ'],
  ['postal_code', 'Mã bưu chính'],
  ['city', 'Thành phố'],
  ['country', 'Quốc gia'],
  ['date_of_birth', 'Ngày sinh'],
  ['source', 'Nguồn'],
];
const MAIN = ['last_name', 'first_name', 'phone', 'email', 'company'];

const OPP_STATUS: Record<string, [string, string]> = { open: ['đang mở', 'wait'], won: ['đã chốt', 'ok'], lost: ['đã mất', 'bad'], abandoned: ['bỏ dở', 'none'] };
const APPT_STATUS: Record<string, [string, string]> = { confirmed: ['đã xác nhận', 'wait'], cancelled: ['đã hủy', 'bad'], showed: ['đã đến', 'ok'], noshow: ['không đến', 'bad'], blocked: ['chặn lịch', 'none'] };

type Tab = 'act' | 'msg' | 'note' | 'sale' | 'care' | 'info';

interface Summary {
  stage: Stage;
  owner: string;
  spent: { currency: string; cents: number } | null;
  conversation_id: string | null;
  open_deals: { count: number; value: number } | null;
  next_appointment: { id: string; title: string; start_at: string } | null;
}

const LIST_KEY = 'aif.profile.list';
const store = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : (JSON.parse(v) as T);
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* private mode: only for this visit */
    }
  },
};

const money = (cents: number, currency: string) => fmtMoney(cents, currency, { maximumFractionDigits: 0 });

/** A titled part of a tab. */
function Part({ id, title, children, tour }: { id?: string; title?: string; children: ReactNode; tour?: string }) {
  return (
    <section className="hs-part" id={id} data-tour={tour}>
      {title && <h2>{title}</h2>}
      <Suspense fallback={<div aria-busy="true" className="hs-wait-s" />}>{children}</Suspense>
    </section>
  );
}

/** "Theo dõi lại": put the contact aside until a date (server/modules/contact-followup.ts). */
function FollowButton({ id }: { id: string }) {
  const { data, reload } = useLoad(() => api.get<FollowUp>(`/api/contacts/${id}/follow-up`).catch(() => null), [id]);
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(inDays(7));
  const [note, setNote] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('mousedown', out), document.removeEventListener('keydown', key));
  }, [open]);
  if (!data) return null;
  const f = followText(data);
  const set = async (at: string, why = '') => {
    if (await act(() => api.put(`/api/contacts/${id}/follow-up`, { at, note: why }), `Đã hoãn đến ${shortDate(at)}`)) (setOpen(false), setNote(''), reload());
  };
  return (
    <div className="hs-more" ref={box}>
      <button className={`btn secondary hs-followb${f.on ? ' on' : ''}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Clock size={15} aria-hidden="true" /> {f.on ? f.title : 'Theo dõi lại'}
      </button>
      {open && (
        <div className="hs-fpop" role="dialog" aria-label="Theo dõi lại">
          <p>
            {f.on ? <strong>{f.title}</strong> : 'Tạm gác khách này, đến hẹn tự hiện lại.'}
            {f.on && f.sub && <span translate="no">{f.sub}</span>}
            {f.on && data.set_by && <span translate="no">{data.set_by}</span>}
          </p>
          <div className="hs-fdays">
            {(
              [
                [3, '3 ngày'],
                [7, '1 tuần'],
                [30, '1 tháng'],
              ] as [number, string][]
            ).map(([n, label]) => (
              <button key={n} className="btn small secondary" onClick={() => void set(inDays(n), note)}>
                {label}
              </button>
            ))}
          </div>
          <Input value={note} onChange={setNote} placeholder="Lý do (không bắt buộc)" aria-label="Lý do theo dõi lại" />
          <div className="hs-fday">
            <input type="date" value={day} min={inDays(1)} onChange={(e) => setDay(e.target.value)} aria-label="Theo dõi lại vào ngày" />
            <button className="btn small" disabled={!day} onClick={() => void set(day, note)}>
              Hẹn ngày này
            </button>
          </div>
          {f.on && (
            <button className="btn small ghost" onClick={() => act(() => api.del(`/api/contacts/${id}/follow-up`), 'Đã xong theo dõi lại').then(() => (setOpen(false), reload()))}>
              Đã xong, bỏ hẹn
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** The ⋯ menu of the head: the rare actions. */
function MoreMenu({ c, phone, onCall, onReview, onPin, onErase, onBook, onInvoice }: { c: any; phone: string; onCall: () => void; onReview: () => void; onPin?: () => void; onErase: () => void; onBook: () => void; onInvoice: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('mousedown', out), document.removeEventListener('keydown', key));
  }, [open]);
  const loc = encodeURIComponent(localStorage.getItem('pghl.location') ?? '');
  const close = (fn: () => void) => () => (setOpen(false), fn());
  return (
    <div className="hs-more" ref={box}>
      <button className="btn secondary hs-ico" aria-label="Thêm thao tác" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="hs-menu" role="menu">
          {/* on a phone the head keeps only "Nhắn tin": the other two frequent actions open here */}
          <button role="menuitem" className="hs-narrow" onClick={close(onBook)}>
            <Icon name="calendars" size={15} /> Đặt lịch
          </button>
          <button role="menuitem" onClick={close(onInvoice)}>
            <Icon name="invoices" size={15} /> Tạo hóa đơn
          </button>
          {phone && (
            <a role="menuitem" href={`tel:${phone.replace(/\s+/g, '')}`} onClick={() => setOpen(false)}>
              <Icon name="phone" size={15} /> Gọi {phone}
            </a>
          )}
          <span className="hs-callbtn">
            <CallButton contactId={c.id} phone={phone} label="Gọi qua tổng đài" onStarted={() => (setOpen(false), onCall())} />
          </span>
          <button role="menuitem" onClick={close(onReview)}>
            <Icon name="reviews" size={15} /> Yêu cầu đánh giá
          </button>
          {onPin && (
            <button role="menuitem" onClick={close(onPin)}>
              <Icon name="canvas" size={15} /> Lên canvas
            </button>
          )}
          <a role="menuitem" href={`/api/contacts/${encodeURIComponent(c.id)}/privacy-export?locationId=${loc}`} onClick={() => setOpen(false)}>
            <Icon name="download" size={15} /> Xuất dữ liệu GDPR
          </a>
          <button role="menuitem" onClick={close(onErase)}>
            <Icon name="shield" size={15} /> Xóa theo GDPR
          </button>
          <hr />
          <button
            role="menuitem"
            className="hs-danger"
            onClick={close(async () => {
              if (confirmAsk('Xóa hẳn liên hệ này?') && (await act(() => api.del(`/api/contacts/${c.id}`), 'Đã xóa'))) navigate('contacts');
            })}
          >
            <Icon name="trash" size={15} /> Xóa liên hệ
          </button>
        </div>
      )}
    </div>
  );
}

/** The contact card: read, or edit with the rarer fields and the custom fields behind "Thêm trường". */
function InfoSection({ c, fields, sum, onSaved }: { c: any; fields: any[]; sum?: Summary; onSaved: (r: any) => void }) {
  const [edit, setEdit] = useState<any>(null);
  const start = () => setEdit({ ...Object.fromEntries(FIELDS.map(([k]) => [k, c[k] ?? ''])), custom: { ...(c.custom ?? {}) } });
  const before = { ...Object.fromEntries(FIELDS.map(([k]) => [k, c[k] ?? ''])), custom: { ...(c.custom ?? {}) } };
  const save = async () => {
    const patch = changed(before, edit);
    if (!Object.keys(patch).length) return setEdit(null);
    const r = await act(() => api.patch(`/api/contacts/${c.id}`, patch), 'Đã lưu');
    if (r) (onSaved(r), setEdit(null));
  };
  const input = (k: string, l: string) => (
    <Field key={k} label={l}>
      <Input value={edit[k]} onChange={(v) => setEdit({ ...edit, [k]: v })} type={k === 'date_of_birth' ? 'date' : k === 'email' ? 'email' : 'text'} />
    </Field>
  );
  if (edit) {
    return (
      <div className="hs-edit">
        {FIELDS.filter(([k]) => MAIN.includes(k)).map(([k, l]) => input(k, l))}
        <MoreFields id="profile-edit" label="Thêm trường" values={[...FIELDS.filter(([k]) => !MAIN.includes(k) && k !== 'source').map(([k]) => edit[k]), ...Object.values(edit.custom ?? {})]} count={FIELDS.length - MAIN.length + fields.length}>
          {FIELDS.filter(([k]) => !MAIN.includes(k)).map(([k, l]) => input(k, l))}
          {fields.map((f) => (
            <Field key={f.id} label={f.label}>
              {f.type === 'select' ? (
                <Select value={edit.custom[f.key]} onChange={(v) => setEdit({ ...edit, custom: { ...edit.custom, [f.key]: v } })} placeholder="–" options={f.options} />
              ) : f.type === 'textarea' ? (
                <Textarea value={edit.custom[f.key]} onChange={(v) => setEdit({ ...edit, custom: { ...edit.custom, [f.key]: v } })} />
              ) : (
                <Input value={edit.custom[f.key]} type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} onChange={(v) => setEdit({ ...edit, custom: { ...edit.custom, [f.key]: v } })} />
              )}
            </Field>
          ))}
        </MoreFields>
        <div className="hs-row">
          <button className="btn small" onClick={() => void save()}>
            Lưu
          </button>
          <button className="btn small secondary" onClick={() => setEdit(null)}>
            Hủy
          </button>
        </div>
      </div>
    );
  }
  const shown = (k: string) => (k === 'source' ? c.source_label || c.source : c[k]);
  const custom = fields.filter((f) => c.custom?.[f.key] !== undefined && c.custom?.[f.key] !== '');
  return (
    <>
      <dl className="hs-kv">
        <dt>Họ và tên</dt>
        <dd translate="no">{c.name}</dd>
        {FIELDS.filter(([k]) => k !== 'first_name' && k !== 'last_name' && shown(k)).map(([k, l]) => (
          <div key={k} className="hs-kvr">
            <dt>{l}</dt>
            <dd translate="no" className={k === 'phone' ? 'num' : undefined}>
              {k === 'email' ? <a href={`mailto:${c[k]}`}>{c[k]}</a> : k === 'phone' ? <a href={`tel:${c[k]}`}>{c[k]}</a> : k === 'website' ? <a href={/^https?:/.test(c[k]) ? c[k] : `https://${c[k]}`} target="_blank" rel="noreferrer">{c[k]}</a> : shown(k)}
            </dd>
          </div>
        ))}
        {custom.map((f) => (
          <div key={f.id} className="hs-kvr">
            <dt>{f.label}</dt>
            <dd translate="no">{String(c.custom[f.key])}</dd>
          </div>
        ))}
        {sum && (
          <>
            <dt>Giai đoạn</dt>
            <dd>
              <span className={`t2-st ${STAGE_TONE[sum.stage]}`}>{STAGE_LABEL[sum.stage]}</span>
            </dd>
            {sum.owner && (
              <>
                <dt>Phụ trách</dt>
                <dd translate="no">{sum.owner}</dd>
              </>
            )}
            {sum.spent && (
              <>
                <dt>Đã chi</dt>
                <dd className="num">{money(sum.spent.cents, sum.spent.currency)}</dd>
              </>
            )}
            {sum.next_appointment && (
              <>
                <dt>Lịch sắp tới</dt>
                <dd>
                  {when(sum.next_appointment.start_at)} · <span translate="no">{sum.next_appointment.title}</span>
                </dd>
              </>
            )}
          </>
        )}
      </dl>
      <button className="btn small secondary" onClick={start}>
        Sửa
      </button>
    </>
  );
}

/** "Hoạt động", "Công việc": an input and a list, the shape every tab of the history has. */
function QuickInput({ hint, button, onSave, extra }: { hint: string; button: string; onSave: (text: string) => Promise<unknown>; extra?: ReactNode }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!v.trim()) return;
    setBusy(true);
    const ok = await onSave(v.trim());
    setBusy(false);
    if (ok) setV('');
  };
  return (
    <form
      className="hs-quick"
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={hint} aria-label={hint} />
      {extra}
      <button className="btn secondary" disabled={!v.trim() || busy}>
        {button}
      </button>
    </form>
  );
}

function Messages({ c, list, reload, templates, focus }: { c: any; list: any[] | undefined; reload: () => void; templates?: any[]; focus: number }) {
  const meta = useMetaComposer(c, list);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) box.current?.querySelector<HTMLElement>('textarea, input')?.focus();
  }, [focus, meta.ready]);
  const rows = [...(list ?? [])].reverse();
  return (
    <>
      <div className="hs-composer" ref={box}>
        {meta.ready && <Composer key={c.id} contact={c} onSent={reload} templates={templates} extra={meta.extra} initial={meta.initial} addon={(a) => <AiComposerAddon contactId={c.id} {...a} />} />}
      </div>
      {rows.length ? (
        <ul className="hs-feed">
          {rows.map((m) => (
            <li key={m.id} className={`hs-msg ${m.direction}`}>
              <span className="hs-when num">{when(m.created_at)}</span>
              <span>
                <span className="hs-what" translate="no">
                  {m.direction === 'in' ? '' : 'Bạn: '}
                  {m.subject && <strong>{m.subject} · </strong>}
                  {messageText(m.body)}
                </span>
                <MessageMedia m={m} />
                {m.channel === 'call' && <CallInfo m={m} />}
                <small className="hs-muted">
                  <Icon name={channelIcon(m.channel)} size={12} /> {msgStatus(m.status)}
                  <MailEngagement m={m} />
                  {m.error ? ` – ${m.error}` : ''}
                </small>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hs-empty">Chưa có tin nhắn.</p>
      )}
    </>
  );
}

function Tasks({ c, reload }: { c: any; reload: () => void }) {
  const [due, setDue] = useState('');
  return (
    <>
      <QuickInput
        hint="Việc cần làm…"
        button="Thêm"
        extra={<input type="date" className="hs-due" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Hạn" />}
        onSave={(title) => act(() => api.post('/api/tasks', { title, contact_id: c.id, due_at: due ? new Date(due).toISOString() : null })).then((r) => (r && (setDue(''), reload()), r))}
      />
      {c.tasks.length ? (
        <ul className="hs-feed hs-tasks">
          {c.tasks.map((x: any) => (
            <li key={x.id}>
              <Check
                checked={!!x.done}
                onChange={(v) => act(() => api.patch(`/api/tasks/${x.id}`, { done: v })).then(reload)}
                label={
                  <span className={x.done ? 'hs-done' : undefined}>
                    <span translate="no">{x.title}</span>
                    {x.due_at && <small className="hs-muted"> · hạn {shortDate(x.due_at)}</small>}
                  </span>
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="hs-empty">Chưa có công việc.</p>
      )}
    </>
  );
}

/** What people look up first, in view on every tab; an empty one leads to where it is filled in. */
function Facts({ c, spent, onTab }: { c: any; spent?: Summary['spent']; onTab: (t: Tab, anchor?: string) => void }) {
  const missing = (label: string, anchor?: string) => (
    <button type="button" onClick={() => onTab('info', anchor)}>
      {label}
    </button>
  );
  return (
    <dl className="hs-facts">
      <div>
        <dt>Điện thoại</dt>
        <dd translate="no">{c.phone ? <a href={`tel:${c.phone.replace(/\s+/g, '')}`}>{c.phone}</a> : missing('Thêm số')}</dd>
      </div>
      <div>
        <dt>Email</dt>
        <dd translate="no">{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : missing('Thêm email')}</dd>
      </div>
      <div>
        <dt>Đã chi</dt>
        <dd className="num">{money(spent?.cents ?? 0, spent?.currency ?? defaultCurrency())}</dd>
      </div>
      <div>
        <dt>Thẻ</dt>
        <dd>
          {c.tags.length ? (
            <button type="button" className="has" translate="no" title={c.tags.join(', ')} onClick={() => onTab('info', 'hs-tags')}>
              {c.tags.slice(0, 2).join(', ')}
              {c.tags.length > 2 && ` +${c.tags.length - 2}`}
            </button>
          ) : (
            missing('Thêm thẻ', 'hs-tags')
          )}
        </dd>
      </div>
    </dl>
  );
}

/** Per tab the data-tour keys on it: a guided tour opens the tab of its target (tour/engine.tsx). */
const TAB_HOLDS: Partial<Record<Tab, string>> = { act: 'contact-timeline', care: 'contact-lead-score contact-service', info: 'contact-card contact-tags' };

export function ContactProfile({ id }: { id: string }) {
  const session = useSession();
  const scoped = useContext(RouteScope) !== null;
  const { data: c, reload, setData } = useLoad<any>(() => api.get(`/api/contacts/${id}`), [id]);
  const sum = useLoad<Summary>(() => api.get<Summary>(`/api/customers/${id}`).catch(() => undefined as unknown as Summary), [id]);
  const service = useLoad<any>(() => api.get(`/api/contacts/${id}/service`).catch(() => null), [id]);
  const fields = useLoad(() => api.get<any[]>('/api/custom-fields'), []);
  const msgs = useLoad(() => api.get<any[]>(`/api/contacts/${id}/messages`), [id]);
  const opps = useLoad(() => api.get<any[]>(`/api/opportunities?contact_id=${id}&status=all`), [id]);
  const appts = useLoad(() => api.get<any[]>(`/api/appointments?contact_id=${id}&from=2000-01-01&to=2100-01-01`), [id]);
  const workflows = useLoad(() => api.get<any[]>('/api/workflows'), []);
  const pipelines = useLoad(() => api.get<any[]>('/api/pipelines'), []);
  const templates = useLoad(() => api.get<any[]>('/api/templates'), []);
  const tags = useTags();
  const [list, setList] = useState(() => store.get(LIST_KEY, true));
  const [tab, setTab] = useState<Tab>('act');
  const [focus, setFocus] = useState(0);
  const [wf, setWf] = useState('');
  const [pin, setPin] = useState(false);
  const [erase, setErase] = useState(false);
  useEffect(() => setTab('act'), [id]);

  // on a phone the row of tabs scrolls: the open one stays in view
  useEffect(() => {
    document.querySelector('.hs-tabs [aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [tab]);
  const goTo = (t: Tab, anchor?: string) => {
    setTab(t);
    if (anchor) setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
  };
  const showList = (v: boolean) => (setList(v), store.set(LIST_KEY, v));
  const save = async (patch: any) => {
    const r = await act(() => api.patch(`/api/contacts/${id}`, patch), 'Đã lưu');
    if (r) setData({ ...c, ...r });
  };
  const reloadAll = () => (reload(), sum.reload());
  const health = service.data?.health as { score: number; band: string } | undefined;
  const listOn = list && !scoped;
  const book = () => navigate('calendars');
  const invoice = async () => {
    const inv = await act(() => api.post<{ id: string }>('/api/invoices', { contact_id: id, items: [{ name: 'Dịch vụ', qty: 1, price_cents: 0 }] }));
    if (inv) navigate(`invoices/${inv.id}`);
  };

  const head = !c ? null : (
    <header className="hs-head">
      {!listOn && !scoped && (
        <button className="btn ghost hs-ico hs-showlist" aria-label="Hiện danh sách liên hệ" onClick={() => showList(true)}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
      <button className="btn ghost hs-ico hs-back" aria-label="Về danh sách khách hàng" onClick={() => navigate('contacts')}>
        <ArrowLeft size={16} aria-hidden="true" />
      </button>
      <span className="hs-av" aria-hidden="true" translate="no">
        {initials(c.name)}
      </span>
      <div className="hs-who">
        <h1 translate="no">{c.name}</h1>
        <p className="hs-meta">
          {c.company && <span translate="no">{c.company}</span>}
          <span>Nguồn: {c.source_label || c.source || '–'}</span>
          <span className="num">Tạo {dayYear(c.created_at)}</span>
          {health && <span className={`hs-health ${health.band}`}>Sức khỏe {health.score} · {HEALTH_WORD[health.band] ?? '–'}</span>}
          <ScoreChip contactId={id} onOpen={() => goTo('care', 'hs-score')} />
          {c.dnd ? <span className="hs-dnd">Không làm phiền</span> : null}
        </p>
      </div>
      <div className="hs-acts" data-tour="contact-actions">
        <button
          className="btn"
          onClick={() => {
            setTab('msg');
            setFocus((n) => n + 1);
          }}
        >
          <Icon name="conversations" size={15} /> Nhắn tin
        </button>
        <button className="btn secondary hs-wide" onClick={book}>
          <Icon name="calendars" size={15} /> Đặt lịch
        </button>
        <FollowButton id={id} />
        <MoreMenu
          c={c}
          phone={c.phone ?? ''}
          onCall={() => (msgs.reload(), reload())}
          onReview={() => act(() => api.post('/api/reviews/request', { contact_id: id }), 'Đã gửi yêu cầu đánh giá').then(() => msgs.reload())}
          onPin={can(session, 'canvas') ? () => setPin(true) : undefined}
          onErase={() => setErase(true)}
          onBook={book}
          onInvoice={() => void invoice()}
        />
      </div>
    </header>
  );

  // the history reads what was written: a note shows its text instead of the bare "Đã thêm ghi chú"
  const feed: { id: string; created_at: string; summary: string; sub?: string; note?: boolean }[] = !c
    ? []
    : [
        ...c.activities.filter((a: any) => a.type !== 'note.added'),
        ...c.notes.map((n: any) => ({ id: `n-${n.id}`, created_at: n.created_at, summary: [n.title, n.body].filter(Boolean).join(' – '), sub: `Ghi chú${n.user_name ? ` · ${n.user_name}` : ''}`, note: true })),
      ].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const TABS: [Tab, string, number | null][] = c
    ? [
        ['act', 'Hoạt động', feed.length],
        ['msg', 'Tin nhắn', msgs.data?.length ?? 0],
        ['note', 'Ghi chú & việc', c.notes.length + c.tasks.filter((x: any) => !x.done).length],
        ['sale', 'Bán hàng', (opps.data?.length ?? 0) + (appts.data?.length ?? 0)],
        ['care', 'Học tập & chăm sóc', null],
        ['info', 'Hồ sơ', null],
      ]
    : [];

  return (
    <div className={`hs-page${listOn ? ' with-list' : ''}`}>
      {listOn && <ProfileList openId={id} onHide={() => showList(false)} />}
      <section className="hs-main">
        {!c ? (
          <div aria-busy="true" className="hs-wait" />
        ) : (
          <>
            {head}
            <Later>
              <ContactDupeBanner contactId={id} />
            </Later>
            <Facts c={c} spent={sum.data?.spent} onTab={goTo} />
              <div className="hs-hist" data-tour={tab === 'act' ? 'contact-timeline' : undefined}>
                <nav className="c2-tabs hs-tabs" role="tablist" aria-label="Lịch sử khách">
                  {TABS.map(([k, label, n]) => (
                    <button key={k} role="tab" aria-selected={tab === k} data-tour-holds={tab === k ? undefined : TAB_HOLDS[k]} onClick={() => setTab(k)}>
                      {label}
                      {n != null && <span className="num">{n}</span>}
                    </button>
                  ))}
                </nav>
                <div className="hs-tab" role="tabpanel">
                  <Suspense fallback={<div aria-busy="true" className="hs-wait" />}>
                  {tab === 'act' && (
                    <>
                      <QuickInput hint="Ghi nhanh (lưu thành ghi chú)…" button="Ghi" onSave={(body) => act(() => api.post('/api/notes', { contact_id: id, body }), 'Đã ghi').then((r) => (r && reload(), r))} />
                      {feed.length ? (
                        <ul className="hs-feed">
                          {feed.map((a) => (
                            <li key={a.id}>
                              <span className="hs-when num">{when(a.created_at)}</span>
                              <span>
                                <span className="hs-what" translate={a.note ? 'no' : undefined}>
                                  {a.summary}
                                </span>
                                {a.sub && <small className="hs-muted">{a.sub}</small>}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="hs-empty">Chưa có hoạt động nào.</p>
                      )}
                    </>
                  )}
                  {tab === 'msg' && <Messages c={c} list={msgs.data} reload={() => (msgs.reload(), reload())} templates={templates.data} focus={focus} />}
                  {tab === 'note' && (
                    <div className="hs-two">
                      <Part title="Việc cần làm">
                        <Tasks c={c} reload={reload} />
                      </Part>
                      <Part title="Ghi chú">
                        <div className="hs-notes">
                          <NotesPanel contactId={id} onChanged={reload} />
                        </div>
                      </Part>
                    </div>
                  )}
                  {tab === 'sale' && (
                    <div className="hs-two">
                      <Part title="Cơ hội">
                        {(opps.data ?? []).map((o) => {
                          const p = pipelines.data?.find((x) => x.id === o.pipeline_id);
                          const [word, tone] = OPP_STATUS[o.status] ?? [o.status, 'none'];
                          return (
                            <div key={o.id} className="hs-deal">
                              <span>
                                <a
                                  href={`opportunities?pipeline=${o.pipeline_id}`}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    navigate(`opportunities?pipeline=${o.pipeline_id}`);
                                  }}
                                  translate="no"
                                >
                                  {o.name}
                                </a>
                                <small className="hs-muted">
                                  <span className={`t2-st ${tone}`}>{word}</span> · <span translate="no">{[p?.name, p?.stages.find((s: any) => s.id === o.stage_id)?.name].filter(Boolean).join(' · ')}</span>
                                </small>
                              </span>
                              <b className="num">{money((Number(o.value) || 0) * 100, defaultCurrency())}</b>
                            </div>
                          );
                        })}
                        {!opps.data?.length && <p className="hs-empty">Chưa có cơ hội.</p>}
                        {pipelines.data?.[0] && (
                          <button className="btn small ghost hs-add" onClick={() => act(() => api.post('/api/opportunities', { pipeline_id: pipelines.data![0].id, contact_id: id }), 'Đã tạo cơ hội').then(() => (opps.reload(), sum.reload()))}>
                            + Cơ hội
                          </button>
                        )}
                      </Part>
                      <Part title="Lịch hẹn">
                        {(appts.data ?? []).map((a) => {
                          const [word, tone] = APPT_STATUS[a.status] ?? [a.status, 'none'];
                          return (
                            <div key={a.id} className="hs-deal">
                              <span>
                                <span className="num">{when(a.start_at)}</span>
                                <small className="hs-muted" translate="no">
                                  {a.calendar_name}
                                </small>
                              </span>
                              <span className={`t2-st ${tone}`}>{word}</span>
                            </div>
                          );
                        })}
                        {!appts.data?.length && <p className="hs-empty">Chưa có lịch hẹn.</p>}
                        <button className="btn small ghost hs-add" onClick={book}>
                          + Lịch hẹn
                        </button>
                      </Part>
                    </div>
                  )}
                  {tab === 'care' && (
                    <div className="hs-two">
                      <Part title="Khóa học và chăm sóc">
                        <div className="hs-flat">
                          <ContactService contactId={id} />
                          <ContactScore contactId={id} />
                          <ContactCourses contactId={id} />
                          <ContactAttribution contactId={id} />
                          <PluginPanels on="contact" entityId={id} />
                        </div>
                      </Part>
                      <Part title="Tự động hóa">
                        <div className="hs-row">
                          <Select value={wf} onChange={setWf} placeholder="Chọn workflow…" aria="Chọn workflow" options={(workflows.data ?? []).filter((w) => w.status === 'active').map((w) => [w.id, w.name])} />
                          <button className="btn small secondary" disabled={!wf} onClick={() => act(() => api.post(`/api/workflows/${wf}/enroll`, { contact_ids: [id] }), 'Đã đưa vào workflow').then(() => (setWf(''), reload()))}>
                            Bắt đầu
                          </button>
                        </div>
                        <div className="hs-flat">
                          <Later>
                            <ContactSequences contactId={id} />
                          </Later>
                        </div>
                      </Part>
                    </div>
                  )}
                  {tab === 'info' && (
                    <div className="hs-two">
                      <Part title="Thông tin" tour="contact-card">
                        <InfoSection c={c} fields={fields.data ?? []} sum={sum.data} onSaved={(r) => (setData({ ...c, ...r }), sum.reload())} />
                      </Part>
                      <div>
                        <Part id="hs-tags" title="Thẻ & Không làm phiền" tour="contact-tags">
                          <ContactTagInput value={c.tags} onChange={(v) => save({ tags: v })} suggestions={tags} />
                          <Check checked={!!c.dnd} onChange={(v) => save({ dnd: v })} label="Không làm phiền (không chiến dịch, workflow)" />
                        </Part>
                        <Part>
                          <div className="hs-flat">
                            <AssociationsPanel type="contact" id={id} title="Công ty & liên kết" exclude={['opportunity', 'task']} onChange={reloadAll} compact />
                          </div>
                        </Part>
                        <Part title="Đồng ý nhận tin">
                          <div className="hs-flat">
                            <PageSuspense>
                              <ContactConsent contactId={id} />
                            </PageSuspense>
                          </div>
                        </Part>
                      </div>
                    </div>
                  )}
                  </Suspense>
                </div>
              </div>
          </>
        )}
      </section>
      {pin && c && <PinDialog kind="contact" id={id} name={c.name} onClose={() => setPin(false)} />}
      {erase && c && (
        <Suspense fallback={null}>
          <PrivacyErase contact={c} onClose={() => setErase(false)} />
        </Suspense>
      )}
    </div>
  );
}
