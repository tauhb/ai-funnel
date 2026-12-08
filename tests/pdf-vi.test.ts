import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installPdfFonts } from '../server/i18n/pdf-fonts.js';
import { Page, pdfOf } from '../server/services/creator-pdf.js';
import { invoicePdf } from '../server/services/invoice-pdf.js';
import { setUnicodeFonts, unicodeFonts } from '../server/services/pdf-ufont.js';
import { textWidth } from '../server/services/canvas-text.js';
import { doc } from './invoice-fixtures.js';

/** AI Funnel: Vietnamese PDFs – embedded Be Vietnam Pro (server/i18n/pdf-fonts.ts, server/services/pdf-ufont.ts). */
describe('Vietnamese PDFs', () => {
  const before = process.env.PGHL_SERVER_LANG;
  beforeAll(async () => {
    process.env.PGHL_SERVER_LANG = 'vi';
    await installPdfFonts(true);
  });
  afterAll(() => {
    setUnicodeFonts(null);
    process.env.PGHL_SERVER_LANG = before;
  });

  it('embeds the font, writes glyph ids and maps them back to Unicode (copy and search work)', () => {
    expect(unicodeFonts()).not.toBeNull();
    const p = new Page();
    p.text(40, 40, 'Hóa đơn – Cảm ơn quý khách! Đặng Thị Ệ', 14, { bold: true });
    p.text(40, 80, 'Tổng cộng: 1.500.000 ₫', 11);
    const pdf = Buffer.from(pdfOf([p], { title: 'Hóa đơn' })).toString('latin1');
    expect(pdf).toContain('/Subtype /Type0');
    expect(pdf).toContain('/BaseFont /BeVietnamPro-Bold');
    expect(pdf).toContain('/FontFile2');
    expect(pdf).toContain('<1ec6>'); // Ệ in the ToUnicode map
    expect(pdf).toContain('<20ab>'); // ₫
    expect(pdf).toContain('/Title <FEFF'); // the title as UTF-16
    expect(pdf).not.toMatch(/\(Hóa|\?\?/);
  });

  it('measures with the font itself', () => {
    expect(textWidth('Việt Nam', 10)).toBeGreaterThan(0);
    expect(textWidth('Việt Nam', 10, true)).toBeGreaterThan(textWidth('Việt Nam', 10));
  });

  it('prints a whole invoice in Vietnamese', () => {
    const pdf = invoicePdf(doc({ currency: 'VND', items: [{ name: 'Gói tư vấn chiến lược', qty: 2, price_cents: 1_500_000_00, tax_rate: 10 }] }));
    if (process.env.PDF_VI_OUT) writeFileSync(process.env.PDF_VI_OUT, pdf);
    const s = pdf.toString('latin1');
    expect(s).toContain('/BaseFont /BeVietnamPro-Regular');
    expect(s).not.toContain('/BaseFont /Helvetica');
  });
});
