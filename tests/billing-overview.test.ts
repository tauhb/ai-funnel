import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startTestApp } from './helpers.js';

/** Hóa đơn of shell v2 (GET /api/billing/overview): what is left to collect, what is late, what came in. */

vi.setConfig({ hookTimeout: 60_000 });

let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
});
afterAll(async () => t.close());

describe('GET /api/billing/overview', () => {
  it('sums open and overdue invoices, paid revenue, and lists open before paid', async () => {
    const loc = t.api.location;
    const contact = (await t.api.post('/api/contacts', { first_name: 'Bảo', last_name: 'Hoàng Gia', phone: '+84908000111' })).data;
    const now = Date.now();
    const iso = (ms: number) => new Date(ms).toISOString();
    const ymd = (ms: number) => iso(ms).slice(0, 10);
    const cur = (await t.api.get('/api/billing/overview')).data.currency;
    const ins = (number: string, status: string, total: number, paid: number, due: string | null, paidAt: string | null) =>
      t.app.db.run(
        `INSERT INTO invoices (id, location_id, kind, number, title, items, total_cents, tax_cents, paid_cents, status, currency, contact_id, public_token, due_at, issued_at, paid_at, created_at, updated_at)
         VALUES (?, ?, 'invoice', ?, ?, '[]', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        randomUUID(), loc, number, `Liệu trình ${number}`, total, paid, status, cur, contact.id, randomUUID(), due, iso(now - 20 * 864e5), paidAt, iso(now), iso(now),
      );
    ins('HD-1', 'sent', 900_000_00, 0, ymd(now - 3 * 864e5), null); // 3 days late
    ins('HD-2', 'sent', 450_000_00, 150_000_00, ymd(now + 10 * 864e5), null); // part paid, not due
    ins('HD-3', 'paid', 1_200_000_00, 1_200_000_00, ymd(now - 5 * 864e5), iso(now - 2 * 864e5)); // paid lately

    const d = (await t.api.get('/api/billing/overview')).data;
    expect(d.open).toEqual({ cents: 900_000_00 + 300_000_00, count: 2 });
    expect(d.overdue).toEqual({ cents: 900_000_00, count: 1 });
    expect(d.paid.last30).toBe(1_200_000_00);
    expect(d.paid.prev30).toBe(0);
    expect(d.rows.map((r: any) => [r.number, r.state, r.left_cents])).toEqual([
      ['HD-1', 'open', 900_000_00],
      ['HD-2', 'open', 300_000_00],
      ['HD-3', 'paid', 0],
    ]);
    expect(d.rows[0]).toMatchObject({ name: 'Bảo Hoàng Gia', days_late: 3 });
    expect(d.rows[1].days_late).toBe(0);
  });
});
