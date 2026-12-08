/** Words of Dự án v2 (ProjectHome.tsx). The stored status keys stay the classic ones (pages/Project.tsx). */

export const PROJECT_STATUS: Record<string, [string, string]> = {
  idee: ['Ý tưởng', ''],
  entwicklung: ['Đang xây dựng', 'warn'],
  beta: ['Chạy thử', 'run'],
  live: ['Đang chạy', 'ok'],
  pausiert: ['Tạm dừng', ''],
  archiviert: ['Lưu trữ', ''],
};

export type ProjectTab = 'overview' | 'numbers' | 'files' | 'tech';
export const PROJECT_TABS: [ProjectTab, string][] = [
  ['overview', 'Tổng quan'],
  ['numbers', 'Chỉ số & liên kết'],
  ['files', 'Tài liệu & tệp'],
  ['tech', 'Kỹ thuật'],
];

export const DOC_KIND: Record<string, string> = { artifact: 'Artifact', report: 'Báo cáo', doc: 'Tài liệu', session: 'Phiên làm việc', link: 'Liên kết' };

/** The website figure: online/offline, the share of good checks in 7 days. */
export function uptimeText(u: { last: { ok: number; status: number; ms: number } | null; week_pct: number | null } | undefined): { text: string; sub: string; tone: string } {
  const last = u?.last;
  if (!last) return { text: 'Chưa kiểm tra', sub: '', tone: 'c2-muted' };
  const pct = u?.week_pct != null ? `${String(u.week_pct).replace('.', ',')}% trong 7 ngày` : '';
  return { text: last.ok ? 'Hoạt động' : 'Không truy cập được', sub: pct, tone: last.ok ? 'pj2-up' : 't2-bad' };
}
