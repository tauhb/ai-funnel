import type { Job } from '../pages/umzug-format';

/** Words and small rules of Chuyển dữ liệu v2 (UmzugHome.tsx); the classic assistant keeps its own (pages/umzug-format.ts). */

export type UmStep = 'source' | 'connect' | 'preview' | 'run';

export const stepsOf = (have: { src: boolean; preview: boolean; job: boolean }): { key: UmStep; label: string; ok: boolean }[] => [
  { key: 'source', label: 'Chọn hệ thống', ok: true },
  { key: 'connect', label: 'Kết nối', ok: have.src },
  { key: 'preview', label: 'Xem trước', ok: have.preview },
  { key: 'run', label: 'Nhập', ok: have.job },
];

const PARTS: Record<string, string> = {
  contacts: 'Khách hàng',
  segments: 'Phân nhóm',
  companies: 'Công ty',
  deals: 'Cơ hội',
  notes: 'Ghi chú',
  tasks: 'Công việc',
  templates: 'Mẫu email',
  campaigns: 'Lịch sử chiến dịch',
  forms: 'Biểu mẫu',
  automations: 'Tự động hoá',
  products: 'Sản phẩm',
  courses: 'Khoá học',
  students: 'Học viên và quyền truy cập',
  reference: 'Danh sách tham chiếu (wiki)',
  tickets: 'Yêu cầu hỗ trợ',
  articles: 'Bài trợ giúp',
  conversations: 'Hội thoại',
  projects: 'Dự án và công việc',
  comments: 'Bình luận công việc',
  docs: 'Tài liệu (wiki)',
  objects: 'Bảng (đối tượng riêng)',
  submissions: 'Câu trả lời biểu mẫu',
  calendars: 'Lịch',
  appointments: 'Lịch hẹn',
  documents: 'Chứng từ (lịch sử)',
};
export const partName = (k: string) => PARTS[k] ?? k;

/** What earlier moves already brought over, as the server counts it per kind of record. */
const EXISTING: Record<string, string> = {
  contact: 'khách',
  smart_list: 'danh sách',
  company: 'công ty',
  deal: 'cơ hội',
  pipeline: 'quy trình bán',
  note: 'ghi chú',
  task: 'công việc',
  template: 'mẫu',
  product: 'sản phẩm',
  course: 'khoá học',
  lesson: 'bài học',
  enrollment: 'quyền truy cập',
  form: 'biểu mẫu',
  workflow: 'tự động hoá',
  ticket: 'yêu cầu hỗ trợ',
  article: 'bài trợ giúp',
  conversation: 'hội thoại',
  project: 'dự án',
  pm_task: 'việc trong dự án',
  doc: 'trang wiki',
  appointment: 'lịch hẹn',
  calendar: 'lịch',
};
const HIDDEN = new Set(['pm_section', 'pm_comment', 'object_prop', 'form_submission']);
export const existingText = (m: Record<string, number>) =>
  Object.entries(m)
    .filter(([k, n]) => n > 0 && !HIDDEN.has(k))
    .map(([k, n]) => `${n.toLocaleString('vi-VN')} ${EXISTING[k] ?? k.replace(/_/g, ' ')}`)
    .join(', ');

const STATE: Record<string, string> = {
  running: 'Đang chạy',
  done: 'Xong',
  failed: 'Dừng do lỗi',
  interrupted: 'Tạm dừng',
  undoing: 'Đang hoàn tác',
  undone: 'Đã hoàn tác',
};
export const jobState = (s: string) => STATE[s] ?? s;
export const JOB_TONE: Record<string, string> = { running: 'run', done: 'ok', failed: 'bad', interrupted: 'warn', undoing: 'run', undone: '' };
export const jobKind = (j: Pick<Job, 'kind' | 'origin'>) => (j.kind === 'dry_run' ? 'Chạy thử' : j.origin === 'file' ? 'Nhập từ tệp' : 'Nhập');
export const jobResult = (j: Pick<Job, 'report' | 'error'>) => {
  if (!j.report.length) return j.error ? 'Lỗi' : '—';
  const n = j.report.reduce((s, r) => s + r.created + r.updated, 0);
  return `${n.toLocaleString('vi-VN')} bản ghi`;
};
