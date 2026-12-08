import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { csvDe, exportRows, minPrice, resolveInput, run } from '../server/services/calc-engine';
import { PRESETS, VN_PRESETS, presetByKey, presetInput, shownPresets } from '../server/services/calc-presets';
import { calcLaw } from '../server/services/calc-law';
import { columnText, csvName, feeOf, fixedOf, oneOff, parseVn, priceOf, setFee, setFixed, setPrice, setVariable, unitVi, variableOf, vnd, warningsVi } from '../web/src/shell2/calc-model';

/** Máy tính lợi nhuận of shell v2 (web/src/shell2/CalcHome.tsx): VND presets, the six main fields, Vietnamese labels. */

describe('Vietnamese presets', () => {
  it('compute in đồng, are found by key and offered first outside Germany', () => {
    expect(VN_PRESETS.map((p) => p.key)).toEqual(['khoa-hoc-online', 'dich-vu-spa', 'coaching-1-1']);
    for (const p of VN_PRESETS) {
      const input = presetInput(p.key)!;
      expect(input, p.key).toBeTruthy();
      expect(presetByKey(p.key)?.name).toBe(p.name);
      const r = run(input, { sensitivity: true });
      expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity/);
      expect(r.focus.cell.m.revenue_net, p.key).toBeGreaterThan(1_000_000);
    }
    // the original six stay as they are
    expect(PRESETS).toHaveLength(6);
    const was = calcLaw.german;
    try {
      calcLaw.german = true;
      expect(shownPresets()).toBe(PRESETS);
      calcLaw.german = false;
      expect(shownPresets().slice(0, 3).map((p) => p.key)).toEqual(['khoa-hoc-online', 'dich-vu-spa', 'coaching-1-1']);
    } finally {
      calcLaw.german = was;
    }
  });

  it('accepts prices in đồng above the former euro limits, and finds a minimum price in đồng', () => {
    const input = resolveInput({ pricing: { plans: [{ name: 'Coaching', base_price: 15_000_000 }] }, costs: { variable: { support: { hourly_rate: 500_000 }, payment: { methods: [{ label: 'Cổng', share: 100, pct: 2, fixed: 2_200, cap: 0 }] } }, fixed: { salaries: 300_000_000 } } });
    expect(input.pricing.plans[0].base_price).toBe(15_000_000);
    expect(input.costs.variable.support.hourly_rate).toBe(500_000);
    const p = minPrice(input, 10);
    expect(p).toBeGreaterThan(100_000);
  });

  it('exports the CSV with Vietnamese headers and disclaimer', () => {
    const csv = csvDe(exportRows(run(presetInput('dich-vu-spa')!), 'vi'));
    expect(csv).toContain('Số khách;Giá;Doanh thu gộp/tháng');
    expect(csv).toContain('Ước tính, không phải tư vấn thuế');
    expect(csvDe(exportRows(run(presetInput('dich-vu-spa')!)))).toContain('Kunden;Preis');
    expect(csvName('Khóa học đặc biệt')).toBe('loi-nhuan-khoa-hoc-dac-biet.csv');
  });
});

describe('the six main fields', () => {
  it('read and write the price, also for one-off sales', () => {
    const course = presetInput('khoa-hoc-online')!;
    expect(oneOff(course)).toBe(true);
    expect(priceOf(course)).toBe(1_990_000);
    setPrice(course, 2_490_000);
    expect(course.pricing.plans[0].setup_fee).toBe(2_490_000);
    const spa = presetInput('dich-vu-spa')!;
    expect(oneOff(spa)).toBe(false);
    setPrice(spa, 1_800_000);
    expect(spa.pricing.plans[0].base_price).toBe(1_800_000);
  });

  it('spread a new fixed-cost total over the lines in proportion', () => {
    const i = presetInput('dich-vu-spa')!;
    const before = fixedOf(i);
    setFixed(i, before * 2);
    expect(fixedOf(i)).toBeCloseTo(before * 2, 0);
    expect(i.costs.fixed.salaries).toBeCloseTo(90_000_000, 0);
  });

  it('put a new variable cost per customer into "khác", or shrink all lines', () => {
    const i = presetInput('dich-vu-spa')!;
    const v = variableOf(i);
    setVariable(i, v + 100_000);
    expect(variableOf(i)).toBeCloseTo(v + 100_000, 0);
    setVariable(i, 1_000);
    expect(variableOf(i)).toBeCloseTo(1_000, 0);
  });

  it('move every gateway fee in proportion; bank transfer stays free', () => {
    const i = presetInput('khoa-hoc-online')!;
    expect(feeOf(i)).toBeCloseTo(0.66, 2);
    setFee(i, 1.32);
    expect(i.costs.variable.payment.methods.map((m) => m.pct)).toEqual([0, 4.4]);
  });
});

describe('Vietnamese words', () => {
  it('formats money as whole đồng and parses Vietnamese typing', () => {
    expect(vnd(1_990_000.4)).toBe('1.990.000 ₫');
    expect(vnd(-5000)).toBe('−5.000 ₫');
    expect(parseVn('1.990.000')).toBe(1_990_000);
    expect(parseVn('1.990')).toBe(1990);
    expect(parseVn('2,5')).toBe(2.5);
    expect(parseVn('1 500 000 ₫')).toBe(1_500_000);
    expect(parseVn('abc')).toBeNull();
    expect(unitVi('€/Monat')).toBe('₫/tháng');
  });

  it('labels the matrix columns without euros or German', () => {
    const spa = presetInput('dich-vu-spa')!;
    const r = run(spa);
    expect(r.columns.map((c) => columnText(spa, c))).toEqual(['900 N ₫', '1,2 Tr ₫', '1,5 Tr ₫', '1,8 Tr ₫', '2,2 Tr ₫']);
    const shares = resolveInput({ pricing: { plans: [{ name: 'A', mix: 60 }, { name: 'B', mix: 60 }] } });
    expect(warningsVi(shares, run(shares).warnings)[0]).toMatch(/^Tỉ lệ khách của các gói cộng lại 120 %/);
  });

  it('the screen has no German text of its own', () => {
    const src = readFileSync(new URL('../web/src/shell2/CalcHome.tsx', import.meta.url), 'utf8');
    for (const w of ['Kunden', 'Szenario', 'Gewinn', 'Speichern', 'Vorlage', 'Monat']) expect(src.replace(/^\s*(\/\/|\*).*$/gm, ''), w).not.toContain(`'${w}`);
  });
});
