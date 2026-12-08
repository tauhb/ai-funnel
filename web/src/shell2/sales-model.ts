/** Words of Bán hàng v2 (SalesHome.tsx). The route keys stay the classic ones (sales/sequenzen …) so old links keep working. */

export type SalesTab = 'quotes' | 'sequences' | 'quotas' | 'dupes' | 'access';
export const SALES_TABS: [SalesTab, string, string][] = [
  ['quotes', 'Báo giá', 'sales/quotes'],
  ['sequences', 'Chuỗi bám đuổi', 'sales/sequenzen'],
  ['quotas', 'Chỉ tiêu', 'sales/quoten'],
  ['dupes', 'Trùng lặp', 'sales/dubletten'],
  ['access', 'Quyền xem', 'sales/zugriff'],
];
const ROUTE: Record<string, SalesTab> = { sequenzen: 'sequences', quoten: 'quotas', dubletten: 'dupes', zugriff: 'access' };
export const salesTab = (route?: string): Exclude<SalesTab, 'quotes'> => (ROUTE[route ?? ''] as Exclude<SalesTab, 'quotes'>) ?? 'sequences';

export const SEQ_STATE: Record<string, [string, string]> = { draft: ['Nháp', ''], active: ['Đang chạy', 'ok'], paused: ['Tạm dừng', 'warn'] };
export const PACE_TONE: Record<string, string> = { reached: 'ok', ahead: 'ok', on_track: 'run', behind: 'bad', closed: 'bad', none: '' };
export const CONFIDENCE: Record<string, [string, string]> = { high: ['Chắc chắn', 'ok'], medium: ['Có thể', 'warn'] };

/** "Tháng 12/2026" / "Quý 4/2026" from the period's kind and start date (the server label is German). */
export function periodLabel(kind: string, start: string): string {
  const [y, m] = start.split('-').map(Number);
  if (!y || !m) return start;
  return kind === 'quarter' ? `Quý ${Math.ceil(m / 3)}/${y}` : `Tháng ${m}/${y}`;
}
