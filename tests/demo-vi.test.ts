import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { seedDemo } from '../server/services/demo-seed.js';
import { localizeBody, localizeString } from '../server/services/demo-seed-vi.js';

/** AI Funnel (V11): the demo in Vietnamese – names, places, texts and money in đồng (services/demo-seed-vi.ts). */
describe('Vietnamese demo', () => {
  const before = process.env.PGHL_SERVER_LANG;
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let seed: Awaited<ReturnType<typeof seedDemo>>;
  const n = (sql: string, ...p: any[]) => Number(t.app.db.get<any>(sql, ...p)?.n ?? 0);

  beforeAll(async () => {
    process.env.PGHL_SERVER_LANG = 'vi';
    t = await startTestApp();
    seed = await seedDemo(t.app, {});
    console.info(`[demo vi] ${seed.ok} calls, ${seed.failed.length} failed${seed.failed.length ? `\n${seed.failed.slice(0, 40).join('\n')}` : ''}`);
  }, 240_000);
  afterAll(async () => {
    process.env.PGHL_SERVER_LANG = before;
    await t?.close();
  });

  it('converts texts, names and amounts', () => {
    expect(localizeString('Elektro Meyer')).toBe('Điện Minh Phát');
    expect(localizeBody({ name: 'Wallbox', price_cents: 89000, value: 1890, currency: 'EUR', status: 'offen' })).toEqual({ name: 'Wallbox', price_cents: 2_225_000_000, value: 47_250_000, currency: 'VND', status: 'offen' });
  });

  it('builds the demo in Vietnamese', () => {
    expect(seed.failed.length).toBeLessThan(20);
    expect(seed.locations.map((l) => l.name)).toEqual(expect.arrayContaining(['Bắc Quang Digital', 'Điện Minh Phát', 'Phòng khám Ánh Dương']));
    expect(n(`SELECT COUNT(*) n FROM contacts WHERE first_name IN ('Lan','Minh','Mai','Phúc','Hằng','Long','Ngọc')`)).toBeGreaterThan(20);
    // the last pass: what reached the database past the API
    expect(n(`SELECT COUNT(*) n FROM messages WHERE subject = 'Re: Hỏi về báo giá'`)).toBeGreaterThan(0);
    expect(n(`SELECT COUNT(*) n FROM products WHERE name = 'Bảo trì (hằng tháng)'`)).toBe(1);
    expect(n(`SELECT COUNT(*) n FROM canvas_boards`)).toBeGreaterThan(3);
    expect(n(`SELECT COUNT(*) n FROM invoices WHERE currency = 'EUR'`)).toBe(0);
    expect(n(`SELECT COUNT(*) n FROM invoices WHERE currency = 'VND'`)).toBeGreaterThan(10);
    expect(n(`SELECT COUNT(*) n FROM locations WHERE timezone = 'Asia/Ho_Chi_Minh'`)).toBeGreaterThanOrEqual(5);
  });
});
