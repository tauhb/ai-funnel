import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { Later, lazyPages } from '../lazy';
import { act, ActionMenu, BASE, CodeBox, confirmAsk, Field, Input, Link, navigate, Spinner, Textarea, useLoad } from '../ui';
import { ComposerBody, ComposerHead, LinesEdit, money, Paper, paperLine, StepCard, TotalsCard, totalsRows, useSeller, type PaperDoc, type Product } from './DocParts';
import { dayMonthYear, lineKey, parsePrice, priceText, QUOTE_STATE, STEPS, totalsOf, type EditLine, type Step } from './doc-model';
import { Fold } from './Fold';

/**
 * The quote composer of the new frame (a quote out of a deal, docs/sales.md): three steps – Khách hàng & mục → Điều khoản &
 * thanh toán → Gửi – with the quote as the customer sees it beside them and the totals always in view. Options to choose
 * from, optional lines, discounts, a deposit on acceptance, internal approval and the customer's e-signature page are all
 * here, as in the classic editor (pages/SalesQuotes.tsx → QuoteEditor, still under sales/angebote).
 */

const { QuoteApprovalPanel } = lazyPages(() => import('../pages/QuoteApproval'), 'QuoteApprovalPanel');

const PAYMENT: [string, string, string][] = [
  ['none', 'Chưa thu', 'Lập hóa đơn sau, từ báo giá đã chấp nhận.'],
  ['deposit', 'Đặt cọc', 'Khi khách chấp nhận, hóa đơn đặt cọc kèm link thanh toán được gửi ngay.'],
  ['full', 'Thu toàn bộ', 'Khi khách chấp nhận, hóa đơn toàn bộ kèm link thanh toán được gửi ngay.'],
];

interface OptionDraft {
  key: string;
  id?: string;
  name: string;
  description: string;
  recommended: boolean;
  items: EditLine[];
}
interface Draft {
  title: string;
  intro: string;
  terms: string;
  valid_until: string;
  deal_on_accept: boolean;
  payment: { mode: string; type: string; value: string };
  items: EditLine[];
  options: OptionDraft[];
}

const toLine = (l: any, currency: string): EditLine => ({
  key: lineKey(),
  id: l.id,
  product_id: l.product_id ?? null,
  name: l.name ?? '',
  description: l.description ?? '',
  qty: String(l.qty ?? 1).replace('.', ','),
  price: priceText(l.price_cents ?? 0, currency),
  discount_type: l.discount_type ?? 'none',
  discount_value: l.discount_type === 'amount' ? priceText(l.discount_value ?? 0, currency) : String(l.discount_value ?? 0),
  tax_rate: String(l.tax_rate ?? 10),
  optional: !!l.optional,
  selected: l.selected !== false,
});
const n = (v: string, fallback = 0) => {
  const x = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(x) ? x : fallback;
};
const fromLine = (l: EditLine, currency: string) => ({
  ...(l.id ? { id: l.id } : {}),
  ...(l.product_id ? { product_id: l.product_id } : {}),
  name: l.name,
  description: l.description,
  qty: n(l.qty, 1),
  price_cents: parsePrice(l.price, currency) ?? 0,
  discount_type: l.discount_type,
  discount_value: l.discount_type === 'amount' ? (parsePrice(l.discount_value, currency) ?? 0) : n(l.discount_value),
  tax_rate: n(l.tax_rate, 10),
  optional: !!l.optional,
  selected: l.selected !== false,
});

export function QuoteComposer({ id }: { id: string }) {
  return <QuoteComposerFor key={id} id={id} />;
}

function QuoteComposerFor({ id }: { id: string }) {
  const q = useLoad(() => api.get<any>(`/api/quotes/${id}`), [id]);
  const seller = useSeller();
  const products = useLoad(() => api.get<Product[]>('/api/products'), []);
  const [f, setF] = useState<Draft | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [dirty, setDirty] = useState(false);
  const [channel, setChannel] = useState<'email' | 'sms' | 'link'>('email');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const data = q.data;
  useEffect(() => {
    if (!data) return;
    const cur = data.currency;
    setF({
      title: data.title ?? '',
      intro: data.intro ?? '',
      terms: data.terms ?? '',
      valid_until: data.valid_until ?? '',
      deal_on_accept: data.deal_on_accept === 'won',
      payment: { mode: data.payment.mode, type: data.payment.type, value: data.payment.type === 'amount' ? priceText(data.payment.value, cur) : String(data.payment.value) },
      items: data.doc.items.map((l: any) => toLine(l, cur)),
      options: data.doc.options.map((o: any): OptionDraft => ({ key: lineKey(), id: o.id, name: o.name, description: o.description, recommended: o.recommended, items: o.items.map((l: any) => toLine(l, cur)) })),
    });
    setDirty(false);
  }, [data?.id, data?.updated_at]);
  useEffect(() => {
    if (data && !step) setStep(data.status === 'draft' ? 'items' : 'send');
    if (data?.contact && !data.contact.email) setChannel(data.contact.phone ? 'sms' : 'link');
  }, [data?.id]);
  // the option the customer sees first: the recommended one, else the first (services/quote-model.ts defaultOption)
  const chosen = f?.options.find((o) => o.recommended) ?? f?.options[0];
  const counted = useMemo(() => (f ? [...f.items, ...(chosen?.items ?? [])] : []), [f, chosen]);
  const mode = data?.tax_mode ?? 'standard';
  const tot = useMemo(() => totalsOf(counted, data?.currency ?? 'VND', mode), [counted, data?.currency, mode]);
  if (!data || !f || !step) return q.error ? <p className="error">{q.error}</p> : <Spinner />;

  const cur = data.currency;
  const draft = data.status === 'draft';
  const upd = (patch: Partial<Draft>) => (setF({ ...f, ...patch }), setDirty(true));
  const setP = (p: Partial<Draft['payment']>) => upd({ payment: { ...f.payment, ...p } });
  const setOpt = (key: string, patch: Partial<OptionDraft>) => upd({ options: f.options.map((o) => (o.key === key ? { ...o, ...patch } : o)) });
  const save = async (quiet = false) => {
    if (!draft) return data;
    const r = await act(
      () =>
        api.patch<any>(`/api/quotes/${id}`, {
          title: f.title,
          intro: f.intro,
          terms: f.terms,
          valid_until: f.valid_until || null,
          deal_on_accept: f.deal_on_accept ? 'won' : 'none',
          payment: { mode: f.payment.mode, type: f.payment.type, value: f.payment.type === 'amount' ? (parsePrice(f.payment.value, cur) ?? 0) : n(f.payment.value) },
          items: f.items.map((l) => fromLine(l, cur)),
          options: f.options.map((o) => ({ ...(o.id ? { id: o.id } : {}), name: o.name, description: o.description, recommended: o.recommended, items: o.items.map((l) => fromLine(l, cur)) })),
        }),
      quiet ? undefined : 'Đã lưu báo giá',
    );
    if (r) (q.setData(r), setDirty(false));
    return r;
  };
  const go = async (s: Step) => {
    if (dirty && draft) await save(true);
    setStep(s);
    window.scrollTo({ top: 0 });
  };
  const refresh = () => q.reload();
  const send = async () => {
    if (!(await save(true))) return;
    const deliver = channel !== 'link';
    const r = await act(() => api.post(`/api/quotes/${id}/send`, { deliver, channel: channel === 'sms' ? 'sms' : 'email', subject, body }), deliver ? 'Đã gửi báo giá' : 'Đã phát hành link báo giá');
    if (r) refresh();
  };
  const makeInvoice = async () => (await act(() => api.post(`/api/quotes/${id}/invoice`, {}), data.invoice_kind === 'partial' ? 'Đã tạo hóa đơn quyết toán (nháp)' : 'Đã tạo hóa đơn (nháp)')) && refresh();
  const newVersion = async () => {
    const r = await act(() => api.post<any>(`/api/quotes/${id}/duplicate`, {}), 'Đã tạo phiên bản mới');
    if (r) navigate(`sales/quotes/${r.id}`);
  };
  const withdraw = async () => confirmAsk('Rút lại báo giá? Link của khách sẽ báo “đã rút lại”.') && (await act(() => api.post(`/api/quotes/${id}/void`, {}), 'Đã rút lại')) && refresh();
  const remove = async () => confirmAsk('Xoá bản nháp này?') && (await act(() => api.del(`/api/quotes/${id}`), 'Đã xoá')) && navigate('sales/quotes');
  const canInvoice = data.status === 'accepted' && data.estimate_id && !data.final_invoice_id && data.invoice_kind !== 'standard';
  const resendable = ['sent', 'viewed', 'expired'].includes(data.status);
  const status = data.expired && data.status !== 'expired' ? 'expired' : data.status;

  const primary = draft
    ? { label: 'Gửi báo giá', run: () => void go('send') }
    : canInvoice
      ? { label: data.invoice_kind === 'partial' ? 'Tạo hóa đơn quyết toán' : 'Chuyển thành hóa đơn', run: makeInvoice }
      : null;

  const head = (
    <ComposerHead
      back="sales/quotes"
      backLabel="Về danh sách báo giá"
      title={draft ? f.title : `${data.number ? `${data.number} · ` : ''}${f.title}`}
      onTitle={draft ? (v) => upd({ title: v }) : undefined}
      titleLabel="Tiêu đề báo giá"
      state={QUOTE_STATE[data.paid_at ? 'paid' : status] ?? [data.status_label, '']}
      step={step}
      onStep={(s) => void go(s)}
      holds={{ items: 'quote-items quote-options', terms: 'quote-payment', send: 'quote-send quote-approval quote-invoice' }}
      actions={
        <>
          {draft && (
            <button type="button" className="btn secondary" onClick={() => save()}>
              Lưu
            </button>
          )}
          {primary && step !== 'send' && (
            <button type="button" className="btn dc-keep" data-tour={canInvoice ? 'quote-invoice' : undefined} onClick={primary.run}>
              {primary.label}
            </button>
          )}
          <ActionMenu label="Thêm">
            {!draft && (
              <a href={data.url} target="_blank" rel="noreferrer">
                Mở trang của khách ↗
              </a>
            )}
            {!draft && <button onClick={newVersion}>Tạo phiên bản mới</button>}
            {resendable && (
              <button className="danger" onClick={withdraw}>
                Rút lại báo giá
              </button>
            )}
            <a href={`${BASE}/sales/angebote?quote=${id}`} onClick={(e) => (e.preventDefault(), navigate(`sales/angebote?quote=${id}`))}>
              Mở trình soạn cổ điển
            </a>
            {draft && (
              <button className="danger" onClick={remove}>
                Xoá bản nháp
              </button>
            )}
          </ActionMenu>
        </>
      }
    />
  );

  // --- the document ---
  const tax = mode === 'standard';
  const optTotal = (o: OptionDraft) => money(totalsOf([...f.items, ...o.items], cur, mode).total, cur);
  const dep = f.payment.mode === 'deposit' ? (f.payment.type === 'percent' ? `đặt cọc ${f.payment.value}%` : `đặt cọc ${money(parsePrice(f.payment.value, cur) ?? 0, cur)} (chưa thuế)`) : f.payment.mode === 'full' ? 'thanh toán toàn bộ' : '';
  const doc: PaperDoc = {
    label: 'BÁO GIÁ',
    number: data.number || 'Bản nháp',
    seller: { name: seller?.name ?? '', lines: seller?.lines ?? [] },
    buyer: data.contact ? { name: data.contact.name, lines: [data.contact.email, data.contact.phone] } : null,
    facts: [
      ['Ngày', dayMonthYear(data.sent_at ?? data.created_at)],
      ['Hiệu lực đến', dayMonthYear(f.valid_until)],
      ...(data.revision > 1 ? ([['Phiên bản', String(data.revision)]] as [string, string][]) : []),
    ],
    title: f.title,
    intro: f.intro,
    sections: [
      ...(f.items.length || !f.options.length ? [{ title: f.options.length ? 'Hạng mục chung' : undefined, lines: f.items.map((l) => paperLine(l, cur, { tax, optional: true })) }] : []),
      ...f.options.map((o) => ({ title: `${f.options.length > 1 ? 'Phương án: ' : ''}${o.name || '…'}${o.recommended && f.options.length > 1 ? ' · đề xuất' : ''}`, note: f.options.length > 1 ? `Tổng ${optTotal(o)}` : o.description, lines: o.items.map((l) => paperLine(l, cur, { tax, optional: true })) })),
    ],
    tax,
    totals: totalsRows(tot, cur, mode),
    total: [f.options.length > 1 ? `Tổng (phương án “${chosen?.name ?? ''}”)` : 'Tổng cộng', money(tot.total, cur)],
    notes: [f.terms, dep ? `Khi chấp nhận: ${dep}.` : '', 'Khách xem, chọn và ký điện tử trên trang báo giá.'],
    pay: [],
    footer: seller?.footer,
  };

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
  const linesOf = (lines: EditLine[], onChange: (l: EditLine[]) => void, tour?: string) => <LinesEdit tour={tour} lines={lines} onChange={onChange} currency={cur} products={products.data ?? []} disabled={!draft} tax={tax} discount optional defaultTax={seller?.defaultTax ?? 10} />;

  const main = (
    <>
      <StepCard k="items" step={step} foot={next('terms')}>
        <p className="dc-info">
          Khách <b>{data.contact ? <Link to={`contacts/${data.contact.id}`}>{data.contact.name}</Link> : '—'}</b> · cơ hội <b>{data.deal?.name ?? '—'}</b>
          {data.revision > 1 ? ` · phiên bản ${data.revision}` : ''}
        </p>
        {data.note && <p className="dc-note">{data.note}</p>}
        <fieldset disabled={!draft} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="dc-grid2">
            <Field label="Tiêu đề">
              <Input value={f.title} onChange={(v) => upd({ title: v })} maxLength={200} />
            </Field>
            <Field label="Hiệu lực đến">
              <Input type="date" value={f.valid_until} onChange={(v) => upd({ valid_until: v })} />
            </Field>
          </div>
          <Field label="Lời mở đầu" hint="**đậm**, - gạch đầu dòng, # tiêu đề">
            <Textarea value={f.intro} onChange={(v) => upd({ intro: v })} rows={3} />
          </Field>
        </fieldset>
        {linesOf(f.items, (items) => upd({ items }), 'quote-items')}
        <Fold id="quote-options" tour="quote-options" label={f.options.length ? `Phương án để chọn (${f.options.length})` : 'Phương án để chọn'} values={[f.options]}>
          {f.options.length === 0 && <p className="dc-muted dc-small">Ví dụ “Cơ bản” và “Nâng cao”: khách chọn đúng một phương án.</p>}
          {f.options.map((o) => (
            <div className="dc-opt" key={o.key}>
              <div className="dc-opt-head">
                <input className="dc-in strong" value={o.name} disabled={!draft} aria-label="Tên phương án" placeholder="Tên phương án" maxLength={120} onChange={(e) => setOpt(o.key, { name: e.target.value })} />
                <input className="dc-in" value={o.description} disabled={!draft} aria-label="Mô tả phương án" placeholder="Mô tả" maxLength={1000} onChange={(e) => setOpt(o.key, { description: e.target.value })} />
                <label className="dc-check">
                  <input type="checkbox" checked={o.recommended} disabled={!draft} onChange={(e) => upd({ options: f.options.map((x) => ({ ...x, recommended: x.key === o.key ? e.target.checked : e.target.checked ? false : x.recommended })) })} /> Đề xuất
                </label>
                {draft && (
                  <button type="button" className="icon-btn" aria-label="Xoá phương án" onClick={() => upd({ options: f.options.filter((x) => x.key !== o.key) })}>
                    ✕
                  </button>
                )}
              </div>
              {linesOf(o.items, (items) => setOpt(o.key, { items }))}
            </div>
          ))}
          {draft && f.options.length < 6 && (
            <button type="button" className="btn secondary small" onClick={() => upd({ options: [...f.options, { key: lineKey(), name: `Phương án ${f.options.length + 1}`, description: '', recommended: false, items: [] }] })}>
              <Icon name="plus" size={14} /> Thêm phương án
            </button>
          )}
        </Fold>
      </StepCard>

      <StepCard k="terms" step={step} foot={<>{prev('items')}{next('send')}</>}>
        <fieldset disabled={!draft} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <Field label="Khi khách chấp nhận" tour="quote-payment">
            <div className="cc-seg" role="radiogroup" aria-label="Khi khách chấp nhận">
              {PAYMENT.map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={f.payment.mode === k} onClick={() => setP({ mode: k })}>
                  {label}
                </button>
              ))}
            </div>
          </Field>
          <p className="dc-muted dc-small" style={{ marginTop: -6 }}>
            {PAYMENT.find(([k]) => k === f.payment.mode)?.[2]}
          </p>
          {f.payment.mode === 'deposit' && (
            <div className="dc-grid2">
              <Field label="Đặt cọc theo">
                <select className="dc-in" value={f.payment.type} onChange={(e) => setP({ type: e.target.value, value: e.target.value === 'amount' ? '0' : '30' })}>
                  <option value="percent">% tổng giá trị</option>
                  <option value="amount">Số tiền cố định (chưa thuế)</option>
                </select>
              </Field>
              <Field label={f.payment.type === 'percent' ? 'Phần trăm' : `Số tiền (${cur})`}>
                <Input inputMode="decimal" value={f.payment.value} onChange={(v) => setP({ value: v })} />
              </Field>
            </div>
          )}
          {data.due_on_accept && f.payment.mode !== 'none' && (
            <p className="dc-info">
              Đến hạn khi chấp nhận (bản đã lưu): <b>{money(data.due_on_accept.total_cents, cur)}</b>
            </p>
          )}
          <label className="dc-check" style={{ marginBottom: 14 }}>
            <input type="checkbox" checked={f.deal_on_accept} onChange={(e) => upd({ deal_on_accept: e.target.checked })} /> Chuyển cơ hội sang “Thắng” khi khách chấp nhận
          </label>
          <Field label="Điều khoản">
            <Textarea value={f.terms} onChange={(v) => upd({ terms: v })} rows={4} placeholder="Thời hạn thanh toán, thời gian giao hàng…" />
          </Field>
        </fieldset>
      </StepCard>

      <StepCard k="send" step={step} foot={prev('terms')}>
        <Later>
          <QuoteApprovalPanel quoteId={id} version={data.updated_at} onChanged={refresh} />
        </Later>
        {(draft || resendable) && (
          <>
            <Field label={draft ? 'Gửi bằng' : 'Gửi lại bằng'}>
              <div className="cc-seg" role="radiogroup" aria-label="Cách gửi">
                <button type="button" role="radio" aria-checked={channel === 'email'} disabled={!data.contact?.email} onClick={() => setChannel('email')}>
                  Email
                </button>
                <button type="button" role="radio" aria-checked={channel === 'sms'} disabled={!data.contact?.phone} onClick={() => setChannel('sms')}>
                  SMS
                </button>
                <button type="button" role="radio" aria-checked={channel === 'link'} onClick={() => setChannel('link')}>
                  Chỉ tạo link
                </button>
              </div>
            </Field>
            <p className="dc-muted dc-small" style={{ marginTop: -6 }}>
              {channel === 'email' ? `Tới ${data.contact?.email}` : channel === 'sms' ? `Tới ${data.contact?.phone}` : 'Anh/chị tự gửi link qua Zalo, điện thoại…'}
              {draft ? ' · Khi gửi, báo giá nhận số và không sửa được nữa (chỉ tạo phiên bản mới).' : ''}
            </p>
            {channel === 'email' && (
              <Field label="Tiêu đề email (không bắt buộc)">
                <Input value={subject} onChange={setSubject} placeholder="Báo giá {{quote.number}} từ {{location.name}}" />
              </Field>
            )}
            {channel !== 'link' && (
              <Field label="Lời nhắn (không bắt buộc)" hint="Biến: {{contact.first_name}}, {{quote.number}}, {{quote.title}}, {{quote.url}}, {{quote.total}}, {{quote.valid_until}}">
                <Textarea value={body} onChange={setBody} rows={channel === 'sms' ? 3 : 5} placeholder="Để trống = lời nhắn mặc định kèm link" />
              </Field>
            )}
            <div className="dc-acts-row">
              <button type="button" className="btn" data-tour="quote-send" onClick={send}>
                <Icon name="send" size={14} /> {draft ? (channel === 'link' ? 'Phát hành link' : 'Gửi báo giá') : 'Gửi lại'}
              </button>
            </div>
          </>
        )}
        {!draft && (
          <>
            <Field label="Link cho khách">
              <div className="dc-acts-row">
                <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                  <CodeBox text={data.url} />
                </div>
                <a className="btn secondary small" href={data.url} target="_blank" rel="noreferrer">
                  Mở ↗
                </a>
              </div>
            </Field>
            {data.contract_id && <p className="dc-info">Đã ký điện tử: <b>{data.signer_name}</b>{data.accepted_at ? ` · ${dayMonthYear(data.accepted_at)}` : ''}</p>}
            {canInvoice && (
              <div className="dc-big-act">
                <div>
                  <b>{primary?.label}</b>
                  <p>Tạo hóa đơn nháp với cùng khách và mục{data.invoice_kind === 'partial' ? ', trừ khoản đặt cọc' : ''}.</p>
                </div>
                <button type="button" className="btn" data-tour="quote-invoice" onClick={makeInvoice}>
                  {primary?.label}
                </button>
              </div>
            )}
            {(data.estimate || data.invoice || data.final_invoice) && (
              <ul className="dc-related">
                {data.estimate && (
                  <li>
                    <Link to={`invoices/${data.estimate.id}`}>Báo giá số {data.estimate.number}</Link>
                    <span className="dc-muted">bản đã chấp nhận</span>
                  </li>
                )}
                {data.invoice && (
                  <li>
                    <Link to={`invoices/${data.invoice.id}`}>{data.invoice_kind === 'partial' ? 'Hóa đơn đặt cọc' : 'Hóa đơn'} {data.invoice.number || '(nháp)'}</Link>
                    <span className="num">{money(data.invoice.total_cents, cur)}</span>
                  </li>
                )}
                {data.final_invoice && (
                  <li>
                    <Link to={`invoices/${data.final_invoice.id}`}>Hóa đơn quyết toán {data.final_invoice.number || '(nháp)'}</Link>
                    <span className="num">{money(data.final_invoice.total_cents, cur)}</span>
                  </li>
                )}
              </ul>
            )}
            {data.paid_at && <p className="dc-info">Khách đã thanh toán ngày {dayMonthYear(data.paid_at)}.</p>}
            <div className="dc-acts-row" style={{ marginTop: 12 }}>
              <button type="button" className="btn secondary small" onClick={newVersion}>
                Tạo phiên bản mới
              </button>
              {resendable && (
                <button type="button" className="btn ghost small" onClick={withdraw}>
                  Rút lại
                </button>
              )}
            </div>
          </>
        )}
      </StepCard>
    </>
  );

  return (
    <div className="cc dc">
      {head}
      <ComposerBody
        main={main}
        totals={<TotalsCard tour="quote-totals" rows={totalsRows(tot, cur, mode)} total={money(tot.total, cur)} after={f.options.length > 1 ? <p className="dc-totals-after">Theo phương án “{chosen?.name}”</p> : undefined} />}
        paper={
          <Paper
            doc={doc}
            actions={
              !draft ? (
                <a className="btn ghost small" href={data.url} target="_blank" rel="noreferrer">
                  Trang của khách ↗
                </a>
              ) : undefined
            }
          />
        }
        total={money(tot.total, cur)}
      />
    </div>
  );
}
