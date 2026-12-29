import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { viText } from '../server/i18n/vi.js';

/** AI Funnel: messages of several lines (e-mails to customers) are Vietnamese as a whole, with their line breaks. */
const GERMAN = /[äöüÄÖÜß„]|\b(der|die|das|dein|deine|ist|sind|und|oder|nicht|mit|Hallo|Viele|hier|bei|Uhr|Ihr|Ihre|Sie|wir|Danke|Zur|Zum|Versand|Sendung\w*|Termin\w*|Gutschein\w*|Ort|weitere)\b/;

const MAILS: Record<string, string> = {
  'shipped, carrier and number': 'Hallo Mai,\n\ndeine Bestellung 1001 ist unterwegs.\nVersand mit GHN, Sendungsnummer: LX12\nSendung verfolgen: https://ghn.vn/x\n\nBestellstatus: https://a.vn/o/1\n\nViele Grüße\nTiệm Mộc',
  'shipped, number only': 'Hallo Mai,\n\ndeine Bestellung 1001 ist unterwegs.\nSendungsnummer: LX12\n\nBestellstatus: https://a.vn/o/1\n\nViele Grüße\nTiệm Mộc',
  'shipped, nothing known': 'Hallo Mai,\n\ndeine Bestellung 1001 ist unterwegs.\n\nBestellstatus: https://a.vn/o/1\n\nViele Grüße\nTiệm Mộc',
  'gift card': 'Hallo Lan,\n\nMai schenkt dir einen Gutschein über 500.000 ₫ für Tiệm Mộc.\n\n„Chúc mừng sinh nhật“\n\nGutscheincode: ABCD\nGültig bis: 31/12/2027\n\nDu kannst ihn im Online-Shop, auf Rechnungen und bei Terminbuchungen einlösen.\n\nViele Grüße\nTiệm Mộc',
  tickets: 'Hallo Mai,\n\ndeine Tickets für „Workshop phối đồ“ am 05/01/2027 19:00 Uhr (Hà Nội):\n\n- Vé thường: https://a.vn/t/1 (Code X1)\n\nAlle Tickets mit QR-Code: https://a.vn/o/1\nZeig beim Einlass den QR-Code oder den Code.\n\nViele Grüße\nTiệm Mộc',
  'appointment moved': 'Hallo,\n\ndein Termin findet jetzt am 05/01/2027 19:00 (Asia/Ho_Chi_Minh) statt.\n\nTermin verwalten: https://a.vn/book/manage/x',
  'invited as a guest': 'Hallo,\n\ndu bist zu einem Termin bei Tiệm Mộc eingeladen:\n\nTư vấn may đo\n05/01/2027 19:00 Uhr\nOrt/Link: 12 Hàng Gai\n\nDie Kalenderdatei zum Eintragen hängt an. Wenn du diesen Termin nicht erwartest, kannst du diese E-Mail einfach ignorieren.\n\nViele Grüße\nTiệm Mộc',
  'series booked': 'Hallo Mai,\n\ndeine Terminserie ist gebucht: „Tư vấn may đo“, hằng tuần (T3), 10× um 19:00 Uhr (Asia/Ho_Chi_Minh).\n\nDie nächsten Termine:\n- 05/01/2027 19:00\n- 12/01/2027 19:00\n\nJeden Termin kannst du einzeln verwalten oder absagen – der Link steht in der Erinnerung vor dem Termin.\nNächster Termin: https://a.vn/book/manage/x\n\nTiệm Mộc',
  'series cancelled': 'Hallo Mai,\n\ndeine Terminserie „Tư vấn may đo“ ist ab dem 05/01/2027 abgesagt.\n\nEinen neuen Termin findest du hier: https://a.vn/book/tu-van\n\nTiệm Mộc',
  'community digest': 'Hallo Mai,\n\ndas ist neu in der Community:\n\n• Lan đã trả lời bạn\n  https://a.vn/1\n…und 3 weitere.\n\nAlle Benachrichtigungen: https://a.vn/p/community/notifications\nDiese Zusammenfassung abbestellen: https://a.vn/p/community/profile\n\nTiệm Mộc',
  'partner login': 'Hallo Mai,\n\nhier ist dein Login-Link für das Partnerprogramm „Đại lý“:\nhttps://a.vn/x\n\nDer Link gilt 30 Minuten und funktioniert genau einmal.\n\nTiệm Mộc',
  'contract signed by all': 'Hallo Mai,\n\n„Hợp đồng may“ ist jetzt von allen unterschrieben. Hier kannst du den Vertrag mit allen Unterschriften ansehen und als PDF speichern:\nhttps://a.vn/x\n\nViele Grüße\nTiệm Mộc',
  'quote signed': 'Hallo Mai,\n\nvielen Dank für Ihren Auftrag. Ihre unterschriebene Kopie finden Sie hier:\nhttps://a.vn/x\n\nViele Grüße\nTiệm Mộc',
  'homework checked': 'Hallo Mai,\n\ndeine Abgabe zu „Bài 1“ wurde geprüft: Bestanden\n\nZur Lektion: https://a.vn/p/c/khoa/bai\n\nTiệm Mộc',
};

describe('customer e-mails in Vietnamese', () => {
  const before = process.env.PGHL_SERVER_LANG;
  beforeAll(() => void (process.env.PGHL_SERVER_LANG = 'vi'));
  afterAll(() => void (before === undefined ? delete process.env.PGHL_SERVER_LANG : (process.env.PGHL_SERVER_LANG = before)));

  it.each(Object.entries(MAILS))('%s', (_name, de) => {
    const vi = viText(de);
    expect(vi.replace(/https:\S+/g, '').match(GERMAN)?.[0], vi).toBeUndefined();
    // the same paragraphs, no stray spaces at the start of a line (the digest's links are indented)
    expect(vi.split(/\n\n/).length, vi).toBe(de.split(/\n\n/).length);
    expect(vi).not.toMatch(/\n (?! )/);
    for (const link of de.match(/https:\S+/g) ?? []) expect(vi).toContain(link);
  });

  it('keeps what the shop wrote itself', () => {
    const own = 'Chào Mai,\n\nShop đã nhận đơn 1001.\n\nTiệm Mộc';
    expect(viText(own)).toBe(own);
    const german = 'Hallo Mai,\n\nmorgen kommt der Schneider vorbei.\n\nTiệm Mộc';
    expect(viText(german)).toContain('morgen kommt der Schneider vorbei.');
  });

  it('a customer called Mi, Sa or An keeps the name', () => {
    for (const n of ['Mi', 'Sa', 'An', 'Di', 'So', 'Du']) expect(viText(MAILS['shipped, nothing known'].replace('Mai', n))).toMatch(new RegExp(`^Xin chào ${n},`));
  });

  it('is quick on a long message that is none of the app’s own', () => {
    viText('a\nb c');
    const long = 'Hallo Mai,\n\n' + 'ich komme um 10 Uhr, danach essen wir.\n'.repeat(90);
    const t = performance.now();
    viText(long);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});
