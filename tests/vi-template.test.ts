import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render } from '../server/core/template';
import { DEFAULT_CONFIRMATION_BODY } from '../server/services/webinar-model';
import { formSpec } from '../server/services/site-templates';
import { changeLabel } from '../server/services/undo-journal';
import { viText } from '../server/i18n/vi';

/** AI Funnel: the app's own German message templates go out in Vietnamese, with their line breaks. */
describe('message templates in Vietnamese', () => {
  const before = process.env.PGHL_SERVER_LANG;
  beforeAll(() => void (process.env.PGHL_SERVER_LANG = 'vi'));
  afterAll(() => void (before === undefined ? delete process.env.PGHL_SERVER_LANG : (process.env.PGHL_SERVER_LANG = before)));

  it('translates a whole template before filling it', () => {
    const out = render(DEFAULT_CONFIRMATION_BODY, { contact: { first_name: 'Ngọc' }, webinar: { title: 'Da đẹp' }, session: { start_text: '20:00 05/12' }, join_url: 'https://a/j', ics_url: 'https://a/i', cancel_url: 'https://a/c', location: { name: 'Spa Ánh Dương' } });
    expect(out).toMatch(/^Xin chào Ngọc,\n\n/);
    expect(out).toContain('\nhttps://a/j\n');
    expect(out).toMatch(/\n\nSpa Ánh Dương$/);
    expect(out).not.toMatch(/\b(du|bist|und|für)\b/);
  });

  it('leaves what people wrote alone', () => {
    expect(render('Hallo {{contact.first_name}}, bis morgen!', { contact: { first_name: 'An' } })).toBe('Hallo An, bis morgen!');
  });
});

/** AI Funnel: what the app writes down itself (a template's form, the undo toast) is Vietnamese, not German with a Vietnamese verb. */
describe('generated names in Vietnamese', () => {
  const before = process.env.PGHL_SERVER_LANG;
  beforeAll(() => void (process.env.PGHL_SERVER_LANG = 'vi'));
  afterAll(() => void (before === undefined ? delete process.env.PGHL_SERVER_LANG : (process.env.PGHL_SERVER_LANG = before)));

  it('a template creates its form in Vietnamese', () => {
    const f = formSpec('registration', 'Webinar A');
    expect(f.name).toBe('Webinar A – Đăng ký');
    expect(f.fields.map((x) => x.label)).toEqual(['Tên', 'E-Mail', 'Tôi đồng ý cho xử lý dữ liệu của mình theo chính sách quyền riêng tư.']);
    expect(f.settings.submit_text).toBe('Đăng ký miễn phí');
    expect(formSpec(undefined, 'Spa B').name).toBe('Spa B – Liên hệ');
    expect(viText('Meine Firma')).toBe('Công ty của tôi');
    expect(viText('Kontakt angelegt (manuell)')).toBe('Đã tạo khách hàng (nhập tay)');
  });

  it('the undo journal names changes verb first', () => {
    expect(changeLabel('Formular „Webinar A – Đăng ký“', 'geändert')).toBe('Đã thay đổi biểu mẫu “Webinar A – Đăng ký”');
    expect(changeLabel('Seite „Đăng ký“', 'gelöscht')).toBe('Đã xóa trang “Đăng ký”');
    expect(changeLabel('Kontakt „An“', 'Tags geändert')).toBe('Đã đổi thẻ liên hệ “An”');
    expect(changeLabel('Deal „Gói HIFU“', 'als gewonnen markiert')).toBe('Đã đánh dấu thắng cơ hội “Gói HIFU”');
    expect(changeLabel('Deal „Gói HIFU“', '→ Stufe „Gửi báo giá“')).toBe('Đã chuyển cơ hội “Gói HIFU” sang giai đoạn “Gửi báo giá”');
  });

  it('stays German where the server speaks German', () => {
    process.env.PGHL_SERVER_LANG = 'de';
    try {
      expect(changeLabel('Seite „Start“', 'gelöscht')).toBe('Seite „Start“ gelöscht');
      expect(formSpec('registration', 'W').name).toBe('W – Anmeldung');
    } finally {
      process.env.PGHL_SERVER_LANG = 'vi';
    }
  });
});
