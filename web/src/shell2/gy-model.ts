import type { IconName } from '../icons';
import { legacyText } from '../i18n/legacy';

/**
 * Words and small helpers of the three utility screens of shell v2: Thùng rác (TrashPage.tsx), Góp ý (FeedbackHome.tsx) and
 * Mong muốn (WishesHome.tsx). The server sends German keys and labels (undo journal, feedback statuses, areas); they are put into
 * Vietnamese here by key, so the screens never depend on the DOM translator.
 */

// --- Thùng rác ------------------------------------------------------------------------------------------

/** Kinds of deleted records (server/services/undo-entities.ts): Vietnamese name and icon. */
export const TRASH_KIND: Record<string, [string, IconName]> = {
  contact: ['Khách', 'contact'],
  deal: ['Cơ hội', 'deal'],
  funnel: ['Phễu', 'funnels'],
  funnel_page: ['Trang', 'website'],
  task: ['Việc', 'tasks'],
  note: ['Ghi chú', 'note'],
  appointment: ['Lịch hẹn', 'schedule'],
  company: ['Công ty', 'company'],
  pipeline: ['Quy trình bán', 'opportunities'],
  conversation: ['Cuộc trò chuyện', 'chat'],
  message: ['Bản nháp', 'email'],
  ticket: ['Phiếu hỗ trợ', 'ticket'],
  product: ['Sản phẩm', 'products'],
  invoice: ['Hóa đơn nháp', 'invoices'],
  form: ['Biểu mẫu', 'forms'],
  tag: ['Thẻ', 'tag'],
  tag_category: ['Nhóm thẻ', 'tag'],
  workflow: ['Tự động hóa', 'workflows'],
  wiki_page: ['Wiki', 'wiki'],
  canvas: ['Bảng vẽ', 'canvas'],
  canvas_content: ['Bảng vẽ', 'canvas'],
  custom_field: ['Trường riêng', 'edit'],
  custom_value: ['Giá trị dùng chung', 'tag'],
  contact_merge: ['Gộp khách', 'merge'],
  blocked_contact: ['Người gửi bị chặn', 'shield'],
  call_script: ['Kịch bản gọi', 'doc'],
};
export const trashKind = (entity: string): [string, IconName] => TRASH_KIND[entity === 'canvas_content' ? 'canvas' : entity] ?? ['Khác', 'edit'];

/** Who deleted it, when it was not a person in the browser. */
export const ACTOR_VI: Record<string, string> = { agent: 'Nhân viên AI', api_key: 'Khóa API', mcp: 'MCP', agency_key: 'Khóa agency', app: 'Ứng dụng' };

/** The name inside the journal's label ("Đã xóa phễu “Ưu đãi”", "Funnel „Ưu đãi“ gelöscht" → "Ưu đãi"). */
export function trashName(label: string): string {
  const q = /[“„"«]([^”“"»]+)[”“"»]/.exec(label);
  if (q) return q[1];
  return label.replace(/^Đã xóa\s+/i, '').replace(/\s+gelöscht$/, '');
}

/** The journal's "what comes back too" (server/services/undo-core.ts kidsText, German) in Vietnamese. */
const KID_VI: Record<string, string> = {
  Notiz: 'ghi chú', Notizen: 'ghi chú', Aufgabe: 'việc', Aufgaben: 'việc', Deal: 'cơ hội', Deals: 'cơ hội', Termin: 'lịch hẹn', Termine: 'lịch hẹn',
  Konversation: 'cuộc trò chuyện', Konversationen: 'cuộc trò chuyện', Nachricht: 'tin nhắn', Nachrichten: 'tin nhắn', Aktivität: 'hoạt động', Aktivitäten: 'hoạt động',
  'Formular-Einsendung': 'lượt gửi biểu mẫu', 'Formular-Einsendungen': 'lượt gửi biểu mẫu', Seite: 'trang', Seiten: 'trang', Version: 'phiên bản', Versionen: 'phiên bản',
  'Workflow-Lauf': 'lượt chạy tự động', 'Workflow-Läufe': 'lượt chạy tự động', Element: 'phần tử', Elemente: 'phần tử', Rechnung: 'hóa đơn', Rechnungen: 'hóa đơn',
  Ticket: 'phiếu hỗ trợ', Tickets: 'phiếu hỗ trợ',
};
export function kidsVi(text: string): string {
  if (!text) return '';
  return text
    .split(', ')
    .map((p) => {
      if (p === 'weitere Einträge') return 'mục liên quan';
      const m = /^(\d+) (.+)$/.exec(p);
      return m && KID_VI[m[2]] ? `${m[1]} ${KID_VI[m[2]]}` : legacyText(p);
    })
    .join(', ');
}

export const daysLeft = (iso: string, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(iso) - now) / 864e5));
const two = (n: number) => String(n).padStart(2, '0');
/** "07/12 15:14" */
export const ddmmHm = (iso: string) => {
  const d = new Date(iso);
  return `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`;
};
/** "07/12" */
export const ddmm = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}`;
};
/** German text of the server (notices, reasons, errors) in Vietnamese when the dictionary has it. */
export const vi = (s?: string | null) => (s ? legacyText(s) : '');

// --- Góp ý & Mong muốn ------------------------------------------------------------------------------------

export type Category = 'bug' | 'wish' | 'question';
/** The three kinds of the form: lỗi, ý tưởng (a wish), khác (a question to the team). */
export const CATEGORIES: [Category, string, IconName][] = [
  ['bug', 'Lỗi', 'bug'],
  ['wish', 'Ý tưởng', 'idea'],
  ['question', 'Khác', 'faq'],
];
export const KIND_VI: Record<string, [string, IconName]> = { bug: ['Lỗi', 'bug'], question: ['Câu hỏi', 'faq'], wish: ['Ý tưởng', 'idea'], auto: ['Tự ghi nhận', 'activity'] };

export const SEVERITY_VI: Record<string, string> = {
  gering: 'Nhỏ thôi',
  mittel: 'Cản trở công việc',
  hoch: 'Không làm tiếp được',
  kritisch: 'Nghiêm trọng – sai dữ liệu hoặc ai cũng bị',
};
export const AREA_VI: Record<string, string> = {
  CRM: 'Khách hàng',
  Marketing: 'Marketing',
  'Websites & Funnels': 'Website & phễu',
  Automationen: 'Tự động hóa',
  Service: 'Chăm sóc khách',
  Umsatz: 'Bán hàng & doanh thu',
  KI: 'AI',
  App: 'Ứng dụng di động',
  Agentur: 'Agency',
  Sonstiges: 'Khác',
};
export const areaVi = (a: string) => AREA_VI[a] ?? a;

/** Public status of a report or wish (server/services/feedback.ts publicStatus). */
export interface Status {
  key: string;
  board: string;
  label: string;
  tone: string;
  done: boolean;
}
const BUG_STATUS: Record<string, string> = { neu: 'Mới', bestaetigt: 'Đã xác nhận', in_arbeit: 'Đang xử lý', behoben: 'Đã sửa', ausgeliefert: 'Đã phát hành', abgelehnt: 'Không xử lý', duplikat: 'Trùng' };
/** The wish board: đang xem xét → đã lên kế hoạch → đang làm → đã xong (+ không làm). */
export const WISH_BOARD: [string, string][] = [
  ['idea', 'Đang xem xét'],
  ['planned', 'Đã lên kế hoạch'],
  ['in_progress', 'Đang làm'],
  ['done', 'Đã xong'],
  ['declined', 'Không làm'],
];
const WISH_STATUS: Record<string, string> = { ...Object.fromEntries(WISH_BOARD), duplicate: 'Đã gộp' };
export function statusVi(s: Status, kind: string): string {
  if (kind === 'wish') return WISH_STATUS[s.board] ?? vi(s.label);
  if (kind === 'question' && (s.key === 'behoben' || s.key === 'ausgeliefert')) return 'Đã trả lời';
  return BUG_STATUS[s.key] ?? vi(s.label);
}
/** Tone class of a status pill (gy.css). */
export const toneOf = (s: Status) => `gy-t-${['blue', 'purple', 'yellow', 'green', 'red'].includes(s.tone) ? s.tone : 'gray'}`;

export interface Report {
  id: string;
  kind: string;
  number?: number;
  title: string;
  status: Status;
  unread?: boolean;
  url: string;
  updated_at: string;
  version?: string;
  duplicate_of?: { number: number; title: string; url: string } | null;
}

export interface Wish {
  id: string;
  number: number;
  title: string;
  body: string;
  area: string;
  status: Status;
  votes: number;
  my_vote: boolean;
  comments: number;
  mine: boolean;
  author: string;
  origin: string;
  version: string;
  reason: string;
  note: string;
  hidden?: boolean;
  ticket?: { id: string; location_id: string };
  created_at: string;
}

export interface ThreadEntry {
  id: string;
  type: string;
  body?: string;
  label?: string;
  author?: string;
  mine?: boolean;
  at: string;
}

export interface FeedbackMe {
  prefs: { auto_capture: boolean; email: boolean };
  auto_capture_default: boolean;
  capture_client: boolean;
  unread: number;
  changelog_new: number;
  reports_open: number;
  severities: [string, string][];
  areas: string[];
}

export const WISH_SORT: [string, string][] = [
  ['votes', 'Nhiều bình chọn'],
  ['new', 'Mới nhất'],
  ['status', 'Theo trạng thái'],
];

/** Labels of the diagnostics block (what a bug report or question carries, each part removable). */
export type DiagKey = 'page' | 'account' | 'version' | 'browser' | 'window' | 'errors' | 'api';
export const DIAG_LABEL: Record<DiagKey, string> = {
  page: 'Trang',
  account: 'Tài khoản & vai trò',
  version: 'Phiên bản',
  browser: 'Trình duyệt & hệ điều hành',
  window: 'Cửa sổ',
  errors: 'Lỗi gần đây',
  api: 'Yêu cầu lỗi',
};
export const DIAG_KEYS = Object.keys(DIAG_LABEL) as DiagKey[];
