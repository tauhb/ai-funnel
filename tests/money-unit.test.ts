import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startTestApp } from './helpers.js';
import { calcTotals, lineNet, negateItems, taxOf } from '../server/services/invoice-model.js';
import { invoicePostings } from '../server/services/acc-autopost.js';
import { vnMapping } from '../server/services/acc-chart-vn.js';
import { roundMoney } from '../server/i18n/locale.js';

vi.setConfig({ hookTimeout: 60_000 });
const D = (dong: number) => dong * 100;

describe('sums on documents', () => {
  it('are whole đồng in VND, cents elsewhere', () => {
    expect(taxOf(D(1_234_567), 8, 'VND')).toBe(D(98_765));
    expect(taxOf(D(1_234_567), 8, 'EUR')).toBe(9_876_536);
    expect(lineNet({ qty: 1.5, price_cents: D(333) }, 'VND')).toBe(D(500));
    expect(lineNet({ qty: 1.15, price_cents: 2990 }, 'EUR')).toBe(3439);
    expect([roundMoney(149, 'VND'), roundMoney(150, 'VND'), roundMoney(149, 'USD')]).toEqual([100, 200, 149]);
  });
  it('add up for any price, quantity and rate, and a credit note is the exact opposite', () => {
    for (let i = 1; i < 400; i++) {
      const items = [10, 8, 5].map((tax_rate, k) => ({ name: 'x', qty: ((i * (k + 3)) % 70) / 4 + 0.25, price_cents: (i * 7919 + k * 31) * 100 + (i % 3) * 17, tax_rate }));
      for (const how of ['group', 'line'] as const) {
        const t = calcTotals(items, 'standard', how, 'VND');
        for (const g of t.groups) expect([g.net_cents % 100, g.tax_cents % 100]).toEqual([0, 0]);
        expect(t.total_cents).toBe(t.subtotal_cents + t.tax_cents);
        expect(calcTotals(negateItems(items), 'standard', how, 'VND').total_cents).toBe(-t.total_cents);
        const r = invoicePostings({ number: 'HD', items, total_cents: t.total_cents, calc: how, currency: 'VND' }, { mapping: vnMapping(), vat_mode: 'regular', standard: 'tt133' });
        expect(r.postings.reduce((n, p) => n + p.amount_cents, 0)).toBe(t.total_cents);
      }
    }
  });
});

describe('an invoice in đồng', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
  });
  afterAll(() => t.close());
  it('is saved, changed and finalised with whole đồng; one in euros keeps its cents', async () => {
    const items = [{ name: 'Gói', qty: 1, price_cents: D(1_234_567), tax_rate: 8 }];
    const inv = (await t.api.post('/api/invoices', { currency: 'VND', items })).data as any;
    expect([inv.subtotal_cents, inv.tax_cents, inv.total_cents]).toEqual([D(1_234_567), D(98_765), D(1_333_332)]);
    await t.api.patch(`/api/invoices/${inv.id}`, { items: [{ ...items[0], qty: 3 }] });
    const after = (await t.api.get(`/api/invoices/${inv.id}`)).data as any;
    expect([after.tax_cents, after.total_cents]).toEqual([D(296_296), D(3_999_997)]);
    const eur = (await t.api.post('/api/invoices', { currency: 'EUR', items })).data as any;
    expect(eur.tax_cents).toBe(9_876_536);
  });
});
