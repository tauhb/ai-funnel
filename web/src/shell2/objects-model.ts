/**
 * Words and small helpers shared by Đối tượng (ObjectsHome.tsx) and Trường dữ liệu (FieldsHome.tsx) of shell v2.
 * Data: /api/objects (custom object types with their fields), /api/properties (fields of every object, groups, standard fields).
 */

export interface FieldRow {
  id?: string;
  key: string;
  label: string;
  type: string;
  options?: string[];
  group_key?: string;
  description?: string;
  required?: boolean;
  unique?: boolean;
  position?: number;
  object_key?: string;
}

export interface ObjType {
  id: string;
  key: string;
  singular: string;
  plural: string;
  icon: string;
  description: string;
  primary_property: string;
  records: number;
  properties: FieldRow[];
  groups: { id: string; key: string; label: string }[];
}

/** Field types with plain Vietnamese names, in the order people look for them. */
export const FIELD_TYPE: Record<string, string> = {
  text: 'Văn bản',
  textarea: 'Văn bản dài',
  number: 'Số',
  currency: 'Số tiền',
  date: 'Ngày',
  datetime: 'Ngày giờ',
  select: 'Danh sách chọn',
  multiselect: 'Chọn nhiều',
  checkbox: 'Có / Không',
  email: 'Email',
  phone: 'Số điện thoại',
  url: 'Đường dẫn',
  user: 'Người trong nhóm',
  file: 'Tệp',
};
export const typeName = (t: string) => FIELD_TYPE[t] ?? t;
export const typeOrder = (types: string[]) => Object.keys(FIELD_TYPE).filter((t) => types.includes(t)).concat(types.filter((t) => !(t in FIELD_TYPE)));
/** Types that may be unique (one value per record). */
export const canUnique = (t: string) => !['checkbox', 'multiselect', 'textarea', 'file'].includes(t);
export const hasOptions = (t: string) => t === 'select' || t === 'multiselect';
/** Types a record can be named by (the display field). */
export const PRIMARY_TYPES = ['text', 'email', 'phone', 'url', 'number', 'date'];

/** The three standard objects, with their Vietnamese names and their own list pages. */
export const BUILTIN: Record<string, { name: string; one: string; icon: string; to: string }> = {
  contact: { name: 'Khách hàng', one: 'khách hàng', icon: 'contacts', to: 'contacts' },
  company: { name: 'Công ty', one: 'công ty', icon: 'company', to: 'companies' },
  opportunity: { name: 'Cơ hội', one: 'cơ hội', icon: 'deal', to: 'opportunities' },
};
export const objName = (o: { key: string; plural?: string; label?: string }) => BUILTIN[o.key]?.name ?? o.plural ?? o.label ?? o.key;

/** "a, b\nc" → ["a", "b", "c"] */
export const splitOptions = (s: string) =>
  s
    .split(/\n|,/)
    .map((o) => o.trim())
    .filter(Boolean);

/** Rows sorted for display: by group (in the groups' order, no group first), then by position and name. */
export function byGroup<T extends FieldRow>(rows: T[], groups: { key: string }[]): T[] {
  const rank = (g?: string) => (!g ? -1 : groups.findIndex((x) => x.key === g));
  return [...rows].sort((a, b) => rank(a.group_key) - rank(b.group_key) || (a.position ?? 0) - (b.position ?? 0) || a.label.localeCompare(b.label, 'vi'));
}

export const num = (n: number) => n.toLocaleString('vi-VN');

/** "2026-09-05" → "05/09/2026" (dd/mm, the year only when it is not this year). */
export function dayText(v: unknown): string {
  const s = String(v ?? '');
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return s;
  return m[1] === String(new Date().getFullYear()) ? `${m[3]}/${m[2]}` : `${m[3]}/${m[2]}/${m[1]}`;
}
