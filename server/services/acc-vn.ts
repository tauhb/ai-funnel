import type { App } from '../core/app.js';
import { bad } from '../core/http.js';
import { VAT8_UNTIL } from './acc-chart-vn.js';
import { chartMap, getSettings } from './acc-ledger.js';
import { recognize, susa, vatPeriod } from './acc-reports.js';
import type { TaxCode } from './acc-vat.js';

/**
 * Báo cáo kế toán Việt Nam (hệ tài khoản Thông tư 133): kết quả kinh doanh, bảng cân đối phát sinh, thuế GTGT của kỳ và bảng kê
 * hóa đơn. Số liệu để kế toán đối chiếu – không phải tờ khai, không gửi cơ quan thuế.
 */

// --- Kết quả kinh doanh (theo dòng của mẫu B02-DNN) ------------------------------------------------------------

export interface IncomeLine {
  /** Mã số của dòng trên B02-DNN. */
  code: string;
  label: string;
  cents: number;
  kind: 'plus' | 'minus' | 'total';
  accounts: { account: string; name: string; cents: number }[];
}

export function incomeStatement(app: App, locationId: string, from: string, to: string) {
  const chart = chartMap(app, locationId);
  // Closing entries (kết chuyển to 911) move every balance away; the statement reads what was booked before them.
  const rows = app.db.all<{ account: string; net: number }>(
    `SELECT l.account, SUM(CASE l.side WHEN 'H' THEN l.cents ELSE -l.cents END) AS net
     FROM acc_lines l JOIN acc_entries e ON e.id = l.entry_id
     WHERE l.location_id = ? AND e.date >= ? AND e.date <= ?
       AND NOT EXISTS (SELECT 1 FROM acc_lines x WHERE x.entry_id = e.id AND x.account LIKE '911%')
     GROUP BY l.account ORDER BY l.account`,
    locationId, from, to,
  );
  const pick = (re: RegExp, sign: 1 | -1) => rows.filter((r) => re.test(r.account) && r.net).map((r) => ({ account: r.account, name: chart.get(r.account)?.name ?? '', cents: sign * r.net }));
  const line = (code: string, label: string, re: RegExp, kind: 'plus' | 'minus'): IncomeLine => {
    const accounts = pick(re, kind === 'plus' ? 1 : -1);
    return { code, label, kind, accounts, cents: accounts.reduce((n, a) => n + a.cents, 0) };
  };
  const total = (code: string, label: string, cents: number): IncomeLine => ({ code, label, cents, kind: 'total', accounts: [] });
  const revenue = line('10', 'Doanh thu thuần', /^511/, 'plus');
  const cogs = line('11', 'Giá vốn hàng bán', /^63[12]/, 'minus');
  const finIn = line('21', 'Doanh thu tài chính', /^515/, 'plus');
  const finOut = line('22', 'Chi phí tài chính', /^635/, 'minus');
  const sga = line('24', 'Chi phí quản lý kinh doanh', /^642/, 'minus');
  const otherIn = line('31', 'Thu nhập khác', /^711/, 'plus');
  const otherOut = line('32', 'Chi phí khác', /^811/, 'minus');
  const cit = line('51', 'Chi phí thuế TNDN', /^821/, 'minus');
  const gross = revenue.cents - cogs.cents;
  const operating = gross + finIn.cents - finOut.cents - sga.cents;
  const before = operating + otherIn.cents - otherOut.cents;
  const lines = [
    revenue, cogs, total('20', 'Lợi nhuận gộp', gross),
    finIn, finOut, sga, total('30', 'Lợi nhuận từ kinh doanh', operating),
    otherIn, otherOut, total('50', 'Lợi nhuận trước thuế', before),
    cit, total('60', 'Lợi nhuận sau thuế', before - cit.cents),
  ];
  return { from, to, lines, revenue_cents: revenue.cents, profit_cents: before - cit.cents };
}

/** Doanh thu, chi phí, lợi nhuận of every month of a year (the overview's chart). */
export function monthly(app: App, locationId: string, year: number) {
  return Array.from({ length: 12 }, (_, i) => {
    const p = `${year}-${String(i + 1).padStart(2, '0')}`;
    const r = incomeStatement(app, locationId, `${p}-01`, `${p}-31`);
    return { month: p, revenue_cents: r.revenue_cents, profit_cents: r.profit_cents };
  });
}

// --- Bảng cân đối phát sinh ------------------------------------------------------------------------------------

/** SuSa with the Vietnamese eight columns: Nợ/Có at the start, in the period and at the end. */
export function trialBalance(app: App, locationId: string, from: string, to: string) {
  const s = susa(app, locationId, from, to);
  const rows = s.rows.map((r) => ({
    ...r,
    open_debit: Math.max(0, r.opening_cents), open_credit: Math.max(0, -r.opening_cents),
    close_debit: Math.max(0, r.closing_cents), close_credit: Math.max(0, -r.closing_cents),
  }));
  const sum = (k: 'open_debit' | 'open_credit' | 'debit_cents' | 'credit_cents' | 'close_debit' | 'close_credit') => rows.reduce((n, r) => n + r[k], 0);
  return { from, to, rows, totals: { open_debit: sum('open_debit'), open_credit: sum('open_credit'), debit: sum('debit_cents'), credit: sum('credit_cents'), close_debit: sum('close_debit'), close_credit: sum('close_credit') } };
}

// --- Thuế GTGT -------------------------------------------------------------------------------------------------

const OUT: [TaxCode, string][] = [['ra10', 'Bán ra 10%'], ['ra8', 'Bán ra 8%'], ['ra5', 'Bán ra 5%'], ['ra0', 'Bán ra 0%'], ['ra_kct', 'Không chịu thuế'], ['ra_tt', 'Doanh thu (phương pháp trực tiếp)']];
const IN: [TaxCode, string][] = [['vao10', 'Mua vào 10%'], ['vao8', 'Mua vào 8%'], ['vao5', 'Mua vào 5%'], ['vao0', 'Mua vào không khấu trừ']];

const nextPeriod = (p: string): string => {
  const q = /^(\d{4})-Q([1-4])$/.exec(p);
  if (q) return q[2] === '4' ? `${Number(q[1]) + 1}-Q1` : `${q[1]}-Q${Number(q[2]) + 1}`;
  const [y, m] = p.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};
const periodAt = (date: string, quarterly: boolean) => (quarterly ? `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}` : date.slice(0, 7));

/**
 * Thuế GTGT of a month ("2026-03") or quarter ("2026-Q1"): sales and purchases per rate, what was carried over from the periods
 * before (the excess of input tax, counted from the first entry and the opening balance of 133) and what is to be paid.
 */
export function vatReport(app: App, locationId: string, period: string) {
  if (/^\d{4}$/.test(period)) throw bad('Kỳ thuế là tháng (2026-03) hoặc quý (2026-Q1)');
  const { from, to } = vatPeriod(period);
  const settings = getSettings(app, locationId);
  const quarterly = period.includes('Q');
  const recs = recognize(app, locationId, to, 'accrual').recs.filter((r) => /^(ra|vao)/.test(r.code));
  const sums = (a: string, b: string, codes: [TaxCode, string][]) =>
    codes
      .map(([code, label]) => {
        const hit = recs.filter((r) => r.code === code && r.date >= a && r.date <= b);
        return { code, label, net_cents: hit.reduce((n, r) => n + r.net, 0), tax_cents: hit.reduce((n, r) => n + r.tax, 0) };
      })
      .filter((x) => x.net_cents || x.tax_cents);
  const tax = (l: { tax_cents: number }[]) => l.reduce((n, x) => n + x.tax_cents, 0);
  // the excess input tax of the periods before
  const opening = app.db.get<{ b: number }>(
    `SELECT COALESCE(SUM(CASE l.side WHEN 'S' THEN l.cents ELSE -l.cents END), 0) AS b FROM acc_lines l JOIN acc_entries e ON e.id = l.entry_id
     WHERE l.location_id = ? AND e.source = 'opening' AND e.date <= ? AND l.account LIKE '133%' AND l.is_tax = 0`,
    locationId, to,
  )?.b ?? 0;
  let carry = Math.max(0, opening);
  const first = recs.map((r) => r.date).sort()[0];
  if (first && settings.vat_mode === 'regular')
    for (let p = periodAt(first, quarterly), i = 0; p < period && i < 400; p = nextPeriod(p), i++) {
      const v = vatPeriod(p);
      carry = Math.max(0, carry + tax(sums(v.from, v.to, IN)) - tax(sums(v.from, v.to, OUT)));
    }
  const out = sums(from, to, OUT);
  const inn = sums(from, to, IN);
  const output = tax(out);
  const input = tax(inn);
  const due = output - input - carry;
  const [y, m] = period.split('-');
  const warnings: string[] = [];
  if (recs.some((r) => r.code === 'ra8' && r.date > VAT8_UNTIL && r.date >= from)) warnings.push('Có hóa đơn 8% sau ngày 31/12/2026, là ngày hết hạn giảm thuế. Kiểm tra lại thuế suất.');
  const missed = app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM acc_receipts WHERE location_id = ? AND status IN ('inbox', 'review') AND (invoice_date IS NULL OR invoice_date <= ?)`, locationId, to)?.n ?? 0;
  if (missed) warnings.push(`${missed} hóa đơn mua vào chưa ghi sổ nên chưa tính ở đây.`);
  return {
    period, from, to,
    label: quarterly ? `Quý ${m.slice(1)}/${y}` : `Tháng ${Number(m)}/${y}`,
    direct: settings.vat_mode === 'small',
    out, in: inn,
    output_cents: output, input_cents: input, carried_cents: carry,
    payable_cents: Math.max(0, due), carry_next_cents: Math.max(0, -due),
    warnings,
  };
}

/** Bảng kê: every taxed line of the period with its document and partner. */
export function vatList(app: App, locationId: string, side: 'out' | 'in', from: string, to: string) {
  const recs = recognize(app, locationId, to, 'accrual').recs.filter((r) => r.date >= from && r.date <= to && r.code.startsWith(side === 'out' ? 'ra' : 'vao'));
  const label = new Map([...OUT, ...IN]);
  return recs.map((r) => {
    const e = app.db.get<any>('SELECT e.doc_date, e.doc_ref, e.party_name, e.text, p.supplier_vat_id FROM acc_entries e LEFT JOIN acc_receipts p ON p.id = e.receipt_id WHERE e.id = ?', r.entry_id)!;
    return { number: r.number, date: r.date, doc_date: e.doc_date as string, doc_ref: e.doc_ref as string, party: e.party_name as string, tax_id: (e.supplier_vat_id ?? '') as string, text: e.text as string, rate: label.get(r.code) ?? r.code, net_cents: r.net, tax_cents: r.tax };
  });
}
