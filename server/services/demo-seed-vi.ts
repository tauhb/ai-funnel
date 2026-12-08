import { viActive, viText } from '../i18n/vi.js';
import { localizeWith } from '../i18n/content-core.js';
import { viContent } from '../i18n/content.js';
import { FIRST, LAST, PLANS } from './demo-seed-data.js';
import { JSON_COLUMNS, WORDS, WORD_COLUMNS } from './demo-words-vi.js';

/**
 * AI Funnel (V11): the demo in Vietnamese. Upstream's demo (services/demo-seed*.ts) is a German world – Berlin addresses,
 * German names, euro prices. For a Vietnamese instance the seed turns it into a Vietnamese one without touching the seed files:
 *
 *  - localizeSeedData() once before seeding: Vietnamese first and last names, sub-account names and addresses, every text of
 *    the plans through the Vietnamese dictionary (server/i18n/vi.ts), money in đồng;
 *  - localizeBody() for every API call of the seed: the same for texts and amounts built on the way.
 *
 * Money: one euro is counted as 25.000 ₫ – for whole euros (a deal's `value`) and cents (`*_cents`) alike, rounded to a
 * clean amount.
 */

export const EUR_TO_VND = 25_000;

const VI_FIRST = ['Lan', 'Minh', 'Mai', 'Phúc', 'Hằng', 'Long', 'Ngọc', 'Phong', 'Thảo', 'Nam', 'Hương', 'Khoa', 'Chi', 'Đức', 'Linh', 'Huy', 'An', 'Bảo', 'Trang', 'Tùng', 'Vy', 'Dũng', 'Hà', 'Quân', 'Yến', 'Tuấn', 'Nhung', 'Sơn', 'Thu', 'Hải', 'Loan', 'Trung', 'My', 'Kiên', 'Oanh', 'Thắng', 'Quỳnh', 'Việt', 'Hiền', 'Tâm'];
const VI_LAST = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Đào', 'Đinh', 'Mai', 'Trịnh', 'Lương', 'Tạ', 'Cao', 'Lâm', 'Chu', 'Kiều', 'La', 'Thái', 'Tô', 'Hà', 'Quách', 'Vương', 'Tăng', 'Châu', 'Mạc', 'Từ', 'Lưu', 'Văn', 'Phùng', 'Doãn'];

/** The demo's sub-accounts and other fixed names, German → Vietnamese (also replaced inside sentences). */
const NAMES: [string, string][] = [
  ['Nordlicht Digital', 'Bắc Quang Digital'],
  ['Praxis Sonnenweg', 'Phòng khám Ánh Dương'],
  ['Elektro Meyer', 'Điện Minh Phát'],
  ['FitWerk Coaching', 'FitViet Coaching'],
  ['FitWerk', 'FitViet'],
  ['Taktwerk Software', 'Nhịp Việc Software'],
  ['Taktwerk', 'Nhịp Việc'],
  ['Bäckerei Morgenrot', 'Tiệm bánh Bình Minh'],
  ['Holzwerk Brandt GmbH', 'Xưởng gỗ Thành Đạt'],
  ['Kanzlei Seidel & Partner', 'Văn phòng Luật Sài Gòn & Cộng sự'],
  ['Café Sonnendeck', 'Cà phê Sân Thượng'],
  ['Pflegedienst Lichtblick', 'Dịch vụ chăm sóc Hy Vọng'],
];
const ADDRESSES: Record<string, string> = {
  'Lindenallee 12, 10115 Berlin': '12 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
  'Sonnenweg 4, 80331 München': '4 Trần Hưng Đạo, Hoàn Kiếm, Hà Nội',
  'Werkstattweg 7, 30159 Hannover': '7 Lê Duẩn, Hải Châu, Đà Nẵng',
  'Hafenstraße 8, 20457 Hamburg': '8 Võ Văn Kiệt, Quận 1, TP. Hồ Chí Minh',
  'Speicherstraße 21, 04109 Leipzig': '21 Láng Hạ, Đống Đa, Hà Nội',
};
const CITIES: [string, string][] = [
  ['Berlin', 'TP. Hồ Chí Minh'],
  ['München', 'Hà Nội'],
  ['Hamburg', 'TP. Hồ Chí Minh'],
  ['Hannover', 'Đà Nẵng'],
  ['Leipzig', 'Hà Nội'],
  ['Potsdam', 'Biên Hòa'],
  ['Köln', 'Hải Phòng'],
  ['Frankfurt', 'Cần Thơ'],
];

/** Names left inside texts the dictionary has translated. */
const LATE: [string, string][] = [
  ["für Küche, Service und Lager. Jetzt in der Warteliste eintragen!", "cho bếp, phục vụ và kho. Đăng ký danh sách chờ ngay!"],
  ["Neu in Nhịp Việc", "Có gì mới ở Nhịp Việc"],
  ["Notdienst am Sonntag kam innerhalb einer Stunde. Fairer Preis.", "Chủ nhật gọi cứu hộ mà chưa đến một giờ đã có người. Giá hợp lý."],
  ["Feature-Wunsch", "Góp ý tính năng"],
  ["Schichtgruppen", "Nhóm ca làm"],
  ["Erledigt: Mittwoch 18 Uhr, Raum 2. Bis dann!", "Đã đổi: 18 giờ thứ Tư, phòng 2. Hẹn gặp bạn!"],
  ["Warteliste Nhịp Việc", "Danh sách chờ Nhịp Việc"],
  ["Quelle ist ", "Nguồn là "],
  ["Erfundener Demo-Inhalt", "Nội dung demo minh họa"],
  ["zu jeder Übung gibt es eine gelenkschonende Variante. Bei akuten Beschwerden sprich bitte vorher kurz mit deinem Ar", "bài nào cũng có bản nhẹ cho khớp. Nếu đang đau nhiều thì bạn hỏi bác sĩ trước nh"],
  ["der Wechselrichter ist speicherfähig – ein Speicher lässt sich jederzeit nachrüsten. Die Anmeldung übernehmen wir; der Netzbetreiber braucht erfahrungsgemäß drei bis sechs Wochen. Die Montage wäre ab KW 49 möglich.", "biến tần hỗ trợ pin lưu trữ – lúc nào cũng lắp thêm được. Bên em lo thủ tục; điện lực thường cần ba đến sáu tuần. Có thể lắp đặt từ đầu tháng 12."],
  ["super, dass du dabei warst! Drei Einheiten à 30–40 Minuten reichen am Anfang völlig – wir bauen den Plan um deine Schichten herum. Magst du einen kostenlosen Strategie-Call buchen?", "thật vui vì bạn đã tham gia! Lúc đầu chỉ cần ba buổi, mỗi buổi 30–40 phút – mình sẽ xếp lịch theo ca của bạn. Bạn muốn đặt một cuộc gọi tư vấn miễn phí không?"],
  ["schade, dass ihr geht – danke für das Vertrauen! Die Kündigung ist bestätigt. Euer Zugang bleibt bis zum Monatsende aktiv, danach könnt ihr 90 Tage lang alle Daten exportieren.", "rất tiếc khi phải chia tay – cảm ơn anh chị đã tin tưởng! Yêu cầu hủy đã được xác nhận. Tài khoản của anh chị vẫn dùng được đến cuối tháng, sau đó có 90 ngày để xuất toàn bộ dữ liệu."],
  ["wir haben uns den Entwurf der Startseite angesehen – grundsätzlich super! Zwei Punkte: Das Foto oben wirkt etwas dunkel, und könnten die Öffnungszeiten weiter nach oben?", "bên mình đã xem bản nháp trang chủ – nhìn chung rất ổn! Có hai điểm: ảnh phía trên hơi tối, và có thể đưa giờ mở cửa lên cao hơn không?"],
  ["Für die Cloud schließen wir mit dir einen Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO. Du bekommst ihn bei Abschluss bzw. auf Anfrage über das Support-Formular.", "Với bản Cloud, chúng tôi ký với bạn thỏa thuận xử lý dữ liệu. Bạn nhận được khi đăng ký hoặc khi yêu cầu qua biểu mẫu hỗ trợ."],
  ["danke für das Angebot über die 9,8-kWp-Anlage. Zwei Fragen: Lässt sich ein Speicher später nachrüsten, und wie lange dauert die Anmeldung beim Netzbetreiber?", "cảm ơn báo giá hệ thống 9,8 kWp. Tôi có hai câu hỏi: sau này có lắp thêm pin lưu trữ được không, và thủ tục với điện lực mất bao lâu?"],
  ["danke für das schnelle Feedback! Wir hellen das Bild auf und setzen die Öffnungszeiten direkt unter die Überschrift. Die neue Version kommt bis Donnerstag.", "cảm ơn bạn đã góp ý nhanh! Bên mình sẽ làm sáng ảnh và đặt giờ mở cửa ngay dưới tiêu đề. Bản mới sẽ có trước thứ Năm."],
  ["sehr gern! Wir können Ihnen dienstags und donnerstags jeweils 17:30 Uhr anbieten, Start nächste Woche. Bitte bringen Sie das Rezept und ein Handtuch mit.", "dạ được ạ! Bên em có lịch 17:30 thứ Ba và thứ Năm, bắt đầu từ tuần sau. Anh chị nhớ mang theo giấy chỉ định và khăn nhé."],
  ["Ich war bei der Masterclass und überlege, das 1:1-Coaching zu buchen. Wie viel Zeit pro Woche muss ich einplanen? Ich arbeite Vollzeit im Schichtdienst.", "Mình đã dự masterclass và đang cân nhắc coaching 1:1. Mỗi tuần cần dành bao nhiêu thời gian? Mình làm toàn thời gian theo ca."],
  ["das schaffen wir! Ein Set mit 250 g Kaffee, Karte und Schleife kostet 14,90 € netto, ab 30 Stück 12,90 €. Ich schicke dir ein Angebot mit Musterbild.", "bên mình làm kịp! Một bộ gồm 250 g cà phê, thiệp và nơ giá 370.000 đ, từ 30 bộ còn 320.000 đ. Mình sẽ gửi bạn báo giá kèm ảnh mẫu."],
  ["ich habe ein Rezept über sechsmal Krankengymnastik (Lendenwirbelsäule) bekommen. Haben Sie in den nächsten zwei Wochen Termine, gern ab 17 Uhr?", "tôi được chỉ định sáu buổi vật lý trị liệu (thắt lưng). Hai tuần tới phòng khám còn lịch không, tốt nhất là sau 17 giờ?"],
  ["Bitte alle Geräte im betroffenen Kreis ausstecken und es noch einmal versuchen. Wenn es nicht klappt: Kollege Tuấn ist um 15:30 Uhr bei Ihnen.", "Anh chị rút hết thiết bị ở mạch bị lỗi rồi thử lại giúp em. Nếu vẫn không được, anh Tuấn sẽ có mặt lúc 15:30."],
  ["Double-Opt-in mit Nachweis, Einwilligungs-Protokoll, Datenexport und Löschung je Kontakt, Aufbewahrungsfristen, Protokoll aller Änderungen.", "Xác nhận hai bước có bằng chứng, nhật ký đồng ý, xuất và xóa dữ liệu theo từng khách, thời hạn lưu trữ, nhật ký mọi thay đổi."],
  ["wir testen gerade und wollen 46 Mitarbeitende per CSV importieren. Bei Namen mit Umlauten bricht der Import ab. Habt ihr einen Tipp?", "bên mình đang dùng thử và muốn nhập 46 nhân viên bằng CSV. Tên có dấu thì bị dừng khi nhập. Bạn có cách nào không?"],
  ["Name, Kategorie, Öffnungszeiten und Fotos: So füllst du das Profil vollständig aus – und warum Aktualität mehr zählt als Perfektion.", "Tên, danh mục, giờ mở cửa và hình ảnh: cách điền hồ sơ đầy đủ – và vì sao cập nhật thường xuyên quan trọng hơn hoàn hảo."],
  ["anbei die Texte für den Dezember-Newsletter. Wenn bis Mittwoch nichts dagegen spricht, planen wir den Versand für Donnerstag 9 Uhr.", "gửi bạn nội dung bản tin tháng 12. Nếu đến thứ Tư không có gì thay đổi, bên mình sẽ gửi lúc 9 giờ thứ Năm."],
  ["Bitte vor dem Veröffentlichen prüfen: Netto oder brutto, Jahresrabatt, Kündigungsfrist – so, wie es auf deiner Preisseite steht.", "Kiểm tra trước khi đăng: giá đã gồm thuế hay chưa, giảm giá theo năm, thời hạn hủy – đúng như trên trang bảng giá của bạn."],
  ["Cloud: auf Servern in der EU (bitte den konkreten Anbieter und Standort hier eintragen). Self-Hosting: dort, wo du betreibst.", "Cloud: trên máy chủ của nhà cung cấp (điền tên và vị trí tại đây). Tự lưu trữ: tại nơi bạn vận hành."],
  ["Ein bundesweites Programm gibt es gerade nicht, aber einige Stadtwerke zahlen Zuschüsse. Wir prüfen das gern beim Vor-Or", "Hiện chưa có chương trình hỗ trợ toàn quốc, nhưng một số địa phương có. Bên em sẽ kiểm tra giúp khi đến khả"],
  ["Ja – zu jeder Übung gibt es eine gelenkschonende Variante. Bei akuten Beschwerden sprich bitte vorher kurz mit deinem Ar", "Được ạ, bài nào cũng có bản nhẹ cho khớp. Nếu đang đau nhiều thì bạn hỏi bác sĩ trước nh"],
  ["danke für deine Nachricht! Ich habe mir das angesehen und kümmere mich darum – du bekommst gleich eine Rückmeldung.", "cảm ơn bạn đã nhắn! Mình đã xem và đang xử lý – sẽ phản hồi bạn ngay."],
  ["oh, das tut uns leid! Wir schicken dir heute eine neue Packung ganze Bohnen – die gemahlene darfst du behalten.", "ôi, bên mình xin lỗi nhé! Hôm nay bên mình gửi bạn gói hạt nguyên mới – gói đã xay bạn cứ giữ lại."],
  ["schade, dass ihr geht – danke für das Vertrauen! Die Kündigung ist bestätigt. Euer Zugang bleibt bis zum Mona", "rất tiếc khi phải chia tay – cảm ơn anh chị đã tin tưởng! Yêu cầu hủy đã được xác nhận. Tài khoản của anh chị vẫn dùng được đến cuối thán"],
  ["Jeden Termin kannst du einzeln verwalten oder absagen – der Link steht in der Erinnerung vor dem Termin.", "Bạn có thể quản lý hoặc hủy từng buổi – đường dẫn nằm trong tin nhắc trước mỗi buổi."],
  ["wir bräuchten 40 Geschenksets mit Kaffee und Karte bis zum 15.12. Ist das machbar und was kostet das?", "bên mình cần 40 bộ quà cà phê kèm thiệp trước ngày 15/12. Có kịp không và giá bao nhiêu?"],
  ["Neu in Nhịp Việc 2.0: Schichtgruppen für Küche, Service und Lager. Jetzt in der Warteliste eintragen!", "Có gì mới ở Nhịp Việc 2.0: nhóm ca cho bếp, phục vụ và kho. Đăng ký danh sách chờ ngay!"],
  ["als ganze Bohne bestellt, bekommen habe ich ihn gemahlen für Filter. Kann man das tauschen?", "dạng hạt nguyên nhưng lại nhận được loại xay cho phin. Có đổi được không?"],
  ["wir haben unseren Standort geschlossen und möchten Nhịp Việc zum Monatsende kündigen.", "bên mình đã đóng cửa cơ sở và muốn hủy Nhịp Việc vào cuối tháng."],
  ["Zwischen {{location.name}} und {{contact.first_name}} {{contact.last_name}}.", "Giữa {{location.name}} và {{contact.first_name}} {{contact.last_name}}."],
  [" ist live! 🥐 Schneller, mobil optimiert und mit Online-Vorbestellung.", " đã lên sóng! 🥐 Nhanh hơn, tối ưu điện thoại và đặt trước online."],
  ["Deine Testphase habe ich vorsorglich um sieben Tage verlängert.", "Mình đã gia hạn dùng thử thêm bảy ngày cho bạn."],
  ["14 Tage kostenlos, ohne Kreditkarte. Danach entscheidest du.", "14 ngày miễn phí, không cần thẻ. Sau đó bạn tự quyết định."],
  ["Wir zeigen dir Nhịp Việc live und beantworten deine Fragen.", "Mình sẽ demo trực tiếp Nhịp Việc và giải đáp câu hỏi của bạn."],
  ["danke für deine Nachricht – wir kümmern uns heute darum.", "cảm ơn bạn đã nhắn – hôm nay bên mình sẽ xử lý ngay."],
  ["Danke an 40 Teams, die Nhịp Việc schon täglich nutzen! 🎉", "Cảm ơn 40 đội đang dùng Nhịp Việc mỗi ngày! 🎉"],
  ["Willkommen bei Nhịp Việc – dein erster Plan in 10 phút", "Chào mừng đến Nhịp Việc – lịch đầu tiên của bạn trong 10 phút"],
  ["danke für den Hinweis! Bitte speichere die Datei als", "cảm ơn bạn đã báo! Bạn lưu tệp dạng"],
  ["nur bis Weihnachten: unser Advents-Angebot …", "chỉ đến Giáng sinh: ưu đãi mùa lễ …"],
  ["Du kannst ihn im Kurs-Editor frei bearbeiten", "Bạn có thể sửa tự do trong trình soạn khóa học"],
  ["Warum langsame Websites Kunden kosten", "Vì sao website chậm làm mất khách"],
  ["Willkommen in der Nhịp Việc-Community", "Chào mừng đến cộng đồng Nhịp Việc"],
  ["Vorher/Nachher: Die neue Website der ", "Trước/sau: website mới của "],
  ["Trag Name und E-Mail ein – fertig.", "Điền tên và email – xong."],
  ["Agenturen mit Kunden-Sub-Accounts", "Agency có tài khoản con cho khách"],
  ["Online-Programm „Fit in 30 Tagen“", "Chương trình online “Khỏe trong 30 ngày”"],
  ["Grund: Kulanz: Termin verschoben", "Lý do: thiện chí, đổi lịch hẹn"],
  ["Was die App für dich mitbringt", "Những gì ứng dụng có sẵn cho bạn"],
  ["deine Terminserie ist gebucht:", "chuỗi lịch hẹn của bạn đã được đặt:"],
  ["Liebe Grüße aus der Rösterei", "Thân mến từ xưởng rang"],
  ["Kann frei bearbeitet werden", "Có thể sửa tự do"],
  ["Wie im Angebot beschrieben.", "Như mô tả trong báo giá."],
  ["Physiotherapie Selbstzahler", "Vật lý trị liệu tự trả"],
  ["Wallbox 11 kW inkl. Lắp đặt", "Trạm sạc 11 kW gồm lắp đặt"],
  ["Wähle einen freien Termin.", "Chọn giờ còn trống."],
  ["PV-Anlage 9,8 kWp Familie", "Điện mặt trời 9,8 kWp nhà"],
  ["Arbeitszeit inkl. Công cụ", "Công thợ gồm dụng cụ"],
  ["Öffne die Buchungsseite.", "Mở trang đặt lịch."],
  ["Teams und kleine Firmen", "Nhóm và doanh nghiệp nhỏ"],
  ["Winter-Aktion (Entwurf)", "Khuyến mãi mùa đông (nháp)"],
  ["Mo–Fr 7–20 Uhr, Sa 9–13", "Thứ 2–6: 7–20 giờ, thứ 7: 9–13 giờ"],
  ["Die nächsten Termine:", "Các buổi tiếp theo:"],
  ["1:1-Coaching 3 Monate", "Coaching 1:1 trong 3 tháng"],
  ["SEO-Paket 12 Monate", "Gói SEO 12 tháng"],
  ["Frage zum Angebot", "Hỏi về báo giá"],
  ["Erinnerung Termin", "Nhắc lịch hẹn"],
  ["Wöchentlich (Mo)", "hằng tuần (thứ Hai)"],
  ["Wöchentlich (Di)", "hằng tuần (thứ Ba)"],
  ["Wöchentlich (Mi)", "hằng tuần (thứ Tư)"],
  ["Wöchentlich (Do)", "hằng tuần (thứ Năm)"],
  ["Wöchentlich (Fr)", "hằng tuần (thứ Sáu)"],
  ["10× um 16:00 Uhr", "10 buổi lúc 16:00"],
  ["Website-Relaunch", "Làm mới website"],
  ["(in Excel unter", "(trong Excel ở mục"],
  ["Entkoffeiniert ", "Khử caffein "],
  ["Selbstständige", "Cá nhân kinh doanh"],
  ["Termin gebucht", "Đã đặt lịch"],
  ["Ich habe den ", "Mình đặt "],
  ["10 % Nachlass", "giảm 10 %"],
  [" Uhr (Asia/", " (Asia/"],
  ["Viele Grüße", "Thân mến"],
  ["(monatlich)", "(hằng tháng)"],
  ["Erstbefund", "Khám lần đầu"],
  ["Guten Tag", "Xin chào"],
  ["Angebot: ", "Báo giá: "],
  ["(30 Min.)", "(30 phút)"],
  ["(45 Min.)", "(45 phút)"],
  ["(60 Min.)", "(60 phút)"],
  ["10 Kurse", "10 lớp"],
  ["Cho wen", "Dành cho ai"],
  ["(Monat)", "(tháng)"],
  ["Wartung", "Bảo trì"],
  ["Hallo,", "Xin chào,"],
  ["(Jahr)", "(năm)"],
  ["Danke!", "Cảm ơn!"],
  ['Isar AG', 'Sông Hồng'],
  ['Blau-Weiß', 'Xanh Trắng'],
  ['Hafenlogistik Nord GmbH', 'Vận tải Cảng Bắc'],
  ['Holzwerk', 'Xưởng gỗ'],
  ['Am Kanal', 'Bên Sông'],
  ['Wohnbau Leinetal', 'Nhà ở An Cư'],
  ['Leinetal', 'An Cư'],
  ['Pusteblume', 'Hoa Nắng'],
  ['Riedel', 'Phú Cường'],
  ['Förde', 'Bến Cảng'],
  ['Hafenbohne', 'Hạt Cảng'],
  ['Nachtwache', 'Đêm Yên'],
  ['Kompass', 'La Bàn'],
  ['Am Fischmarkt 3, 24103 Kiel', '3 Bạch Đằng, Hồng Bàng, Hải Phòng'],
];

/** Texts of the demo the dictionary does not know. */
const EXTRA: Record<string, string> = {
  "Guten Morgen! Das Tagesbudget war aufgebraucht – ich habe es für den Rest der Woche auf 25 € erhöht, die Anzeige läuft wieder.": "Chào buổi sáng! Ngân sách ngày đã dùng hết. Em đã tăng lên 600.000 ₫ cho đến hết tuần, quảng cáo chạy lại rồi ạ.",
  "Hallo! Unser Website-Paket S startet bei 2.490 € netto – bis zu fünf Seiten, inklusive Texte-Check. Magst du ein kostenloses Erstgespräch buchen?": "Chào anh/chị! Gói Website S từ 62 triệu, tối đa năm trang, đã gồm duyệt nội dung. Anh/chị muốn đặt một buổi tư vấn miễn phí không?",
  "Gute Besserung! Wir haben den Termin storniert, es entstehen keine Kosten. Melden Sie sich gern, wenn es Ihnen besser geht.": "Chúc anh/chị mau khỏe! Bên em đã hủy lịch, không mất phí. Khi nào khỏe anh/chị nhắn lại nhé.",
  "Danke, sehr nett!": "Cảm ơn bạn nhiều!",
  "Ein bundesweites Programm gibt es gerade nicht, aber einige Stadtwerke zahlen Zuschüsse. Wir prüfen das gern beim Vor-Ort-Termin für Sie.": "Hiện chưa có chương trình hỗ trợ toàn quốc, nhưng một số địa phương có. Bên em sẽ kiểm tra giúp khi đến khảo sát.",
  "Ja – zu jeder Übung gibt es eine gelenkschonende Variante. Bei akuten Beschwerden sprich bitte vorher kurz mit deinem Arzt.": "Được ạ, bài nào cũng có bản nhẹ cho khớp. Nếu đang đau nhiều thì bạn hỏi bác sĩ trước nhé.",
  "Im Tarif Business exportierst du die Stunden mit Zuschlägen als CSV für die gängigen Lohnprogramme. Eine direkte Schnittstelle ist für das erste Quartal geplant.": "Gói Business xuất được giờ công kèm phụ cấp ra CSV cho các phần mềm lương. Kết nối trực tiếp dự kiến có trong quý 1.",
  "Frage zum Angebot": "Hỏi về báo giá",
  "Danke!": "Cảm ơn!",
  "Erinnerung Termin": "Nhắc lịch hẹn",
  "Zahlung erfolgt": "Đã thanh toán",
  "Relaunch: Feedback zum Entwurf": "Góp ý bản thiết kế website",
  "Newsletter-Texte zur Freigabe": "Duyệt nội dung bản tin",
  "Angebot PV-Anlage – Rückfragen": "Hỏi thêm về báo giá điện mặt trời",
  "Frage zum 1:1-Coaching": "Hỏi về huấn luyện 1:1",
  "Rechnung auf die Firma": "Xuất hóa đơn công ty",
  "Datenschutz: Auftragsverarbeitung": "Bảo mật dữ liệu",
  "Kündigung zum Monatsende": "Ngừng dùng cuối tháng",
  "Bewertung anfragen": "Xin đánh giá",
  "Jahres-Check: Jahresabschluss, AVV, Aufbewahrung, Versicherungen": "Rà soát cuối năm: quyết toán, hợp đồng, lưu trữ, bảo hiểm",
  "Termin gebucht: Tag + Aufgabe": "Khách đặt lịch: gắn thẻ và tạo việc",
  "Deal gewonnen: Kunde taggen": "Thắng cơ hội: gắn thẻ khách",
  "App-Ereignis: Kontakt taggen + Aufgabe": "Sự kiện ứng dụng: gắn thẻ và tạo việc",
  "Testphase endet (3 Tage vorher) → Angebot": "Còn 3 ngày dùng thử: gửi ưu đãi",
  "Feature-Wunsch → Roadmap-Tag & Danke": "Đề xuất tính năng: gắn thẻ và cảm ơn",
  "Website-Relaunch Bäckerei Morgenrot": "Làm mới website Tiệm bánh Bình Minh",
  "Website-Relaunch Tiệm bánh Bình Minh": "Làm mới website Tiệm bánh Bình Minh",
  "Wartung (monatlich)": "Bảo trì (hằng tháng)",
  "Social-Media-Paket (Quartal)": "Gói mạng xã hội (quý)",
  "Schulung Schichtplanung (2 Std.)": "Đào tạo xếp ca (2 giờ)",
  "Bewerbung 1:1-Coaching": "Đăng ký huấn luyện 1:1",
  "SEO-Paket 12 Monate": "Gói SEO 12 tháng",
  "Sanierung Rathaus Musterstadt (Los 3)": "Cải tạo trụ sở phường (gói 3)",
  "1:1-Coaching 3 Monate": "Huấn luyện 1:1 trong 3 tháng",
  "Personal Training 10er-Karte": "Thẻ 10 buổi tập riêng",
  "Winter-Aktion (Entwurf)": "Khuyến mãi mùa đông (bản nháp)",
  "Kunden (Cloud)": "Khách hàng (Cloud)",
  "Physiotherapie Selbstzahler (45 Min.)": "Vật lý trị liệu tự trả (45 phút)",
  "Physiotherapie Selbstzahler (45 phút)": "Vật lý trị liệu tự trả (45 phút)",
  "Physiotherapie (45 Min.)": "Vật lý trị liệu (45 phút)",
  "Landingpage": "Landing page",
  "Firmenfitness Isar AG": "Thể dục doanh nghiệp Sông Hồng",
  "10 Kurse": "10 lớp",
  "Laufende Testphasen": "Đang dùng thử",
  "SLA-Quote Support": "Hỗ trợ đúng hạn",
  "Kunden-Lebenszyklus": "Vòng đời khách hàng",
  "CEO-Cockpit (SaaS)": "Bảng điều hành (SaaS)",
  "Termin: showed": "Lịch hẹn: khách đã đến",
  "Termin: noshow": "Lịch hẹn: khách không đến",
  "Sonnenweg 4, 80331 Munich": "4 Trần Hưng Đạo, Hoàn Kiếm, Hà Nội",
  "Sonnenweg 4, 80331 München": "4 Trần Hưng Đạo, Hoàn Kiếm, Hà Nội",
};

let nameMap: Map<string, string> | null = null;

/** Money keys whose numbers are amounts (euros or cents – both scale the same way). */
const MONEY = /(^|_)(cents|value|costs?)$/;
const NOT_MONEY = /^(commission_value|score_value|points?)$/;
function toVnd(key: string, n: number): number {
  if (!Number.isFinite(n) || n === 0) return n;
  const v = n * EUR_TO_VND;
  // cents: round to 1.000 ₫ (= 100.000 cents); whole units: to 1.000 ₫
  const step = /cents$/.test(key) ? 100_000 : 1_000;
  return Math.round(v / step) * step || Math.sign(n) * step;
}

/** The words of EXTRA and LATE come last: while the seed runs it finds its own products and people by name. */
let late = false;

const own = (d: Record<string, string>, k: string) => (Object.hasOwn(d, k) ? d[k] : undefined);
const word = (s: string, out: string) => own(EXTRA, s) ?? own(EXTRA, out) ?? own(WORDS, s) ?? own(WORDS, out);

/** One string: dictionary, then the fixed names, the people's names and German cities. */
export function localizeString(s: string): string {
  // demo phone numbers: +49 30 1234 xxx → +84 28 3812 xxxx
  if (/^\+49 30 1234 \d{3}$/.test(s)) return s.replace(/^\+49 30 1234 (\d{3})$/, '+84 28 3812 0$1');
  if (!s || !/\p{L}/u.test(s)) return s;
  // a person's name is never a word ("Mai" is May in German)
  if (VI_FIRST.includes(s) || VI_LAST.includes(s)) return s;
  let out = s;
  for (const [de, vi] of NAMES) if (out.includes(de)) out = out.split(de).join(vi);
  if (late && word(s, out)) return word(s, out)!;
  const work = late && /^Arbeit an „(.+)“$/.exec(out);
  if (work) return `Làm: ${localizeString(work[1])}`;
  const re = late && /^Re: (.+?)( \[[^\]]+\])?$/.exec(out);
  if (re) return `Re: ${localizeString(re[1])}${re[2] ?? ''}`;
  const deal = late && /^Opportunity „(.+)“ in (.+) \/ (.+)$/.exec(out);
  if (deal) return `Cơ hội “${localizeString(deal[1])}” ở ${localizeString(deal[2])} / ${localizeString(deal[3])}`;
  out = viText(out, true);
  // "Firmengeschenke – Café Kompass": a deal's kind and its customer
  if (out.includes(' – ') && !out.includes('\n')) out = out.split(' – ').map((x) => (late ? word(x, x) : undefined) ?? viText(x, true)).join(' – ');
  if (late) for (const [de, vi] of LATE) if (out.includes(de)) out = out.split(de).join(vi);
  if (ADDRESSES[out]) return ADDRESSES[out];
  if (nameMap) out = out.replace(/\p{Lu}[\p{Ll}]+/gu, (w, i: number, all: string) => (w === 'Theo' && /^ \p{Ll}/u.test(all.slice(i + 4)) ? w : nameMap!.get(w) ?? w));
  for (const [de, vi] of CITIES) if (out === de) return vi;
  if (out === 'EUR') return 'VND';
  return out;
}

/** A request body of the seed (or any data object): texts, names and amounts. */
/** Amounts the app already answered with (in đồng): a body that sends one back (a product's price on an invoice) keeps it. */
const seen = new Set<number>();
export function rememberAmounts(v: unknown, key = ''): void {
  if (typeof v === 'number') {
    if (MONEY.test(key) && v) seen.add(v);
  } else if (Array.isArray(v)) v.forEach((x) => rememberAmounts(x, key));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) rememberAmounts(x, k);
}

/** An amount the seed writes straight into the database (not through the API): in đồng on a Vietnamese instance. */
export const demoCents = (cents: number): number => (viActive() ? toVnd('cents', cents) : cents);

export function localizeBody<T>(v: T, key = '', money = true): T {
  if (typeof v === 'string') return localizeString(v) as T;
  if (typeof v === 'number') return (money && MONEY.test(key) && !NOT_MONEY.test(key) && !seen.has(v) ? toVnd(key, v) : v) as T;
  if (Array.isArray(v)) return v.map((x) => localizeBody(x, key, money)) as T;
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = /^(email|website|url|slug|key|template|icon|color|id|.*_id|status|kind|type|mode|role|op|field|unit|recurring|interval|channel|provider|trigger|action|event|lang|locale|method|format|path|route|area|permission|plan|tier|variant)$/.test(k) ? x : localizeBody(x, k, money);
    return out as T;
  }
  return v;
}

let done = false;
/** Once per process: the shared demo data in Vietnamese (the arrays and plans are changed in place). */
/** Invoices and quotes are locked once issued: their words are translated on the way in. */
export function localizeDocument<T>(v: T): T {
  late = true;
  try {
    return localizeBody(v);
  } finally {
    late = false;
  }
}

export function localizeSeedData() {
  if (done) return;
  done = true;
  nameMap = new Map();
  FIRST.forEach((n, i) => nameMap!.set(n, VI_FIRST[i % VI_FIRST.length]));
  LAST.forEach((n, i) => nameMap!.set(n, VI_LAST[i % VI_LAST.length]));
  for (let i = 0; i < FIRST.length; i++) FIRST[i] = VI_FIRST[i % VI_FIRST.length];
  for (let i = 0; i < LAST.length; i++) LAST[i] = VI_LAST[i % VI_LAST.length];
  for (let i = 0; i < PLANS.length; i++) {
    const p = PLANS[i] as unknown as Record<string, unknown>;
    const keepKey = p.key;
    // texts only: amounts are converted once, in the API calls (localizeBody)
    Object.assign(p, localizeBody(p, '', false));
    p.key = keepKey;
  }
}

/** Texts that reached the database past the API (messages, notes of the timeline, recipes): once at the end of the seed. */
const COLUMNS: [table: string, column: string][] = [
  ['messages', 'body'], ['messages', 'subject'], ['tasks', 'title'], ['tasks', 'description'], ['workflows', 'name'], ['products', 'name'], ['products', 'description'],
  ['campaigns', 'name'], ['forms', 'name'], ['calendars', 'name'], ['opportunities', 'name'], ['report_dashboards', 'name'], ['activities', 'summary'], ['contacts', 'company'], ['pipelines', 'name'],
];
/** Every other text of the demo: plain texts and the texts inside JSON, line by line (not the books, the logs and the search index). */
const GERMAN = /[äöüÄÖÜß]|\b(?:und|oder|der|die|das|für|mit|nicht|wird|von|auf|wir|ich|du|dein\w*|Ihr\w*|Kunde\w*|Termin\w*|Anfrage\w*|Danke|danke|Angebot\w*|Wartung|Monat|Jahr|monatlich|Abo|Kontakt|Umsatz|Vertrieb|Willkommen|Entwurf|Uhr|Wunsch|Warteliste\w*|Erledigt|Feature-Wunsch|Quelle|Erfunden\w*|Der|Die|Dein|In|Super|Grund)\b/;
const SWEEP_SKIP = /^(?:acc_|audit|undo_|sqlite|invoice|.*_fts|.*_fts_|migrations|api_|sessions|fonts?)/;
function sweep(db: { all: <T>(sql: string) => T[]; run: (sql: string, ...p: string[]) => unknown }) {
  const line = (l: string) => {
    const m = /^([\s#>*⭐„-]*)(.*?)([“\s]*)$/su.exec(l)!;
    return m[2] ? m[1].replace('„', '“') + localizeString(m[2]) + (m[1].includes('„') ? m[3].replace('“', '”') : m[3]) : l;
  };
  const tr = (s: string) => (s.length > 60_000 || /^\s*</.test(s) ? localizeString(s) : localizeString(viContent(s)).split('\n').map(line).join('\n'));
  for (const { name: table } of db.all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table'`)) {
    if (SWEEP_SKIP.test(table) || table.includes('_fts')) continue;
    for (const c of db.all<{ name: string; type: string; pk: number }>(`PRAGMA table_info("${table}")`)) {
      if (c.pk || !/TEXT|^$/i.test(c.type) || /(^|_)(id|key|slug|email|url|hash|token|number|status|kind|type|path|domain|lang|timezone|currency)$/.test(c.name)) continue;
      for (const { v } of db.all<{ v: unknown }>(`SELECT DISTINCT "${c.name}" AS v FROM "${table}" WHERE typeof("${c.name}") = 'text'`)) {
        if (typeof v !== 'string' || !GERMAN.test(v)) continue;
        let out = v;
        try {
          out = /^[[{]/.test(v) ? JSON.stringify(localizeWith(JSON.parse(v), tr)) : tr(v);
          if (out !== v) db.run(`UPDATE "${table}" SET "${c.name}" = ? WHERE "${c.name}" = ?`, out, v);
        } catch {
          // not JSON, a locked row or a unique name: it stays
        }
      }
    }
  }
}
export function localizeSeeded(db: { all: <T>(sql: string) => T[]; run: (sql: string, ...p: string[]) => unknown }) {
  late = true;
  try {
    for (const [table, column] of [...COLUMNS, ...WORD_COLUMNS])
      for (const { v } of db.all<{ v: string | null }>(`SELECT DISTINCT ${column} AS v FROM ${table}`)) {
        let out = v ? localizeString(v) : v;
        // a message's lines are one text in the dictionary (only here: a CSV or a diagram lives from its lines)
        if (v && out === v && table === 'messages' && v.includes('\n')) {
          const flat = v.replace(/\s*\n+\s*/g, ' ');
          const vi = localizeString(flat);
          if (vi !== flat) out = vi;
        }
        if (v && out && out !== v) db.run(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`, out, v);
      }
    for (const [table, column, keys] of JSON_COLUMNS) {
      const set = new Set(keys.split(' '));
      const deep = (x: any, key = ''): any =>
        typeof x === 'string' ? (set.has(key) ? localizeString(x) : x) : Array.isArray(x) ? x.map((y) => deep(y, key)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, deep(y, k)])) : x;
      for (const { v } of db.all<{ v: string | null }>(`SELECT DISTINCT ${column} AS v FROM ${table}`)) {
        if (!v) continue;
        const out = JSON.stringify(deep(JSON.parse(v)));
        if (out !== v) db.run(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`, out, v);
      }
    }
    // the wiki's plain text (lists, search) follows its pages
    for (const { id, body } of db.all<{ id: string; body: string }>('SELECT id, body FROM wiki_pages')) db.run('UPDATE wiki_pages SET text = ? WHERE id = ?', body.replace(/^(#+|-|\d+\.) /gm, ''), id);
    // staff have names of their own (not from the seed's name lists)
    db.all<{ id: string; first_name: string; last_name: string }>('SELECT id, first_name, last_name FROM hr_employees ORDER BY rowid').forEach((e, i) => {
      if (VI_LAST.includes(e.last_name)) return;
      db.run('UPDATE hr_employees SET first_name = ?, last_name = ? WHERE id = ?', VI_FIRST[(i * 7 + 3) % VI_FIRST.length], VI_LAST[(i * 11 + 5) % VI_LAST.length], e.id);
    });
    sweep(db);
  } finally {
    late = false;
  }
}
