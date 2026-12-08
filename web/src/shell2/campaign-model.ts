/**
 * The campaign composer of the new frame (CampaignComposer.tsx): merge variables as readable chips, the sample person of the
 * preview and the SMS character count. Pure, so tests/campaign-composer.test.ts can check it.
 *
 * Merge variables stay stored exactly as before (`{{contact.first_name}}`, `{{contact.first_name|bạn}}` …): only the screen
 * shows them as chips.
 */

export type Step = 'content' | 'audience' | 'send';
export const STEPS: [Step, string][] = [
  ['content', 'Nội dung'],
  ['audience', 'Người nhận'],
  ['send', 'Gửi'],
];

export const STATUS_LABEL: Record<string, string> = { draft: 'Nháp', scheduled: 'Đã lên lịch', testing: 'Đang thử A/B', sending: 'Đang gửi', sent: 'Đã gửi' };
export const STATUS_TONE: Record<string, string> = { draft: 'gray', scheduled: 'yellow', testing: 'purple', sending: 'blue', sent: 'green' };
export const CHANNEL_LABEL: Record<string, string> = { email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp' };
export const RECIPIENT_LABEL: Record<string, [string, string]> = {
  sent: ['Đã gửi', 'green'],
  failed: ['Lỗi', 'red'],
  pending: ['Đang chờ', 'gray'],
  sending: ['Đang gửi', 'blue'],
  held: ['Chờ bản thắng', 'purple'],
  skipped: ['Bỏ qua', 'gray'],
};

/** The variables of the picker: the stored path and the label people read. */
export const MERGE_GROUPS: { label: string; fields: [string, string][] }[] = [
  {
    label: 'Khách hàng',
    fields: [
      ['contact.first_name', 'Tên khách'],
      ['contact.last_name', 'Họ'],
      ['contact.name', 'Họ tên'],
      ['contact.email', 'Email khách'],
      ['contact.phone', 'SĐT khách'],
      ['contact.company', 'Công ty khách'],
      ['contact.address', 'Địa chỉ khách'],
      ['contact.city', 'Thành phố'],
      ['contact.website', 'Website khách'],
    ],
  },
  {
    label: 'Doanh nghiệp của anh/chị',
    fields: [
      ['location.name', 'Tên doanh nghiệp'],
      ['location.address', 'Địa chỉ DN'],
      ['location.phone', 'SĐT DN'],
      ['location.email', 'Email DN'],
      ['location.website', 'Website DN'],
    ],
  },
];
export const UNSUBSCRIBE_PATH = 'unsubscribe_url';
const EXTRA_LABELS: Record<string, string> = { 'contact.full_name': 'Họ tên', [UNSUBSCRIBE_PATH]: 'Link huỷ đăng ký', 'contract.title': 'Tên hợp đồng', 'contract.url': 'Link ký hợp đồng' };
/** The fallback the picker offers for the first name: "Chào bạn" when a contact has no name. */
export const DEFAULT_FALLBACK = 'bạn';

export type Part = { text: string } | { token: string; path: string; fallback?: string };
const TOKEN = /\{\{\s*([\w.]+)\s*(?:\|([^}]*))?\}\}/g;

/** Text with merge variables → text pieces and variables, in order; joining `text`/`token` gives the input back. */
export function tokenize(value: string): Part[] {
  const out: Part[] = [];
  let last = 0;
  for (const m of value.matchAll(TOKEN)) {
    if (m.index! > last) out.push({ text: value.slice(last, m.index) });
    out.push({ token: m[0], path: m[1], ...(m[2] !== undefined ? { fallback: m[2] } : {}) });
    last = m.index! + m[0].length;
  }
  if (last < value.length) out.push({ text: value.slice(last) });
  return out;
}

/** What a chip says: "Tên khách", with its fallback "Tên khách · bạn"; custom fields by their label. */
export function tokenLabel(path: string, fallback: string | undefined, custom: Record<string, string> = {}): string {
  let label = EXTRA_LABELS[path];
  for (const g of MERGE_GROUPS) for (const [p, l] of g.fields) if (p === path) label = l;
  if (!label && path.startsWith('contact.custom.')) label = custom[path.slice(15)] ?? path.slice(15);
  label ??= path;
  const fb = fallback?.trim();
  return fb ? `${label} · ${fb}` : label;
}

export const mergeToken = (path: string, fallback?: string) => `{{${path}${fallback ? `|${fallback}` : ''}}}`;

/** The sample person of the preview (the real values come at send time). */
export const SAMPLE_CONTACT = {
  first_name: 'Lan',
  last_name: 'Nguyễn Thị',
  name: 'Nguyễn Thị Lan',
  full_name: 'Nguyễn Thị Lan',
  email: 'lan.nguyen@vidu.vn',
  phone: '0901 234 567',
  company: 'Công ty Hoa Sen',
  address: '12 Lê Lợi, Quận 1',
  city: 'TP. Hồ Chí Minh',
  website: 'hoasen.vn',
  custom: {} as Record<string, string>,
};

export const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Fills the merge variables with the sample person and the own business, as sending would with a real contact. */
export function fillSample(text: string, location: Record<string, any> | undefined, opts: { escape?: boolean } = {}): string {
  const data: Record<string, any> = { contact: SAMPLE_CONTACT, location: { name: 'Doanh nghiệp của bạn', ...(location ?? {}) }, unsubscribe_url: '#' };
  return text.replace(TOKEN, (_m, path: string, fallback?: string) => {
    let cur: any = data;
    for (const k of path.split('.')) cur = cur == null ? undefined : cur[k];
    const v = cur === undefined || cur === null || cur === '' || typeof cur === 'object' ? (fallback ?? '').trim() : String(cur);
    return opts.escape ? escapeText(v) : v;
  });
}

// GSM 03.38: the basic set counts 1, the extension table 2; any other character makes the SMS Unicode (UCS-2).
const GSM_BASIC = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_EXT = '^{}\\[~]|€\f';

/** Characters and SMS parts of a text: 160/153 per part in GSM, 70/67 in Unicode (any Vietnamese diacritic). */
export function smsCount(text: string): { chars: number; segments: number; unicode: boolean; perSegment: number } {
  const chars = [...text];
  const unicode = chars.some((c) => !GSM_BASIC.includes(c) && !GSM_EXT.includes(c));
  const units = unicode ? chars.reduce((n, c) => n + (c.codePointAt(0)! > 0xffff ? 2 : 1), 0) : chars.reduce((n, c) => n + (GSM_EXT.includes(c) ? 2 : 1), 0);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const segments = units === 0 ? 0 : units <= single ? 1 : Math.ceil(units / multi);
  return { chars: units, segments, unicode, perSegment: segments > 1 ? multi : single };
}

/** The one line under the recipient count: who is left out and why. */
export function exclusionLine(aud: { total: number; reachable: number; no_consent?: number; bad_address?: number } | undefined, channel: string): string {
  if (!aud) return '';
  const consent = aud.no_consent ?? 0;
  const bad = aud.bad_address ?? 0;
  const missing = Math.max(0, aud.total - aud.reachable - consent - bad);
  const parts: string[] = [];
  if (missing) parts.push(`${missing} chặn liên lạc hoặc thiếu ${channel === 'email' ? 'email' : 'số điện thoại'}`);
  if (consent) parts.push(`${consent} chưa đồng ý nhận`);
  if (bad) parts.push(`${bad} địa chỉ không hợp lệ`);
  if (!parts.length) return aud.total ? `Tất cả ${aud.total} khách khớp bộ lọc đều nhận được.` : 'Chưa có khách nào khớp bộ lọc.';
  return `Trong ${aud.total} khách khớp bộ lọc, bỏ qua ${parts.join(', ')}.`;
}
