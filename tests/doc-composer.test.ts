import { describe, expect, it } from 'vitest';
import { countTabs, dayMonthYear, emptyLine, invoiceState, invoiceTab, lineNet, parsePrice, priceText, quoteTab, simpleFormat, totalsOf, type EditLine } from '../web/src/shell2/doc-model';
import { lineNet as serverLineNet, taxOf } from '../server/services/invoice-model';

/** Báo giá & Hóa đơn of the new frame (web/src/shell2/doc-model.ts): status words, tabs, line maths like the server. */

const line = (p: Partial<EditLine>): EditLine => ({ ...emptyLine(10), ...p });

describe('money', () => {
  it('reads and writes VND without decimals', () => {
    expect([parsePrice('1.500.000', 'VND'), parsePrice('1500000', 'VND'), parsePrice('', 'VND'), parsePrice('abc', 'VND')]).toEqual([150_000_000, 150_000_000, 0, null]);
    expect(priceText(150_000_000, 'VND')).toBe('1.500.000');
    expect([parsePrice('12,50', 'EUR'), parsePrice('1.234,5', 'EUR'), priceText(1250, 'EUR')]).toEqual([1250, 123450, '12,50']);
  });
  it('rounds a line like the server', () => {
    const l = line({ qty: '1.15', price: '29,90' });
    expect(lineNet(l, 'EUR')).toBe(serverLineNet({ qty: 1.15, price_cents: 2990 }, 'EUR'));
    expect(lineNet(line({ qty: '3', price: '333.333' }), 'VND')).toBe(serverLineNet({ qty: 3, price_cents: 33_333_300 }, 'VND'));
  });
  it('adds discounts, optional lines and VAT per rate', () => {
    const lines = [
      line({ qty: '1', price: '25.000.000', discount_type: 'percent', discount_value: '10' }),
      line({ qty: '2', price: '3.500.000', tax_rate: '8' }),
      line({ qty: '1', price: '1.000.000', optional: true, selected: false }),
    ];
    const t = totalsOf(lines, 'VND');
    expect(t.discount).toBe(250_000_000);
    expect(t.net).toBe(2_250_000_000 + 700_000_000);
    expect(t.groups).toEqual([
      { rate: 10, net: 2_250_000_000, tax: taxOf(2_250_000_000, 10, 'VND') },
      { rate: 8, net: 700_000_000, tax: taxOf(700_000_000, 8, 'VND') },
    ]);
    expect(t.total).toBe(t.net + t.tax);
    expect(totalsOf(lines, 'VND', 'small_business').tax).toBe(0);
  });
});

describe('status and tabs', () => {
  it('names invoice states, overdue first', () => {
    expect(invoiceState({ state: 'open', kind: 'invoice', days_overdue: 12 })).toEqual(['Quá hạn 12 ngày', 'bad']);
    expect(invoiceState({ state: 'paid', kind: 'invoice' })).toEqual(['Đã thanh toán', 'ok']);
    expect(invoiceState({ state: 'open', kind: 'credit_note' })[0]).toBe('Đã chốt');
    expect(invoiceState({ state: 'open', kind: 'estimate' })[0]).toBe('Đã gửi');
  });
  it('sorts rows into tabs', () => {
    const rows = [{ state: 'draft' }, { state: 'open', days_overdue: 3 }, { state: 'partially_paid' }, { state: 'paid' }, { state: 'cancelled' }];
    expect(countTabs(rows, invoiceTab)).toEqual({ all: 5, draft: 1, overdue: 1, open: 1, paid: 1 });
    expect(['draft', 'viewed', 'paid', 'expired'].map(quoteTab)).toEqual(['draft', 'sent', 'accepted', 'closed']);
  });
});

describe('document', () => {
  it('writes dates as dd/mm/yyyy', () => {
    expect(dayMonthYear('2026-12-20')).toBe('20/12/2026');
    expect(dayMonthYear(null)).toBe('');
  });
  it('reads the simple format of the intro', () => {
    expect(simpleFormat('# Chào\nKính gửi **anh Hùng**\n- Một\n- Hai')).toEqual([
      { kind: 'h', parts: [{ text: 'Chào', bold: false }] },
      { kind: 'p', parts: [{ text: 'Kính gửi ', bold: false }, { text: 'anh Hùng', bold: true }] },
      { kind: 'ul', items: [[{ text: 'Một', bold: false }], [{ text: 'Hai', bold: false }]] },
    ]);
  });
});
