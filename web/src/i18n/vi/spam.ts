import type { Catalog } from '../registry';

/** Tiếng Việt – đánh dấu spam và chặn người gửi (pages/InboxSpam.tsx). */
export default {
  Spam: 'Spam',
  Belästigung: 'Quấy rối',
  Sonstiges: 'Khác',
  Blockiert: 'Đã chặn',
  '{m} Nachrichten, {c} Anrufe abgefangen': 'Đã chặn {m} tin nhắn, {c} cuộc gọi',
  'Blockierung aufgehoben': 'Đã bỏ chặn',
  Entsperren: 'Bỏ chặn',
  'Als Spam markieren und Absender blockieren': 'Đánh dấu spam và chặn người gửi',
  'Als Spam markieren & blockieren': 'Đánh dấu spam & chặn',
  'Absender blockiert': 'Đã chặn người gửi',
  Blockieren: 'Chặn',
  'Neue Nachrichten dieses Absenders werden still archiviert – ohne Benachrichtigung und ohne Workflow. Anrufe werden abgewiesen. Die Konversation verschwindet aus dem Posteingang (Filter „Spam“).':
    'Tin nhắn mới từ người gửi này sẽ được lưu trữ âm thầm – không thông báo, không chạy workflow. Cuộc gọi bị từ chối. Hội thoại sẽ biến mất khỏi hộp thư (bộ lọc “Spam”).',
  Grund: 'Lý do',
  'Notiz (optional)': 'Ghi chú (tùy chọn)',
  'Rückgängig jederzeit mit „Entsperren“ in der Konversation.': 'Có thể hoàn tác bất cứ lúc nào bằng “Bỏ chặn” trong hội thoại.',
} satisfies Catalog;
