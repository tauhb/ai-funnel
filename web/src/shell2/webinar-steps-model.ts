/**
 * The webinar editor as steps (shell v2, WebinarSteps.tsx): which steps there are, when a step counts as done and what is
 * still missing before the webinar can be published, each item pointing at the field that fixes it.
 * The "required" items mirror publishProblems() in server/services/webinar-model.ts – the server refuses to publish without them.
 * Pure (no React, no browser): tested in tests/webinar-steps.test.ts.
 */

/** Step keys are the old tab keys, so links like webinars/<id>/schedule and the academy's `tab-…` targets keep working. */
export type StepKey = 'basics' | 'schedule' | 'registration' | 'room' | 'reminders' | 'stats';

export const STEPS: { key: StepKey; label: string }[] = [
  { key: 'basics', label: 'Video' },
  { key: 'schedule', label: 'Lịch' },
  { key: 'registration', label: 'Trang đăng ký' },
  { key: 'room', label: 'Phòng & ưu đãi' },
  { key: 'reminders', label: 'Nhắc hẹn' },
];
/** Not a step to fill in: the numbers, shown apart at the end of the step bar. */
export const RESULTS: { key: StepKey; label: string } = { key: 'stats', label: 'Kết quả' };

export const isStep = (k: string | undefined): k is StepKey => !!k && (k === 'stats' || STEPS.some((s) => s.key === k));

export interface CheckItem {
  /** Stable key, also the id of the field it points at (`wbf-<key>`). */
  key: string;
  label: string;
  step: StepKey;
  ok: boolean;
  /** Required to publish (the server refuses otherwise); the rest are recommendations. */
  required: boolean;
}

const hasSchedule = (s: any) => !!(s?.fixed?.enabled || s?.dates?.length || s?.jit?.enabled || s?.ondemand?.enabled);
const offerTargetSet = (o: any) => {
  const t = o?.target ?? {};
  return t.type === 'product' ? !!t.product_id : t.type === 'form' ? !!t.form_id : !!String(t.url ?? '').trim();
};

/** Everything the "Để xuất bản" panel lists, in the order of the steps. */
export function checklist(form: any): CheckItem[] {
  const s = form?.schedule;
  const reg = form?.settings?.registration ?? {};
  const offer = form?.settings?.offer ?? {};
  const rem = form?.settings?.reminders ?? {};
  const items: CheckItem[] = [
    { key: 'title', label: 'Tên webinar', step: 'basics', ok: !!String(form?.title ?? '').trim(), required: true },
    { key: 'video', label: 'Chọn video', step: 'basics', ok: !!form?.video && form.video.type !== 'none', required: true },
    { key: 'duration', label: 'Thời lượng video', step: 'basics', ok: Number(form?.duration_s) > 0, required: true },
    { key: 'schedule', label: 'Ít nhất một lịch chiếu', step: 'schedule', ok: hasSchedule(s), required: true },
    { key: 'consent', label: 'Chữ đồng ý', step: 'registration', ok: !!String(reg.consent_text ?? '').trim(), required: false },
    { key: 'description', label: 'Mô tả trên trang', step: 'registration', ok: !!String(form?.description ?? '').trim(), required: false },
  ];
  if (offer.enabled) items.push({ key: 'offer-target', label: 'Ưu đãi dẫn tới đâu', step: 'room', ok: offerTargetSet(offer), required: false });
  items.push({ key: 'reminders', label: 'Ít nhất một nhắc hẹn', step: 'reminders', ok: (rem.items ?? []).some((r: any) => r.email || r.sms), required: false });
  return items;
}

/** What blocks publishing (the required items not yet done). */
export const missing = (form: any): CheckItem[] => checklist(form).filter((i) => i.required && !i.ok);

/** A step is done when every item of it is; steps without items (none today) count as done. */
export function stepDone(form: any, step: StepKey): boolean {
  return checklist(form)
    .filter((i) => i.step === step)
    .every((i) => i.ok);
}

/** The reason under a disabled "Xuất bản": "Còn thiếu: Chọn video, Thời lượng video". */
export function publishReason(form: any): string {
  const m = missing(form);
  return m.length ? `Còn thiếu: ${m.map((i) => i.label.toLowerCase()).join(', ')}` : '';
}

/** The DOM id of the field an item points at. */
export const fieldId = (key: string) => `wbf-${key}`;
