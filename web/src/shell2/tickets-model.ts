/**
 * Words and small rules of Hỗ trợ khách (TicketsDesk.tsx): the status tabs, priorities, sources, the SLA chip and the
 * lines of the ticket's timeline – all in Vietnamese. The server keeps German ids (priority `hoch`, source `Telefon`);
 * they are only shown through these maps.
 */

export type TabKey = 'new' | 'open' | 'waiting' | 'done' | 'all';

/** The four status tabs of the list (stage kinds of the helpdesk pipeline) and "Tất cả" in the filter. */
export const TABS: [TabKey, string, string][] = [
  ['new', 'Mới', 'new'],
  ['open', 'Đang xử lý', 'open'],
  ['waiting', 'Chờ khách', 'waiting'],
  ['done', 'Đã xong', 'resolved,closed'],
];

/** Query of a tab: `kind=…` for the four, `state=all` for "Tất cả". */
export const tabQuery = (tab: TabKey) => (tab === 'all' ? 'state=all' : `kind=${TABS.find(([k]) => k === tab)![2]}`);

/** The tab a ticket belongs in. */
export const tabOf = (kind: string): TabKey => (kind === 'resolved' || kind === 'closed' ? 'done' : kind === 'new' || kind === 'waiting' ? kind : 'open');

export const PRIORITY: Record<string, string> = { niedrig: 'Thấp', normal: 'Bình thường', hoch: 'Cao', dringend: 'Khẩn cấp' };
export const PRIORITY_ORDER = ['dringend', 'hoch', 'normal', 'niedrig'];
export const prioWord = (p: string) => PRIORITY[p] ?? p;

/** Sources the server stores in German. */
export const SOURCE: Record<string, string> = {
  'E-Mail': 'Email',
  Chat: 'Chat',
  WhatsApp: 'WhatsApp',
  SMS: 'SMS',
  Formular: 'Biểu mẫu',
  Portal: 'Cổng khách',
  Telefon: 'Điện thoại',
  manuell: 'Thủ công',
  API: 'API',
  Workflow: 'Quy trình tự động',
  Import: 'Nhập dữ liệu',
  App: 'Ứng dụng',
};
export const sourceWord = (s?: string | null) => (s ? (SOURCE[s] ?? s) : '');

export const CHANNELS: [string, string][] = [
  ['email', 'Email'],
  ['sms', 'SMS'],
  ['chat', 'Live chat'],
  ['whatsapp', 'WhatsApp'],
];
export const channelWord = (c?: string | null) => CHANNELS.find(([k]) => k === c)?.[1] ?? (c === 'portal' ? 'Cổng khách' : c === 'app' ? 'Ứng dụng' : (c ?? ''));

export const SLA_FILTERS: [string, string][] = [
  ['at_risk', 'Có nguy cơ'],
  ['warning', 'Sắp hết hạn'],
  ['breached', 'Quá hạn'],
];
export const SORTS: [string, string][] = [
  ['', 'Mới cập nhật'],
  ['due', 'SLA trước'],
  ['priority', 'Ưu tiên'],
  ['created', 'Mới tạo'],
  ['number', 'Số phiếu'],
];

/** "5 phút" · "3 giờ" · "2 ngày". */
export function dur(ms: number): string {
  const m = Math.max(1, Math.round(Math.abs(ms) / 60000));
  if (m < 60) return `${m} phút`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} giờ`;
  return `${Math.round(h / 24)} ngày`;
}

/** Minutes as "45 phút" · "1,5 giờ" · "2,1 ngày" (the averages of Tổng quan). */
export function minutesText(m: number | null | undefined): string {
  if (m === null || m === undefined) return '—';
  if (m < 60) return `${Math.round(m)} phút`;
  if (m < 48 * 60) return `${(m / 60).toFixed(1).replace('.', ',')} giờ`;
  return `${(m / 1440).toFixed(1).replace('.', ',')} ngày`;
}

export type SlaTone = 'ok' | 'bad' | 'warn' | 'calm';

/** The SLA timer that matters now: the first answer until it went out, then the resolution. */
export function slaInfo(tk: any, now: number): { text: string; tone: SlaTone } | null {
  const done = tk.status_kind === 'resolved' || tk.status_kind === 'closed';
  if (done) {
    if (tk.sla?.resolution === 'met') return { text: 'Đạt SLA', tone: 'ok' };
    if (tk.sla?.resolution === 'missed') return { text: 'Trượt SLA', tone: 'bad' };
    return null;
  }
  let kind = '';
  let due = '';
  let warn = '';
  if (!tk.first_response_at && tk.first_response_due_at) [kind, due, warn] = ['Phản hồi', tk.first_response_due_at, tk.first_response_warn_at];
  else if (tk.sla_paused_at && tk.resolution_due_at && tk.resolution_due_at > tk.sla_paused_at) return { text: 'SLA tạm dừng', tone: 'calm' };
  else if (tk.resolution_due_at) [kind, due, warn] = ['Giải quyết', tk.resolution_due_at, tk.resolution_warn_at];
  if (!due) return null;
  const left = Date.parse(due) - now;
  if (left <= 0) return { text: `${kind} quá hạn ${dur(left)}`, tone: 'bad' };
  if (warn && now >= Date.parse(warn)) return { text: `${kind} còn ${dur(left)}`, tone: 'warn' };
  return { text: `${kind} trong ${dur(left)}`, tone: 'calm' };
}

/** "Phản hồi đầu" and "Giải quyết" of the details column. */
export function slaLines(tk: any, dt: (s?: string | null) => string): [string, string][] {
  const first = tk.first_response_at
    ? `${dt(tk.first_response_at)}${tk.sla?.first === 'met' ? ' ✓' : tk.sla?.first === 'missed' ? ' (trễ)' : ''}`
    : tk.first_response_due_at
      ? `hạn ${dt(tk.first_response_due_at)}`
      : '—';
  const resolution = tk.resolved_at
    ? `${dt(tk.resolved_at)}${tk.sla?.resolution === 'met' ? ' ✓' : tk.sla?.resolution === 'missed' ? ' (trễ)' : ''}`
    : tk.sla?.resolution === 'paused'
      ? 'tạm dừng (chờ khách)'
      : tk.resolution_due_at
        ? `hạn ${dt(tk.resolution_due_at)}`
        : '—';
  return [
    ['Phản hồi đầu', first],
    ['Giải quyết', resolution],
  ];
}

export const FACES = ['😞', '🙁', '😐', '🙂', '😄'];
const CSAT_WORD: Record<string, string> = { 'Sehr unzufrieden': 'Rất không hài lòng', Unzufrieden: 'Không hài lòng', Neutral: 'Bình thường', Zufrieden: 'Hài lòng', 'Sehr zufrieden': 'Rất hài lòng' };

const VIA: Record<string, string> = { email: 'Email', portal: 'Cổng khách', form: 'Biểu mẫu', workflow: 'Quy trình tự động', import: 'Nhập dữ liệu', sla: 'SLA', api: 'API' };
export const viaWord = (v?: string) => (v ? (VIA[v] ?? v.toUpperCase()) : '');

/**
 * The line of a system event (status, priority, assignment, SLA, CSAT). Built from the event's data, so German bodies
 * stored by the server never show.
 */
export function eventText(e: any, people: { id: string; name: string }[], teams: { id: string; name: string }[]): string {
  const d = e.data ?? {};
  const who = e.user_name ? ` · ${e.user_name}` : d.via === 'workflow' ? ' · Quy trình tự động' : d.via === 'sla' ? ' · SLA' : '';
  switch (e.type) {
    case 'status':
      return `Trạng thái: ${e.body}${who}`;
    case 'priority':
      return `Ưu tiên: ${prioWord(d.from)} → ${prioWord(d.to)}${d.via === 'sla' ? ' (quá hạn SLA)' : who}`;
    case 'assigned': {
      const owner = people.find((a) => a.id === d.owner_id)?.name;
      const team = teams.find((x) => x.id === d.team_id)?.name;
      return `${d.owner_id ? `Đã giao cho ${owner ?? 'nhân viên'}` : 'Bỏ người phụ trách'}${team ? ` (nhóm ${team})` : ''}${d.auto ? ' · tự động' : who}`;
    }
    case 'sla_warning':
      return `${d.kind === 'first_response' ? 'Phản hồi đầu' : 'Giải quyết'}: SLA sắp hết hạn`;
    case 'sla_breached':
      return `${d.kind === 'first_response' ? 'Phản hồi đầu' : 'Giải quyết'}: quá hạn SLA`;
    case 'csat':
      return `Đánh giá: ${FACES[d.score - 1] ?? ''} ${d.score}/5${d.label ? ` – ${CSAT_WORD[d.label] ?? d.label}` : ''}${e.body ? `: “${e.body}”` : ''}`;
    case 'csat_sent':
      return 'Đã gửi khảo sát hài lòng';
    case 'merged':
      return d.into ? 'Đã ghép vào phiếu khác' : `Đã ghép phiếu #${d.number ?? ''}`;
    case 'released': {
      const v = d.version ? ` – phiên bản ${d.version}` : '';
      return `Đã xử lý${v}${who}`;
    }
    case 'field':
      return `${e.body}${who}`;
    default:
      return `${e.body ?? ''}${who}`;
  }
}

/** "Ticket #4 „Betreff“ zusammengeführt" – the body of a merge into this ticket, in Vietnamese. */
export function mergedBody(body: string): string {
  return String(body ?? '')
    .replace(/^Ticket #(\d+) „([^“]*)“ zusammengeführt/, 'Đã ghép phiếu #$1 “$2”')
    .replace(/^Zusammengeführt in Ticket #(\d+)/, 'Đã ghép vào phiếu #$1')
    .replace(/^Ticket #(\d+) „([^“]*)“ als Duplikat hierher zusammengeführt\./, 'Phiếu #$1 “$2” trùng lặp, đã ghép vào đây.');
}

/** "Hôm nay 09:25" · "Hôm qua" · "07/12" for the list. */
export function listTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === now.toDateString()) return hm;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Hôm qua';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Filters of the list beside the tab; the keys are the query keys of GET /api/tickets. */
export const FILTER_KEYS = ['priority', 'owner', 'team_id', 'category', 'tag', 'source', 'sla', 'pipeline_id', 'sort'] as const;
export type Filters = Partial<Record<(typeof FILTER_KEYS)[number], string>>;

/** How many filters narrow the list (sorting does not count). */
export const filterCount = (f: Filters) => FILTER_KEYS.filter((k) => k !== 'sort' && f[k]).length;

/** Filters from the address: links like tickets?owner=<id> or ?sla=breached (Khối lượng, dashboards). */
export function filtersFromSearch(search: string): { f: Filters; tab?: TabKey; q?: string } {
  const p = new URLSearchParams(search);
  const f: Filters = {};
  for (const k of FILTER_KEYS) if (p.get(k)) f[k] = p.get(k)!;
  const state = p.get('state');
  const tab: TabKey | undefined = state === 'all' ? 'all' : state === 'resolved' || state === 'closed' ? 'done' : state === 'open' ? undefined : undefined;
  return { f, tab, q: p.get('q') ?? undefined };
}

/** Saved views of the classic page keep `state` (open/resolved/closed/all) – their tab here. */
export const tabOfState = (state?: string): TabKey | undefined => (state === 'all' ? 'all' : state === 'resolved' || state === 'closed' ? 'done' : undefined);
