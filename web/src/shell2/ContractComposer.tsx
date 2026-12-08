import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { act, ActionMenu, BASE, CodeBox, confirmAsk, Field, Input, Link, navigate, Spinner, toast, useLoad } from '../ui';
import { ComposerBody, ComposerHead, StepCard, useSeller } from './DocParts';
import { MergeText, VarPicker, type EditorApi } from './MergeText';
import { CONTRACT_VARS, contractBlocks, contractState, lanes, SEND_BODY, SEND_SUBJECT, SIGNER_STATE, signerOk, STEPS, type Lane, type Piece, type SignerRow, type Step } from './contracts-model';
import { Fold } from './Fold';
import './contracts.css';

/**
 * The contract composer of the new frame (docs/sales.md#contracts): three steps – Nội dung → Người ký → Gửi – with the
 * contract as the signer sees it (and prints it as PDF) beside them. Variables show as chips. After sending, the "Gửi" step
 * is the signing timeline: sent, opened and signed per person, with Nhắc ký, Huỷ and Tải PDF. Templates use the same screen
 * with the content only. Everything of the classic page (pages/Contracts.tsx, ContractSigners.tsx) is here; it stays under
 * contracts/<id>?view=full.
 */

const MAX_SIGNERS = 10;
const pad = (n: number) => String(n).padStart(2, '0');
/** "06/12 14:05" */
const when = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const dmy = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

interface Draft {
  title: string;
  content: string;
  contact_id: string | null;
}
type Run = { mode: string | null; signers: SignerRow[]; signed: number; total: number };

export function ContractComposer({ id }: { id: string }) {
  return <Composer key={id} id={id} />;
}

function Composer({ id }: { id: string }) {
  const c = useLoad<any>(() => api.get(`/api/contracts/${id}`), [id]);
  const v = c.data;
  const template = v?.kind === 'template';
  const run = useLoad<Run | null>(() => (template || !v ? Promise.resolve(null) : api.get(`/api/contracts/${id}/signers`)), [id, v?.status, template]);
  const seller = useSeller();
  const loc = useLoad<any>(() => api.get('/api/location'), []);
  const [f, setF] = useState<Draft | null>(null);
  const [signers, setSigners] = useState<SignerRow[]>([]);
  const [mode, setMode] = useState('sequential');
  const [dirty, setDirty] = useState(false);
  const [signersDirty, setSignersDirty] = useState(false);
  const [step, setStep] = useState<Step | null>(null);
  const [contact, setContact] = useState<any>();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<any[]>([]);
  const [channel, setChannel] = useState<'email' | 'sms'>('email');
  const [subject, setSubject] = useState(SEND_SUBJECT);
  const [body, setBody] = useState(SEND_BODY);
  const active = useRef<EditorApi | null>(null);

  useEffect(() => {
    if (!v) return;
    setF({ title: v.title, content: v.content, contact_id: v.contact_id ?? null });
    setDirty(false);
  }, [v?.id, v?.updated_at]);
  useEffect(() => {
    if (v && !step) setStep(v.kind === 'template' || v.status === 'draft' ? 'content' : 'send');
  }, [v?.id]);
  useEffect(() => {
    if (!run.data) return;
    setSigners(run.data.signers.map((s) => ({ role: s.role, name: s.name, email: s.email })));
    setMode(run.data.mode ?? 'sequential');
    setSignersDirty(false);
  }, [run.data]);
  useEffect(() => {
    if (!f?.contact_id) return setContact(undefined);
    api.get(`/api/contacts/${f.contact_id}`).then(setContact).catch(() => {});
  }, [f?.contact_id]);
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    const t = setTimeout(() => api.get<any>(`/api/contacts?q=${encodeURIComponent(q.trim())}&limit=6`).then((r) => setFound(r.contacts ?? [])), 200);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (contact && !contact.email && contact.phone) setChannel('sms');
  }, [contact?.id]);

  // what the variables become: the chosen contact, the own business, the contract (the server fills the same on sending)
  const vars = useMemo(() => {
    const p = contact ?? v?.contact;
    const person = p ? { ...p, name: p.name ?? '', full_name: p.name ?? '', custom: p.custom_fields ?? p.custom ?? {} } : undefined;
    return { contact: person ?? {}, location: loc.data ?? {}, contract: { title: f?.title ?? '', url: v?.url ?? '' } };
  }, [contact, v?.contact, loc.data, f?.title, v?.url]);
  const blocks = useMemo(() => contractBlocks(f?.content ?? '', vars), [f?.content, vars]);

  if (!v || !f || !step) return c.error ? <p className="error">{c.error}</p> : <Spinner />;

  const draft = template || v.status === 'draft';
  const open = v.status === 'sent' || v.status === 'viewed';
  const multi = signers.length > 0;
  const live = run.data;
  const st = template ? (['Mẫu', ''] as [string, '']) : contractState(v.status);
  const upd = (p: Partial<Draft>) => (setF({ ...f, ...p }), setDirty(true));
  const editSigner = (i: number, p: Partial<SignerRow>) => (setSigners(signers.map((s, j) => (j === i ? { ...s, ...p } : s))), setSignersDirty(true));
  const moveSigner = (i: number, by: number) => {
    const next = [...signers];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x);
    setSigners(next);
    setSignersDirty(true);
  };

  const save = async (quiet = false) => {
    if (!draft) return true;
    if (dirty) {
      const r = await act(() => api.patch<any>(`/api/contracts/${id}`, template ? { title: f.title, content: f.content } : f), quiet || signersDirty ? undefined : template ? 'Đã lưu mẫu' : 'Đã lưu hợp đồng');
      if (!r) return false;
      setDirty(false);
      c.setData({ ...v, ...r, contact: v.contact });
    }
    if (signersDirty && !template) {
      const list = signers.filter((s) => s.name.trim() || s.email.trim() || s.role.trim());
      const r = await act(() => api.put<Run>(`/api/contracts/${id}/signers`, { mode, signers: list.map(({ role, name, email }) => ({ role, name, email })) }), quiet ? undefined : 'Đã lưu');
      if (!r) return false;
      run.setData(r);
    }
    return true;
  };
  const go = async (s: Step) => {
    if (draft && (dirty || signersDirty) && !(await save(true))) return;
    setStep(s);
    window.scrollTo({ top: 0 });
  };
  const reload = async () => (await c.reload(), run.reload());
  const send = async (again = false) => {
    if (!(await save(true))) return;
    const r = await act(() => api.post<any>(`/api/contracts/${id}/send`, { channel: multi ? 'email' : channel, subject, body }));
    if (!r) return;
    toast(r.message?.status === 'failed' ? `Chưa gửi được: ${r.message.error ?? ''}` : again ? 'Đã gửi lại' : 'Đã gửi hợp đồng');
    setStep('send');
    await reload();
  };
  const remind = async (lane: Lane) => {
    if (!lane.signerId) return send(true);
    const r = await act(() => api.post<any>(`/api/contracts/${id}/signers/${lane.signerId}/remind`));
    if (r) toast(r.message?.status === 'failed' ? `Chưa gửi được: ${r.message.error ?? ''}` : `Đã nhắc ${lane.name} ký`);
  };
  const cancel = async () => confirmAsk('Huỷ hợp đồng này? Link ký sẽ không dùng được nữa.') && (await act(() => api.patch(`/api/contracts/${id}`, { status: 'void' }), 'Đã huỷ hợp đồng')) && reload();
  const remove = async () => confirmAsk(template ? 'Xoá mẫu này?' : 'Xoá hợp đồng này?') && (await act(() => api.del(`/api/contracts/${id}`), 'Đã xoá')) && navigate(template ? 'contracts?tab=templates' : 'contracts');
  const pdf = v.url ? `${v.url}?print=1` : '';
  const canDelete = template || v.status === 'draft' || v.status === 'void';
  const noContact = !template && !f.contact_id && !multi;

  const head = (
    <ComposerHead<Step>
      back={template ? 'contracts?tab=templates' : 'contracts'}
      backLabel={template ? 'Về danh sách mẫu' : 'Về danh sách hợp đồng'}
      title={f.title}
      onTitle={draft ? (x) => upd({ title: x }) : undefined}
      titleLabel={template ? 'Tên mẫu' : 'Tên hợp đồng'}
      state={st}
      steps={template ? [] : STEPS}
      step={step}
      onStep={(s) => void go(s)}
      actions={
        <>
          {draft && (
            <button type="button" className="btn secondary" onClick={() => save()}>
              Lưu
            </button>
          )}
          {!template && draft && step !== 'send' && (
            <button type="button" className="btn dc-keep" onClick={() => void go('send')}>
              Gửi hợp đồng
            </button>
          )}
          {!draft && v.url && (
            <a className="btn secondary dc-keep" href={pdf} target="_blank" rel="noreferrer">
              <Icon name="download" size={14} /> Tải PDF
            </a>
          )}
          <ActionMenu label="Thêm">
            {draft && (
              <button className="kt-phone-only" onClick={() => save()}>
                Lưu
              </button>
            )}
            {!draft && (
              <a href={v.url} target="_blank" rel="noreferrer">
                Mở trang ký ↗
              </a>
            )}
            {open && (
              <button className="danger" onClick={cancel}>
                Huỷ hợp đồng
              </button>
            )}
            <a href={`${BASE}/contracts/${id}?view=full`} onClick={(e) => (e.preventDefault(), navigate(`contracts/${id}?view=full`))}>
              Mở trình soạn cổ điển
            </a>
            {canDelete && (
              <button className="danger" onClick={remove}>
                {template ? 'Xoá mẫu' : 'Xoá hợp đồng'}
              </button>
            )}
          </ActionMenu>
        </>
      }
    />
  );

  const next = (to: Step) => (
    <button type="button" className="btn" onClick={() => void go(to)}>
      Tiếp: {STEPS.find(([k]) => k === to)![1]} →
    </button>
  );
  const prev = (to: Step) => (
    <button type="button" className="btn ghost" onClick={() => void go(to)}>
      ← Quay lại
    </button>
  );

  // --- 1. Nội dung ---
  const contentStep = (
    <StepCard<Step> k="content" step={template ? 'content' : step} steps={template ? [['content', 'Nội dung']] : STEPS} foot={template ? undefined : next('signers')}>
      {v.quote && (
        <p className="dc-info">
          Từ báo giá <Link to={`sales/quotes/${v.quote.id}`}>{v.quote.number || v.quote.title}</Link>
          {v.quote.deal_id && (
            <>
              {' '}
              · cơ hội <Link to={`deals/${v.quote.deal_id}`}>{v.quote.deal_name || '—'}</Link>
            </>
          )}
        </p>
      )}
      {draft ? (
        <>
          <div className="kt-tools">
            <span className="dc-muted dc-small"># tiêu đề · - gạch đầu dòng · **đậm**</span>
            <VarPicker onPick={(t) => active.current?.insert(t)} custom={[]} email={false} extra={CONTRACT_VARS} />
          </div>
          <div className="kt-body">
            <MergeText value={f.content} onChange={(x) => upd({ content: x })} label="Nội dung hợp đồng" placeholder="Nội dung hợp đồng…" custom={{}} onActive={(a) => (active.current = a)} tour="contracts-text" />
          </div>
        </>
      ) : (
        <p className="dc-info">Văn bản đã khoá khi gửi, xem ở khung bên cạnh. Muốn sửa thì tạo hợp đồng mới.</p>
      )}
    </StepCard>
  );

  // --- 2. Người ký ---
  const signersStep = !template && (
    <StepCard<Step> k="signers" step={step} steps={STEPS} foot={<>{prev('content')}{draft ? next('send') : null}</>}>
      <Field label="Khách hàng">
        {contact && f.contact_id ? (
          <div className="dc-who">
            <div>
              <Link to={`contacts/${contact.id}`}>{contact.name ?? v.contact?.name}</Link>
              <small>{[contact.company, contact.email, contact.phone].filter(Boolean).join(' · ')}</small>
            </div>
            {draft && (
              <button type="button" className="btn ghost small" onClick={() => upd({ contact_id: null })}>
                Đổi
              </button>
            )}
          </div>
        ) : draft ? (
          <>
            <Input value={q} onChange={setQ} placeholder="Tìm khách theo tên, email, số điện thoại…" aria-label="Tìm khách hàng" />
            {found.length > 0 && (
              <ul className="dc-found">
                {found.map((x) => (
                  <li key={x.id}>
                    <button type="button" onClick={() => (upd({ contact_id: x.id }), setContact(x), setQ(''), setFound([]))}>
                      <span>{x.name}</span>
                      <small>{x.email || x.phone}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="dc-muted">—</p>
        )}
      </Field>
      {draft ? (
        <Fold key={run.data ? 'loaded' : 'loading'} id="contract-signers" label={multi ? `Nhiều người ký (${signers.length})` : 'Nhiều người ký'} values={[run.data?.signers ?? []]}>
          <p className="dc-muted dc-small kt-hint">Để trống thì chỉ khách ký. Có danh sách thì mỗi người nhận link ký riêng qua email.</p>
          {signers.map((s, i) => (
            <div className="kt-signer" key={i}>
              <span className="cc-num" aria-hidden="true">
                {i + 1}
              </span>
              <div className="kt-signer-f">
                <input className="dc-in strong" value={s.name} aria-label={`Họ tên người ký ${i + 1}`} placeholder="Họ tên" maxLength={200} onChange={(e) => editSigner(i, { name: e.target.value })} />
                <input className={`dc-in${s.email && !signerOk({ name: 'x', email: s.email }) ? ' kt-bad' : ''}`} type="email" value={s.email} aria-label={`Email người ký ${i + 1}`} placeholder="Email" onChange={(e) => editSigner(i, { email: e.target.value })} />
                <input className="dc-in" value={s.role} aria-label={`Vai trò người ký ${i + 1}`} placeholder="Vai trò, ví dụ Giám đốc" maxLength={80} onChange={(e) => editSigner(i, { role: e.target.value })} />
              </div>
              <div className="kt-signer-a">
                <button type="button" className="icon-btn" disabled={i === 0} aria-label="Lên trên" onClick={() => moveSigner(i, -1)}>
                  ↑
                </button>
                <button type="button" className="icon-btn" disabled={i === signers.length - 1} aria-label="Xuống dưới" onClick={() => moveSigner(i, 1)}>
                  ↓
                </button>
                <button type="button" className="icon-btn" aria-label={`Bỏ người ký ${i + 1}`} onClick={() => (setSigners(signers.filter((_, j) => j !== i)), setSignersDirty(true))}>
                  ✕
                </button>
              </div>
            </div>
          ))}
          <div className="dc-acts-row">
            <button type="button" className="btn secondary small" disabled={signers.length >= MAX_SIGNERS} onClick={() => (setSigners([...signers, { role: '', name: '', email: '' }]), setSignersDirty(true))}>
              <Icon name="plus" size={14} /> Người ký
            </button>
            {signers.length > 1 && (
              <div className="cc-seg small" role="radiogroup" aria-label="Thứ tự ký">
                <button type="button" role="radio" aria-checked={mode === 'sequential'} onClick={() => (setMode('sequential'), setSignersDirty(true))}>
                  Lần lượt
                </button>
                <button type="button" role="radio" aria-checked={mode === 'parallel'} onClick={() => (setMode('parallel'), setSignersDirty(true))}>
                  Cùng lúc
                </button>
              </div>
            )}
          </div>
          {signers.length > 1 && <p className="dc-muted dc-small kt-hint">{mode === 'sequential' ? 'Người sau nhận link khi người trước đã ký.' : 'Tất cả nhận link cùng lúc.'}</p>}
        </Fold>
      ) : live && live.total > 0 ? (
        <ul className="kt-people">
          {live.signers.map((s) => {
            const ss = SIGNER_STATE[s.status ?? 'waiting'] ?? [s.status ?? '', ''];
            return (
              <li key={s.id}>
                <span className="cc-num">{s.position}</span>
                <div>
                  <b>{s.signed_name || s.name}</b>
                  <small>{[s.role, s.email].filter(Boolean).join(' · ')}</small>
                </div>
                <span className={`t2-st ${ss[1]}`}>{ss[0]}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {!draft && live && live.total > 1 && <p className="dc-muted dc-small">{live.mode === 'parallel' ? 'Tất cả ký cùng lúc.' : 'Ký lần lượt theo thứ tự trên.'}</p>}
    </StepCard>
  );

  // --- 3. Gửi / dòng thời gian ---
  const people = lanes(v, live);
  const recipients = multi ? signers.filter((s) => s.email).map((s) => s.name || s.email) : contact ? [contact.name] : [];
  const sendStep = !template && (
    <StepCard<Step> k="send" step={step} steps={STEPS} foot={prev('signers')}>
      {draft ? (
        <>
          {noContact && <p className="dc-note">Chọn khách hoặc thêm người ký ở bước 2 trước khi gửi.</p>}
          <Field label="Gửi bằng">
            <div className="cc-seg" role="radiogroup" aria-label="Cách gửi">
              <button type="button" role="radio" aria-checked={multi || channel === 'email'} onClick={() => setChannel('email')}>
                Email
              </button>
              <button type="button" role="radio" aria-checked={!multi && channel === 'sms'} disabled={multi || !contact?.phone} title={multi ? 'Nhiều người ký chỉ gửi qua email' : undefined} onClick={() => setChannel('sms')}>
                SMS
              </button>
            </div>
          </Field>
          <p className="dc-muted dc-small kt-hint">
            {recipients.length ? `Tới ${recipients.join(', ')}` : 'Chưa có người nhận'}
            {multi && mode === 'sequential' && signers.length > 1 ? ' · người đầu tiên nhận trước' : ''} · Khi gửi, biến được điền và văn bản khoá lại.
          </p>
          {(multi || channel === 'email') && (
            <Field label="Tiêu đề email">
              <MergeText value={subject} onChange={setSubject} single label="Tiêu đề email" custom={{}} onActive={(a) => (active.current = a)} />
            </Field>
          )}
          <Field label="Lời nhắn">
            <div className="kt-msg">
              <MergeText value={body} onChange={setBody} label="Lời nhắn" custom={{}} onActive={(a) => (active.current = a)} />
            </div>
          </Field>
          <div className="dc-acts-row">
            <VarPicker onPick={(t) => active.current?.insert(t)} custom={[]} email={false} extra={CONTRACT_VARS} />
            <span className="kt-grow" />
            <button type="button" className="btn" disabled={noContact} onClick={() => void send()}>
              <Icon name="send" size={14} /> Gửi hợp đồng
            </button>
          </div>
        </>
      ) : (
        <Timeline v={v} people={people} open={open} onRemind={remind} onResend={() => void send(true)} onCancel={cancel} pdf={pdf} />
      )}
    </StepCard>
  );

  const phone = template ? 'Mẫu' : live?.total ? `${live.signed}/${live.total} đã ký` : st[0];
  return (
    <div className="cc dc kt">
      {head}
      <ComposerBody
        main={
          <>
            {contentStep}
            {signersStep}
            {sendStep}
          </>
        }
        totals={null}
        paper={<Paper v={v} f={f} blocks={blocks} seller={seller} people={template ? [] : people} contactName={contact?.name ?? v.contact?.name} pdf={!draft ? pdf : ''} multi={!!live?.total} template={template} />}
        total={phone}
      />
    </div>
  );
}

// --- the signing timeline ----------------------------------------------------------------------------------------------

function Timeline({ v, people, open, onRemind, onResend, onCancel, pdf }: { v: any; people: Lane[]; open: boolean; onRemind: (l: Lane) => void; onResend: () => void; onCancel: () => void; pdf: string }) {
  return (
    <>
      <ol className="kt-lanes" aria-label="Tiến trình ký">
        {people.map((l, i) => (
          <li key={l.key} className="kt-lane">
            <div className="kt-lane-h">
              <span className="cc-num">{people.length > 1 ? i + 1 : <Icon name="contact" size={12} />}</span>
              <div className="kt-lane-who">
                <b>{l.name}</b>
                <small>{[l.role, l.email].filter(Boolean).join(' · ')}</small>
              </div>
              {l.canRemind && (
                <button type="button" className="btn secondary small" onClick={() => onRemind(l)}>
                  <Icon name="notify" size={13} /> Nhắc ký
                </button>
              )}
            </div>
            <ol className="kt-stops">
              {l.stops.map((s) => (
                <li key={s.label} className={`kt-stop ${s.mark}`}>
                  <span className="kt-dot" aria-hidden="true" />
                  <span className="kt-stop-l">{s.label}</span>
                  <span className="kt-stop-t num">{s.at ? when(s.at) : s.mark === 'now' ? 'đang chờ' : '—'}</span>
                </li>
              ))}
            </ol>
            {l.note && <p className="kt-reason">“{l.note}”</p>}
            {l.canRemind && l.url && (
              <details className="kt-link">
                <summary>Link ký riêng</summary>
                <CodeBox text={l.url} />
              </details>
            )}
          </li>
        ))}
      </ol>
      {v.status === 'void' && <p className="dc-note">Hợp đồng đã huỷ – link ký không còn dùng được.</p>}
      {v.status === 'signed' && <Audit v={v} />}
      <div className="dc-acts-row kt-acts">
        {pdf && (
          <a className="btn secondary small" href={pdf} target="_blank" rel="noreferrer">
            <Icon name="download" size={13} /> Tải PDF
          </a>
        )}
        {open && (
          <button type="button" className="btn ghost small" onClick={onResend}>
            Gửi lại
          </button>
        )}
        {open && (
          <button type="button" className="btn ghost small kt-danger" onClick={onCancel}>
            Huỷ hợp đồng
          </button>
        )}
      </div>
    </>
  );
}

/** The proof of a signed contract: signer, time, IP address and the SHA-256 of the frozen text (the audit trail). */
function Audit({ v }: { v: any }) {
  const rows: [string, string][] = (
    [
      ['Người ký', v.signer_name ? `${v.signer_name}${v.signer_email ? ` (${v.signer_email})` : ''}` : ''],
      ['Ký lúc', v.signed_at ? `${dmy(v.signed_at)} ${when(v.signed_at).slice(6)}` : ''],
      ['Địa chỉ IP', v.signer_ip ?? ''],
      ['Mã kiểm tra SHA-256', v.content_hash ?? ''],
    ] as [string, string][]
  ).filter(([, x]) => x);
  return (
    <details className="kt-audit">
      <summary>Nhật ký kiểm chứng</summary>
      <dl>
        {rows.map(([k, x]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className={k.startsWith('Mã') ? 'kt-hash' : undefined}>{x}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

// --- the document ------------------------------------------------------------------------------------------------------

function Pieces({ list }: { list: Piece[] }) {
  return (
    <>
      {list.map((p, i) =>
        p.text === '\n' ? (
          <br key={i} />
        ) : p.chip ? (
          <span key={i} className="cc-chip">
            {p.text}
          </span>
        ) : p.bold ? (
          <b key={i}>{p.text}</b>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function Paper({ v, f, blocks, seller, people, contactName, pdf, multi, template }: { v: any; f: Draft; blocks: ReturnType<typeof contractBlocks>; seller: ReturnType<typeof useSeller>; people: Lane[]; contactName?: string; pdf: string; multi: boolean; template: boolean }) {
  const hasTitle = blocks[0]?.kind === 'h1';
  const body: ReactNode[] = blocks.map((b, i) =>
    b.kind === 'ul' ? (
      <ul key={i}>
        {b.items.map((it, j) => (
          <li key={j}>
            <Pieces list={it} />
          </li>
        ))}
      </ul>
    ) : b.kind === 'p' ? (
      <p key={i}>
        <Pieces list={b.pieces} />
      </p>
    ) : b.kind === 'h1' ? (
      <h3 key={i} className="kt-p-h1">
        <Pieces list={b.pieces} />
      </h3>
    ) : (
      <h4 key={i} className={b.kind === 'h2' ? 'kt-p-h2' : 'kt-p-h3'}>
        <Pieces list={b.pieces} />
      </h4>
    ),
  );
  const signedAt = v.signed_at && v.status === 'signed' ? dmy(v.signed_at) : '';
  return (
    <section className="cc-card dc-paper-card">
      <div className="dc-paper-top">
        <h2>Xem trước</h2>
        {pdf && (
          <a className="btn ghost small" href={pdf} target="_blank" rel="noreferrer">
            Tải PDF ↗
          </a>
        )}
      </div>
      <article className="dc-paper kt-paper" aria-label={`Hợp đồng ${f.title}`}>
        <header className="dc-p-head">
          <div>
            <div className="dc-p-seller">{seller?.name}</div>
            {(seller?.lines ?? []).filter(Boolean).map((l) => (
              <div key={l} className="dc-p-small">
                {l}
              </div>
            ))}
          </div>
          <div className="dc-p-doc">
            <div className="dc-p-label">{template ? 'MẪU' : 'HỢP ĐỒNG'}</div>
            <div className="dc-p-num">{dmy(v.sent_at ?? v.created_at)}</div>
          </div>
        </header>
        {!template && (
          <div className="dc-p-meta">
            <div>
              <div className="dc-p-cap">Khách hàng</div>
              {contactName ? <b>{contactName}</b> : <span className="dc-p-empty">Chưa chọn khách</span>}
            </div>
            <dl>
              <div>
                <dt>Người ký</dt>
                <dd>{people.length}</dd>
              </div>
              {signedAt && (
                <div>
                  <dt>Đã ký</dt>
                  <dd>{signedAt}</dd>
                </div>
              )}
            </dl>
          </div>
        )}
        {!hasTitle && <h3 className="kt-p-h1">{f.title}</h3>}
        <div className="kt-p-body">{body.length ? body : <p className="dc-p-empty">Chưa có nội dung</p>}</div>
        {!template && people.length > 0 && (
          <div className="kt-p-signs">
            {people.map((l) => (
              <div key={l.key} className={`kt-p-sign${l.status === 'signed' ? ' done' : ''}`}>
                <div className="dc-p-cap">{l.role || 'Người ký'}</div>
                <div className="kt-p-ink">
                  {l.status === 'signed' && !multi && v.signature ? <img src={v.signature} alt={`Chữ ký của ${l.name}`} /> : l.status === 'signed' ? <span className="kt-p-signed">Đã ký điện tử</span> : null}
                </div>
                <b>{l.name}</b>
                <div className="dc-p-small">{l.status === 'signed' ? `Ký lúc ${when(l.stops[2].at)}` : l.status === 'declined' ? 'Đã từ chối' : 'Chưa ký'}</div>
              </div>
            ))}
          </div>
        )}
        {v.status === 'signed' && v.content_hash && <footer className="dc-p-foot kt-hash">SHA-256: {v.content_hash}</footer>}
      </article>
    </section>
  );
}
