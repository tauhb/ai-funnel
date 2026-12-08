/**
 * AI Studio in shell v2 (AiStudioHome.tsx): the pure parts – example prompts, a project name from a prompt, the numbers of a
 * card and of a turn, and the prompt handed from the home to the new project's chat.
 */

export type Stack = 'react' | 'html';

/** The chips under the prompt box: a click fills the box and picks the template. */
export const EXAMPLES: { id: string; label: string; stack: Stack; prompt: string }[] = [
  { id: 'course', label: 'Landing khóa học', stack: 'html', prompt: 'Làm landing page cho khóa học online: tiêu đề mạnh, 3 lợi ích, giới thiệu giảng viên, học phí, cảm nhận học viên và nút đăng ký học thử.' },
  { id: 'spa', label: 'Trang đặt lịch spa', stack: 'react', prompt: 'Làm trang đặt lịch cho spa: chọn dịch vụ, chọn ngày và giờ trống, nhập tên và số điện thoại, cuối cùng hiện tóm tắt để xác nhận.' },
  { id: 'quote', label: 'Máy tính báo giá', stack: 'react', prompt: 'Làm máy tính báo giá nhỏ: chọn số lượng và gói, phụ phí giao nhanh tùy chọn, giảm 10% từ 50 sản phẩm, hiện tạm tính, VAT và tổng tiền ngay.' },
  { id: 'event', label: 'Trang sự kiện', stack: 'html', prompt: 'Làm trang giới thiệu sự kiện offline: thời gian, địa điểm, diễn giả, lịch trình, đồng hồ đếm ngược và nút giữ chỗ.' },
];

export const STACKS: [Stack, string][] = [
  ['html', 'Trang web'],
  ['react', 'Ứng dụng'],
];
export const stackLabel = (s: string) => (s === 'html' ? 'HTML' : 'React');

const VERBS = /^(hãy\s+)?(làm|tạo|xây dựng|xây|dựng|thiết kế|viết)\s+(cho\s+(em|anh|chị|tôi|mình)\s+)?(một\s+|1\s+)?/i;

/** "Làm landing page cho khóa học yoga: …" → "Landing page cho khóa học yoga" (at most 60 characters, on a word). */
export function nameFromPrompt(prompt: string): string {
  let s = prompt.trim().split(/[\n:.;!?]/)[0]!.replace(VERBS, '').trim();
  if (s.length > 60) {
    const cut = s.slice(0, 60);
    s = (cut.lastIndexOf(' ') > 30 ? cut.slice(0, cut.lastIndexOf(' ')) : cut).replace(/[,\s–-]+$/, '') + '…';
  }
  s = s.replace(/,+$/, '');
  return s ? s[0]!.toLocaleUpperCase('vi-VN') + s.slice(1) : 'Dự án mới';
}

export const num = (n: number) => Math.round(n || 0).toLocaleString('vi-VN');

/** The provider's cost in dollars: "$0,09", small amounts with four places. */
export const usd = (n: number) => `$${(n || 0).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 0.01 ? 4 : 2 })}`;

/** "11 giây", "2 phút 5 giây" */
export function took(ms: number): string {
  const s = Math.max(1, Math.round((ms || 0) / 1000));
  return s < 60 ? `${s} giây` : `${Math.floor(s / 60)} phút${s % 60 ? ` ${s % 60} giây` : ''}`;
}

/** "Hôm nay 14:05", "Hôm qua", "05/12" */
export function when(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (diff === 0) return `Hôm nay ${hm}`;
  if (diff === 1) return `Hôm qua ${hm}`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// --- the prompt handed from the home to the new project ----------------------------------------------------------------
const KEY = 'pghl.studio2.prompt';
export function stash(projectId: string, prompt: string) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ id: projectId, prompt }));
  } catch {
    /* storage blocked: the chat starts empty */
  }
}
/** The prompt stashed for this project, once. */
export function take(projectId: string): string {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { id: string; prompt: string } | null;
    if (!v || v.id !== projectId) return '';
    sessionStorage.removeItem(KEY);
    return v.prompt;
  } catch {
    return '';
  }
}
