/**
 * Khảo sát of the new frame (SurveysHome.tsx): one list for the three kinds of survey the app has –
 * multi-question surveys (forms of kind "survey", edited in the forms builder), NPS campaigns by e-mail/SMS and the
 * CSAT question sent after a solved ticket – and the numbers of their result pages. Pure functions, no React.
 */

export type SurveyKind = 'form' | 'nps' | 'csat';

export interface SurveyRow {
  key: string;
  kind: SurveyKind;
  name: string;
  /** "Nhiều câu hỏi · 6 câu", "NPS · Email · tag webinar" … */
  sub: string;
  status: readonly [string, string];
  responses: number;
  /** Answers per person reached (opened the form / was sent the link), 0–100; null when nothing to compare. */
  completion: number | null;
  updated: string | null;
  to: string;
}

export const LIST_TABS = [
  ['all', 'Tất cả'],
  ['form', 'Nhiều câu hỏi'],
  ['nps', 'NPS'],
  ['csat', 'CSAT'],
] as const;
export type ListTab = (typeof LIST_TABS)[number][0];

export const CHANNEL: Record<string, string> = { email: 'Email', sms: 'SMS' };

export function npsStatus(s: string): readonly [string, string] {
  if (s === 'sent') return ['Đã gửi', 'ok'];
  if (s === 'sending') return ['Đang gửi', 'wait'];
  return ['Nháp', ''];
}

export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);
export const num = (n: number) => n.toLocaleString('vi-VN');
export const pctText = (n: number | null | undefined) => (n == null ? '—' : `${num(n)}%`);
export const decimal = (n: number | null | undefined, digits = 1) => (n == null ? '—' : n.toLocaleString('vi-VN', { maximumFractionDigits: digits }));

/** Who an NPS campaign goes to, in a few words. */
export function audienceText(c: { tags?: string[]; smart_list_id?: string | null }) {
  if (c.tags?.length) return `tag ${c.tags.join(', ')}`;
  if (c.smart_list_id) return 'Smart List';
  return 'chưa chọn người nhận';
}

export const NPS_GROUPS = [
  { key: 'promoters', label: 'Ủng hộ (9–10)', tone: 'ok' },
  { key: 'passives', label: 'Trung lập (7–8)', tone: '' },
  { key: 'detractors', label: 'Phản đối (0–6)', tone: 'bad' },
] as const;
export const npsTone = (score: number) => (score >= 9 ? 'ok' : score >= 7 ? '' : 'bad');

export const FACES = ['😞', '🙁', '😐', '🙂', '😄'];

// --- the answers of a multi-question survey ------------------------------------------------------------------------

export interface Question {
  id: string;
  type: string;
  label: string;
  name: string;
  options?: string[];
  min?: number;
  max?: number;
}

/** Types that ask nothing or hold the person's own data – not charted. */
const SKIP = new Set(['heading', 'page_break', 'hidden', 'email', 'phone', 'consent', 'file', 'signature', 'payment', 'calculator', 'date', 'date_range']);
/** Contact fields people type their own name, address … into. */
const PERSONAL = /^(first_name|last_name|name|full_name|email|phone|address\d?|city|postal_code|company_name|website)$/;

export const questionKey = (q: Question) => q.label || q.name;
export const charted = (qs: Question[]) => qs.filter((q) => !SKIP.has(q.type) && !PERSONAL.test(q.name));

export type QuestionResult =
  | { q: Question; kind: 'scale'; answered: number; avg: number | null; rows: { label: string; n: number }[] }
  | { q: Question; kind: 'choice'; answered: number; rows: { label: string; n: number }[] }
  | { q: Question; kind: 'text'; answered: number; samples: string[] };

const isBlank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

/** Per question: the spread of a scale, the count per option, or the latest written answers. */
export function questionResults(qs: Question[], answers: Record<string, unknown>[]): QuestionResult[] {
  return charted(qs).map((q): QuestionResult => {
    const vals = answers.map((a) => a[questionKey(q)]).filter((v) => !isBlank(v));
    if (q.type === 'rating' || q.type === 'nps' || q.type === 'scale' || q.type === 'number') {
      const nums = vals.map(Number).filter((n) => Number.isFinite(n));
      const avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
      if (q.type === 'nps') {
        const pro = nums.filter((n) => n >= 9).length;
        const det = nums.filter((n) => n <= 6).length;
        return { q, kind: 'scale', answered: nums.length, avg, rows: [{ label: 'Ủng hộ (9–10)', n: pro }, { label: 'Trung lập (7–8)', n: nums.length - pro - det }, { label: 'Phản đối (0–6)', n: det }] };
      }
      const lo = q.type === 'rating' ? 1 : q.min ?? Math.min(...nums, 1);
      const hi = q.type === 'rating' ? q.max ?? 5 : q.max ?? Math.max(...nums, 10);
      const steps = hi - lo <= 10 ? Array.from({ length: hi - lo + 1 }, (_, i) => hi - i) : [];
      const rows = steps.length
        ? steps.map((v) => ({ label: q.type === 'rating' ? `${v} ★` : String(v), n: nums.filter((n) => n === v).length }))
        : [];
      return { q, kind: 'scale', answered: nums.length, avg, rows };
    }
    if (q.options?.length || ['radio', 'select', 'checkbox', 'picture_choice', 'ranking'].includes(q.type)) {
      const counts = new Map<string, number>((q.options ?? []).map((o) => [o, 0]));
      for (const v of vals) {
        // Ranking: the first place counts.
        const picks = q.type === 'ranking' && Array.isArray(v) ? v.slice(0, 1) : Array.isArray(v) ? v : String(v).split(/,\s*/);
        for (const p of picks) counts.set(String(p), (counts.get(String(p)) ?? 0) + 1);
      }
      return { q, kind: 'choice', answered: vals.length, rows: [...counts].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n) };
    }
    return { q, kind: 'text', answered: vals.length, samples: vals.map(String).slice(0, 3) };
  });
}

/** The first number answer of a submission (stars, NPS, scale) – the "Điểm" of the responses list. */
export function firstScore(qs: Question[], a: Record<string, unknown>): string {
  for (const q of qs) {
    if (!['rating', 'nps', 'scale'].includes(q.type)) continue;
    const v = a[questionKey(q)];
    if (isBlank(v)) continue;
    return q.type === 'rating' ? `${v}/${q.max ?? 5} ★` : q.type === 'nps' ? `${v}/10` : String(v);
  }
  return '';
}

/** The first written answer of a submission, as a short quote. */
export function firstText(qs: Question[], a: Record<string, unknown>): string {
  for (const q of charted(qs)) {
    if (q.type !== 'textarea' && q.type !== 'text') continue;
    const v = a[questionKey(q)];
    if (!isBlank(v)) return String(v);
  }
  return '';
}

// --- export ---------------------------------------------------------------------------------------------------------

const cell = (v: unknown) => {
  const s = Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v);
  // Formula injection: a cell that starts like a formula is read as text.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCsv(head: string[], rows: unknown[][]): string {
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

/** Saves a CSV (with BOM, so Excel reads the Vietnamese letters) under the given name. */
export function downloadCsv(file: string, csv: string) {
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const fileSlug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 60) || 'khao-sat';

/** dd/mm/yyyy hh:mm for the export. */
export const stamp = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
