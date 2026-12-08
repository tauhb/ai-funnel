/**
 * Chấm điểm khách of shell v2 (ScoringHome.tsx, ScoreCard.tsx): rules as plain Vietnamese sentences, the tiers (nóng / ấm /
 * lạnh) from a model's thresholds, and Vietnamese words for what the server still says in German (events, reasons).
 * API: /api/lead-scoring/* (server/modules/lead-scoring.ts), same as the classic page pages/LeadScoring.tsx.
 */

export type Rule = {
  id: string;
  kind: 'event' | 'property';
  points: number;
  label?: string;
  event?: string;
  within_days?: number;
  max_points?: number;
  field?: string;
  op?: string;
  value?: string;
  off?: boolean;
};
export type Threshold = { label: string; min: number };
export type TopRow = { contact_id: string; name: string; email?: string; score: number; label: string; changed_at?: string | null; calculated_at?: string; previous?: number | null; reason?: string | null };
export type Stats = { scored: number; average: number; labels: Record<string, number>; top: TopRow[] };
export type Model = {
  id: string;
  name: string;
  active: boolean;
  is_primary: boolean;
  rules: Rule[];
  thresholds: Threshold[];
  decay: { percent: number; days: number };
  max_score: number | null;
  calculated_at?: string | null;
  updated_at?: string;
  stats?: Stats;
};
export type Meta = { events: Record<string, string>; custom_fields: { key: string; label: string; type: string; options?: string[] }[]; company_properties: { key: string; label: string }[]; tags: string[] };

export const EVENTS: [string, string][] = [
  ['email.opened', 'Mở email'],
  ['email.clicked', 'Nhấp link trong email'],
  ['form.submitted', 'Điền biểu mẫu'],
  ['page.visited', 'Truy cập trang web'],
  ['appointment.booked', 'Đặt lịch hẹn'],
  ['message.inbound', 'Nhắn tin đến (mọi kênh)'],
  ['chat.inbound', 'Nhắn live chat'],
  ['whatsapp.inbound', 'Nhắn WhatsApp'],
  ['sms.inbound', 'Gửi SMS đến'],
  ['email.inbound', 'Trả lời email'],
  ['call.completed', 'Nghe máy cuộc gọi'],
  ['opportunity.created', 'Có cơ hội mới'],
];
const EVENT_VI = Object.fromEntries(EVENTS);

const CONTACT_FIELDS: [string, string][] = [
  ['source', 'Nguồn'],
  ['email', 'Email'],
  ['phone', 'Số điện thoại'],
  ['company', 'Công ty (chữ)'],
  ['website', 'Website'],
  ['city', 'Thành phố'],
  ['postal_code', 'Mã bưu chính'],
  ['country', 'Quốc gia'],
  ['last_name', 'Họ'],
  ['first_name', 'Tên'],
];
const COMPANY_FIELDS: [string, string][] = [
  ['company.industry', 'Công ty: ngành'],
  ['company.size', 'Công ty: quy mô'],
  ['company.lifecycle_stage', 'Công ty: giai đoạn'],
  ['company.city', 'Công ty: thành phố'],
  ['company.country', 'Công ty: quốc gia'],
  ['company.domain', 'Công ty: tên miền'],
];
const ATTR_FIELDS: [string, string][] = [
  ['attribution.first_source', 'Nguồn UTM đầu tiên'],
  ['attribution.last_source', 'Nguồn UTM gần nhất'],
  ['attribution.first_medium', 'Kênh UTM đầu tiên'],
  ['attribution.last_medium', 'Kênh UTM gần nhất'],
  ['attribution.first_campaign', 'Chiến dịch đầu tiên'],
  ['attribution.last_campaign', 'Chiến dịch gần nhất'],
  ['attribution.touches', 'Số lượt truy cập'],
];

/** Every field a property rule can test, in the order of the classic editor (contact, custom, tag, company, UTM). */
export function fieldOptions(meta?: Meta | null): [string, string][] {
  return [
    ...CONTACT_FIELDS,
    ...(meta?.custom_fields ?? []).map((f) => [`custom.${f.key}`, `Trường: ${f.label}`] as [string, string]),
    ['tag', 'Thẻ'],
    ...COMPANY_FIELDS,
    ...(meta?.company_properties ?? []).map((p) => [`company.custom.${p.key}`, `Công ty: ${p.label}`] as [string, string]),
    ...ATTR_FIELDS,
  ];
}

export const OPS: [string, string][] = [
  ['equals', 'là'],
  ['not_equals', 'không là'],
  ['contains', 'có chứa'],
  ['empty', 'để trống'],
  ['not_empty', 'đã có'],
  ['gt', 'lớn hơn'],
  ['lt', 'nhỏ hơn'],
];
export const TAG_OPS: [string, string][] = [
  ['has', 'có thẻ'],
  ['not_has', 'không có thẻ'],
];
const OP_VI: Record<string, string> = Object.fromEntries([...OPS, ...TAG_OPS]);
export const noValue = (op?: string) => op === 'empty' || op === 'not_empty';

export const num = (n: number) => Math.round(n).toLocaleString('vi-VN');
/** "+5" / "−10" with a real minus sign. */
export const signed = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '0');

/** "Mở email" / "Nguồn là “Facebook”" / "Có thẻ “vip”" – the condition half of a rule. */
export function ruleWhen(r: Rule, meta?: Meta | null): string {
  if (r.kind === 'event') return EVENT_VI[r.event ?? ''] ?? meta?.events?.[r.event ?? ''] ?? String(r.event);
  if (r.field === 'tag') return `${r.op === 'not_has' ? 'Không có thẻ' : 'Có thẻ'} “${r.value ?? ''}”`;
  const f = fieldOptions(meta).find(([k]) => k === r.field)?.[1] ?? String(r.field).replace(/^(company\.)?custom\./, '');
  return `${f} ${OP_VI[r.op ?? ''] ?? r.op}${noValue(r.op) ? '' : ` “${r.value ?? ''}”`}`;
}

/** The small line under a rule: "mỗi lần · tối đa 25 điểm · trong 30 ngày gần đây". */
export function ruleLimits(r: Rule): string {
  if (r.kind !== 'event') return 'một lần cho mỗi khách';
  return ['mỗi lần', r.max_points ? `tối đa ${num(r.max_points)} điểm` : '', r.within_days ? `trong ${num(r.within_days)} ngày gần đây` : ''].filter(Boolean).join(' · ');
}

/** The thresholds high to low, each with a tone (hot, warm, then mid), plus the "cold" band below all of them. */
export type Tier = { label: string; min: number | null; count: number; tone: 'hot' | 'warm' | 'mid' | 'cold' };
export function tiers(m: Pick<Model, 'thresholds' | 'stats'>): Tier[] {
  const labels = m.stats?.labels ?? {};
  const desc = [...(m.thresholds ?? [])].sort((a, b) => b.min - a.min);
  return [
    ...desc.map((t, i) => ({ label: t.label, min: t.min, count: labels[t.label] ?? 0, tone: (i === 0 ? 'hot' : i === 1 ? 'warm' : 'mid') as Tier['tone'] })),
    { label: 'Lạnh', min: null, count: labels[''] ?? 0, tone: 'cold' as const },
  ];
}
/** Tone of a label in a model ('' or unknown = cold). */
export function toneOf(label: string, thresholds: Threshold[]): Tier['tone'] {
  const i = [...thresholds].sort((a, b) => b.min - a.min).findIndex((t) => t.label === label);
  return i < 0 ? 'cold' : i === 0 ? 'hot' : i === 1 ? 'warm' : 'mid';
}

/** Reasons and labels the server stores in German (history, breakdown): Vietnamese, unknown texts unchanged. */
const DE_VI: Record<string, string> = {
  'Kontakt angelegt': 'Tạo khách mới',
  'Kontakt geändert': 'Sửa thông tin khách',
  'Tag hinzugefügt': 'Thêm thẻ',
  'Tag entfernt': 'Bỏ thẻ',
  'Verknüpfung geändert': 'Đổi liên kết',
  'Firma geändert': 'Công ty thay đổi',
  'Nächtliche Neuberechnung': 'Tính lại hằng đêm',
  'Regeln geändert': 'Đổi quy tắc',
  'Manuell neu berechnet': 'Tính lại thủ công',
  'E-Mail geöffnet': 'Mở email',
  'Link in E-Mail geklickt': 'Nhấp link trong email',
  'Formular ausgefüllt': 'Điền biểu mẫu',
  'Seitenbesuch (Attribution)': 'Truy cập trang web',
  'Termin gebucht': 'Đặt lịch hẹn',
  'Nachricht erhalten (jeder Kanal)': 'Nhắn tin đến',
  'Live-Chat-Nachricht': 'Nhắn live chat',
  'WhatsApp-Nachricht': 'Nhắn WhatsApp',
  'SMS erhalten': 'Gửi SMS đến',
  'E-Mail-Antwort erhalten': 'Trả lời email',
  'Telefonat geführt': 'Nghe máy cuộc gọi',
  'Deal angelegt': 'Có cơ hội mới',
};
export const vi = (s?: string | null) => (s ? (DE_VI[s] ?? s) : '');

/** A breakdown line of a contact's score in words: the rule's sentence when the model is known. */
export function breakdownLabel(b: { rule: string; label: string }, model?: Model | null, meta?: Meta | null): string {
  if (b.rule === 'decay' && model) return `Không tương tác (−${model.decay.percent} % mỗi ${model.decay.days} ngày)`;
  if (b.rule === 'cap' && model?.max_score) return `Giới hạn ${num(model.max_score)} điểm`;
  const r = model?.rules.find((x) => x.id === b.rule);
  if (r) return r.label || ruleWhen(r, meta);
  return vi(b.label);
}

/** dd/mm and hh:mm in local time. */
export const ddmm = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const hhmm = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export const newRuleId = () => Math.random().toString(36).slice(2, 10);

/** The template of a first model: the classic page's rules, tiers named in Vietnamese. */
export const STARTER = {
  name: 'Điểm khách',
  rules: [
    { kind: 'event', event: 'form.submitted', points: 10, max_points: 30 },
    { kind: 'event', event: 'email.clicked', points: 5, max_points: 25 },
    { kind: 'event', event: 'appointment.booked', points: 25 },
    { kind: 'property', field: 'email', op: 'contains', value: 'gmail', points: -5 },
  ],
  thresholds: [
    { label: 'Ấm', min: 40 },
    { label: 'Nóng', min: 70 },
  ],
  decay: { percent: 10, days: 30 },
  max_score: 100,
};
