/**
 * Pure helpers of the inbox of shell v2 (Inbox.tsx): the list time, the message source in Vietnamese, what the "Lọc"
 * button counts, the open deal and the next appointment of the customer panel. No React here, so
 * tests/shell2-inbox-model.test.ts can check them.
 */

export interface InboxFilterState {
  view: string;
  filter: string;
  channel: string;
  mailbox: string;
  tag: string;
  pipeline_id: string;
  stage_id: string;
  owner: string;
}

/** The views of the team inbox, most used first. */
export const VIEWS: [string, string][] = [
  ['open', 'Đang mở'],
  ['mine', 'Của tôi'],
  ['unassigned', 'Chưa giao'],
  ['all', 'Tất cả'],
  ['team', 'Nhóm'],
  ['waiting', 'Chờ khách'],
  ['snoozed', 'Đã hoãn'],
  ['sla', 'Sắp quá hạn'],
  ['mentions', 'Nhắc đến tôi'],
  ['done', 'Đã xong'],
];

export const QUICK: [string, string][] = [
  ['all', 'Tất cả'],
  ['unread', 'Chưa đọc'],
  ['starred', '★ Đánh dấu'],
  ['drafts', 'Bản nháp'],
  ['spam', 'Spam'],
];

export const CHANNEL_WORD: Record<string, string> = {
  email: 'Email',
  sms: 'SMS',
  chat: 'Chat web',
  call: 'Cuộc gọi',
  whatsapp: 'WhatsApp',
  messenger: 'Messenger',
  instagram: 'Instagram',
  telegram: 'Telegram',
  discord: 'Discord',
  push: 'Push',
  comment: 'Bình luận',
};

/** How many narrowings the "Lọc" button shows (the default view of the team inbox does not count). */
export function filterCount(f: InboxFilterState, defaultView: string): number {
  return [f.view !== defaultView, f.filter !== 'all', !!f.channel, !!f.mailbox, !!f.tag, !!f.pipeline_id, !!f.owner].filter(Boolean).length;
}

/** Upstream writes German source markers on messages; they read in Vietnamese, the obvious ones not at all. */
const SOURCE: Record<string, string> = {
  terminbestätigung: 'Xác nhận lịch hẹn',
  terminerinnerung: 'Nhắc lịch hẹn',
  terminabsage: 'Hủy lịch hẹn',
  kampagne: 'Chiến dịch',
  workflow: 'Workflow',
  'ki-assistent': 'Trợ lý AI',
  'ki-bot': 'Bot AI',
};
const HIDDEN = new Set(['', 'eingehend', 'manuell', 'ausgehend']);

export function sourceText(raw: string | null | undefined): string {
  const s = String(raw ?? '').trim();
  if (HIDDEN.has(s.toLowerCase())) return '';
  return SOURCE[s.toLowerCase()] ?? s;
}

/** The list time: "09:12" today, "Hôm qua", else dd/mm. */
export function listTime(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (d.toDateString() === now.toDateString()) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Hôm qua';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** The next appointment that is not cancelled and not over. */
export function nextAppointment<T extends { start_at: string; status?: string }>(list: T[] | null | undefined, now = new Date()): T | null {
  return (
    (list ?? [])
      .filter((a) => !['cancelled', 'canceled', 'blocked', 'noshow'].includes(String(a.status ?? '')) && new Date(a.start_at).getTime() >= now.getTime())
      .sort((a, b) => a.start_at.localeCompare(b.start_at))[0] ?? null
  );
}

/** The open deal with the highest value. */
export function openDeal<T extends { status?: string; value?: number }>(list: T[] | null | undefined): T | null {
  return (list ?? []).filter((o) => (o.status ?? 'open') === 'open').sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0] ?? null;
}

/** One letter for the small round mark of the assignee: the given name, which Vietnamese names put last ("Nguyễn Thu Hà" → "H"). */
export function assigneeMark(name: string | null | undefined): string {
  const w = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  return w.length ? w[w.length - 1][0].toUpperCase() : '';
}
