import type { Catalog } from '../registry';

/** Tiếng Việt – own numbers as caller ID under Settings → Telephony (pages/CallerIds.tsx). */
export default {
  'Bestätigungsanruf starten': 'Bắt đầu cuộc gọi xác minh',
  'Bezeichnung (optional)': 'Nhãn (tùy chọn)',
  'Danach ist die Nummer als Absender wählbar. Kam kein Anruf, schließe das Fenster und starte es neu.': 'Sau đó có thể chọn số này làm số gọi đi. Nếu không có cuộc gọi, hãy đóng cửa sổ và bắt đầu lại.',
  'Eigene Nummer als Absender': 'Số riêng làm số gọi đi',
  'Eigene Nummer bestätigen': 'Xác minh số riêng',
  'Erste Twilio-Nummer ({n})': 'Số Twilio đầu tiên ({n})',
  Gespeichert: 'Đã lưu',
  'Ich habe den Code eingegeben': 'Tôi đã nhập mã',
  'Im Format +49…; die Nummer muss gerade erreichbar sein.': 'Định dạng +49…; số phải đang liên lạc được.',
  'Nummer bestätigen': 'Xác minh số',
  Nummer: 'Số',
  Prüfen: 'Kiểm tra',
  'Ruf mit deiner bestehenden Festnetz- oder Handynummer an, statt mit der Twilio-Nummer: Twilio ruft die Nummer einmal an, du tippst den angezeigten Code ein. Gilt für Browser-Telefon, Power-Dialer, Klick-Anruf und KI-Anrufe. Eingehende Anrufe auf diese Nummer laufen weiter wie bisher.':
    'Gọi bằng số điện thoại bàn hoặc di động hiện có thay vì số Twilio: Twilio gọi đến số đó một lần, bạn nhập mã hiển thị. Áp dụng cho điện thoại trình duyệt, Power Dialer, nhấp để gọi và cuộc gọi AI. Cuộc gọi đến số này vẫn hoạt động như trước.',
  'Standard-Absender': 'Số gọi đi mặc định',
  Status: 'Trạng thái',
  'Twilio ruft jetzt {n} an. Nimm ab und tippe diesen Code ein:': 'Twilio đang gọi {n}. Hãy nghe máy và nhập mã này:',
  bestätigt: 'đã xác minh',
  fehlgeschlagen: 'thất bại',
  'wartet auf Code {code}': 'đang chờ mã {code}',
  'z. B. Büro': 'VD: Văn phòng',
  '{n} als Absender entfernen?': 'Gỡ {n} khỏi số gọi đi?',
  '{n} entfernen': 'Gỡ {n}',
} satisfies Catalog;
