/**
 * Báo giá & Hóa đơn of the new frame: the pure parts (status words, filter tabs, line maths, the steps, the intro's simple
 * format). The screens are web/src/shell2/DocLists.tsx, InvoiceComposer.tsx and QuoteComposer.tsx.
 * Line maths follow the server (services/invoice-model.ts lineNet/taxOf, services/sales-lines.ts): integer cents, half away
 * from zero, rounded to the currency's smallest unit; tax once per rate (or per line when the settings say so).
 */

export type Tone = 'ok' | 'wait' | 'bad' | '';

export const STEPS = [
  ['items', 'Khách hàng & mục'],
  ['terms', 'Điều khoản & thanh toán'],
  ['send', 'Gửi'],
] as const;
export type Step = (typeof STEPS)[number][0];

// --- status words ------------------------------------------------------------------------------------------------------

export const INVOICE_STATE: Record<string, [string, Tone]> = {
  draft: ['Bản nháp', ''],
  open: ['Chờ thanh toán', 'wait'],
  partially_paid: ['Trả một phần', 'wait'],
  paid: ['Đã thanh toán', 'ok'],
  cancelled: ['Đã hủy', 'bad'],
  credited: ['Đã điều chỉnh', ''],
  discarded: ['Đã bỏ', ''],
  accepted: ['Đã chấp nhận', 'ok'],
};

/** The pill of an invoice, estimate or credit note (overdue wins over "waiting"). */
export function invoiceState(i: { state?: string; status?: string; kind?: string; days_overdue?: number; converted?: unknown[] }): [string, Tone] {
  const s = i.state ?? i.status ?? 'draft';
  if (i.kind === 'credit_note' && s === 'open') return ['Đã chốt', ''];
  if (i.kind === 'estimate') {
    if (s === 'open') return ['Đã gửi', 'wait'];
    if (s === 'discarded' || s === 'cancelled') return ['Đã bỏ', 'bad'];
  }
  if ((s === 'open' || s === 'partially_paid') && (i.days_overdue ?? 0) > 0) return [`Quá hạn ${i.days_overdue} ngày`, 'bad'];
  return INVOICE_STATE[s] ?? [s, ''];
}

export const QUOTE_STATE: Record<string, [string, Tone]> = {
  draft: ['Bản nháp', ''],
  sent: ['Đã gửi', 'wait'],
  viewed: ['Khách đã xem', 'wait'],
  accepted: ['Đã chấp nhận', 'ok'],
  paid: ['Đã thanh toán', 'ok'],
  declined: ['Từ chối', 'bad'],
  expired: ['Hết hạn', 'bad'],
  void: ['Đã rút lại', ''],
};

// --- filter tabs -------------------------------------------------------------------------------------------------------

export type QuoteTab = 'all' | 'draft' | 'sent' | 'accepted' | 'closed';
export const QUOTE_TABS: [QuoteTab, string][] = [
  ['all', 'Tất cả'],
  ['draft', 'Nháp'],
  ['sent', 'Chờ khách'],
  ['accepted', 'Đã chấp nhận'],
  ['closed', 'Từ chối / hết hạn'],
];
export function quoteTab(status: string): Exclude<QuoteTab, 'all'> {
  if (status === 'draft') return 'draft';
  if (status === 'sent' || status === 'viewed') return 'sent';
  if (status === 'accepted' || status === 'paid') return 'accepted';
  return 'closed';
}

export type InvoiceTab = 'all' | 'draft' | 'open' | 'overdue' | 'paid';
export const INVOICE_TABS: [InvoiceTab, string][] = [
  ['all', 'Tất cả'],
  ['draft', 'Nháp'],
  ['open', 'Chờ thanh toán'],
  ['overdue', 'Quá hạn'],
  ['paid', 'Đã thanh toán'],
];
/** The tab an invoice sits in; null = only under "Tất cả" (cancelled, credited, discarded). */
export function invoiceTab(i: { state?: string; days_overdue?: number }): Exclude<InvoiceTab, 'all'> | null {
  const s = i.state ?? 'draft';
  if (s === 'draft') return 'draft';
  if (s === 'paid') return 'paid';
  if (s === 'open' || s === 'partially_paid') return (i.days_overdue ?? 0) > 0 ? 'overdue' : 'open';
  return null;
}

export function countTabs<K extends string, T>(rows: T[], tabOf: (r: T) => K | null): Record<K | 'all', number> {
  const out = { all: rows.length } as Record<K | 'all', number>;
  for (const r of rows) {
    const k = tabOf(r);
    if (k) out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

// --- money and dates ---------------------------------------------------------------------------------------------------

/** Smallest stored amount of a currency: a whole đồng is 100 cents (as web/src/i18n/regional.ts moneyUnit). */
export const unitOf = (currency: string): number => (new Intl.NumberFormat('en', { style: 'currency', currency: (currency || 'VND').toUpperCase() }).resolvedOptions().maximumFractionDigits === 0 ? 100 : 1);
const roundTo = (cents: number, unit: number) => Math.sign(cents) * Math.floor((Math.abs(cents) + unit / 2) / unit) * unit;

/** "1.500.000" (VND, whole đồng) or "12,50" for an input. */
export const priceText = (cents: number, currency: string) => (unitOf(currency) === 100 ? Math.round(cents / 100).toLocaleString('vi-VN') : (cents / 100).toFixed(2).replace('.', ','));
/** What was typed back to cents; null when it is not a price. VND takes "1.500.000", "1500000" or "1,5tr" is refused. */
export function parsePrice(text: string, currency: string): number | null {
  const t = String(text ?? '').trim();
  if (!t) return 0;
  const neg = t.startsWith('-');
  const body = neg ? t.slice(1) : t;
  if (unitOf(currency) === 100) {
    const d = body.replace(/[.,\s₫đ]/gi, '');
    return /^\d{1,13}$/.test(d) ? (neg ? -1 : 1) * Number(d) * 100 : null;
  }
  const n = body.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  return /^\d{1,10}(\.\d{1,2})?$/.test(n) ? (neg ? -1 : 1) * Math.round(Number(n) * 100) : null;
}
const num = (v: unknown, fallback = 0) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
};

/** "06/12/2026" (a bare YYYY-MM-DD as that day). */
export const dayMonthYear = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

// --- lines and totals --------------------------------------------------------------------------------------------------

/** A line as the editors keep it while typing (text fields), for invoices and quotes alike. */
export interface EditLine {
  key: string;
  id?: string;
  product_id?: string | null;
  name: string;
  description: string;
  qty: string;
  unit?: string;
  price: string;
  tax_rate: string;
  discount_type: 'none' | 'percent' | 'amount';
  /** percent, or a price text */
  discount_value: string;
  optional?: boolean;
  selected?: boolean;
}

let seq = 0;
export const lineKey = () => `l${Date.now().toString(36)}${(seq++).toString(36)}`;

export const emptyLine = (tax: number, qty = '1'): EditLine => ({ key: lineKey(), name: '', description: '', qty, price: '0', tax_rate: String(tax), discount_type: 'none', discount_value: '0' });

/** Before discount: qty × price, like the server's lineNet. */
export function lineList(l: Pick<EditLine, 'qty' | 'price'>, currency: string): number {
  const unit = unitOf(currency);
  const prod = Math.round(num(l.qty, 0) * 10000) * Math.round(parsePrice(l.price, currency) ?? 0);
  return roundTo(prod / 10000, unit);
}
export function lineDiscount(l: EditLine, currency: string): number {
  const list = lineList(l, currency);
  if (l.discount_type === 'percent') return Math.max(0, roundTo((list * Math.min(100, Math.max(0, num(l.discount_value)))) / 100, unitOf(currency)));
  if (l.discount_type === 'amount') return Math.max(0, Math.min(Math.abs(list), parsePrice(l.discount_value, currency) ?? 0));
  return 0;
}
export const lineNet = (l: EditLine, currency: string) => lineList(l, currency) - lineDiscount(l, currency);

const taxOf = (net: number, rate: number, currency: string) => roundTo((net * Math.round(rate * 100)) / 10000, unitOf(currency));

export interface Totals {
  discount: number;
  net: number;
  groups: { rate: number; net: number; tax: number }[];
  tax: number;
  total: number;
}

/**
 * Totals of the lines that count: optional lines only when ticked. `standard` = with VAT; any other tax mode has none.
 * `perLine` rounds the tax per line (the invoice setting "calc: line").
 */
export function totalsOf(lines: EditLine[], currency: string, taxMode = 'standard', perLine = false): Totals {
  const counted = lines.filter((l) => !l.optional || l.selected !== false);
  const groups = new Map<number, number>();
  let discount = 0;
  let net = 0;
  let lineTax = 0;
  for (const l of counted) {
    const n = lineNet(l, currency);
    const rate = taxMode === 'standard' ? num(l.tax_rate) : 0;
    discount += lineDiscount(l, currency);
    net += n;
    groups.set(rate, (groups.get(rate) ?? 0) + n);
    lineTax += taxOf(n, rate, currency);
  }
  const g = [...groups].map(([rate, n]) => ({ rate, net: n, tax: taxOf(n, rate, currency) })).sort((a, b) => b.rate - a.rate);
  const tax = perLine && taxMode === 'standard' ? lineTax : g.reduce((a, x) => a + x.tax, 0);
  return { discount, net, groups: g, tax, total: net + tax };
}

// --- the intro's simple format -------------------------------------------------------------------------------------------

export type Block = { kind: 'h' | 'p'; parts: Part[] } | { kind: 'ul'; items: Part[][] };
export type Part = { text: string; bold: boolean };

const parts = (s: string): Part[] =>
  s
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((x) => (x.startsWith('**') && x.endsWith('**') && x.length > 4 ? { text: x.slice(2, -2), bold: true } : { text: x, bold: false }));

/** "# Tiêu đề", "- gạch đầu dòng", "**đậm**" – the format the customer's page shows (services/quote-page.ts). */
export function simpleFormat(text: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: 'p', parts: parts(para.join('\n')) });
    para = [];
  };
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trimEnd();
    if (/^#{1,3}\s+/.test(line)) {
      flush();
      out.push({ kind: 'h', parts: parts(line.replace(/^#{1,3}\s+/, '')) });
    } else if (/^[-*]\s+/.test(line)) {
      flush();
      const last = out[out.length - 1];
      const item = parts(line.replace(/^[-*]\s+/, ''));
      if (last?.kind === 'ul') last.items.push(item);
      else out.push({ kind: 'ul', items: [item] });
    } else if (!line.trim()) flush();
    else para.push(line);
  }
  flush();
  return out;
}

/** Units of measure (UN/ECE codes the invoice settings list) in the owner's words. */
export const UNIT_VI: Record<string, string> = { C62: 'cái', HUR: 'giờ', DAY: 'ngày', WEE: 'tuần', MON: 'tháng', KGM: 'kg', MTR: 'm', MTK: 'm²', KMT: 'km', LTR: 'lít', SET: 'bộ', LS: 'trọn gói' };
