import type { CalcInput, Column, MetricKey, RunResult, Step } from '../../../server/services/calc-engine';
import type { KpiUnit, Kpis } from '../../../server/services/calc-summary';

/**
 * Máy tính lợi nhuận of shell v2 (CalcHome.tsx): number formats in VND, the six main fields as views onto the engine's
 * JSON input (calc-spec.ts), and the Vietnamese words of the engine's labels (waterfall, levers, metrics, key figures).
 * Pure, no React – tested in tests/calc-v2.test.ts.
 */

const nf = (digits: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: digits });

/** 1990000 → "1.990.000 ₫"; null/NaN → "–". Money is whole đồng. */
export const vnd = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '–' : `${nf(0).format(Math.round(v)).replace(/^-/, '−')} ₫`);
/** "12,5 %" */
export const pct = (v: number | null | undefined, digits = 1) => (v == null || !Number.isFinite(v) ? '–' : `${nf(digits).format(v)} %`);
/** A count or plain number in Vietnamese notation. */
export const num = (v: number | null | undefined, digits = 0) => (v == null || !Number.isFinite(v) ? '–' : nf(digits).format(v));
/** 12 500 000 → "12,5 Tr"; for axes and tight spots. */
export function short(v: number): string {
  const a = Math.abs(v);
  const s = v < 0 ? '−' : '';
  const d = (x: number) => nf(1).format(x);
  if (a >= 1e9) return `${s}${d(a / 1e9)} Tỷ`;
  if (a >= 1e6) return `${s}${d(a / 1e6)} Tr`;
  if (a >= 1e3) return `${s}${d(a / 1e3)} N`;
  return `${s}${nf(0).format(a)}`;
}

/** What people type: "1.990.000", "1 990 000 ₫", "2,5", "12.5" → number; anything else → null. */
export function parseVn(s: string): number | null {
  let t = s.replace(/[\s ₫%đ]/gi, '');
  if (t === '' || t === '-' || t === ',' || t === '.') return null;
  const dots = (t.match(/\./g) ?? []).length;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (dots > 1 || /\.\d{3}$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
/** The value in an input field: "1.990.000", "2,5". */
export const fieldText = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '' : nf(6).format(v));

const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const round2 = (v: number) => Math.round(v * 100) / 100;

// --- the six main fields ------------------------------------------------------------------------------------------------

/** Index of the plan whose price the main field (and the matrix) changes. */
export const refPlan = (i: CalcInput) => Math.min(i.matrix.plan_index, i.pricing.plans.length - 1);

/** Sold once (course, job): price in the set-up fee, every customer is new each month (100 % churn). */
export function oneOff(i: CalcInput): boolean {
  const p = i.pricing.plans[refPlan(i)];
  return i.pricing.plans.length === 1 && p.base_price === 0 && p.setup_fee > 0;
}

export const priceOf = (i: CalcInput) => {
  const p = i.pricing.plans[refPlan(i)];
  return oneOff(i) ? p.setup_fee : p.base_price;
};
export function setPrice(i: CalcInput, v: number) {
  const p = i.pricing.plans[refPlan(i)];
  if (oneOff(i)) p.setup_fee = v;
  else p.base_price = v;
}

const FIXED = ['servers_tools', 'salaries', 'insurance', 'marketing', 'other'] as const;
export const fixedOf = (i: CalcInput) => sum(FIXED.map((k) => i.costs.fixed[k]));
/** A new monthly total of the fixed costs: the lines keep their proportions (all in "khác" when there are none). */
export function setFixed(i: CalcInput, v: number) {
  const cur = fixedOf(i);
  if (cur > 0) for (const k of FIXED) i.costs.fixed[k] = round2((i.costs.fixed[k] * v) / cur);
  else i.costs.fixed.other = v;
}

/** Variable costs per customer and month that do not depend on users or units: hosting, AI, messages, support, other. */
export function variableOf(i: CalcInput): number {
  const v = i.costs.variable;
  return v.hosting.per_customer + v.ai.per_customer + v.messaging.per_customer + (v.support.minutes_per_customer / 60) * v.support.hourly_rate + v.other.per_customer;
}
/** A new total per customer: the difference goes to "khác"; below the other lines, all of them shrink in proportion. */
export function setVariable(i: CalcInput, total: number) {
  const v = i.costs.variable;
  const rest = variableOf(i) - v.other.per_customer;
  if (total >= rest) {
    v.other.per_customer = round2(total - rest);
    return;
  }
  const f = rest > 0 ? total / rest : 0;
  v.hosting.per_customer = round2(v.hosting.per_customer * f);
  v.ai.per_customer = round2(v.ai.per_customer * f);
  v.messaging.per_customer = round2(v.messaging.per_customer * f);
  v.support.hourly_rate = round2(v.support.hourly_rate * f);
  v.other.per_customer = 0;
}

/** Average gateway fee in % over the payment methods (weighted by their share). */
export function feeOf(i: CalcInput): number {
  const m = i.costs.variable.payment.methods;
  const total = sum(m.map((x) => x.share));
  return total > 0 ? sum(m.map((x) => x.share * x.pct)) / total : 0;
}
/** A new average: every method's % moves in proportion (bank transfer stays 0); without methods one gateway is added. */
export function setFee(i: CalcInput, v: number) {
  const m = i.costs.variable.payment.methods;
  if (!m.length) {
    m.push({ label: 'Cổng thanh toán', share: 100, pct: v, fixed: 0, cap: 0 });
    return;
  }
  const cur = feeOf(i);
  for (const x of m) x.pct = Math.min(100, round2(cur > 0 ? (x.pct * v) / cur : v));
}

// --- warnings -------------------------------------------------------------------------------------------------------------

/** The engine's warnings about shares that do not add up, in Vietnamese; the German-law ones pass through. */
export function warningsVi(i: CalcInput, engine: string[]): string[] {
  const w: string[] = [];
  const check = (list: number[], what: string) => {
    const t = sum(list);
    if (list.length && Math.abs(t - 100) > 0.5) w.push(`${what} cộng lại ${num(t, 1)} % – được quy về 100 %.`);
  };
  check(i.pricing.plans.map((p) => p.mix), 'Tỉ lệ khách của các gói');
  check(i.customers.unit_mix.map((u) => u.share), 'Phân bổ đơn vị');
  check(i.costs.variable.payment.methods.map((m) => m.share), 'Các phương thức thanh toán');
  return [...w, ...engine.filter((x) => !/hochgerechnet/.test(x))];
}

// --- labels ------------------------------------------------------------------------------------------------------------------

/** A matrix column in Vietnamese: the price, the factor (with what it means) or the plan. */
export function columnText(i: CalcInput, c: Column): string {
  if (c.plan !== undefined) return i.pricing.plans[c.plan]?.name || `Gói ${c.plan + 1}`;
  if (c.factor !== undefined) {
    const p = i.pricing.plans[refPlan(i)];
    const base = p.base_price > 0 ? p.base_price : p.unit_price > 0 ? p.unit_price : p.setup_fee;
    const f = `${num(c.factor * 100, 1)} %`;
    return i.pricing.plans.length === 1 && base > 0 ? `${short(base * c.factor)} ₫` : c.factor === 1 ? `${f} (hiện tại)` : f;
  }
  if (c.key === 'current') return i.pricing.plans.length === 1 ? vnd(priceOf(i)) : 'Giá hiện tại';
  return `${short(c.price)} ₫`;
}

export const METRIC_VI: Record<MetricKey, string> = {
  revenue_gross: 'Doanh thu gộp',
  revenue_net: 'Doanh thu ròng',
  contribution: 'Sau chi phí biến đổi',
  ebit: 'EBIT (sau chi phí cố định)',
  net_profit: 'Lợi nhuận ròng',
  margin: 'Biên lợi nhuận',
};

const STEP_VI: Record<string, string> = {
  revenue_gross: 'Khách trả (gồm VAT)',
  vat: 'VAT',
  revenue_net: 'Doanh thu ròng',
  fees: 'Phí thanh toán',
  referral: 'Hoa hồng đối tác',
  app_store: 'Phí kho ứng dụng',
  hosting: 'Hosting',
  ai: 'AI',
  messaging: 'Email/SMS',
  support: 'Hỗ trợ & chăm sóc',
  other: 'Chi phí biến đổi khác',
  contribution: 'Sau chi phí biến đổi',
  fixed_servers_tools: 'Máy chủ & công cụ',
  fixed_salaries: 'Lương',
  fixed_insurance: 'Bảo hiểm',
  fixed_marketing: 'Marketing',
  fixed_other: 'Chi phí cố định khác',
  cac: 'Chi phí có khách mới',
  ebit: 'EBIT (trước thuế)',
  tax_est: 'Thuế thu nhập (ESt)',
  tax_soli: 'Thuế đoàn kết (Soli)',
  tax_church: 'Thuế nhà thờ',
  tax_kst: 'Thuế doanh nghiệp (KSt)',
  tax_gewst: 'Thuế kinh doanh (GewSt)',
  tax_dividend: 'Thuế cổ tức',
  vorsorge: 'Bảo hiểm y tế, hưu trí',
  net_profit: 'Lợi nhuận ròng',
};
export const stepText = (s: Step) => STEP_VI[s.key] ?? s.label;

const LEVER_VI: Record<string, string> = {
  customers: 'Số khách',
  price: 'Giá',
  churn: 'Tỉ lệ rời bỏ',
  units: 'Đơn vị mỗi khách',
  addons: 'Add-on bán thêm',
  payment: 'Phí thanh toán',
  hosting: 'Hosting',
  ai: 'AI',
  messaging: 'Email/SMS',
  support: 'Thời gian hỗ trợ',
  referral: 'Hoa hồng đối tác',
  cac: 'Chi phí có khách mới',
  fixed: 'Chi phí cố định',
};
export const leverText = (key: string, label: string) => LEVER_VI[key] ?? label;

export const KPI_VI: Record<keyof Kpis, string> = {
  customers: 'Số khách',
  price: 'Giá',
  arpu_net: 'Doanh thu mỗi khách/tháng',
  revenue_net_month: 'Doanh thu ròng/tháng',
  contribution_month: 'Sau chi phí biến đổi/tháng',
  ebit_month: 'EBIT/tháng',
  tax_month: 'Thuế/tháng',
  net_profit_month: 'Lợi nhuận ròng/tháng',
  net_profit_year: 'Lợi nhuận ròng/năm',
  margin_pct: 'Biên lợi nhuận',
  breakeven_customers: 'Hòa vốn (khách, trước thuế)',
  breakeven_customers_net: 'Hòa vốn (khách, sau thuế)',
  ltv: 'Giá trị vòng đời khách (LTV)',
  cac: 'Chi phí có khách mới (CAC)',
  ltv_cac: 'LTV / CAC',
  payback_months: 'Hoàn vốn mỗi khách',
  mrr_12: 'Doanh thu định kỳ sau 12 tháng',
  mrr_24: 'Doanh thu định kỳ sau 24 tháng',
  mrr_36: 'Doanh thu định kỳ sau 36 tháng',
  net_profit_36m: 'Lãi lũy kế sau 36 tháng',
  breakeven_month: 'Có lãi lũy kế từ tháng',
};

/** A key figure of a saved scenario or the comparison. */
export function kpiText(v: number | null | undefined, unit: KpiUnit): string {
  if (v == null || !Number.isFinite(v)) return '–';
  if (unit === 'eur') return vnd(v);
  if (unit === 'pct') return pct(v);
  if (unit === 'ratio') return `${num(v, 1)}×`;
  if (unit === 'months') return `${num(v, 1)} tháng`;
  return num(v);
}

/** "Hòa vốn": từ N khách / ngay / chưa. */
export const breakevenText = (n: number | null | undefined) => (n == null ? 'chưa hòa vốn' : n === 0 ? 'ngay từ đầu' : `từ ${num(n)} khách`);

/** The answer in one sentence. */
export function answerVi(i: CalcInput, r: RunResult, at: string): string {
  const c = r.focus.cell;
  return `Với ${num(r.focus.customers)} ${oneOff(i) ? 'đơn/tháng' : 'khách'}${at ? `, giá ${at}` : ''}: doanh thu ròng ${vnd(c.m.revenue_net)}/tháng, lợi nhuận ròng ${vnd(c.m.net_profit)}/tháng (${vnd(c.y.net_profit)}/năm).`;
}

/** File name for the CSV: "loi-nhuan-khoa-hoc-online.csv". */
export function csvName(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `loi-nhuan-${s || 'ban-nhap'}.csv`;
}

/** Questions for the AI agent (the same tools as the API and MCP). */
export const AGENT_QUESTIONS = [
  'Với giá hiện tại, cần bao nhiêu khách để lợi nhuận ròng đạt 50.000.000 ₫ mỗi tháng?',
  'Giá bán tối thiểu là bao nhiêu để hòa vốn với số khách hiện tại?',
  'Yếu tố nào ảnh hưởng lợi nhuận của tôi nhiều nhất?',
  'So sánh các kịch bản đã lưu trong máy tính lợi nhuận.',
];

/** A money unit of the spec (calc-spec.ts, in euros) for the input fields outside Germany: "€/Monat" → "₫/tháng". */
const UNIT_VI: Record<string, string> = { '€': '₫', '€/Monat': '₫/tháng', '€/Jahr': '₫/năm', '€/Std.': '₫/giờ' };
export const unitVi = (u: string) => UNIT_VI[u] ?? u;

/** Short Vietnamese names of the six original presets (calc-presets.ts); the Vietnamese ones carry their own. */
const PRESET_VI: Record<string, string> = {
  'gohigh-staffel': 'AI Funnel theo bậc',
  'gohigh-standort': 'AI Funnel theo địa điểm',
  'saas-pro-nutzer': 'SaaS theo người dùng',
  'agentur-retainer': 'Retainer agency',
  'kurs-community': 'Khóa học/Cộng đồng',
  handwerk: 'Thợ thủ công',
};
export const presetVi = (key: string, name: string) => PRESET_VI[key] ?? name;
