/** Pure helpers of the Tự động & AI page (shell v2) – kept apart so the tests can run them without a browser. */

const num = (n: number) => n.toLocaleString('vi-VN');

/** "Khi khách đặt lịch · đã chạy 34 lần trong 30 ngày · 2 đang chờ" */
export function flowDetail(f: { status: string; when: string; runs30: number; waiting: number; failed30: number }): string {
  if (f.status === 'draft') return `Bản nháp · ${f.when.charAt(0).toLowerCase()}${f.when.slice(1)}`;
  const parts = [f.when, f.runs30 ? `đã chạy ${num(f.runs30)} lần trong 30 ngày` : 'chưa chạy lần nào trong 30 ngày'];
  if (f.waiting) parts.push(`${num(f.waiting)} đang chờ`);
  if (f.failed30) parts.push(`${num(f.failed30)} lần lỗi`);
  return parts.join(' · ');
}
