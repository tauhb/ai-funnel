import type { Catalog } from '../registry';

/** Tiếng Việt – cuộc gọi AI chủ động trong Agent AI điện thoại (pages/VoiceOutbound.tsx). */
export default {
  Absendernummer: 'Số hiển thị khi gọi',
  'Anruf läuft – das Telefon des Kontakts klingelt.': 'Đang gọi – điện thoại của liên hệ đang đổ chuông.',
  'Ausgehende KI-Anrufe': 'Cuộc gọi AI chủ động',
  'Der KI-Telefonagent ruft Kontakte an – zum Qualifizieren, für einen Termin oder als Erinnerung. Im großen Stil über die Workflow-Aktion „KI-Anruf starten“; die Ergebnisse (angenommen, Termin gebucht, nicht erreicht, Mailbox) starten eigene Auslöser.':
    'Agent AI điện thoại gọi cho liên hệ – để phân loại, đặt lịch hẹn hoặc nhắc lịch. Gọi hàng loạt qua hành động workflow “Bắt đầu cuộc gọi AI”; các kết quả (đã nghe máy, đã đặt lịch, không liên lạc được, hộp thư thoại) sẽ kích hoạt các trình kích hoạt riêng.',
  Ergebnis: 'Kết quả',
  Gespeichert: 'Đã lưu',
  'Heute: {n} von {max}': 'Hôm nay: {n}/{max}',
  'Höchstens Anrufe pro Tag': 'Số cuộc gọi tối đa mỗi ngày',
  'Jetzt anrufen': 'Gọi ngay',
  'KI-Anruf starten': 'Bắt đầu cuộc gọi AI',
  Kontakt: 'Liên hệ',
  'Leitfaden / Prompt': 'Kịch bản / Prompt',
  'Mailbox-Nachricht (Standard)': 'Tin nhắn thoại (mặc định)',
  'Name, E-Mail oder Telefon…': 'Tên, email hoặc số điện thoại…',
  'Nicht angerufen: {reason}': 'Chưa gọi: {reason}',
  'Noch keine ausgehenden KI-Anrufe.': 'Chưa có cuộc gọi AI chủ động nào.',
  Speichern: 'Lưu',
  Standard: 'Mặc định',
  'Twilio-Nummer oder eine bestätigte eigene Nummer (Einstellungen → Telefonie).': 'Số Twilio hoặc số riêng đã xác minh (Cài đặt → Điện thoại).',
  'Vorher prüft der Server Nicht stören, Einwilligung (§ 7 UWG – für Werbeanrufe eine bestätigte), Anrufzeiten, Feiertage und das Tageslimit.':
    'Trước đó máy chủ sẽ kiểm tra chế độ không làm phiền, sự đồng ý (§ 7 UWG – với cuộc gọi quảng cáo phải là sự đồng ý đã xác nhận), giờ gọi, ngày lễ và giới hạn mỗi ngày.',
  'Was der Agent fragen, anbieten oder vermeiden soll. Platzhalter wie {{contact.first_name}} gehen.': 'Những gì agent cần hỏi, đề xuất hoặc tránh. Có thể dùng biến như {{contact.first_name}}.',
  'Wird gesprochen, wenn ein Anrufbeantworter abnimmt. Leer = auflegen.': 'Được đọc khi máy trả lời tự động nhấc máy. Để trống = cúp máy.',
  Zeit: 'Thời gian',
  Ziel: 'Mục tiêu',
  Zusammenfassung: 'Tóm tắt',
  'keine Nummer': 'không có số',
  läuft: 'đang chạy',
  'nicht angerufen': 'chưa gọi',
  ändern: 'thay đổi',
  // sent by the server: goals and results
  Qualifizieren: 'Phân loại lead',
  'Termin vereinbaren': 'Đặt lịch hẹn',
  'Termin-Erinnerung': 'Nhắc lịch hẹn',
  Angenommen: 'Đã nghe máy',
  'Termin gebucht': 'Đã đặt lịch',
  'Nicht erreicht': 'Không liên lạc được',
  Mailbox: 'Hộp thư thoại',
} satisfies Catalog;
