import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startTestApp } from './helpers.js';
import { parseEInvoice } from '../server/services/acc-receipts.js';
import { matchTxn, parseBankCsv } from '../server/services/acc-bank.js';
import { invoicePostings } from '../server/services/acc-autopost.js';
import { TT133, vnHint, vnMapping } from '../server/services/acc-chart-vn.js';
import { MAPPING_KEYS } from '../server/services/acc-chart.js';
import { splitAmount } from '../server/services/acc-vat.js';

vi.setConfig({ hookTimeout: 60_000 });
const D = (dong: number) => dong * 100;
const HDDT = `<TDiep><DLieu><HDon><DLHDon Id="a"><TTChung><KHMSHDon>1</KHMSHDon><KHHDon>C26TAA</KHHDon><SHDon>123</SHDon><NLap>2026-03-05</NLap><DVTTe>VND</DVTTe></TTChung><NDHDon><NBan><Ten>Công ty TNHH Giấy Việt</Ten><MST>0312345678</MST></NBan><NMua><Ten>Bên mua</Ten><MST>0399999999</MST></NMua><DSHHDVu><HHDVu><ThTien>2000000</ThTien><TSuat>10%</TSuat></HHDVu></DSHHDVu><TToan><THTTLTSuat><LTSuat><TSuat>10%</TSuat><ThTien>2000000</ThTien><TThue>200000</TThue></LTSuat><LTSuat><TSuat>8%</TSuat><ThTien>1000000</ThTien><TThue>80000</TThue></LTSuat></THTTLTSuat><TgTCThue>3000000</TgTCThue><TgTThue>280000</TgTThue><TgTTTBSo>3280000</TgTTTBSo></TToan></NDHDon></DLHDon></HDon></DLieu></TDiep>`;

describe('chart and tax', () => {
  it('maps every key to an account of the chart', () => {
    const numbers = new Set(TT133.map((a) => a.n));
    expect(numbers.size).toBe(TT133.length);
    for (const k of MAPPING_KEYS) expect(numbers.has(vnMapping()[k]), k).toBe(true);
  });
  it('splits a gross amount into whole đồng', () => {
    expect(splitAmount('vao8', D(1_000_000))).toEqual({ net: D(925_926), tax: D(74_074), gross: D(1_000_000) });
  });
  it('knows suppliers by keyword', () => {
    expect([vnHint('Công ty Điện lực Hà Nội'), vnHint('Thuê văn phòng tháng 3'), vnHint('Facebook Ads')]).toEqual(['64223', '64222', '64211']);
  });
  it('books invoices at 10, 8, 5 and 0 % and refuses other rates', () => {
    const s = { mapping: vnMapping(), vat_mode: 'regular' as const, standard: 'tt133' as const };
    const item = (tax_rate: number) => ({ name: 'x', qty: 1, price_cents: D(1_000_000), tax_rate });
    const r = invoicePostings({ number: 'HD-1', items: [10, 8, 5, 0].map(item), total_cents: D(4_230_000), calc: 'group' }, s);
    expect(r.postings.map((p) => [p.tax_code, p.credit, p.tax_cents])).toEqual([['ra10', '5113', D(100_000)], ['ra8', '5113', D(80_000)], ['ra5', '5113', D(50_000)], ['ra_kct', '5113', 0]]);
    expect(r.warnings).toEqual([]);
    expect(() => invoicePostings({ number: 'HD-2', items: [item(19)], total_cents: D(1_190_000) }, s)).toThrow(/19%/);
    expect(invoicePostings({ number: 'HD-3', items: [item(0)], total_cents: D(1_000_000) }, { ...s, vat_mode: 'small' }).postings[0].tax_code).toBe('ra_tt');
  });
});

describe('files', () => {
  it('reads a hóa đơn điện tử', () => {
    const ex = parseEInvoice(HDDT)!;
    expect(ex.method).toBe('hddt');
    expect(ex.fields).toMatchObject({ supplier: 'Công ty TNHH Giấy Việt', supplier_vat_id: '0312345678', invoice_no: 'C26TAA-123', invoice_date: '2026-03-05', net_cents: D(3_000_000), vat_cents: D(280_000), gross_cents: D(3_280_000) });
    expect(ex.fields.lines).toHaveLength(2);
  });
  it('reads a Vietnamese statement and matches the payer without accents', () => {
    const r = parseBankCsv('Ngày giao dịch,Số tiền ghi nợ,Số tiền ghi có,Nội dung giao dịch\n05/03/2026,,"1,100,000",NGUYEN VAN THANH TT HD\n06-03-2026,"500,000",,Phi dich vu\n');
    expect(r.txns.map((t) => [t.booking_date, t.amount_cents])).toEqual([['2026-03-05', D(1_100_000)], ['2026-03-06', -D(500_000)]]);
    expect(matchTxn(r.txns[0], [{ kind: 'invoice', id: '1', ref: 'HD-77', party: 'Nguyễn Văn Thành', amount_cents: D(1_100_000) }])?.score).toBe(50);
  });
});

describe('a sub-account on Thông tư 133', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  const get = async (p: string) => (await t.api.get(p)).data as any;
  const entry = (date: string, debit: string, credit: string, dong: number, tax_code = 'none', extra = {}) => t.api.post('/api/accounting/entries', { date, text: 'x', doc_ref: `${date}-${debit}`, postings: [{ debit, credit, amount_cents: D(dong), tax_code }], ...extra });
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
    expect((await t.api.post('/api/accounting/setup', { standard: 'tt133', vat_mode: 'regular', business: 'service' })).status).toBe(200);
  });
  afterAll(() => t.close());

  it('carries input VAT over and reports what is to be paid', async () => {
    expect((await entry('2026-01-10', '64222', '1121', 22_000_000, 'vao10')).status).toBe(200);
    expect((await entry('2026-01-20', '131', '5113', 11_000_000, 'ra10')).status).toBe(200);
    expect((await entry('2026-02-05', '131', '5113', 54_000_000, 'ra8')).status).toBe(200);
    expect((await entry('2026-02-06', '2111', '331', 11_000_000, 'vao10')).status).toBe(200);
    const jan = await get('/api/accounting/vn/vat?period=2026-01');
    expect(jan).toMatchObject({ output_cents: D(1_000_000), input_cents: D(2_000_000), payable_cents: 0, carry_next_cents: D(1_000_000) });
    const feb = await get('/api/accounting/vn/vat?period=2026-02');
    expect(feb).toMatchObject({ output_cents: D(4_000_000), input_cents: D(1_000_000), carried_cents: D(1_000_000), payable_cents: D(2_000_000) });
    expect((await get('/api/accounting/vn/vat?period=2026-Q1')).payable_cents).toBe(D(2_000_000));
    expect((await t.api.get('/api/accounting/vn/vat?period=2026')).status).toBe(400);
  });
  it('balances, and books the tax of fixed assets on 1332', async () => {
    const x = await get('/api/accounting/vn/trial?from=2026-01-01&to=2026-12-31');
    expect(x.totals.debit).toBe(x.totals.credit);
    expect(x.totals.close_debit).toBe(x.totals.close_credit);
    expect(x.rows.find((r: any) => r.account === '1332').closing_cents).toBe(D(1_000_000));
  });
  it('shows the result, closing entries to 911 left out', async () => {
    const before = await get('/api/accounting/vn/income?from=2026-01-01&to=2026-12-31');
    expect(before).toMatchObject({ revenue_cents: D(60_000_000), profit_cents: D(40_000_000) });
    expect((await entry('2026-12-31', '5113', '911', 60_000_000)).status).toBe(200);
    expect((await get('/api/accounting/vn/income?from=2026-01-01&to=2026-12-31')).profit_cents).toBe(D(40_000_000));
  });
  it('exports whole đồng and hides the German codes', async () => {
    const r = await t.api.get('/api/accounting/vn/export/ban-ra?from=2026-01-01&to=2026-12-31');
    expect(String((r as any).text ?? r.data)).toContain('"50000000";"4000000"');
    expect((await get('/api/accounting/tax-codes')).map((x: any) => x.code)).not.toContain('ust19');
  });
  it('a revenue mapping covers every rate', async () => {
    await t.api.put('/api/accounting/settings', { mapping: { revenue19: '5111' } });
    expect((await get('/api/accounting/settings')).mapping).toMatchObject({ revenue19: '5111', revenue0: '5111', revenue_small: '5111' });
  });
  it('keeps the rates of a mixed invoice when the form saves it unchanged', async () => {
    const r = (await t.api.post('/api/accounting/receipts', { name: 'hd.xml', data: `data:text/xml;base64,${Buffer.from(HDDT).toString('base64')}` })).data.receipt as any;
    const { net_cents, vat_cents, gross_cents } = r;
    expect((await get(`/api/accounting/receipts/${r.id}`)).currency).toBe('VND');
    const saved = (await t.api.patch(`/api/accounting/receipts/${r.id}`, { net_cents, vat_cents, gross_cents, vat_rate: r.vat_rate, currency: 'EUR', payment: 'open' })).data as any;
    expect(saved.lines.map((l: any) => l.vat_rate)).toEqual([10, 8]);
    const booked = await t.api.post(`/api/accounting/receipts/${r.id}/book`, { account: '64224' });
    expect(booked.status, JSON.stringify(booked.data)).toBe(200);
    expect((await get('/api/accounting/vn/vat?period=2026-03')).input_cents).toBe(D(280_000));
  });
});
