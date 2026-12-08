import type { Catalog } from '../registry';

/** Tiếng Việt – Ersteinstieg: trình hướng dẫn chào mừng, thẻ "Bước đầu tiên", gợi ý Academy và banner công ty thực hành (web/src/onboarding, web/src/tour/welcome.tsx). */
export default {
  // welcome wizard (onboarding/FirstRun.tsx)
  'Willkommen! Was machst du?': 'Chào mừng! Bạn làm nghề gì?',
  'Woher kommen deine Daten?': 'Dữ liệu của bạn đến từ đâu?',
  'Dein erster Erfolg': 'Thành công đầu tiên của bạn',
  'Überspringen': 'Bỏ qua',
  'Zurück': 'Quay lại',
  'Weiter': 'Tiếp tục',
  'Übungs-Firma wird angelegt …': 'Đang tạo công ty thực hành …',
  'Los geht’s': 'Bắt đầu thôi',
  'Schritt {n} von {total}': 'Bước {n}/{total}',
  'Wir zeigen dir nur die Bereiche, die du dafür brauchst. Alles andere liegt unter „Mehr“ – nichts wird gelöscht oder gesperrt.':
    'Chúng tôi chỉ hiển thị những khu vực bạn cần. Phần còn lại nằm trong “Thêm” – không có gì bị xóa hoặc khóa.',
  'Mit echten Daten macht AI Funnel sofort Sinn. Du kannst das jederzeit später nachholen.': 'Với dữ liệu thật, AI Funnel phát huy giá trị ngay. Bạn có thể làm bước này sau bất cứ lúc nào.',
  'Such dir eine Sache aus, die heute live geht. Die Seite öffnet sich direkt mit dem passenden Dialog.': 'Chọn một việc để đưa vào hoạt động ngay hôm nay. Trang sẽ mở thẳng với hộp thoại phù hợp.',
  'Danach zeigt dir die Karte „Erste Schritte“ auf dem Dashboard, was noch fehlt.': 'Sau đó, thẻ “Bước đầu tiên” trên Tổng quan sẽ cho bạn biết còn thiếu gì.',
  // choices and steps (onboarding/first-run-model.ts)
  'Kontakte importieren': 'Nhập liên hệ',
  'Eine CSV-Datei aus Excel, Google Sheets oder deinem alten Programm hochladen.': 'Tải lên tệp CSV từ Excel, Google Sheets hoặc phần mềm cũ của bạn.',
  'Umzug aus einem anderen Tool': 'Chuyển từ công cụ khác sang',
  'Kontakte, Deals und Termine aus GoHighLevel, HubSpot, Pipedrive & Co. übernehmen.': 'Chuyển liên hệ, cơ hội và lịch hẹn từ GoHighLevel, HubSpot, Pipedrive và các công cụ khác.',
  'Erst mal üben': 'Thực hành trước',
  'Eine Übungs-Firma mit erfundenen Kontakten, Terminen und Deals – nichts wird verschickt.': 'Một công ty thực hành với liên hệ, lịch hẹn và cơ hội giả lập – không có gì được gửi đi.',
  'Leer starten': 'Bắt đầu từ trống',
  'Ich lege selbst los – Daten kann ich jederzeit später holen.': 'Tôi tự bắt đầu – có thể nhập dữ liệu sau bất cứ lúc nào.',
  'Buchungsseite live schalten': 'Phát hành trang đặt lịch',
  'Kunden buchen selbst einen Termin bei dir – ein Link für Website, E-Mail und Social Media.': 'Khách hàng tự đặt lịch hẹn với bạn – một liên kết dùng cho website, email và mạng xã hội.',
  'Kontaktformular veröffentlichen': 'Xuất bản biểu mẫu liên hệ',
  'Aus einer fertigen Vorlage – jede Anfrage landet als Kontakt in deinem CRM.': 'Từ mẫu có sẵn – mỗi yêu cầu sẽ thành một liên hệ trong CRM của bạn.',
  'Landingpage bauen': 'Xây dựng trang đích',
  'Eine Seite für dein Angebot – mit Vorlage oder von der KI entworfen.': 'Một trang cho ưu đãi của bạn – từ mẫu hoặc do AI soạn.',
  'Ersten Kurs anlegen': 'Tạo khóa học đầu tiên',
  'Lektionen hochladen, Zugang verkaufen oder verschenken.': 'Tải bài học lên, bán hoặc tặng quyền truy cập.',
  'Tour in 10 Minuten': 'Tham quan trong 10 phút',
  'Menü, Suche, Hilfe und die wichtigsten Bereiche – direkt in der echten Oberfläche.': 'Menu, tìm kiếm, trợ giúp và các khu vực quan trọng nhất – ngay trên giao diện thật.',
  // "Erste Schritte" card (onboarding/FirstSteps.tsx)
  'Geschafft – du bist startklar!': 'Xong – bạn đã sẵn sàng!',
  'Erste Schritte': 'Bước đầu tiên',
  '{done} von {total} erledigt': 'Đã xong {done}/{total}',
  'Ausblenden': 'Ẩn',
  'Live:': 'Đang chạy:',
  'Tour starten': 'Bắt đầu tham quan',
  'Jetzt erledigen': 'Làm ngay',
  // academy hint (tour/welcome.tsx)
  'Academy': 'Academy',
  'In 10 Minuten startklar – Academy starten': 'Sẵn sàng trong 10 phút – bắt đầu Academy',
  'Die geführte Tour zeigt dir Menü, Suche, Hilfe und die wichtigsten Bereiche – direkt in der echten Oberfläche, Schritt für Schritt. Danach findest du für jeden Bereich eine eigene Tour.':
    'Chuyến tham quan có hướng dẫn giới thiệu menu, tìm kiếm, trợ giúp và các khu vực quan trọng nhất – ngay trên giao diện thật, từng bước một. Sau đó mỗi khu vực đều có một chuyến tham quan riêng.',
  'Academy starten': 'Bắt đầu Academy',
  'Alle Touren ansehen': 'Xem tất cả hướng dẫn',
  'Schließen': 'Đóng',
  // practice company banner (tour/help.tsx#SandboxBanner)
  'Übungs-Firma:': 'Công ty thực hành:',
  'Hier ist alles erfunden – probier ruhig alles aus.': 'Mọi thứ ở đây đều là giả lập – cứ thoải mái thử.',
  'E-Mails und SMS werden nur gespeichert, nie verschickt.': 'Email và SMS chỉ được lưu, không bao giờ được gửi đi.',
  'Zur Akademie': 'Đến Academy',
} satisfies Catalog;
