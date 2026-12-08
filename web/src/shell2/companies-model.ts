/** Pure helpers of Công ty (shell v2: CompaniesHome.tsx, CompanyProfile.tsx) – kept apart so tests can run them without a browser. */

export type PropType = 'text' | 'textarea' | 'number' | 'currency' | 'date' | 'datetime' | 'select' | 'multiselect' | 'checkbox' | 'url' | 'email' | 'phone' | 'user' | 'file';
export interface CoField {
  key: string;
  label: string;
  type: PropType | 'id';
  options?: string[];
  optionLabels?: Record<string, string>;
  required?: boolean;
  group_key?: string;
}

export const SIZES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+'];

/** The lifecycle stages of a company (server/services/objects.ts LIFECYCLE_STAGES) in Vietnamese. */
export const STAGE_VI: Record<string, string> = {
  subscriber: 'Người theo dõi',
  lead: 'Tiềm năng',
  mql: 'MQL',
  sql: 'SQL',
  opportunity: 'Cơ hội',
  customer: 'Khách hàng',
  evangelist: 'Người giới thiệu',
  other: 'Khác',
};
/** t2-st tone of a stage: green for customers, waiting for those in talks, none for the rest. */
export const stageTone = (s: string) => (s === 'customer' || s === 'evangelist' ? 'ok' : s === 'opportunity' || s === 'sql' || s === 'mql' ? 'wait' : 'none');

/** The standard fields of a company, as the classic page has them (pages/Companies.tsx COMPANY_STANDARD), labelled in Vietnamese. */
export const CO_FIELDS: CoField[] = [
  { key: 'name', label: 'Tên công ty', type: 'text', required: true },
  { key: 'domain', label: 'Tên miền', type: 'text' },
  { key: 'industry', label: 'Ngành', type: 'text' },
  { key: 'size', label: 'Quy mô (nhân sự)', type: 'select', options: SIZES },
  { key: 'lifecycle_stage', label: 'Giai đoạn', type: 'select', options: Object.keys(STAGE_VI), optionLabels: STAGE_VI },
  { key: 'owner_id', label: 'Phụ trách', type: 'user' },
  { key: 'phone', label: 'Điện thoại', type: 'phone' },
  { key: 'website', label: 'Website', type: 'url' },
  { key: 'address', label: 'Địa chỉ', type: 'text' },
  { key: 'postal_code', label: 'Mã bưu chính', type: 'text' },
  { key: 'city', label: 'Tỉnh/Thành phố', type: 'text' },
  { key: 'country', label: 'Quốc gia', type: 'text' },
  { key: 'description', label: 'Mô tả', type: 'textarea' },
];
/** Computed list fields (filter and sort only). */
export const CO_COMPUTED: CoField[] = [
  { key: 'contacts_count', label: 'Số liên hệ', type: 'number' },
  { key: 'open_deals_count', label: 'Cơ hội đang mở', type: 'number' },
  { key: 'open_deals_value', label: 'Giá trị cơ hội đang mở', type: 'currency' },
  { key: 'deals_count', label: 'Số cơ hội', type: 'number' },
  { key: 'deals_value', label: 'Giá trị cơ hội (trừ thua)', type: 'currency' },
  { key: 'created_at', label: 'Ngày tạo', type: 'datetime' },
  { key: 'updated_at', label: 'Ngày sửa', type: 'datetime' },
];

/** Sort choices of the list: [value of ?sort, label]. */
export const SORTS: [string, string][] = [
  ['', 'Sửa gần đây'],
  ['name', 'Tên A → Z'],
  ['-contacts_count', 'Nhiều liên hệ nhất'],
  ['-open_deals_value', 'Cơ hội lớn nhất'],
  ['-created_at', 'Mới tạo nhất'],
];

/** Optional columns behind the "+" of the table head (the five default ones are always there). */
export type CoCol = 'stage' | 'city' | 'phone' | 'size' | 'value' | 'created';
export const OPTIONAL_COLS: [CoCol, string][] = [
  ['stage', 'Giai đoạn'],
  ['city', 'Tỉnh/Thành phố'],
  ['phone', 'Điện thoại'],
  ['size', 'Quy mô'],
  ['value', 'Giá trị cơ hội (trừ thua)'],
  ['created', 'Ngày tạo'],
];
const COLS_KEY = 'aif.companies.cols';
export function readCols(): CoCol[] {
  try {
    const v = JSON.parse(localStorage.getItem(COLS_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((k): k is CoCol => OPTIONAL_COLS.some(([c]) => c === k)) : [];
  } catch {
    return [];
  }
}
export function saveCols(cols: CoCol[]) {
  try {
    localStorage.setItem(COLS_KEY, JSON.stringify(cols));
  } catch {
    /* private window */
  }
}

/** The letter(s) of a company's badge: the first letter of the name after "Công ty TNHH", "Công ty Cổ phần" and the like. */
export function coInitial(name: string): string {
  const rest = name.replace(/^(công ty|cty)\s+((tnhh|cổ phần|cp)\s+)?((một|hai) thành viên\s+)?/i, '').trim() || name.trim();
  return (rest.charAt(0) || '?').toUpperCase();
}

/** "phugiafood.vn" from a website or domain, for showing. */
export function siteLabel(website?: string, domain?: string): string {
  const w = (website || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
  return w || domain || '';
}
export function siteHref(website?: string, domain?: string): string {
  if (website) return /^https?:\/\//i.test(website) ? website : `https://${website}`;
  return domain ? `https://${domain}` : '';
}

const SOURCE_VI: Record<string, string> = { manuell: 'nhập tay', API: 'API', Import: 'nhập CSV', 'CSV-Import': 'nhập CSV', Kontakt: 'từ liên hệ', 'E-Mail-Domain': 'từ tên miền email' };
export const sourceVi = (s?: string) => (s ? (SOURCE_VI[s] ?? s) : '');

const LABEL_VI: Record<string, string> = {
  Name: 'Tên',
  Domain: 'Tên miền',
  Branche: 'Ngành',
  'Größe (Mitarbeitende)': 'Quy mô',
  Größe: 'Quy mô',
  Telefon: 'Điện thoại',
  Webseite: 'Website',
  Adresse: 'Địa chỉ',
  PLZ: 'Mã bưu chính',
  Ort: 'Thành phố',
  Land: 'Quốc gia',
  Zuständig: 'Phụ trách',
  Lebenszyklusphase: 'Giai đoạn',
  Phase: 'Giai đoạn',
  Beschreibung: 'Mô tả',
};
const TYPE_VI: Record<string, string> = { Kontakt: 'liên hệ', Deal: 'cơ hội', Aufgabe: 'công việc', Firma: 'công ty', Termin: 'lịch hẹn', Ticket: 'phiếu hỗ trợ', Rechnung: 'hóa đơn' };
const quoted = (s: string) => /„(.*)“/.exec(s)?.[1] ?? '';

/**
 * The company's own log lines (server/modules/companies.ts writes them in German) read in Vietnamese; anything else as it came.
 * Contact activities and notes are already the contact's words.
 */
export function activityVi(a: { kind?: string; type: string; summary: string }): string {
  if (a.kind !== 'company') return a.summary;
  const s = a.summary;
  switch (a.type) {
    case 'company.created': {
      const src = /\(([^)]*)\)/.exec(s)?.[1];
      return `Đã tạo công ty${src ? ` (${sourceVi(src)})` : ''}`;
    }
    case 'task.created':
      return `Đã tạo công việc „${quoted(s)}“`;
    case 'company.merged':
      return `Đã gộp „${quoted(s)}“ vào công ty này`;
    case 'association.added':
    case 'association.removed': {
      const word = s.split(' „')[0];
      return `${a.type === 'association.added' ? 'Đã liên kết' : 'Đã bỏ liên kết'} ${TYPE_VI[word] ?? word.toLowerCase()} „${quoted(s)}“`;
    }
    case 'company.updated':
      return s
        .split(' · ')
        .map((part) => {
          const i = part.indexOf(': ');
          if (i < 0) return part;
          const k = part.slice(0, i);
          return `${LABEL_VI[k] ?? k}: ${part.slice(i + 2)}`;
        })
        .join(' · ');
    default:
      return s;
  }
}

/** Status of a deal in Vietnamese with its t2-st tone. */
export const DEAL_STATUS: Record<string, [string, string]> = {
  open: ['Đang mở', 'wait'],
  won: ['Đã thắng', 'ok'],
  lost: ['Đã thua', 'bad'],
  abandoned: ['Đã bỏ', 'none'],
};
