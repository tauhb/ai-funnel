import type { Catalog } from '../registry';

/**
 * Tiếng Việt – the built-in templates card on the agency's Snapshots tab (pages/SnapshotTemplates.tsx). Template names,
 * descriptions, pipeline, form and workflow names come from the server as data and stay German.
 */
export default {
  'Geladen: {forms} Formulare, {workflows} Workflows, {articles} Hilfe-Artikel, {routines} Routinen': 'Đã tải: {forms} biểu mẫu, {workflows} workflow, {articles} bài trợ giúp, {routines} routine',
  'Nicht alles ging: {list}': 'Không phải mọi thứ đều thành công: {list}',
  'Vorlagen von {brand}': 'Mẫu của {brand}',
  'Fertige Startpakete für eine ganze Firma – mit einem Klick in einen Sub-Account geladen. Workflows kommen als Entwurf, Hilfe-Artikel als Entwurf.':
    'Gói khởi đầu dựng sẵn cho cả một công ty – tải vào tài khoản con chỉ với một cú nhấp. Workflow và bài trợ giúp được thêm dưới dạng bản nháp.',
  'hier geladen': 'đã tải ở đây',
  '{pipelines} Pipelines · {forms} Formulare · {workflows} Workflows · {templates} E-Mail-Vorlagen · {articles} Hilfe-Artikel · {dashboards} Dashboard · {routines} Routinen':
    '{pipelines} pipeline · {forms} biểu mẫu · {workflows} workflow · {templates} mẫu email · {articles} bài trợ giúp · {dashboards} tổng quan · {routines} routine',
  'In Sub-Account laden': 'Tải vào tài khoản con',
  '„{name}“ laden': 'Tải “{name}”',
  Abbrechen: 'Hủy',
  'Lädt …': 'Đang tải …',
  Laden: 'Tải',
  'Fügt alles als Kopie hinzu. Bestehendes bleibt unverändert; ein leerer Sub-Account bekommt statt der Standard-Pipeline die drei Pipelines der Vorlage.':
    'Thêm tất cả dưới dạng bản sao. Dữ liệu hiện có không bị thay đổi; tài khoản con trống sẽ nhận ba pipeline của mẫu thay cho pipeline mặc định.',
  'Ziel-Sub-Account': 'Tài khoản con đích',
  'Workflows gleich aktivieren (sonst als Entwurf – empfohlen, bis E-Mail-Versand und Texte geprüft sind)': 'Kích hoạt workflow ngay (nếu không sẽ ở dạng bản nháp – nên chọn cho đến khi việc gửi email và nội dung đã được kiểm tra)',
  'Diese Vorlage ist hier schon geladen – ein zweites Mal legt alles doppelt an.': 'Mẫu này đã được tải ở đây – tải lần nữa sẽ tạo trùng mọi thứ.',
  Pipelines: 'Pipeline',
  Formulare: 'Biểu mẫu',
  Workflows: 'Workflow',
} satisfies Catalog;
