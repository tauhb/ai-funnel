import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { viHtml, viText } from '../server/i18n/vi';
import { INDUSTRY_PACKS } from '../server/services/industry-packs';
import { checkCompliance } from '../server/services/invoice-model';
import { localYmd } from '../web/src/format';
import webExtra from '../web/src/i18n/legacy/vi-extra.json';
import webServer from '../web/src/i18n/legacy/vi-server.json';
import { startTestApp } from './helpers.js';

/** AI Funnel: what a Vietnamese business and its customers see on the way booking → invoice → payment (found by walking through it). */
vi.setConfig({ hookTimeout: 60_000 });
const lang = process.env.PGHL_SERVER_LANG;
beforeAll(() => void (process.env.PGHL_SERVER_LANG = 'vi'));
afterAll(() => void (lang === undefined ? delete process.env.PGHL_SERVER_LANG : (process.env.PGHL_SERVER_LANG = lang)));

const GERMAN = /[äöüß]|\b(und|oder|deine|unser|über|Rechnung|Netto|Stk|herunterladen|eintragen|Uhr|Kontonummer|Zahlung|Kalender|Termin|XRechnung|USt|Betrag|Datum)\b/;

it('people keep their names', () => {
  for (const n of ['Mai', 'Mia', 'Ben', 'Lena']) expect(viText(n)).toBe(n);
  expect(viText('Hallo Mai,')).toBe('Xin chào Mai,');
});

it('translates a script text that follows short literals', () => {
  expect(viHtml(`<script>x = ' <a href="' + u + '">' + 'In Kalender eintragen' + '</a>';</script>`)).toContain(`'Thêm vào lịch'`);
});

it('industry calendars can be booked the same day and ask for a phone number', () => {
  const cals = INDUSTRY_PACKS.flatMap((p) => p.snapshot.calendars);
  expect(cals.length).toBeGreaterThan(0);
  for (const c of cals) {
    expect(c.min_notice).toBeLessThanOrEqual(24); // hours
    expect(c.settings.ask_phone).toBe(true);
  }
});

it('finalising warns without German law', () => {
  const party = { name: '', address: '', postal_code: '', city: '', vat_id: '', tax_number: '' };
  const { warnings } = checkCompliance({ kind: 'invoice', tax_mode: 'standard', tax_note: '', items: [{ name: 'A', qty: 1, price_cents: 55_000_000, tax_rate: 8 }], total_cents: 59_400_000, seller: party, buyer: party, inv_type: 'standard' } as any);
  expect(warnings).toHaveLength(3);
  const web = { ...webServer, ...webExtra } as Record<string, string>; // the app shows them through its own dictionary
  for (const w of warnings) for (const shown of [viText(w), web[w] ?? w]) expect(shown).not.toMatch(/§|UStG|€|PLZ|Absender/);
});

it('the local day is not the UTC day', () => {
  expect(localYmd(new Date(2026, 11, 26, 1, 0))).toBe('2026-12-26');
  expect(localYmd(new Date(2026, 11, 26, 23, 59))).toBe('2026-12-26');
  expect(localYmd('')).toBe('');
});

describe('an invoice to a customer called Mai', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
  });
  afterAll(async () => t.close());

  it('mail and page are Vietnamese', async () => {
    const c = await t.api.post('/api/contacts', { first_name: 'Mai', email: 'mai@example.com' });
    const inv = await t.api.post('/api/invoices', { contact_id: c.data.id, items: [{ name: 'Massage', qty: 1, price_cents: 55_000_000, tax_rate: 8, unit: 'C62' }] });
    const sent = await t.api.post(`/api/invoices/${inv.data.id}/send`, {});
    expect(sent.status).toBe(200);
    const mail = t.app.db.get<any>(`SELECT * FROM messages WHERE contact_id = ? ORDER BY created_at DESC LIMIT 1`, c.data.id)!;
    const text = `${mail.subject}\n${mail.body}`;
    expect(text).toContain('Xin chào Mai,');
    expect(text.replace(/https?:\S+/g, '')).not.toMatch(GERMAN);
    const pdf = await fetch(`${t.base}/i/${sent.data.public_token}/pdf`);
    expect(pdf.headers.get('content-disposition')).toContain('filename="hoa-don-');
    const html = await (await fetch(`${t.base}/i/${sent.data.public_token}`)).text();
    const page = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '\n');
    expect(page).toContain('Mai');
    expect(page.split('\n').filter((l) => GERMAN.test(l))).toEqual([]);
  });
});
