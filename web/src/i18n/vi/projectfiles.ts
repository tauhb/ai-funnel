import type { Catalog } from '../registry';

/** Tiếng Việt – the project's stored files on the project profile (pages/ProjectFiles.tsx). */
export default {
  Dateien: 'Tệp',
  '{n} Dateien': '{n} tệp',
  Gelöscht: 'Đã xóa',
  Herunterladen: 'Tải xuống',
  Löschen: 'Xóa',
  '„{path}“ endgültig löschen?': 'Xóa vĩnh viễn “{path}”?',
  'Noch keine Dateien. Claude legt hier Anweisungen und Wissensdateien eines Claude-Projekts oder Dateien aus einem Repo ab (MCP: ghl_import_claude_project, ghl_upload_files).':
    'Chưa có tệp nào. Claude lưu tại đây hướng dẫn và tệp kiến thức của một dự án Claude hoặc tệp từ repo (MCP: ghl_import_claude_project, ghl_upload_files).',
} satisfies Catalog;
