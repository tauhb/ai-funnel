import type { Capability, GenJob } from '../pages/GenMediaKit';

/** Nội dung AI (shell v2, ContentStudio.tsx): the kinds, the address tabs, the request body – no React here. */

export const KINDS: { cap: Capability; label: string; tab: string }[] = [
  { cap: 'image', label: 'Hình ảnh', tab: 'bild' },
  { cap: 'video', label: 'Video', tab: 'video' },
  { cap: 'audio_music', label: 'Nhạc', tab: 'audio' },
  { cap: 'audio_tts', label: 'Giọng đọc', tab: 'sprache' },
  { cap: 'stt', label: 'Chép lời', tab: 'chep-loi' },
];
export const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.cap, k.label])) as Record<Capability, string>;

/** `ki-studio/<tab>` → the kind to make (the former page's tabs keep working; `sprache` = text to speech). */
export function capOfTab(tab?: string): Capability {
  if (tab === 'stt') return 'stt';
  return KINDS.find((k) => k.tab === tab || k.cap === tab)?.cap ?? 'image';
}
export const tabOfCap = (cap: Capability) => KINDS.find((k) => k.cap === cap)?.tab ?? 'bild';

export const PLACEHOLDER: Record<Capability, string> = {
  image: 'Mô tả hình ảnh, ví dụ: ảnh sản phẩm ly cà phê trên bàn gỗ, nắng sớm, xoá phông nhẹ',
  video: 'Mô tả cảnh quay, ví dụ: máy quay lướt chậm qua quán cà phê buổi sáng, hơi nóng bốc lên từ ly',
  audio_music: 'Mô tả bản nhạc, ví dụ: guitar acoustic vui tươi, 100 BPM, cho video quảng cáo, không lời',
  audio_tts: 'Văn bản cần đọc …',
  stt: 'Gợi ý (không bắt buộc): tên riêng, thuật ngữ có trong bản ghi',
};

export const STATUS: Record<GenJob['status'], readonly [string, string]> = {
  queued: ['Đang chờ', 'wait'],
  running: ['Đang tạo', 'wait'],
  succeeded: ['Xong', 'ok'],
  failed: ['Lỗi', 'bad'],
  canceled: ['Đã huỷ', ''],
};
export const ACTIVE: GenJob['status'][] = ['queued', 'running'];
export const isActive = (j: Pick<GenJob, 'status'>) => ACTIVE.includes(j.status);

/** The form of "Tạo mới" – strings as typed. */
export interface Draft {
  connection_id: string;
  model: string;
  prompt: string;
  negative_prompt: string;
  aspect_ratio: string;
  duration: string;
  seed: string;
  voice: string;
  language: string;
  params: string;
  template_id: string;
  kie: boolean;
  kie_endpoint: string;
  kie_body: string;
  kie_poll: string;
}
export const emptyDraft = (cap: Capability, connection_id = ''): Draft => ({
  connection_id,
  model: '',
  prompt: '',
  negative_prompt: '',
  aspect_ratio: cap === 'video' ? '16:9' : cap === 'image' ? '1:1' : '',
  duration: '',
  seed: '',
  voice: '',
  language: '',
  params: '',
  template_id: '',
  kie: false,
  kie_endpoint: '',
  kie_body: '',
  kie_poll: '',
});

/** A finished job's settings back into the form ("Sửa"). */
export function draftOf(j: GenJob): Draft {
  const i = j.input ?? {};
  return {
    ...emptyDraft(j.capability, j.connection_id),
    model: j.model ?? '',
    prompt: i.prompt ?? j.prompt ?? '',
    negative_prompt: i.negative_prompt ?? '',
    aspect_ratio: i.aspect_ratio ?? '',
    duration: i.duration === null || i.duration === undefined ? '' : String(i.duration),
    seed: i.seed === null || i.seed === undefined ? '' : String(i.seed),
    voice: i.voice ?? '',
    language: i.language ?? '',
    params: i.params ? JSON.stringify(i.params, null, 2) : '',
    template_id: i.template_id ?? '',
  };
}

/**
 * The body of POST /api/genmedia/jobs – the same fields the former page sent. Throws with a Vietnamese message when the
 * JSON boxes do not parse.
 */
export function jobBody(cap: Capability, d: Draft, opts: { custom: boolean; kie: boolean; ref?: string | null }) {
  let params: unknown;
  if (d.params.trim()) {
    try {
      params = JSON.parse(d.params);
    } catch {
      throw new Error('Tham số nâng cao: JSON không hợp lệ');
    }
  }
  let kie_task: unknown;
  if (opts.kie && d.kie) {
    try {
      kie_task = { endpoint: d.kie_endpoint, body: d.kie_body.trim() ? JSON.parse(d.kie_body) : {}, poll_path: d.kie_poll || undefined };
    } catch {
      throw new Error('Kie-Task: JSON body không hợp lệ');
    }
  }
  const media = cap === 'image' || cap === 'video';
  return {
    capability: cap,
    connection_id: d.connection_id || undefined,
    model: d.model.trim() || undefined,
    prompt: d.prompt,
    negative_prompt: (media && d.negative_prompt) || undefined,
    aspect_ratio: (media && d.aspect_ratio) || undefined,
    duration: ((cap === 'video' || cap === 'audio_music') && d.duration) || undefined,
    seed: media && d.seed !== '' ? Number(d.seed) : undefined,
    voice: (cap === 'audio_tts' && d.voice) || undefined,
    language: ((cap === 'audio_tts' || cap === 'stt') && d.language) || undefined,
    params,
    kie_task,
    template_id: opts.custom ? d.template_id || undefined : undefined,
    ...(opts.ref ? { [cap === 'stt' ? 'audio_file' : 'image_file']: opts.ref } : {}),
  };
}

/** Whether "Tạo" can go: a prompt (unless a Kie task or a transcription), a recording for a transcription. */
export function canMake(cap: Capability, d: Draft, hasRef: boolean) {
  if (cap === 'stt') return hasRef;
  if (d.kie) return !!d.kie_endpoint.trim();
  return !!d.prompt.trim();
}

/** What "Sao chép" copies: the transcript, else the prompt. */
export const copyText = (j: GenJob) => (j.text ?? '').trim() || j.prompt;

/** The places a finished item can go ("Dùng cho…"). */
export function usesOf(j: GenJob): ('social' | 'mail' | 'library')[] {
  if (j.status !== 'succeeded' || !j.results.length) return [];
  const out: ('social' | 'mail' | 'library')[] = [];
  if (j.capability === 'image' || j.capability === 'video') out.push('social');
  if (j.capability === 'image') out.push('mail');
  out.push('library');
  return out;
}
export const inLibrary = (j: GenJob) => j.results.length > 0 && j.results.every((r) => r.upload_id);

/** "≈ 0,025 USD" */
export function costLine(c: GenJob['cost']): string {
  if (!c) return '';
  const amount = c.amount !== undefined ? `${c.estimated ? '≈ ' : ''}${String(c.amount).replace('.', ',')} ${c.unit ?? ''}`.trim() : '';
  return [amount, c.note ?? ''].filter(Boolean).join(' · ');
}

/** The provider's error with the German hints the back end appends ("– Schlüssel prüfen" …) in Vietnamese. */
const HINTS: [string, string][] = [
  [' – Guthaben beim Anbieter aufladen', ' – nạp thêm tiền ở nhà cung cấp'],
  [' – Limit beim Anbieter erreicht, später erneut', ' – chạm giới hạn của nhà cung cấp, thử lại sau'],
  [' – Guthaben aufladen', ' – nạp thêm tiền ở nhà cung cấp'],
  [' – Limit erreicht', ' – chạm giới hạn'],
  [' – Schlüssel prüfen', ' – kiểm tra khoá API'],
];
export function errorText(e: string | null | undefined): string {
  let s = e ?? '';
  for (const [de, vi] of HINTS) s = s.split(de).join(vi);
  return s;
}
