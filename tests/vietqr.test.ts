import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { cleanContent, codesIn, crc16, vietQrPayload } from '../server/services/vietqr.js';

/** AI Funnel (V5): VietQR (services/vietqr.ts) and the provider with the SePay webhook (modules/vn-vietqr.ts). */
describe('VietQR payload', () => {
  it('uses CRC-16/CCITT-FALSE', () => {
    expect(crc16('123456789')).toBe('29B1');
  });

  it('builds the NAPAS QR with bank, account, amount and content', () => {
    const p = vietQrPayload({ bin: '970436', account: '0011 0012 34567', amount: 150000, content: 'AFABCDEFGH' });
    expect(p.startsWith('000201010212')).toBe(true);
    expect(p).toContain('0010A000000727');
    expect(p).toContain('0006970436');
    expect(p).toContain('0113001100123456 7'.replace(' ', ''));
    expect(p).toContain('0208QRIBFTTA');
    expect(p).toContain('5303704');
    expect(p).toContain('5406150000');
    expect(p).toContain('5802VN');
    expect(p).toContain('62140810AFABCDEFGH');
    expect(p.slice(-8, -4)).toBe('6304');
    expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)));
    expect(vietQrPayload({ bin: '970436', account: '123456' })).toContain('010211'); // static: the payer types the amount
    expect(() => vietQrPayload({ bin: '97043', account: '123456' })).toThrow(/BIN/);
  });

  it('keeps the transfer content plain and finds the payment code in what the bank sends', () => {
    expect(cleanContent('Thanh toán đơn #12 – Đặng')).toBe('THANH TOAN DON 12 DANG');
    expect(codesIn('MBVCB.123.afabcdefgh.CT tu 0011 NGUYEN VAN A')).toEqual(['AFABCDEFGH']);
  });
});

describe('VietQR provider and SePay', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
    await t.api.put('/api/invoice-settings', { street: 'Lê Lợi 1', postal_code: '700000', city: 'TP. Hồ Chí Minh', contact_name: 'Chủ', contact_email: 'chu@example.com', contact_phone: '0912345678' });
  });
  afterAll(async () => t?.close());

  it('takes the bank account, pays an invoice through the QR page and is confirmed by SePay', async () => {
    const loc = t.api.location;
    expect((await t.api.put('/api/pay/vietqr', { bin: '12', account: '1' })).status).toBe(400);
    const saved = await t.api.put('/api/pay/vietqr', { bin: '970436', account: '0011001234567', holder: 'CONG TY ABC', sepay_key: 'sepay-secret-key-123' });
    expect(saved.status, JSON.stringify(saved.data)).toBe(200);
    expect(saved.data).toMatchObject({ ready: true, sepay_set: true, webhook_url: expect.stringContaining(`/hooks/sepay/${loc}`) });
    expect(JSON.stringify(saved.data)).not.toContain('sepay-secret-key-123');

    const inv = (await t.api.post('/api/invoices', { title: 'Tư vấn', currency: 'VND', items: [{ name: 'Tư vấn', qty: 1, price_cents: 1_000_000_00, tax_rate: 10 }] })).data;
    expect((await t.api.post(`/api/invoices/${inv.id}/finalise`, {})).status).toBe(200);
    const row = t.app.db.get<any>('SELECT * FROM invoices WHERE id = ?', inv.id)!;
    expect(row.currency).toBe('VND');
    const pay = await t.api.post(`/i/${row.public_token}/pay-options`, {}, { 'content-type': 'application/x-www-form-urlencoded' });
    expect(pay.status, JSON.stringify(pay.data)).toBe(303);
    const sid = t.app.db.get<any>(`SELECT id FROM pay_sessions WHERE ref_id = ? ORDER BY created_at DESC`, inv.id)!.id;
    const go = await t.api.raw(`/pay/${sid}/go`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'provider=vietqr', redirect: 'manual' });
    expect(go.headers.get('location')).toBe(`/pay/vietqr/${sid}`);
    const page = (await t.api.get(`/pay/vietqr/${sid}`)).data as string;
    expect(page).toContain('1.100.000 ₫');
    expect(page).toContain('Vietcombank');
    const code = /AF[A-HJ-NP-Z2-9]{8}/.exec(page)![0];

    const hook = (key: string, amount: number) =>
      t.api.raw(`/hooks/sepay/${loc}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Apikey ${key}` }, body: JSON.stringify({ id: 1, gateway: 'Vietcombank', transferType: 'in', transferAmount: amount, content: `MBVCB.1 ${code} CT`, referenceCode: 'FT123' }) });
    expect((await hook('wrong-key-0000', 1_100_000)).status).toBe(401);
    await hook('sepay-secret-key-123', 900_000); // too little: not settled
    expect(t.app.db.get<any>('SELECT status FROM pay_sessions WHERE id = ?', sid)!.status).not.toBe('paid');
    expect((await hook('sepay-secret-key-123', 1_100_000)).status).toBe(200);
    await t.app.events.flush();
    expect(t.app.db.get<any>('SELECT status, received_cents FROM pay_sessions WHERE id = ?', sid)).toMatchObject({ status: 'paid', received_cents: 1_100_000_00 });
    expect((await t.api.get(`/pay/vietqr/${sid}/status`)).data).toEqual({ status: 'paid' });
    expect(t.app.db.get<any>('SELECT status FROM invoices WHERE id = ?', inv.id)!.status).toBe('paid');
  });
});
