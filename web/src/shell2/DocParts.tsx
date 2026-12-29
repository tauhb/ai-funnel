import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../api';
import { fmtMoney } from '../i18n';
import { Icon } from '../icons';
import { lazyPages, PageSuspense } from '../lazy';
import { Link, Modal, useLoad } from '../ui';
import { emptyLine, lineDiscount, lineList, lineNet, parsePrice, priceText, simpleFormat, STEPS, UNIT_VI, type EditLine, type Part, type Step, type Tone, type Totals } from './doc-model';
import './campaign-composer.css';
import './doc-composer.css';

/**
 * The shared parts of the quote and invoice composers of the new frame (QuoteComposer.tsx, InvoiceComposer.tsx): the head with
 * the three steps, the line editor, the totals card and the live document that looks like the PDF (services/invoice-pdf.ts).
 * The layout follows the campaign composer (campaign-composer.css: cc-head, cc-steps, cc-card).
 */

const { InvoiceSettings } = lazyPages(() => import('../pages/InvoiceSettings'), 'InvoiceSettings');

export const money = (cents: number, currency: string) => fmtMoney(cents, currency, currency === 'VND' ? { maximumFractionDigits: 0 } : {});

// --- head --------------------------------------------------------------------------------------------------------------

/** The steps of a composer: the quote/invoice ones by default; the contract composer brings its own (contracts-model.ts). */
type Steps<S extends string> = readonly (readonly [S, string])[];

/** `holds`: per step the data-tour keys on it – a guided tour opens the step of its target (tour/engine.tsx). */
export function ComposerHead<S extends string = Step>({ back, backLabel, title, onTitle, titleLabel, state, step, onStep, actions, steps = STEPS as unknown as Steps<S>, holds }: { back: string; backLabel: string; title: string; onTitle?: (v: string) => void; titleLabel: string; state: [string, Tone]; step: S; onStep: (s: S) => void; actions: ReactNode; steps?: Steps<S>; holds?: Partial<Record<S, string>> }) {
  const at = steps.findIndex(([k]) => k === step);
  return (
    <header className="cc-head dc-head">
      <div className="cc-title">
        <Link to={back} className="cc-back" label={backLabel}>
          <Icon name="back" size={16} />
        </Link>
        {onTitle ? <input className="cc-name" value={title} onChange={(e) => onTitle(e.target.value)} aria-label={titleLabel} placeholder={titleLabel} /> : <h1 className="cc-name dc-name">{title}</h1>}
        <span className={`t2-st ${state[1]}`}>{state[0]}</span>
      </div>
      <ol className="cc-steps dc-steps" aria-label="Các bước">
        {steps.map(([k, label], i) => (
          <li key={k}>
            <button type="button" data-tour-holds={k === step ? undefined : holds?.[k]} aria-current={k === step ? 'step' : undefined} className={i < at ? 'done' : ''} title={label} onClick={() => onStep(k)}>
              <span className="cc-num">{i < at ? <Icon name="ok" size={12} /> : i + 1}</span>
              <span className="dc-slbl">{label}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="cc-acts">{actions}</div>
    </header>
  );
}

/** One step's card. On a desktop only the current one shows; on a phone all three are stacked, each with its number. */
export function StepCard<S extends string = Step>({ k, step, children, foot, steps = STEPS as unknown as Steps<S> }: { k: S; step: S; children: ReactNode; foot?: ReactNode; steps?: Steps<S> }) {
  const i = steps.findIndex(([x]) => x === k);
  return (
    <section className={`cc-card dc-step${k === step ? ' on' : ''}`} aria-label={steps[i][1]}>
      <h2 className="dc-step-h">
        <span className="cc-num">{i + 1}</span>
        {steps[i][1]}
      </h2>
      {children}
      {foot && <div className="cc-foot dc-foot">{foot}</div>}
    </section>
  );
}

/** Layout: steps on the left, totals and the document on the right; on a phone a bar with the total and a preview toggle. */
export function ComposerBody({ main, totals, paper, total }: { main: ReactNode; totals: ReactNode; paper: ReactNode; total: ReactNode }) {
  const [preview, setPreview] = useState(false);
  return (
    <>
      <div className={`dc-grid${preview ? ' show-paper' : ''}`}>
        <div className="cc-col dc-main">{main}</div>
        <aside className="dc-side" aria-label="Xem trước chứng từ">
          {totals}
          {paper}
        </aside>
      </div>
      <div className="dc-phonebar" role="region" aria-label="Tổng cộng">
        <span className="dc-phonebar-sum">{total}</span>
        <button type="button" className="btn secondary" aria-pressed={preview} onClick={() => (setPreview(!preview), window.scrollTo({ top: 0 }))}>
          <Icon name={preview ? 'edit' : 'eye'} size={15} /> {preview ? 'Soạn' : 'Xem trước'}
        </button>
      </div>
    </>
  );
}

// --- totals ------------------------------------------------------------------------------------------------------------

export const rateText = (r: number) => r.toLocaleString('vi-VN', { maximumFractionDigits: 2 });

export function totalsRows(t: Totals, currency: string, taxMode: string): [string, string][] {
  const rows: [string, string][] = [];
  if (t.discount > 0) rows.push(['Giảm giá', `−${money(t.discount, currency)}`]);
  rows.push([taxMode === 'standard' ? 'Chưa thuế' : 'Cộng', money(t.net, currency)]);
  if (taxMode === 'standard') for (const g of t.groups.filter((x) => x.rate > 0 || x.tax !== 0)) rows.push([`VAT ${rateText(g.rate)}%`, money(g.tax, currency)]);
  return rows;
}

export function TotalsCard({ rows, total, totalLabel = 'Tổng cộng', after, tour }: { rows: [string, string][]; total: string; totalLabel?: string; after?: ReactNode; tour?: string }) {
  return (
    <section className="cc-card dc-totals" aria-live="polite" data-tour={tour}>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="num">{v}</dd>
          </div>
        ))}
        <div className="dc-total">
          <dt>{totalLabel}</dt>
          <dd className="num">{total}</dd>
        </div>
      </dl>
      {after}
    </section>
  );
}

// --- the document ------------------------------------------------------------------------------------------------------

export interface PaperLine {
  key: string;
  name: string;
  description?: string;
  qty: string;
  price: string;
  tax?: string;
  total: string;
  note?: string;
  muted?: boolean;
}
export interface PaperDoc {
  label: string;
  number: string;
  seller: { name: string; lines: string[] };
  buyer: { name: string; lines: string[] } | null;
  facts: [string, string][];
  title?: string;
  intro?: string;
  sections: { title?: string; note?: string; lines: PaperLine[] }[];
  tax: boolean;
  totals: [string, string][];
  total: [string, string];
  after?: [string, string][];
  notes: string[];
  pay: [string, string][];
  footer?: string;
}

const PartsOf = ({ parts }: { parts: Part[] }) => (
  <>
    {parts.map((p, i) => (p.bold ? <b key={i}>{p.text}</b> : <span key={i}>{p.text}</span>))}
  </>
);

export function Intro({ text }: { text: string }) {
  return (
    <div className="dc-intro">
      {simpleFormat(text).map((b, i) =>
        b.kind === 'ul' ? (
          <ul key={i}>
            {b.items.map((it, j) => (
              <li key={j}>
                <PartsOf parts={it} />
              </li>
            ))}
          </ul>
        ) : b.kind === 'h' ? (
          <h4 key={i}>
            <PartsOf parts={b.parts} />
          </h4>
        ) : (
          <p key={i}>
            <PartsOf parts={b.parts} />
          </p>
        ),
      )}
    </div>
  );
}

/** The document as the customer gets it (PDF and online page), drawn from the screen's state while typing. */
export function Paper({ doc, actions }: { doc: PaperDoc; actions?: ReactNode }) {
  let n = 0;
  return (
    <section className="cc-card dc-paper-card">
      <div className="dc-paper-top">
        <h2>Xem trước</h2>
        {actions}
      </div>
      <article className="dc-paper" aria-label={`${doc.label} ${doc.number}`}>
        <header className="dc-p-head">
          <div>
            <div className="dc-p-seller">{doc.seller.name}</div>
            {doc.seller.lines.filter(Boolean).map((l) => (
              <div key={l} className="dc-p-small">
                {l}
              </div>
            ))}
          </div>
          <div className="dc-p-doc">
            <div className="dc-p-label">{doc.label}</div>
            <div className="dc-p-num">{doc.number}</div>
          </div>
        </header>
        <div className="dc-p-meta">
          <div>
            <div className="dc-p-cap">Gửi tới</div>
            {doc.buyer ? (
              <>
                <b>{doc.buyer.name}</b>
                {doc.buyer.lines.filter(Boolean).map((l) => (
                  <div key={l} className="dc-p-small">
                    {l}
                  </div>
                ))}
              </>
            ) : (
              <span className="dc-p-empty">Chưa chọn khách</span>
            )}
          </div>
          <dl>
            {doc.facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v || '—'}</dd>
              </div>
            ))}
          </dl>
        </div>
        {doc.title && <h3 className="dc-p-title">{doc.title}</h3>}
        {doc.intro && <Intro text={doc.intro} />}
        {doc.sections.map((s, si) => (
          <div key={si} className="dc-p-sec">
            {s.title && (
              <div className="dc-p-sech">
                <b>{s.title}</b>
                {s.note && <span>{s.note}</span>}
              </div>
            )}
            <table className="dc-p-table">
              <thead>
                <tr>
                  <th className="dc-p-pos">#</th>
                  <th>Nội dung</th>
                  <th className="r">SL</th>
                  <th className="r dc-p-hm">Đơn giá</th>
                  {doc.tax && <th className="r dc-p-hm">VAT</th>}
                  <th className="r">Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {s.lines.length ? (
                  s.lines.map((l) => (
                    <tr key={l.key} className={l.muted ? 'muted' : ''}>
                      <td className="dc-p-pos">{++n}</td>
                      <td>
                        <b>{l.name || '…'}</b>
                        {l.description && <div className="dc-p-small">{l.description}</div>}
                        {l.note && <div className="dc-p-note">{l.note}</div>}
                      </td>
                      <td className="r num">{l.qty}</td>
                      <td className="r num dc-p-hm">{l.price}</td>
                      {doc.tax && <td className="r num dc-p-hm">{l.tax}</td>}
                      <td className="r num">
                        <b>{l.total}</b>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={doc.tax ? 6 : 5} className="dc-p-empty">
                      Chưa có mục nào
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ))}
        <dl className="dc-p-totals">
          {doc.totals.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd className="num">{v}</dd>
            </div>
          ))}
          <div className="dc-p-grand">
            <dt>{doc.total[0]}</dt>
            <dd className="num">{doc.total[1]}</dd>
          </div>
          {(doc.after ?? []).map(([k, v]) => (
            <div key={k} className={k.startsWith('Còn') ? 'dc-p-grand' : ''}>
              <dt>{k}</dt>
              <dd className="num">{v}</dd>
            </div>
          ))}
        </dl>
        {doc.notes.filter((x) => x.trim()).map((x, i) => (
          <p key={i} className="dc-p-text">
            {x}
          </p>
        ))}
        {doc.pay.length > 0 && (
          <dl className="dc-p-pay">
            {doc.pay.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {doc.footer && <footer className="dc-p-foot">{doc.footer}</footer>}
      </article>
    </section>
  );
}

/** A line of the editor as a line of the document. */
export function paperLine(l: EditLine, currency: string, o: { tax: boolean; unit?: boolean; optional?: boolean }): PaperLine {
  const disc = lineDiscount(l, currency);
  const unit = o.unit && l.unit ? ` ${UNIT_VI[l.unit] ?? ''}`.trimEnd() : '';
  const notes: string[] = [];
  if (disc > 0) notes.push(`Giảm ${l.discount_type === 'percent' ? `${l.discount_value}%` : money(disc, currency)} (giá gốc ${money(lineList(l, currency), currency)})`);
  if (o.optional && l.optional) notes.push(l.selected !== false ? 'Tuỳ chọn – đã chọn sẵn' : 'Tuỳ chọn – khách tự chọn');
  return {
    key: l.key,
    name: l.name,
    description: l.description,
    qty: `${String(Number(String(l.qty).replace(',', '.')) || 0).replace('.', ',')}${unit}`,
    price: money(parsePrice(l.price, currency) ?? 0, currency),
    tax: `${l.tax_rate || 0}%`,
    total: money(lineNet(l, currency), currency),
    note: notes.join(' · ') || undefined,
    muted: !!l.optional && l.selected === false,
  };
}

// --- the line editor ---------------------------------------------------------------------------------------------------

export interface Product {
  id: string;
  name: string;
  description?: string;
  price_cents: number;
  currency?: string;
  tax_rate?: number | null;
  payment_link?: string;
}

/** Price field: shows "1.500.000", keeps what is typed, writes the cleaned text back when left. */
function PriceField({ value, onChange, currency, disabled, label }: { value: string; onChange: (v: string) => void; currency: string; disabled?: boolean; label: string }) {
  const bad = parsePrice(value, currency) === null;
  return (
    <input
      className={`dc-in num${bad ? ' bad' : ''}`}
      inputMode="decimal"
      value={value}
      disabled={disabled}
      aria-label={label}
      aria-invalid={bad || undefined}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => {
        const c = parsePrice(value, currency);
        if (c !== null) onChange(priceText(c, currency));
      }}
    />
  );
}

export function LinesEdit({ lines, onChange, currency, products, disabled, tax, units, discount, optional, defaultTax, onProduct, tour }: { lines: EditLine[]; onChange: (l: EditLine[]) => void; currency: string; products: Product[]; disabled?: boolean; tax: boolean; units?: [string, string][]; discount?: boolean; optional?: boolean; defaultTax: number; onProduct?: (p: Product) => void; tour?: string }) {
  const [more, setMore] = useState<string | null>(null);
  const set = (key: string, patch: Partial<EditLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const move = (i: number, dir: number) => {
    const next = [...lines];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    onChange(next);
  };
  const addProduct = (id: string) => {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    onChange([...lines, { ...emptyLine(p.tax_rate ?? defaultTax), product_id: p.id, name: p.name, description: p.description ?? '', price: priceText(p.price_cents, currency), unit: units ? 'C62' : undefined }]);
    onProduct?.(p);
  };
  return (
    <div className={`dc-lines${tax ? '' : ' no-tax'}${units ? ' units' : ''}`} data-tour={tour}>
      {lines.map((l, i) => {
        const open = more === l.key || (l.discount_type !== 'none' && discount) || !!l.optional;
        return (
          <div className={`dc-line${l.optional ? ' opt' : ''}`} key={l.key}>
            <div className="dc-lrow">
              <div className="dc-lname">
                <input className="dc-in strong" value={l.name} disabled={disabled} placeholder="Tên mục" aria-label="Tên mục" onChange={(e) => set(l.key, { name: e.target.value })} />
                <input className="dc-in soft" value={l.description} disabled={disabled} placeholder="Mô tả (không bắt buộc)" aria-label="Mô tả" onChange={(e) => set(l.key, { description: e.target.value })} />
              </div>
              <label className="dc-cell">
                <span className="dc-cap">SL</span>
                <input className="dc-in num" inputMode="decimal" value={l.qty} disabled={disabled} aria-label="Số lượng" onChange={(e) => set(l.key, { qty: e.target.value })} />
              </label>
              {units && (
                <label className="dc-cell">
                  <span className="dc-cap">Đơn vị</span>
                  <select className="dc-in" value={l.unit ?? 'C62'} disabled={disabled} aria-label="Đơn vị" onChange={(e) => set(l.key, { unit: e.target.value })}>
                    {units.map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="dc-cell">
                <span className="dc-cap">Đơn giá</span>
                <PriceField value={l.price} currency={currency} disabled={disabled} label="Đơn giá" onChange={(v) => set(l.key, { price: v })} />
              </label>
              {tax && (
                <label className="dc-cell">
                  <span className="dc-cap">VAT %</span>
                  <input className="dc-in num" inputMode="decimal" value={l.tax_rate} disabled={disabled} aria-label="Thuế VAT %" onChange={(e) => set(l.key, { tax_rate: e.target.value })} />
                </label>
              )}
              <div className="dc-cell dc-lsum">
                <span className="dc-cap">Thành tiền</span>
                <b className="num">{money(lineNet(l, currency), currency)}</b>
              </div>
              <div className="dc-ltools">
                {!disabled && (discount || optional || lines.length > 1) && (
                  <button type="button" className="icon-btn" aria-expanded={open} aria-label="Tuỳ chọn của mục" title="Giảm giá, tuỳ chọn, thứ tự" onClick={() => setMore(more === l.key ? null : l.key)}>
                    ⋯
                  </button>
                )}
                {!disabled && lines.length > 1 && (
                  <button type="button" className="icon-btn" aria-label="Xoá mục" title="Xoá mục" onClick={() => onChange(lines.filter((x) => x.key !== l.key))}>
                    ✕
                  </button>
                )}
              </div>
            </div>
            {open && !disabled && (
              <div className="dc-lmore">
                {discount && (
                  <span className="dc-disc">
                    <span className="dc-cap">Giảm giá</span>
                    <select className="dc-in" value={l.discount_type} aria-label="Kiểu giảm giá" onChange={(e) => set(l.key, { discount_type: e.target.value as EditLine['discount_type'], discount_value: '0' })}>
                      <option value="none">Không</option>
                      <option value="percent">%</option>
                      <option value="amount">Số tiền</option>
                    </select>
                    {l.discount_type === 'percent' && <input className="dc-in num short" inputMode="decimal" value={l.discount_value} aria-label="Giảm giá %" onChange={(e) => set(l.key, { discount_value: e.target.value })} />}
                    {l.discount_type === 'amount' && <PriceField value={l.discount_value} currency={currency} label="Giảm giá (số tiền)" onChange={(v) => set(l.key, { discount_value: v })} />}
                  </span>
                )}
                {optional && (
                  <>
                    <label className="dc-check">
                      <input type="checkbox" checked={!!l.optional} onChange={(e) => set(l.key, { optional: e.target.checked, selected: true })} /> Tuỳ chọn (khách tự chọn)
                    </label>
                    {l.optional && (
                      <label className="dc-check">
                        <input type="checkbox" checked={l.selected !== false} onChange={(e) => set(l.key, { selected: e.target.checked })} /> Chọn sẵn
                      </label>
                    )}
                  </>
                )}
                <span className="dc-move">
                  <button type="button" className="icon-btn" disabled={!i} onClick={() => move(i, -1)} aria-label="Lên trên">
                    ↑
                  </button>
                  <button type="button" className="icon-btn" disabled={i === lines.length - 1} onClick={() => move(i, 1)} aria-label="Xuống dưới">
                    ↓
                  </button>
                </span>
              </div>
            )}
          </div>
        );
      })}
      {!disabled && (
        <div className="cc-row dc-add">
          <button type="button" className="btn secondary small" onClick={() => onChange([...lines, { ...emptyLine(defaultTax), unit: units ? 'C62' : undefined }])}>
            <Icon name="plus" size={14} /> Thêm mục
          </button>
          {products.length > 0 && (
            <select className="dc-in dc-prod" value="" aria-label="Chèn sản phẩm" onChange={(e) => addProduct(e.target.value)}>
              <option value="">+ Chèn sản phẩm…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {money(p.price_cents, p.currency || currency)}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </div>
  );
}

// --- seller data and settings ------------------------------------------------------------------------------------------

export interface Seller {
  name: string;
  lines: string[];
  pay: [string, string][];
  footer: string;
  units: [string, string][];
  taxModes: { key: string; label: string; note?: string }[];
  defaultTax: number;
  calc: string;
}

/** Who sends the document (Cài đặt hóa đơn + the sub-account), for the preview. */
export function useSeller(): Seller | null {
  const cfg = useLoad(() => api.get<any>('/api/invoice-settings'), []);
  const loc = useLoad(() => api.get<any>('/api/location'), []);
  if (!cfg.data || !loc.data) return null;
  const s = cfg.data.settings ?? {};
  const l = loc.data;
  const place = [s.street, [s.postal_code, s.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || l.address || '';
  return {
    name: String(l.name ?? ''),
    lines: [place, [l.phone, l.email].filter(Boolean).join(' · '), s.tax_number ? `MST: ${s.tax_number}` : ''],
    pay: [s.bank ? ['Ngân hàng', s.bank] : null, s.iban ? ['Số tài khoản', s.iban] : null].filter(Boolean) as [string, string][],
    footer: String(s.footer ?? ''),
    units: ((cfg.data.units ?? []) as { code: string; label: string }[]).map((u) => [u.code, UNIT_VI[u.code] ?? u.label] as [string, string]),
    taxModes: cfg.data.tax_modes ?? [],
    defaultTax: Number(s.tax_rate ?? 10),
    calc: String(s.calc ?? 'group'),
  };
}

/** "Cài đặt hóa đơn": sender, bank, tax, checks and number ranges (pages/InvoiceSettings.tsx) in a dialog. */
export function InvoiceSettingsButton({ className = 'btn secondary', onClosed }: { className?: string; onClosed?: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('settings') === '1') setOpen(true);
  }, []);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        Cài đặt hóa đơn
      </button>
      {open && (
        <Modal title="Cài đặt hóa đơn" wide className="dc-settings" onClose={() => (setOpen(false), onClosed?.())}>
          <PageSuspense>
            <InvoiceSettings />
          </PageSuspense>
        </Modal>
      )}
    </>
  );
}
