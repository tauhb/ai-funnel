import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aiLanguageNote, aiLanguageRule, serverLang, viActive, viHtml, viText } from '../server/i18n/vi.js';

/** AI Funnel: the server's Vietnamese (server/i18n/vi.ts). The other tests run with PGHL_SERVER_LANG=de (vitest.config.ts). */
describe('server Vietnamese', () => {
  const before = process.env.PGHL_SERVER_LANG;
  beforeEach(() => {
    process.env.PGHL_SERVER_LANG = 'de';
  });
  afterEach(() => {
    process.env.PGHL_SERVER_LANG = before;
  });

  it('is off for German, on for Vietnamese', () => {
    expect(viActive()).toBe(false);
    expect(viText('Ungültiger API-Schlüssel')).toBe('Ungültiger API-Schlüssel');
    process.env.PGHL_SERVER_LANG = 'vi';
    expect(serverLang()).toBe('vi');
    expect(viText('Ungültiger API-Schlüssel')).toBe('Khóa API không hợp lệ');
    expect(aiLanguageRule()).toMatch(/Vietnamesisch/);
    expect(aiLanguageNote()).toMatch(/Vietnamesisch/);
    process.env.PGHL_SERVER_LANG = 'de';
    expect(aiLanguageNote()).toBe('');
  });

  it('translates exact texts, templates and line by line, and leaves unknown texts alone', () => {
    expect(viText('Ungültiger API-Schlüssel', true)).toBe('Khóa API không hợp lệ');
    expect(viText('Betreff ist zu lang', true)).toMatch(/quá dài$/);
    expect(viText('Bitte deinen Namen angeben.\nUngültiger API-Schlüssel', true)).toBe('Vui lòng nhập tên của bạn.\nKhóa API không hợp lệ');
    expect(viText('Xin chào Lan, hẹn gặp lại!', true)).toBe('Xin chào Lan, hẹn gặp lại!');
  });

  it('translates texts and UI attributes of a page, inline script literals and JSON settings – not code or user input areas', () => {
    process.env.PGHL_SERVER_LANG = 'vi';
    const html =
      '<html><head><title>Ungültiger API-Schlüssel</title></head><body><p class="x"> Bitte deinen Namen angeben. </p>' +
      '<input placeholder="Bitte deinen Namen angeben." value="Ungültiger API-Schlüssel">' +
      '<textarea>Ungültiger API-Schlüssel</textarea>' +
      "<script>var m = 'Ungültiger API-Schlüssel'; var k = 'Ungültiger API-Schlüssel'.length;</script>" +
      '<script type="application/json" id="cfg">{"label":"Bitte deinen Namen angeben.","slug":"abc"}</script></body></html>';
    const out = viHtml(html);
    expect(out).toContain('<title>Khóa API không hợp lệ</title>');
    expect(out).toContain('<p class="x"> Vui lòng nhập tên của bạn. </p>');
    expect(out).toContain('placeholder="Vui lòng nhập tên của bạn."');
    expect(out).toContain('value="Ungültiger API-Schlüssel"'); // a field's value is data
    expect(out).toContain('<textarea>Ungültiger API-Schlüssel</textarea>');
    expect(out).toContain("var m = 'Khóa API không hợp lệ'");
    expect(out).toContain('"label":"Vui lòng nhập tên của bạn."');
    expect(out).toContain('"slug":"abc"');
  });

  it('leaves the schema.org names of JSON-LD alone (a help-center article stays "@type": "Article")', () => {
    const out = viHtml('<script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"Hilfe-Center"}</script><button>👍 Ja</button>', true);
    expect(out).toContain('"@type":"Article"');
    expect(out).toContain('"headline":"Trung tâm trợ giúp"');
    expect(out).toContain('👍 Có');
  });

  it('keeps entities and markup intact', () => {
    expect(viHtml('<b>a &amp; b</b><a href="/x?a=1&amp;b=2">Ungültiger API-Schlüssel</a>', true)).toBe('<b>a &amp; b</b><a href="/x?a=1&amp;b=2">Khóa API không hợp lệ</a>');
  });

  it('turns the German date format of a page into the Vietnamese one', () => {
    expect(viHtml('<html lang="de"><body><script>d.toLocaleDateString(\'de-DE\', o); n.toLocaleString("de-DE")</script></body></html>', true)).toBe('<html lang="vi"><body><script>d.toLocaleDateString(\'vi-VN\', o); n.toLocaleString("vi-VN")</script></body></html>');
  });
});
