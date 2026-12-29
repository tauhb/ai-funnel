import { useEffect, useMemo, useState } from 'react';
import { localYmd } from '../format';
import { api, currentLocation } from '../api';
import { Icon } from '../icons';
import { ShareButton } from '../ios/ShareButton';
import { act, ActionMenu, BASE, CodeBox, confirmAsk, Field, Input, Link, Modal, navigate, Select, Spinner, Textarea, useLoad } from '../ui';
import { AuditBox, CreditNoteModal, DocsBox, FinaliseModal, LegalFields, LockBar, PaymentModal, PaymentsBox, StornoModal } from '../pages/InvoiceLegal';
import { StripeInvoiceBox } from '../pages/Stripe';
import { ComposerBody, ComposerHead, InvoiceSettingsButton, LinesEdit, money, Paper, paperLine, StepCard, TotalsCard, totalsRows, useSeller, type PaperDoc, type Product } from './DocParts';
import { dayMonthYear, invoiceState, lineKey, parsePrice, priceText, STEPS, totalsOf, type EditLine, type Step } from './doc-model';
import { Fold } from './Fold';

/**
 * The invoice composer of the new frame (also for a quick quote = estimate, and for credit notes): three steps – Khách hàng
 * & mục → Điều khoản & thanh toán → Gửi – with the document beside it, as the customer gets it, and the totals always in
 * view. Everything of the classic editor (pages/Payments.tsx → InvoiceEditor) is here; it stays under `?view=full`.
 */

const INTERVALS: [string, string][] = [
  ['week', 'Hằng tuần'],
  ['month', 'Hằng tháng'],
  ['quarter', 'Hằng quý'],
  ['year', 'Hằng năm'],
];

const toLine = (x: any, currency: string): EditLine => ({
  key: lineKey(),
  name: x.name ?? '',
  description: x.description ?? '',
  qty: String(Math.abs(Number(x.qty) || 0)).replace('.', ','),
  unit: x.unit ?? 'C62',
  price: priceText(Math.abs(Number(x.price_cents) || 0), currency),
  tax_rate: String(x.tax_rate ?? 0),
  discount_type: 'none',
  discount_value: '0',
});
const toItem = (l: EditLine, currency: string, sign: number) => ({
  name: l.name,
  description: l.description,
  qty: sign * Math.abs(Number(String(l.qty).replace(',', '.')) || 0),
  unit: l.unit ?? 'C62',
  price_cents: parsePrice(l.price, currency) ?? 0,
  tax_rate: Number(String(l.tax_rate).replace(',', '.')) || 0,
});

function docLabel(i: any): string {
  if (i.kind === 'estimate') return 'BÁO GIÁ';
  if (i.kind === 'credit_note') return i.credit_type === 'storno' ? 'HÓA ĐƠN HỦY' : 'PHIẾU ĐIỀU CHỈNH';
  if (i.inv_type === 'partial') return 'HÓA ĐƠN TẠM ỨNG';
  if (i.inv_type === 'final') return 'HÓA ĐƠN QUYẾT TOÁN';
  return 'HÓA ĐƠN';
}
const kindWord = (i: any) => (i.kind === 'estimate' ? 'Báo giá' : i.kind === 'credit_note' ? 'Phiếu điều chỉnh' : 'Hóa đơn');

/** One composer per document: moving on to another one (a credit note, a converted quote) starts fresh. */
export function InvoiceComposer({ id }: { id: string }) {
  return <InvoiceComposerFor key={id} id={id} />;
}

function InvoiceComposerFor({ id }: { id: string }) {
  const inv = useLoad(() => api.get<any>(`/api/invoices/${id}`), [id]);
  const seller = useSeller();
  const cfg = useLoad(() => api.get<any>('/api/invoice-settings'), []);
  const products = useLoad(() => api.get<Product[]>('/api/products'), []);
  const [lines, setLines] = useState<EditLine[] | null>(null);
  const [contact, setContact] = useState<any>();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<any[]>([]);
  const [step, setStep] = useState<Step | null>(null);
  const [dirty, setDirty] = useState(false);
  const [modal, setModal] = useState<'finalise' | 'send' | 'storno' | 'credit' | 'pay' | 'convert' | null>(null);
  const i = inv.data;
  useEffect(() => {
    if (i) setLines(i.items.map((x: any) => toLine(x, i.currency)));
  }, [i?.id, i?.updated_at]);
  useEffect(() => {
    if (i && !step) setStep(i.status === 'draft' ? 'items' : 'send');
  }, [i?.id]);
  useEffect(() => {
    if (!i?.contact_id) return setContact(undefined);
    api.get(`/api/contacts/${i.contact_id}`).then(setContact).catch(() => {});
  }, [i?.contact_id]);
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    const timer = setTimeout(() => api.get<any>(`/api/contacts?q=${encodeURIComponent(q.trim())}&limit=6`).then((r) => setFound(r.contacts ?? [])), 200);
    return () => clearTimeout(timer);
  }, [q]);
  const mode = i?.tax_mode ?? 'standard';
  const tot = useMemo(() => (i && lines ? totalsOf(lines, i.currency, mode, i.calc === 'line') : null), [lines, i?.currency, mode, i?.calc]);
  if (!i || !lines || !tot || !step) return inv.error ? <p className="error">{inv.error}</p> : <Spinner />;

  const cur = i.currency;
  const isQuote = i.kind === 'estimate';
  const isCredit = i.kind === 'credit_note';
  const sign = isCredit ? -1 : 1;
  const frozen = !!i.locked || i.status === 'void' || (isQuote && (i.status === 'accepted' || (i.converted ?? []).length > 0));
  const metaLocked = i.status === 'paid' || i.status === 'void';
  const draft = i.status === 'draft';
  const open = i.state === 'open' || i.state === 'partially_paid';
  const set = (patch: any) => (inv.setData({ ...i, ...patch }), setDirty(true));
  const edit = (l: EditLine[]) => (setLines(l), setDirty(true));
  const loc = encodeURIComponent(currentLocation());
  const pdf = `/api/invoices/${id}/pdf?locationId=${loc}`;

  const save = async (quiet = false) => {
    if (metaLocked) return i;
    const meta = { notes: i.notes, due_at: i.due_at, payment_link: i.payment_link ?? '' };
    const body = frozen
      ? meta
      : {
          items: lines.map((l) => toItem(l, cur, sign)),
          title: i.title,
          contact_id: i.contact_id,
          ...meta,
          ...(i.kind === 'invoice' ? { inv_type: i.inv_type, deduct_ids: i.deduct_ids, skonto_percent: i.skonto_percent ?? null, skonto_days: i.skonto_days ?? null } : {}),
          supply_from: i.supply_from || '',
          supply_to: i.supply_to || '',
          tax_mode: mode,
          tax_note: i.tax_note ?? '',
          buyer_vat_id: i.buyer_vat_id ?? '',
          leitweg_id: i.leitweg_id ?? '',
          buyer_ref: i.buyer_ref ?? '',
        };
    const r = await act(() => api.patch<any>(`/api/invoices/${id}`, isCredit && !frozen ? { ...body, due_at: undefined } : body), quiet ? undefined : 'Đã lưu');
    if (r) (setDirty(false), await inv.reload());
    return r;
  };
  const go = async (s: Step) => {
    if (dirty && !metaLocked) await save(true);
    setStep(s);
    window.scrollTo({ top: 0 });
  };
  const done = async () => (setModal(null), await inv.reload());
  const sendDirect = async () => (await save(true)) && (await act(() => api.post(`/api/invoices/${id}/send`), 'Đã gửi email')) && inv.reload();
  const setStatus = (status: string, ok: string) => act(() => api.patch(`/api/invoices/${id}`, { status }), ok).then((r) => r && inv.reload());
  const convert = async () => {
    const r = await act(() => api.post<any>(`/api/invoices/${id}/convert`, { inv_type: 'standard' }), 'Đã tạo hóa đơn nháp từ báo giá');
    if (r) navigate(`invoices/${r.id}`);
  };
  const remove = async () => confirmAsk(isQuote ? 'Xoá báo giá này?' : 'Xoá bản nháp này?') && (await act(() => api.del(`/api/invoices/${id}`), 'Đã xoá')) && navigate(isQuote ? 'sales/quotes' : 'invoices');

  // the one thing to do next, in the head and on step 3
  const primary: { label: string; run: () => void; text: string } | null = draft && !isQuote
    ? contact?.email
      ? { label: 'Chốt & gửi email', run: async () => (await save(true)) && setModal('send'), text: `Hóa đơn nhận số chính thức rồi gửi tới ${contact.email}.` }
      : { label: 'Chốt hóa đơn', run: async () => (await save(true)) && setModal('finalise'), text: 'Hóa đơn nhận số chính thức; sau đó không sửa được mục và số tiền.' }
    : draft && isQuote
      ? i.contact_id
        ? { label: 'Gửi báo giá', run: sendDirect, text: contact?.email ? `Gửi qua email tới ${contact.email}, kèm link xem và PDF.` : 'Khách chưa có email.' }
        : null
      : isQuote && (i.status === 'sent' || i.status === 'accepted') && !(i.converted ?? []).length
        ? { label: 'Chuyển thành hóa đơn', run: convert, text: 'Tạo hóa đơn nháp với cùng khách, mục và thuế; báo giá được ghi lại trên hóa đơn.' }
        : !isQuote && !isCredit && open
          ? { label: 'Ghi nhận thanh toán', run: () => setModal('pay'), text: `Còn phải thu ${money(i.open_cents, cur)}.` }
          : null;

  const head = (
    <ComposerHead
      back={isQuote ? 'sales/quotes' : 'invoices'}
      backLabel={isQuote ? 'Về danh sách báo giá' : 'Về danh sách hóa đơn'}
      title={`${kindWord(i)} ${i.number || ''}`.trim()}
      titleLabel="Số chứng từ"
      state={invoiceState(i)}
      step={step}
      onStep={(s) => void go(s)}
      holds={{ items: 'invoice-customer invoice-title invoice-items', terms: 'invoice-side invoice-recurring invoice-legal', send: 'invoice-docs invoice-storno' }}
      actions={
        <>
          {!metaLocked && (dirty || draft) && (
            <button type="button" className="btn secondary" onClick={() => save()}>
              Lưu
            </button>
          )}
          {primary && (
            <button type="button" className="btn dc-keep" data-tour={isQuote ? undefined : draft ? 'invoice-finalise' : 'invoice-pay'} onClick={primary.run}>
              {primary.label}
            </button>
          )}
          <ActionMenu label="Thêm">
            <a href={pdf} target="_blank" rel="noreferrer">
              Tải PDF
            </a>
            {!draft && i.url && (
              <a href={i.url} target="_blank" rel="noreferrer">
                Xem như khách ↗
              </a>
            )}
            {isQuote && i.status === 'sent' && <button onClick={() => setStatus('accepted', 'Đã đánh dấu khách đồng ý')}>Khách đã đồng ý</button>}
            {isQuote && (i.status === 'sent' || i.status === 'accepted') && <button onClick={() => setModal('convert')}>Chuyển thành hóa đơn tạm ứng / quyết toán…</button>}
            {!draft && i.contact_id && i.status !== 'void' && !isQuote && <button onClick={sendDirect}>Gửi lại email</button>}
            {i.kind === 'invoice' && i.locked && i.status !== 'void' && (
              <>
                <button onClick={() => setModal('credit')}>Lập phiếu điều chỉnh…</button>
                <button className="danger" onClick={() => setModal('storno')}>
                  Hủy hóa đơn…
                </button>
              </>
            )}
            {isQuote && i.status === 'sent' && (
              <button className="danger" onClick={() => confirmAsk('Bỏ báo giá này?') && setStatus('void', 'Đã bỏ báo giá')}>
                Bỏ báo giá
              </button>
            )}
            <InvoiceSettingsButton className="" onClosed={() => inv.reload()} />
            <a href={`${BASE}/invoices/${id}?view=full`} onClick={(e) => (e.preventDefault(), navigate(`invoices/${id}?view=full`))}>
              Mở trình soạn cổ điển
            </a>
            {draft && (
              <button className="danger" onClick={remove}>
                {isQuote ? 'Xoá báo giá' : 'Xoá bản nháp'}
              </button>
            )}
          </ActionMenu>
        </>
      }
    />
  );

  // --- the document ---
  const after: [string, string][] = [];
  if (i.deducted_cents > 0) after.push(['Trừ tạm ứng', `−${money(i.deducted_cents, cur)}`], ['Còn phải trả', money(sign * tot.total - i.deducted_cents, cur)]);
  else if (i.paid_cents > 0 && i.status !== 'paid') after.push(['Đã trả', `−${money(i.paid_cents, cur)}`], ['Còn lại', money(i.open_cents, cur)]);
  const doc: PaperDoc = {
    label: docLabel(i),
    number: i.number || 'Bản nháp',
    seller: { name: seller?.name ?? '', lines: seller?.lines ?? [] },
    buyer: contact && i.contact_id ? { name: contact.company ? contact.company : contact.name, lines: [contact.company ? contact.name : '', [contact.address, contact.city].filter(Boolean).join(', '), contact.email, i.buyer_vat_id ? `MST: ${i.buyer_vat_id}` : ''] } : null,
    facts: [
      ['Ngày lập', dayMonthYear(i.issued_at)],
      ...(isQuote ? ([['Hiệu lực đến', dayMonthYear(i.due_at)]] as [string, string][]) : !isCredit ? ([['Hạn thanh toán', dayMonthYear(i.due_at)]] as [string, string][]) : []),
      ...(i.supply_from ? ([['Ngày cung cấp', `${dayMonthYear(i.supply_from)}${i.supply_to ? ` – ${dayMonthYear(i.supply_to)}` : ''}`]] as [string, string][]) : []),
      ...(i.buyer_ref ? ([['Mã đơn của khách', i.buyer_ref]] as [string, string][]) : []),
      ...(i.ref ? ([['Theo chứng từ', i.ref.number]] as [string, string][]) : []),
    ],
    title: i.title,
    sections: [{ lines: lines.map((l) => { const pl = paperLine(l, cur, { tax: mode === 'standard', unit: true }); return isCredit ? { ...pl, total: `−${pl.total}` } : pl; }) }],
    tax: mode === 'standard',
    totals: totalsRows({ ...tot, net: sign * tot.net, tax: sign * tot.tax, total: sign * tot.total, groups: tot.groups.map((g) => ({ ...g, tax: sign * g.tax })) }, cur, mode),
    total: [isCredit ? 'Tổng điều chỉnh' : 'Tổng cộng', money(sign * tot.total, cur)],
    after,
    notes: [mode !== 'standard' ? (i.tax_note ?? '') : '', i.notes ?? '', i.skonto_percent && i.skonto_days ? `Giảm ${i.skonto_percent}% nếu thanh toán trong ${i.skonto_days} ngày.` : ''],
    pay: isCredit || isQuote ? [] : [...(seller?.pay ?? []), ...(i.payment_link ? ([['Thanh toán online', i.payment_link]] as [string, string][]) : [])],
    footer: seller?.footer,
  };

  const customer = (
    <Field label="Khách hàng" tour="invoice-customer">
      {contact && i.contact_id ? (
        <div className="dc-who">
          <div>
            <Link to={`contacts/${contact.id}`}>{contact.name}</Link>
            <small>{[contact.company, contact.email, contact.phone].filter(Boolean).join(' · ')}</small>
          </div>
          {!frozen && (
            <button type="button" className="btn ghost small" onClick={() => (set({ contact_id: null }), setContact(undefined))}>
              Đổi
            </button>
          )}
        </div>
      ) : (
        <>
          <Input value={q} onChange={setQ} placeholder="Tìm khách theo tên, email, số điện thoại…" aria-label="Tìm khách hàng" disabled={frozen} />
          {found.length > 0 && (
            <ul className="dc-found">
              {found.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => (set({ contact_id: c.id }), setContact(c), setQ(''), setFound([]))}>
                    <span>{c.name}</span>
                    <small>{c.email || c.phone}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Field>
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

  const main = (
    <>
      <StepCard k="items" step={step} foot={next('terms')}>
        {draft && i.ref && (
          <p className="dc-info">
            {kindWord(i)} cho <Link to={`invoices/${i.ref.id}`}>{i.ref.number}</Link> – số tiền được ghi trừ.
          </p>
        )}
        {customer}
        <Field label={isQuote ? 'Tiêu đề báo giá' : 'Tiêu đề / nội dung'} tour="invoice-title">
          <Input value={i.title} onChange={(v) => set({ title: v })} disabled={frozen} placeholder="Ví dụ: Thiết kế website" />
        </Field>
        <LinesEdit
          tour="invoice-items"
          lines={lines}
          onChange={edit}
          currency={cur}
          products={products.data ?? []}
          disabled={frozen}
          tax={mode === 'standard'}
          units={seller?.units}
          defaultTax={mode === 'standard' ? (Number(lines[0]?.tax_rate) || seller?.defaultTax || 10) : 0}
          onProduct={(p) => !i.payment_link && p.payment_link && set({ payment_link: p.payment_link })}
        />
      </StepCard>

      <StepCard k="terms" step={step} foot={<>{prev('items')}{next('send')}</>}>
        <div className="dc-grid2" data-tour="invoice-side">
          {!isCredit && (
            <Field label={isQuote ? 'Hiệu lực đến' : 'Hạn thanh toán'}>
              <Input type="date" value={i.due_at ? localYmd(i.due_at) : ''} onChange={(v) => set({ due_at: v ? new Date(`${v}T12:00:00`).toISOString() : null })} disabled={metaLocked} />
            </Field>
          )}
          {!isCredit && (
            <Field label="Link thanh toán online">
              <Input value={i.payment_link ?? ''} onChange={(v) => set({ payment_link: v })} disabled={metaLocked} placeholder="Không bắt buộc" />
            </Field>
          )}
        </div>
        <Field label="Ghi chú trên chứng từ">
          <Textarea value={i.notes ?? ''} onChange={(v) => set({ notes: v })} disabled={metaLocked} rows={3} placeholder="Ví dụ: Cảm ơn quý khách." />
        </Field>
        <StripeInvoiceBox inv={i} />
        {!isQuote && cfg.data && (
          <Fold id="invoice-legal" holds="invoice-legal" label="Thông tin pháp lý và thuế" values={[i.inv_type && i.inv_type !== 'standard', i.supply_from, i.buyer_vat_id, i.buyer_ref, i.skonto_percent, mode !== 'standard']}>
            <LegalFields inv={i} set={set} frozen={frozen} settings={cfg.data} />
          </Fold>
        )}
        {i.kind === 'invoice' && !i.parent_id && i.status !== 'void' && (
          <Fold id="invoice-recurring" holds="invoice-recurring" label="Lập lại định kỳ" values={[i.recurring]}>
            <RecurringBox inv={i} onSaved={() => inv.reload()} />
          </Fold>
        )}
        {i.parent_id && (
          <p className="dc-info">
            Tạo tự động từ hóa đơn định kỳ · <Link to={`invoices/${i.parent_id}`}>Mở hóa đơn gốc</Link>
          </p>
        )}
      </StepCard>

      <StepCard k="send" step={step} foot={prev('terms')}>
        <LockBar inv={i} />
        {primary && (
          <div className="dc-big-act">
            <div>
              <b>{primary.label}</b>
              <p>{primary.text}</p>
            </div>
            <div className="dc-acts-row">
              {draft && !isQuote && contact?.email && (
                <button type="button" className="btn secondary" onClick={async () => (await save(true)) && setModal('finalise')}>
                  Chỉ chốt, chưa gửi
                </button>
              )}
              <button type="button" className="btn" onClick={primary.run}>
                {primary.label}
              </button>
            </div>
          </div>
        )}
        {draft && !i.contact_id && <p className="dc-note">Chọn khách ở bước 1 để gửi.</p>}
        {i.status === 'paid' && !isCredit && <p className="dc-info">Đã thanh toán đủ{i.paid_at ? ` ngày ${dayMonthYear(i.paid_at)}` : ''}.</p>}
        {!draft && i.url && (
          <Field label="Link cho khách">
            <div className="dc-acts-row">
              <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                <CodeBox text={i.url} />
              </div>
              <a className="btn secondary small" href={i.url} target="_blank" rel="noreferrer">
                Mở ↗
              </a>
              <ShareButton url={i.url} title={`${kindWord(i)} ${i.number}`} label="Chia sẻ" />
            </div>
          </Field>
        )}
        <div className="dc-acts-row">
          {!draft && i.contact_id && i.status !== 'void' && !isQuote && (
            <button type="button" className="btn secondary small" onClick={sendDirect}>
              <Icon name="send" size={14} /> Gửi lại email
            </button>
          )}
          {isQuote && i.status === 'sent' && (
            <button type="button" className="btn secondary small" onClick={() => setStatus('accepted', 'Đã đánh dấu khách đồng ý')}>
              Khách đã đồng ý
            </button>
          )}
          {i.kind === 'invoice' && i.locked && i.status !== 'void' && (
            <>
              <button type="button" className="btn secondary small" onClick={() => setModal('credit')}>
                Lập phiếu điều chỉnh
              </button>
              <button type="button" className="btn ghost small" data-tour="invoice-storno" onClick={() => setModal('storno')}>
                Hủy hóa đơn
              </button>
            </>
          )}
        </div>
        <PaymentsBox inv={i} onChanged={() => inv.reload()} />
        <DocsBox inv={i} />
        {(i.credit_notes ?? []).length > 0 && (
          <Fold id="invoice-credits" label="Phiếu điều chỉnh và hủy" values={[1]}>
            <ul className="dc-related">
              {i.credit_notes.map((c: any) => (
                <li key={c.id}>
                  <Link to={`invoices/${c.id}`}>{c.number || 'Bản nháp'}</Link>
                  <span className="dc-muted">{c.credit_type === 'storno' ? 'Hủy hóa đơn' : 'Điều chỉnh'} · {dayMonthYear(c.issued_at)}</span>
                  <span className="num">{money(c.total_cents, c.currency)}</span>
                </li>
              ))}
            </ul>
          </Fold>
        )}
        {(i.converted ?? []).length > 0 && (
          <Fold id="invoice-converted" label="Hóa đơn từ báo giá này" values={[1]}>
            <ul className="dc-related">
              {i.converted.map((c: any) => (
                <li key={c.id}>
                  <Link to={`invoices/${c.id}`}>{c.number || 'Bản nháp'}</Link>
                  <span className="dc-muted">{c.inv_type === 'partial' ? 'Tạm ứng' : c.inv_type === 'final' ? 'Quyết toán' : 'Hóa đơn'}</span>
                  <span className="num">{money(c.total_cents, c.currency)}</span>
                </li>
              ))}
            </ul>
          </Fold>
        )}
        <AuditBox inv={i} />
      </StepCard>
    </>
  );

  const rows = totalsRows({ ...tot, net: sign * tot.net, tax: sign * tot.tax, total: sign * tot.total, groups: tot.groups.map((g) => ({ ...g, tax: sign * g.tax })) }, cur, mode);
  return (
    <div className="cc dc">
      {head}
      <ComposerBody
        main={main}
        totals={<TotalsCard rows={rows} total={money(sign * tot.total, cur)} totalLabel={isCredit ? 'Tổng điều chỉnh' : 'Tổng cộng'} after={open && i.open_cents !== sign * tot.total ? <p className="dc-totals-after">Còn phải thu {money(i.open_cents, cur)}</p> : undefined} />}
        paper={
          <Paper
            doc={doc}
            actions={
              <a className="btn ghost small" href={pdf} target="_blank" rel="noreferrer">
                <Icon name="download" size={14} /> PDF
              </a>
            }
          />
        }
        total={money(sign * tot.total, cur)}
      />
      {modal === 'finalise' && <FinaliseModal inv={i} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'send' && <FinaliseModal send email={contact?.email} inv={i} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'storno' && <StornoModal inv={i} onClose={() => setModal(null)} onDone={(r) => (setModal(null), navigate(`invoices/${r.storno.id}`))} />}
      {modal === 'credit' && <CreditNoteModal inv={i} onClose={() => setModal(null)} />}
      {modal === 'pay' && <PaymentModal inv={i} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'convert' && <ConvertModal inv={i} onClose={() => setModal(null)} />}
    </div>
  );
}

function ConvertModal({ inv, onClose }: { inv: any; onClose: () => void }) {
  const [type, setType] = useState('standard');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await act(() => api.post<any>(`/api/invoices/${inv.id}/convert`, { inv_type: type }), 'Đã tạo hóa đơn nháp');
    setBusy(false);
    if (r) navigate(`invoices/${r.id}`);
  };
  return (
    <Modal
      title={`Chuyển báo giá ${inv.number} thành hóa đơn`}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" disabled={busy} onClick={go}>
            Tạo hóa đơn
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>Khách, mục và cách tính thuế lấy từ báo giá. Một báo giá có thể chuyển nhiều lần (ví dụ tạm ứng rồi quyết toán).</p>
      <Field label="Loại hóa đơn">
        <Select value={type} onChange={setType} options={[['standard', 'Hóa đơn'], ['partial', 'Hóa đơn tạm ứng'], ['final', 'Hóa đơn quyết toán (trừ tạm ứng)']]} />
      </Field>
    </Modal>
  );
}

/** Lập lại định kỳ: this invoice becomes the template; on the day a new invoice with its own number is made. */
function RecurringBox({ inv, onSaved }: { inv: any; onSaved: () => void }) {
  const r = inv.recurring;
  const [f, setF] = useState<any>(r ?? { interval: 'month', next_at: '', auto_send: true, end_at: '' });
  const save = async (next: any) => (await act(() => api.patch(`/api/invoices/${inv.id}`, { recurring: next }), next ? 'Đã lưu lịch định kỳ' : 'Đã dừng định kỳ')) && onSaved();
  const label = (k: string) => INTERVALS.find((x) => x[0] === k)?.[1] ?? k;
  return (
    <div data-tour="invoice-recurring">
      <div className="dc-grid2">
        <Field label="Chu kỳ">
          <Select value={f.interval} onChange={(v) => setF({ ...f, interval: v })} options={INTERVALS} />
        </Field>
        <Field label="Hóa đơn tiếp theo">
          <Input type="date" value={f.next_at ? localYmd(f.next_at) : ''} onChange={(v) => setF({ ...f, next_at: v ? new Date(`${v}T08:00:00`).toISOString() : '' })} />
        </Field>
        <Field label="Kết thúc (không bắt buộc)">
          <Input type="date" value={f.end_at ? localYmd(f.end_at) : ''} onChange={(v) => setF({ ...f, end_at: v ? new Date(`${v}T23:59:00`).toISOString() : '' })} />
        </Field>
      </div>
      <label className="dc-check">
        <input type="checkbox" checked={f.auto_send !== false} onChange={(e) => setF({ ...f, auto_send: e.target.checked })} /> Tự gửi email cho khách
      </label>
      <div className="dc-acts-row" style={{ marginTop: 10 }}>
        <button type="button" className="btn small" disabled={!f.next_at} onClick={() => save({ ...f, active: true })}>
          {r ? 'Lưu lịch' : 'Bắt đầu định kỳ'}
        </button>
        {r && (
          <button type="button" className="btn small ghost" onClick={() => confirmAsk('Dừng lập lại định kỳ? Các hóa đơn đã tạo vẫn giữ.') && save(null)}>
            Dừng
          </button>
        )}
        {r && <span className="dc-muted dc-small">{r.active ? `Lần sau: ${dayMonthYear(r.next_at)} (${label(r.interval).toLowerCase()})` : 'Đã dừng.'}</span>}
      </div>
      {inv.children?.length > 0 && (
        <ul className="dc-related" style={{ marginTop: 10 }}>
          {inv.children.map((c: any) => (
            <li key={c.id}>
              <Link to={`invoices/${c.id}`}>{c.number}</Link>
              <span className="dc-muted">{dayMonthYear(c.issued_at)}</span>
              <span className="num">{money(c.total_cents, c.currency)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
