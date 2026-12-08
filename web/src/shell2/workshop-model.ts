/** Xưởng (Werkstatt) of the new frame: the Vietnamese labels and the little logic the screens share. */

import { currentLocation } from '../api';

export type Tone = 'ok' | 'wait' | 'bad' | 'run' | '';

/** A build's state: label and the dot colour of `.t2-st`. */
export const BUILD_STATUS: Record<string, readonly [string, Tone]> = {
  planning: ['Đang phân tích', 'run'],
  planned: ['Chờ bạn xác nhận', 'wait'],
  awaiting_approval: ['Chờ duyệt', 'wait'],
  building: ['Đang dựng', 'run'],
  done: ['Xong', 'ok'],
  failed: ['Lỗi', 'bad'],
  cancelled: ['Đã huỷ', ''],
  rejected: ['Bị từ chối', 'bad'],
  undone: ['Đã hoàn tác', ''],
};
export const buildStatus = (s: string) => BUILD_STATUS[s] ?? ([s, ''] as const);
export const BUSY = ['planning', 'building'];
export const isBusy = (s: string) => BUSY.includes(s);

/** A plugin's state on the list: released, off here, switched off by the watchdog, part of the core. */
export function pluginStatus(p: { status: string; active_here: boolean; enabled_here: boolean }): readonly [string, Tone] {
  if (p.status === 'killed') return ['Bị tắt tự động', 'bad'];
  if (p.status === 'in_core') return ['Đã vào lõi', ''];
  if (p.status !== 'active') return ['Đang tắt', ''];
  if (p.active_here && !p.enabled_here) return ['Đang tắt ở đây', ''];
  return ['Đã phát hành', 'ok'];
}

export const SCOPE_VI: Record<string, string> = { private: 'Riêng tư', location: 'Doanh nghiệp', agency: 'Toàn agency', marketplace: 'Chợ ứng dụng' };
export const STAGE_VI: Record<number, string> = { 1: 'Thiết lập', 2: 'Mini-app', 3: 'Tính năng lõi' };
export const SOURCE_VI: Record<string, string> = { ai: 'AI', change: 'Chỉnh sửa', example: 'Mẫu', import: 'Nhập', manual: 'Thủ công' };
export const ORIGIN_VI: Record<string, string> = { ai: 'AI dựng', example: 'Plugin mẫu', import: 'Đã nhập', werkstatt: 'AI dựng', manual: 'Thủ công' };
export const WHO_VI: Record<string, string> = { admins: 'chỉ admin', team: 'cả nhóm', everyone: 'mọi người' };
export const BLOCK_VI: Record<string, string> = { object_type: 'Đối tượng', workflow: 'Tự động hoá', custom_field: 'Trường khách', property: 'Trường', report: 'Báo cáo', dashboard: 'Bảng tổng hợp', agent: 'Nhân viên AI', template: 'Mẫu', form: 'Form', pipeline: 'Quy trình bán', tag: 'Thẻ', plugin: 'Plugin' };

/** AI costs are billed in US dollars: "0,38 $". */
export const usd = (v: number) => `${(v ?? 0).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;

/** What a build is, in one short line: change of a plugin, stage, or still being analysed. */
export const buildKind = (b: { kind: string; stage: number }) => (b.kind === 'change' ? 'Chỉnh sửa plugin' : b.stage ? `Cấp ${b.stage} · ${STAGE_VI[b.stage] ?? ''}` : 'Đang phân tích');

/** The steps of a build, for the stepper on the right: analysed → plan → (approval) → built → done. */
export function buildSteps(b: { status: string; needs_approval?: boolean; approval?: unknown }): { label: string; state: 'done' | 'now' | 'todo' | 'bad' }[] {
  const order = ['planning', 'planned', 'awaiting_approval', 'building', 'done'];
  const withApproval = !!b.needs_approval || !!b.approval || b.status === 'awaiting_approval';
  const steps = [
    ['planning', 'Phân tích'],
    ['planned', 'Kế hoạch'],
    ...(withApproval ? [['awaiting_approval', 'Duyệt']] : []),
    ['building', 'Dựng'],
    ['done', 'Xong'],
  ] as [string, string][];
  const bad = ['failed', 'cancelled', 'rejected'].includes(b.status);
  const at = bad ? -1 : order.indexOf(b.status === 'undone' ? 'done' : b.status);
  return steps.map(([k, label]) => {
    const i = order.indexOf(k);
    // a failed, cancelled or rejected request: what was reached stays green, the last step names how it ended
    if (bad) return k === 'done' ? { label: buildStatus(b.status)[0], state: 'bad' } : { label, state: i <= 1 && b.status !== 'cancelled' ? 'done' : 'todo' };
    return { label, state: i < at || (k === 'done' && at === order.length - 1) ? 'done' : i === at ? 'now' : 'todo' };
  });
}

/** Filters of the home list. */
export const HOME_FILTERS = [
  ['all', 'Tất cả'],
  ['busy', 'Đang dựng'],
  ['waiting', 'Chờ duyệt'],
  ['live', 'Đã phát hành'],
  ['history', 'Lịch sử yêu cầu'],
] as const;
export type HomeFilter = (typeof HOME_FILTERS)[number][0];

/** The admin tabs (only admins see them, as on the classic page). */
export const ADMIN_TABS = [
  ['approvals', 'Phê duyệt'],
  ['agency', 'Tất cả plugin'],
  ['policy', 'Chính sách'],
  ['flags', 'Cờ tính năng'],
  ['core', 'Tính năng lõi'],
] as const;

/** A link of a note or an admin row may live in another sub-account: `?loc=` there. */
export function splitLink(url: string): { path: string; loc: string | null } {
  const u = new URL(url, location.origin);
  const loc = u.searchParams.get('loc');
  u.searchParams.delete('loc');
  return { path: `${u.pathname}${u.search}`.replace(/^\/app\//, ''), loc: loc && loc !== currentLocation() ? loc : null };
}
