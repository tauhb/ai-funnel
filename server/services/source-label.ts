import { viActive, viText } from '../i18n/vi.js';

/**
 * A contact's `source` as people read it. Upstream writes German markers ("Formular: Kontaktformular", "manuell", "Live-Chat");
 * on a Vietnamese instance they read in Vietnamese. Anything else goes through the instance dictionary. Upstream: unchanged.
 */
const FIXED: Record<string, string> = {
  manuell: 'Nhập tay',
  'live-chat': 'Chat trên web',
  livechat: 'Chat trên web',
  opportunity: 'Tạo từ cơ hội',
  import: 'Nhập file',
  'csv-import': 'Nhập file',
  kontaktformular: 'liên hệ',
};

export function sourceLabel(raw: string | null | undefined): string {
  const s = String(raw ?? '').trim();
  if (!s || !viActive()) return s;
  const form = /^Formular:\s*(.+)$/i.exec(s);
  if (form) {
    const name = form[1].trim();
    return `Form ${FIXED[name.toLowerCase()] ?? viText(name)}`;
  }
  return FIXED[s.toLowerCase()] ?? viText(s);
}
