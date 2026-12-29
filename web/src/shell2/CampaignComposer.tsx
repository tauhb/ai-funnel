import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, dt } from '../api';
import { Icon } from '../icons';
import { act, ActionMenu, Badge, BASE, Check, confirmAsk, Field, Input, Link, navigate, Select, Spinner, TagInput, toast, useLoad } from '../ui';
import { useTags } from '../tags';
import { normalizeDesign, renderEmailHtml } from '../../../server/services/email-render';
import { EmailDesignField, designPlainText } from '../pages/EmailBuilder';
import { MailBanner, mailWarning } from '../pages/UmzugMailBanner';
import { ThrottleBox } from '../pages/CampaignThrottle';
import { AbResults, AbSetup, ResendCard } from '../pages/CampaignAb';
import { SegmentPick, SenderField, SenderHealth, SendTimeCard, WhatsAppCard } from '../pages/CampaignExtras';
import { Engagement } from '../pages/Campaigns';
import { lazyPages } from '../lazy';
import '../pages/marketing.css';
import './campaign-composer.css';
import { ChipText, MergeText, VarPicker, type EditorApi } from './MergeText';
import {
  CHANNEL_LABEL,
  RECIPIENT_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  STEPS,
  escapeText,
  exclusionLine,
  fillSample,
  smsCount,
  tokenLabel,
  type Step,
} from './campaign-model';

/**
 * The campaign composer of the new frame (shell v2): three steps – Nội dung → Người nhận → Gửi – with a live preview beside
 * the content. Merge variables show as chips ("Tên khách") and are stored exactly as before (`{{contact.first_name}}`).
 * Everything of the classic editor (web/src/pages/Campaigns.tsx → CampaignEditor) is here; it stays under `?view=full`.
 */

const { GalleryPicker } = lazyPages(() => import('../pages/EmailGallery'), 'GalleryPicker');

type Tone = 'gray' | 'green' | 'red' | 'blue' | 'yellow' | 'purple';

/** The data-tour keys of each step: a guided tour goes to the step that holds its target (tour/engine.tsx). */
const TOUR_IN: Record<Step, string> = { content: 'campaign-subject campaign-design', audience: 'campaign-audience', send: 'campaign-send campaign-speed' };

/** A section that folds away; open when one of `values` is set, remembered per id once opened or closed. */
function Fold({ id, label, values, holds, children }: { id: string; label: string; values?: readonly unknown[]; holds?: string; children: ReactNode }) {
  const key = `cc.fold.${id}`;
  const filled = (values ?? []).some((v) => (Array.isArray(v) ? v.length > 0 : !!v));
  const [open] = useState(() => {
    try {
      const v = localStorage.getItem(key);
      return filled || v === '1';
    } catch {
      return filled;
    }
  });
  return (
    <details
      className="cc-fold"
      open={open}
      onToggle={(e) => {
        try {
          localStorage.setItem(key, (e.currentTarget as HTMLDetailsElement).open ? '1' : '0');
        } catch {
          /* private window */
        }
      }}
    >
      <summary data-tour-holds={holds}>{label}</summary>
      <div className="cc-fold-body">{children}</div>
    </details>
  );
}

// --- preview -------------------------------------------------------------------------------------------------------------

function EmailPreview({ data, loc }: { data: any; loc: Record<string, any> | undefined }) {
  const [width, setWidth] = useState<'desk' | 'phone'>('desk');
  const html = useMemo(() => {
    const from = escapeText(String(loc?.name ?? 'Doanh nghiệp của bạn'));
    if (data.design) {
      try {
        return fillSample(renderEmailHtml(normalizeDesign(data.design)), loc, { escape: true });
      } catch {
        return '';
      }
    }
    if (data.is_html) return fillSample(String(data.body ?? ''), loc, { escape: true });
    const body = fillSample(escapeText(String(data.body ?? '')), loc, { escape: true });
    return `<!doctype html><meta charset="utf-8"><body style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.6;margin:20px;white-space:pre-wrap">${body}<div style="opacity:.55;font-size:.85em;margin-top:28px">— ${from} · Huỷ đăng ký</div></body>`;
  }, [data.design, data.body, data.is_html, loc]);
  const subject = fillSample(String(data.subject ?? ''), loc);
  const empty = !data.design && !String(data.body ?? '').trim();
  return (
    <div className="cc-mail">
      <div className="cc-mail-meta">
        <div className="cc-mail-from">
          <span className="cc-avatar" aria-hidden="true">
            {String(data.sender_name || loc?.name || 'A').trim().charAt(0).toUpperCase()}
          </span>
          <div>
            <strong>{fillSample(String(data.sender_name || ''), loc) || loc?.name || 'Doanh nghiệp của bạn'}</strong>
            <div className="cc-mail-subj">{subject || <span className="muted">Chưa có tiêu đề</span>}</div>
          </div>
        </div>
        <div className="cc-seg small" role="group" aria-label="Khổ xem trước">
          <button type="button" aria-pressed={width === 'desk'} onClick={() => setWidth('desk')}>
            Máy tính
          </button>
          <button type="button" aria-pressed={width === 'phone'} onClick={() => setWidth('phone')}>
            Điện thoại
          </button>
        </div>
      </div>
      {empty ? (
        <div className="cc-empty">Nội dung sẽ hiện ở đây</div>
      ) : (
        <div className={`cc-frame ${width}`}>
          <iframe title="Xem trước email" srcDoc={html} sandbox="" tabIndex={-1} />
        </div>
      )}
    </div>
  );
}

function SmsPreview({ body, loc }: { body: string; loc: Record<string, any> | undefined }) {
  const text = fillSample(body ?? '', loc);
  const n = smsCount(text);
  return (
    <div className="cc-sms">
      <div className="cc-phone" aria-label="Xem trước SMS">
        <div className="cc-phone-top">{loc?.name ?? 'Doanh nghiệp của bạn'}</div>
        <div className="cc-phone-body">{text.trim() ? <div className="cc-bubble">{text}</div> : <div className="cc-empty">Tin nhắn sẽ hiện ở đây</div>}</div>
      </div>
      <p className="cc-count" aria-live="polite">
        <strong>{n.chars}</strong> ký tự · <strong>{n.segments}</strong> tin
        {n.unicode ? <span className="muted"> · có dấu: {n.perSegment} ký tự/tin</span> : <span className="muted"> · {n.perSegment} ký tự/tin</span>}
      </p>
    </div>
  );
}

// --- the composer --------------------------------------------------------------------------------------------------------

export function CampaignComposer({ id }: { id: string }) {
  const c = useLoad(() => api.get(`/api/campaigns/${id}`), [id]);
  const lists = useLoad(() => api.get<any[]>('/api/smart-lists'), []);
  const rec = useLoad(() => api.get<any[]>(`/api/campaigns/${id}/recipients`), [id]);
  const locR = useLoad(() => api.get<any>('/api/location'), []);
  const fields = useLoad(() => api.get<any[]>('/api/custom-fields'), []);
  const tags = useTags();
  const [step, setStep] = useState<Step | null>(null);
  const [aud, setAud] = useState<any>();
  const [testQ, setTestQ] = useState('');
  const [testVariant, setTestVariant] = useState('');
  const [later, setLater] = useState(false);
  const [when, setWhen] = useState('');
  const [waCat, setWaCat] = useState<string>();
  const [gallery, setGallery] = useState(false);
  const active = useRef<EditorApi | null>(null);
  const bodyApi = useRef<EditorApi | null>(null);
  const subjectApi = useRef<EditorApi | null>(null);
  const data = c.data;
  const loc = locR.data ? { name: locR.data.name, address: locR.data.address, phone: locR.data.phone, email: locR.data.email, website: locR.data.website } : undefined;
  const customList: [string, string][] = (fields.data ?? []).map((f) => [f.key, f.label]);
  const custom = Object.fromEntries(customList);

  useEffect(() => {
    if (data && step === null) setStep(data.status === 'scheduled' ? 'send' : 'content');
  }, [data?.id]);
  useEffect(() => {
    if (!data || data.status !== 'draft') return;
    const timer = setTimeout(() => api.post(`/api/campaigns/${id}/audience`, { filter: data.filter, channel: data.channel, ...(data.channel === 'whatsapp' && waCat ? { wa_category: waCat } : {}) }).then(setAud, () => undefined), 300);
    return () => clearTimeout(timer);
  }, [JSON.stringify(data?.filter), data?.channel, waCat]);
  // Sending campaigns and A/B tests waiting for their winner change by themselves: look again now and then.
  useEffect(() => {
    if (!data || !['sending', 'testing'].includes(data.status)) return;
    const timer = setInterval(() => (c.reload(), rec.reload()), 30_000);
    return () => clearInterval(timer);
  }, [data?.status]);

  if (!data) return <Spinner />;
  const locked = !['draft', 'scheduled'].includes(data.status);
  const set = (patch: any) => c.setData({ ...data, ...patch });
  const f = data.filter ?? {};
  const email = data.channel === 'email';
  const wa = data.channel === 'whatsapp';
  const stats = data.stats ?? {};
  const reach: number | undefined = aud?.reachable;

  /** What the server may change on a draft; the rest of the page is read-only data. */
  const save = (quiet?: boolean) =>
    act(
      () =>
        api.patch(`/api/campaigns/${id}`, {
          name: data.name,
          channel: data.channel,
          subject: data.subject,
          body: data.body,
          is_html: data.is_html,
          filter: data.filter,
          speed_per_hour: data.speed_per_hour ?? null,
          design: email ? data.design ?? null : undefined,
          send_mode: email ? data.send_mode ?? 'now' : 'now',
          sender_name: email ? data.sender_name ?? '' : '',
          ab: email ? data.ab ?? null : null,
          resend: email ? data.resend ?? null : null,
          wa_template: wa ? data.wa_template ?? null : null,
        }),
      quiet ? undefined : 'Đã lưu',
    );
  const go = async (to: Step) => {
    if (to === step) return;
    if (!locked && !(await save(true))) return;
    setStep(to);
    document.querySelector('.s2-sheet')?.scrollTo({ top: 0 });
  };
  // into the field last used; else the text, or the subject when the content is a design
  const insert = (token: string) => (active.current ?? (email && data.design ? subjectApi.current : bodyApi.current) ?? subjectApi.current)?.insert(token);

  const sendNow = async () => {
    const at = later && when ? when : '';
    if (later && !when) return toast('Chọn ngày giờ gửi');
    const warn = email ? await mailWarning() : '';
    const test = data.ab?.enabled ? `\n\nThử nghiệm A/B: ${data.ab.test_percent}% nhận các phiên bản, số còn lại nhận bản thắng sau ${data.ab.wait_hours} giờ.` : '';
    const question = at ? `Lên lịch gửi lúc ${dt(new Date(at).toISOString())}?` : `Gửi ngay cho ${reach ?? '?'} người?`;
    if (!confirmAsk(`${warn ? `${warn}\n\n` : ''}${question}${test}`)) return;
    if (!(await save(true))) return;
    const r = await act(() => api.post(`/api/campaigns/${id}/send`, at ? { scheduled_at: new Date(at).toISOString() } : {}), at ? 'Đã lên lịch' : 'Đã bắt đầu gửi');
    if (r) (c.reload(), rec.reload());
  };
  const sendTest = async () => {
    if (!(await save(true))) return;
    const r = await api.get(`/api/contacts?q=${encodeURIComponent(testQ)}&limit=1`);
    const who = r.contacts?.[0];
    if (!who) return act(() => Promise.reject(new Error('Không tìm thấy khách này – hãy tạo trước')));
    await act(() => api.post(`/api/campaigns/${id}/test`, { contact_id: who.id, ...(data.ab?.enabled ? { variant: testVariant || 'A' } : {}) }), `Đã gửi thử tới ${(email ? who.email : who.phone) || who.email || who.phone}`);
  };

  const stepIndex = STEPS.findIndex(([k]) => k === step);
  const head = (
    <header className={`cc-head${locked ? ' locked' : ''}`}>
      <div className="cc-title">
        <Link to="campaigns" className="cc-back" label="Về danh sách chiến dịch">
          <Icon name="back" size={16} />
        </Link>
        <input className="cc-name" value={data.name ?? ''} disabled={locked} onChange={(e) => set({ name: e.target.value })} onBlur={() => !locked && save(true)} aria-label="Tên chiến dịch" data-tour="campaign-name" />
        <Badge tone={(STATUS_TONE[data.status] ?? 'gray') as Tone}>{STATUS_LABEL[data.status] ?? data.status}</Badge>
      </div>
      {!locked && (
        <ol className="cc-steps" aria-label="Các bước">
          {STEPS.map(([k, label], i) => (
            <li key={k}>
              <button type="button" aria-current={k === step ? 'step' : undefined} data-tour-holds={k === step ? undefined : TOUR_IN[k]} className={i < stepIndex ? 'done' : ''} onClick={() => go(k)}>
                <span className="cc-num">{i < stepIndex ? <Icon name="ok" size={12} /> : i + 1}</span>
                {label}
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="cc-acts">
        {!locked && (
          <button type="button" className="btn secondary" onClick={() => save()}>
            Lưu
          </button>
        )}
        <ActionMenu label="Thêm">
          {locked && (
            <button type="button" onClick={() => (c.reload(), rec.reload())}>
              Làm mới
            </button>
          )}
          <a href={`${BASE}/campaigns/${id}?view=full`} onClick={(e) => (e.preventDefault(), navigate(`campaigns/${id}?view=full`))}>
            Mở trình soạn đầy đủ
          </a>
          {data.status === 'draft' && (
            <button type="button" className="danger" onClick={async () => confirmAsk('Xoá bản nháp này?') && (await act(() => api.del(`/api/campaigns/${id}`))) && navigate('campaigns')}>
              Xoá bản nháp
            </button>
          )}
        </ActionMenu>
      </div>
    </header>
  );
  const parentNote = data.parent_id ? (
    <p className="mk-note">
      Đây là lần nhắc lại cho những ai chưa mở <Link to={`campaigns/${data.parent_id}`}>chiến dịch đầu</Link>.
    </p>
  ) : null;

  // --- sent, sending or testing: the results ---
  if (locked) {
    return (
      <div className="cc">
        {head}
        {parentNote}
        <div className="cc-grid">
          <div className="cc-col">
            <section className="cc-card">
              <h2>Kết quả</h2>
              <div className="cc-stats">
                <div>
                  <span className="cc-big">{stats.sent ?? 0}</span>
                  <span className="muted">đã gửi</span>
                </div>
                <div>
                  <span className="cc-big">{stats.failed ?? 0}</span>
                  <span className="muted">lỗi</span>
                </div>
                <div>
                  <span className="cc-big">{stats.pending ?? 0}</span>
                  <span className="muted">đang chờ</span>
                </div>
                {stats.held ? (
                  <div>
                    <span className="cc-big">{stats.held}</span>
                    <span className="muted">chờ bản thắng</span>
                  </div>
                ) : null}
              </div>
              {data.status === 'sending' && <SenderHealth data={data} />}
              {data.status === 'sending' && (
                <ThrottleBox data={data} remaining={stats.pending ?? 0} live onChange={(speed) => act(() => api.put(`/api/campaigns/${id}/speed`, { speed_per_hour: speed }), speed ? 'Đã đổi tốc độ' : 'Tốc độ mặc định').then((r) => r && c.setData({ ...data, ...r }))} />
              )}
              <div className="cc-row">
                {['sending', 'testing'].includes(data.status) && (
                  <button type="button" className="btn secondary small" onClick={() => confirmAsk('Dừng gửi cho những người còn lại?') && act(() => api.post(`/api/campaigns/${id}/cancel`)).then(c.reload)}>
                    Dừng gửi
                  </button>
                )}
                <button type="button" className="btn ghost small" onClick={() => (c.reload(), rec.reload())}>
                  Làm mới
                </button>
                <span className="muted small">{dt(data.sent_at || data.scheduled_at || data.created_at)}</span>
              </div>
            </section>
            {email && <Engagement id={id} />}
            {email && data.ab?.enabled && <AbResults data={data} reload={() => (c.reload(), rec.reload())} />}
            {email && (
              <Fold id="campaign-resend" label="Nhắc người chưa mở" values={[data.resend?.enabled]}>
                <ResendCard data={data} set={set} locked={locked} reload={c.reload} />
              </Fold>
            )}
          </div>
          <div className="cc-col">
            <section className="cc-card cc-preview">
              <h2>Nội dung đã gửi</h2>
              {email ? <EmailPreview data={data} loc={loc} /> : wa ? <p className="muted">Mẫu WhatsApp “{data.wa_template?.name ?? '–'}”</p> : <SmsPreview body={data.body} loc={loc} />}
            </section>
          </div>
        </div>
        <Recipients rows={rec.data ?? []} ab={!!data.ab?.enabled} />
      </div>
    );
  }

  const next = (to: Step, label: string) => (
    <button type="button" className="btn" onClick={() => go(to)}>
      {label} →
    </button>
  );
  const back = (to: Step) => (
    <button type="button" className="btn ghost" onClick={() => go(to)}>
      Quay lại
    </button>
  );

  return (
    <div className="cc">
      {head}
      {parentNote}

      {step === 'content' && (
        <div className="cc-grid">
          <section className="cc-card cc-compose">
            <div className="cc-seg" role="radiogroup" aria-label="Kênh" data-tour="campaign-channel">
              {(['email', 'sms', 'whatsapp'] as const).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={data.channel === k} onClick={() => ((active.current = null), set({ channel: k }))}>
                  {CHANNEL_LABEL[k]}
                </button>
              ))}
            </div>
            {email && (
              <div className="field" data-tour="campaign-subject">
                <span>Tiêu đề</span>
                <MergeText value={data.subject ?? ''} onChange={(v) => set({ subject: v })} single label="Tiêu đề" placeholder="Ví dụ: Ưu đãi cuối năm dành cho bạn" custom={custom} onActive={(a) => (active.current = a)} apiRef={subjectApi} />
              </div>
            )}
            {wa && <WhatsAppCard data={data} set={set} locked={false} onCategory={setWaCat} />}
            {email && data.design && (
              <div className="field" data-tour="campaign-design">
                <span>Nội dung</span>
                <EmailDesignField
                  design={data.design}
                  subject={data.subject}
                  mode="campaign"
                  onChange={async (r) => {
                    const res = await api.patch(`/api/campaigns/${id}`, { name: data.name, subject: r.subject, filter: data.filter, design: r.design });
                    // the page keeps what has not been saved yet (test setup, follow-up, send time)
                    c.setData({ ...data, ...res, ab: data.ab, resend: data.resend, send_mode: data.send_mode, sender_name: data.sender_name });
                    toast('Đã lưu chiến dịch');
                  }}
                  onRemove={() => set({ design: null, body: designPlainText(data.body_text), is_html: 0 })}
                />
              </div>
            )}
            {!wa && !(email && data.design) && (
              <div className="field">
                <span>{email ? 'Nội dung' : 'Tin nhắn'}</span>
                <MergeText
                  value={data.body ?? ''}
                  onChange={(v) => set({ body: v })}
                  label={email ? 'Nội dung email' : 'Tin nhắn SMS'}
                  placeholder={email ? 'Chào bạn, …' : 'Nội dung tin nhắn'}
                  custom={custom}
                  onActive={(a) => (active.current = a)}
                  apiRef={bodyApi}
                  tour="campaign-body"
                />
              </div>
            )}
            {!wa && (
              <div className="cc-row" data-tour={email && !data.design ? 'campaign-tools campaign-design' : 'campaign-tools'}>
                <VarPicker onPick={insert} custom={customList} email={email} />
                {email && !data.design && (
                  <EmailDesignField
                    design={null}
                    subject={data.subject}
                    mode="campaign"
                    onChange={async (r) => {
                      const res = await api.patch(`/api/campaigns/${id}`, { name: data.name, subject: r.subject, filter: data.filter, design: r.design });
                      c.setData({ ...data, ...res, ab: data.ab, resend: data.resend, send_mode: data.send_mode, sender_name: data.sender_name });
                      toast('Đã lưu chiến dịch');
                    }}
                  />
                )}
                {email && (
                  <button type="button" className="btn secondary small" data-tour="campaign-gallery" onClick={async () => (await save(true)) && setGallery(true)}>
                    <Icon name="template" size={14} /> Thư viện mẫu
                  </button>
                )}
              </div>
            )}
            {email && (
              <Fold id="campaign-more" label="Tuỳ chọn khác" values={[data.sender_name, !data.design && !!data.is_html, !!data.ab?.enabled, !!data.resend?.enabled]}>
                <SenderField data={data} set={set} locked={false} />
                {!data.design && <Check checked={!!data.is_html} onChange={(v) => set({ is_html: v })} label="Nội dung là HTML" />}
                <AbSetup data={data} set={set} locked={false} />
                <ResendCard data={data} set={set} locked={false} reload={c.reload} />
                <p className="muted small">
                  {data.design ? 'Trong trình thiết kế, chân thư có địa chỉ công ty và link huỷ đăng ký là bắt buộc.' : 'Mỗi email tự có địa chỉ người gửi và link huỷ đăng ký.'} <Link to="settings/consent">Quy tắc đồng ý</Link>
                </p>
              </Fold>
            )}
            <div className="cc-foot">{next('audience', 'Tiếp: Người nhận')}</div>
          </section>
          {!wa && (
            <section className="cc-card cc-preview" aria-label="Xem trước">
              <h2>Xem trước</h2>
              {email ? <EmailPreview data={data} loc={loc} /> : <SmsPreview body={data.body} loc={loc} />}
              <p className="muted small">Biến được điền bằng khách mẫu “{tokenLabel('contact.first_name', undefined)}: Lan”.</p>
            </section>
          )}
        </div>
      )}

      {step === 'audience' && (
        <div className="cc-grid">
          <section className="cc-card" data-tour="campaign-audience">
            <h2>Gửi cho ai</h2>
            {data.parent_id ? (
              <p className="muted">Người nhận: những ai đã nhận chiến dịch đầu mà chưa mở (tính lúc gửi).</p>
            ) : (
              <>
                <Field label="Danh sách thông minh">
                  <Select value={f.smart_list_id} onChange={(v) => set({ filter: { ...f, smart_list_id: v || undefined } })} placeholder="–" options={(lists.data ?? []).map((l) => [l.id, l.name])} />
                </Field>
                <Field label="Có tất cả các thẻ">
                  <TagInput value={f.tags ?? []} onChange={(v) => set({ filter: { ...f, tags: v } })} suggestions={tags} />
                </Field>
                <Fold id="campaign-audience" label="Lọc thêm" values={[f.segment_id, f.anyTags, f.excludeTags]}>
                  <SegmentPick filter={f} onChange={(nf) => set({ filter: nf })} />
                  <Field label="Có một trong các thẻ">
                    <TagInput value={f.anyTags ?? []} onChange={(v) => set({ filter: { ...f, anyTags: v } })} suggestions={tags} />
                  </Field>
                  <Field label="Không có các thẻ">
                    <TagInput value={f.excludeTags ?? []} onChange={(v) => set({ filter: { ...f, excludeTags: v } })} suggestions={tags} />
                  </Field>
                </Fold>
              </>
            )}
            <div className="cc-foot">
              {back('content')}
              {next('send', 'Tiếp: Gửi')}
            </div>
          </section>
          <section className="cc-card cc-reach" aria-live="polite">
            <span className="cc-huge">{reach ?? '–'}</span>
            <span className="cc-reach-label">người sẽ nhận</span>
            <p className="muted">
              {exclusionLine(aud, data.channel)}
              {aud?.no_consent > 0 && (
                <>
                  {' '}
                  <Link to="settings/consent">Quy tắc gửi</Link>
                </>
              )}
              {aud?.bad_address > 0 && (
                <>
                  {' · '}
                  <Link to="campaigns/deliverability">Kiểm tra địa chỉ</Link>
                </>
              )}
            </p>
          </section>
        </div>
      )}

      {step === 'send' && (
        <div className="cc-grid">
          <section className="cc-card" data-tour="campaign-send">
            <h2>Gửi</h2>
            {email && <MailBanner />}
            <SenderHealth data={data} reach={reach} />
            {data.status === 'scheduled' ? (
              <p className="cc-sched">
                <Icon name="schedule" size={16} /> Đã lên lịch {dt(data.scheduled_at)}{' '}
                <button type="button" className="btn ghost small" onClick={() => act(() => api.post(`/api/campaigns/${id}/cancel`)).then(c.reload)}>
                  Huỷ lịch
                </button>
              </p>
            ) : null}
            <div className="cc-seg" role="radiogroup" aria-label="Khi nào gửi">
              <button type="button" role="radio" aria-checked={!later} onClick={() => setLater(false)}>
                Gửi ngay
              </button>
              <button type="button" role="radio" aria-checked={later} onClick={() => setLater(true)}>
                Lên lịch
              </button>
            </div>
            {later && (
              <Field label="Gửi lúc">
                <Input type="datetime-local" value={when} onChange={setWhen} />
              </Field>
            )}
            {email && (
              <Fold id="campaign-sending" holds={data.throttle ? 'campaign-speed' : undefined} label="Giờ gửi theo từng người & tốc độ" values={[data.send_mode === 'sto', data.speed_per_hour]}>
                <SendTimeCard data={data} set={set} locked={false} beforePreview={() => save(true)} />
                <ThrottleBox data={data} remaining={reach ?? data.throttle?.remaining ?? 0} onChange={(speed) => set({ speed_per_hour: speed })} />
              </Fold>
            )}
            {!email && (
              <Fold id="campaign-sending-speed" holds={data.throttle ? 'campaign-speed' : undefined} label="Tốc độ gửi" values={[data.speed_per_hour]}>
                <ThrottleBox data={data} remaining={reach ?? data.throttle?.remaining ?? 0} onChange={(speed) => set({ speed_per_hour: speed })} />
              </Fold>
            )}
            <div className="cc-foot">
              {back('audience')}
              <button type="button" className="btn" onClick={sendNow} data-tour="campaign-send-now">
                <Icon name="send" size={14} /> {later ? (data.status === 'scheduled' ? 'Đổi lịch' : 'Lên lịch') : `Gửi cho ${reach ?? '…'} người`}
              </button>
            </div>
          </section>
          <div className="cc-col">
            <section className="cc-card cc-summary">
              <h2>Tóm tắt</h2>
              <dl>
                <dt>Kênh</dt>
                <dd>{CHANNEL_LABEL[data.channel] ?? data.channel}</dd>
                {email && (
                  <>
                    <dt>Tiêu đề</dt>
                    <dd>{data.subject ? <ChipText value={data.subject} custom={custom} /> : <span className="cc-warn">Chưa có</span>}</dd>
                  </>
                )}
                {wa && (
                  <>
                    <dt>Mẫu</dt>
                    <dd>{data.wa_template?.name ?? <span className="cc-warn">Chưa chọn</span>}</dd>
                  </>
                )}
                {!wa && (
                  <>
                    <dt>Nội dung</dt>
                    <dd>
                      {data.design ? 'Thiết kế email' : data.body ? (email ? 'Văn bản' : `${smsCount(fillSample(data.body, loc)).segments} tin SMS`) : <span className="cc-warn">Chưa có</span>}{' '}
                      <button type="button" className="cc-link" onClick={() => go('content')}>
                        Sửa
                      </button>
                    </dd>
                  </>
                )}
                <dt>Người nhận</dt>
                <dd>
                  {reach ?? '…'} người{' '}
                  <button type="button" className="cc-link" onClick={() => go('audience')}>
                    Sửa
                  </button>
                </dd>
                <dt>Gửi</dt>
                <dd>{later ? (when ? dt(new Date(when).toISOString()) : 'Chọn ngày giờ') : data.send_mode === 'sto' ? 'Giờ đẹp nhất của từng người (trong 24 giờ)' : 'Ngay'}</dd>
                {email && (data.ab?.enabled || data.resend?.enabled) && (
                  <>
                    <dt>Thêm</dt>
                    <dd>{[data.ab?.enabled && 'Thử nghiệm A/B', data.resend?.enabled && 'Nhắc người chưa mở'].filter(Boolean).join(' · ')}</dd>
                  </>
                )}
              </dl>
            </section>
            <section className="cc-card">
              <h2>Gửi thử</h2>
              <div className="cc-row">
                <div className="grow">
                  <Input value={testQ} onChange={setTestQ} placeholder="Email hoặc tên khách" aria-label="Khách nhận bản thử" />
                </div>
                {data.ab?.enabled && <Select value={testVariant || 'A'} onChange={setTestVariant} aria="Phiên bản" options={data.ab.variants.map((v: any) => [v.key, v.key === 'A' ? 'A (gốc)' : `Phiên bản ${v.key}`] as [string, string])} />}
                <button type="button" className="btn secondary" disabled={!testQ} onClick={sendTest}>
                  Gửi thử
                </button>
              </div>
            </section>
          </div>
        </div>
      )}
      {gallery && <GalleryPicker campaignId={id} onClose={() => setGallery(false)} onUsed={c.reload} />}
    </div>
  );
}

/** Who got it: name, A/B variant, state with error, time. */
function Recipients({ rows, ab }: { rows: any[]; ab: boolean }) {
  if (!rows.length) return null;
  return (
    <section className="cc-card cc-rec">
      <h2>Người nhận</h2>
      <div className="table-wrap">
        <table className="t">
          <thead>
            <tr>
              <th>Khách</th>
              {ab && <th>Phiên bản</th>}
              <th>Trạng thái</th>
              <th>Giờ gửi</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 300).map((r) => {
              const [label, tone] = RECIPIENT_LABEL[r.status] ?? [r.status, 'gray'];
              return (
                <tr key={r.contact_id}>
                  <td>
                    <Link to={`contacts/${r.contact_id}`}>{r.name}</Link>
                  </td>
                  {ab && <td>{r.variant || '–'}</td>}
                  <td>
                    <Badge tone={tone as Tone}>{label}</Badge> <span className="muted small">{r.error}</span>
                    {r.send_at && r.status === 'pending' && <span className="muted small"> · hẹn {dt(r.send_at)}</span>}
                  </td>
                  <td className="muted">{dt(r.sent_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
