/**
 * Video Studio of shell v2 (VideoHome.tsx): labels and small pure helpers, kept apart so they can be tested without a browser.
 * The server (modules/video-studio.ts) speaks German in `stage`, `status_label` and errors; the screen shows its own words.
 */

export interface Studio {
  configured: boolean;
  mode: 'hosted' | 'selfhosted' | null;
  features: Record<string, boolean>;
  youtube_urls: boolean;
  retention_hours: number | null;
  dubbing: boolean;
  ai_shorts: boolean;
  languages: Record<string, string>;
  layouts: Record<string, string>;
  subtitle_styles: Record<string, string>;
  hook_styles: Record<string, string>;
  formats: Record<string, string>;
  max_upload_mb: number;
  chunk_size: number;
  public_base: boolean;
  social: boolean;
  error: string | null;
}

export interface Clip {
  id: string;
  title: string;
  description: string;
  hashtags: string[];
  reason: string;
  score: number | null;
  start_s: number | null;
  end_s: number | null;
  duration: number | null;
  planned: number;
  doc_saved: number;
  edited: number;
  pending: number;
  op_status: string;
  op_error: string | null;
  video_url: string;
  thumb_url: string | null;
  updated_at: string;
}

export interface Job {
  id: string;
  kind: 'clips' | 'ugc';
  title: string;
  source_type: 'url' | 'upload' | 'ugc';
  source_url: string | null;
  source_name: string | null;
  options: Record<string, any>;
  status: string;
  progress: number;
  stage: string;
  error: string | null;
  origin: string;
  clips_count: number;
  best_score: number | null;
  planned_count: number;
  created_at: string;
  clips?: Clip[];
}

/** Server states that still change by themselves. */
export const ACTIVE = ['uploading', 'submitting', 'queued', 'processing', 'finishing'];
export const isRunning = (j: Pick<Job, 'status'>) => ACTIVE.includes(j.status);

/** The four states people see on a card: đang xử lý / sẵn sàng / đã đăng (+ cần xác nhận, lỗi). */
export function stateOf(j: Pick<Job, 'status' | 'planned_count'>): readonly [string, string] {
  if (isRunning(j)) return ['Đang xử lý', 'wait'];
  if (j.status === 'confirm') return ['Cần xác nhận', 'wait'];
  if (j.status === 'failed') return ['Lỗi', 'bad'];
  if (j.planned_count > 0) return ['Đã đăng', 'ok'];
  return ['Sẵn sàng', 'ok'];
}

const STAGES: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^Fertig$/, () => 'Xong'],
  [/^Fehlgeschlagen$/, () => 'Lỗi'],
  [/^In der Warteschlange \(Platz (\d+)(.*)\)$/, (m) => `Trong hàng đợi (vị trí ${m[1]}${m[2].replace(/ca\.\s*/, 'khoảng ').replace(/Min\./, 'phút')})`],
  [/^In der Warteschlange$/, () => 'Trong hàng đợi'],
  [/^Clips werden geschnitten \((\d+)\/(\d+)\)$/, (m) => `Đang cắt clip (${m[1]}/${m[2]})`],
  [/^KI sucht die besten Momente$/, () => 'AI đang tìm khoảnh khắc hay nhất'],
  [/^Transkription$/, () => 'Đang chép lời'],
  [/^Video wird geladen$/, () => 'Đang tải video'],
  [/^Wird gestartet$/, () => 'Đang khởi động'],
  [/^Wird übertragen/, () => 'Đang chuyển video sang OpenShorts'],
  [/^Nachbearbeitung/, () => 'Đang xử lý sau'],
  [/^KI-Short wird erzeugt$/, () => 'Đang tạo AI Short'],
];
/** The server's German stage line in Vietnamese (unknown lines are left to the page-wide translation). */
export function stageText(s: string | null | undefined): string {
  const v = String(s ?? '').trim();
  for (const [re, f] of STAGES) {
    const m = re.exec(v);
    if (m) return f(m);
  }
  return v;
}

/** "01:35" / "1:02:03" from seconds. */
export function clock(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '—';
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

/** "01:35 – 02:03 · 28 giây" – where in the long video the short comes from. */
export function rangeText(c: Pick<Clip, 'start_s' | 'end_s' | 'duration'>): string {
  const len = c.duration ? `${Math.round(c.duration)} giây` : '';
  if (c.start_s === null || c.start_s === undefined || c.end_s === null || c.end_s === undefined) return len || '—';
  return `${clock(c.start_s)} – ${clock(c.end_s)}${len ? ` · ${len}` : ''}`;
}

export const scoreTone = (s: number | null) => (s === null ? '' : s >= 80 ? 'hot' : s >= 60 ? 'good' : 'low');

export const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());
export const isYoutube = (s: string) => /youtu\.?be/i.test(s);

export const sizeText = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(mb % 1024 ? 1 : 0)} GB` : `${mb} MB`);
export const hoursText = (h: number) => (h >= 48 && h % 24 === 0 ? `${h / 24} ngày` : `${h} giờ`);

// Labels of the server's option keys (services/openshorts.ts), in Vietnamese.
export const LAYOUTS: [string, string][] = [
  ['auto', 'Tự động (AI chọn)'],
  ['track', 'Bám theo khuôn mặt'],
  ['general', 'Cả khung hình (viền mờ)'],
  ['split', 'Hai người nói, trên dưới'],
  ['screencast', 'Màn hình + người nói'],
];
export const SUBTITLES: [string, string][] = [
  ['default', 'Mặc định'],
  ['hormozi', 'Từng chữ'],
  ['pill', 'Hộp tím'],
  ['lime', 'Hộp xanh lá'],
  ['oneword', 'Một chữ lớn'],
  ['clean', 'Nhẹ nhàng'],
  ['off', 'Không phụ đề'],
];
export const FRAMINGS: [string, string][] = [
  ['full', 'Cả khung hình (nền mờ)'],
  ['track', 'Bám theo người (cắt khung)'],
  ['auto', 'Tự động'],
];
export const LENGTHS: [string, string][] = [
  ['', 'Mặc định (15–60 giây)'],
  ['15-30', '15–30 giây'],
  ['30-60', '30–60 giây'],
  ['45-90', '45–90 giây'],
  ['60-180', '1–3 phút'],
];
export const FORMATS: Record<string, string> = { vertical: 'Dọc 9:16', square: 'Vuông 1:1', horizontal: 'Ngang 16:9' };
export const HOOKS: Record<string, string> = { pill: 'Hộp trắng', classic: 'Cổ điển', dark: 'Tối', yellow: 'Vàng', red: 'Đỏ', outline: 'Viền chữ', outline_yellow: 'Viền chữ vàng' };
/** A server label in Vietnamese when we know the key, else the server's own (German) label for the page-wide translation. */
export const labelOf = (own: Record<string, string> | [string, string][], key: string, fallback: string) => (Array.isArray(own) ? own.find((x) => x[0] === key)?.[1] : own[key]) ?? fallback;

export const ORIGIN: Record<string, string> = { manuell: '', API: 'qua API', MCP: 'qua MCP', Workflow: 'qua quy trình', Autopilot: 'qua Tự động', 'KI-Shorts': 'AI Short' };
export const originText = (o: string | null | undefined) => (o ? (ORIGIN[o] ?? `qua ${o}`) : '');

/** Status line under the title: "4 video · 1 đang xử lý · 6 clip chưa lên lịch". */
export function summary(jobs: Pick<Job, 'status' | 'clips_count' | 'planned_count'>[]): string {
  const running = jobs.filter(isRunning).length;
  const open = jobs.reduce((n, j) => n + Math.max(0, j.clips_count - j.planned_count), 0);
  return [`${jobs.length} video`, running ? `${running} đang xử lý` : '', open ? `${open} clip chưa lên lịch` : ''].filter(Boolean).join(' · ');
}

/** The text proposed for a post: description (or title) and the hashtags. */
export const captionOf = (c: Pick<Clip, 'description' | 'title' | 'hashtags'>) => [c.description || c.title, (c.hashtags ?? []).join(' ')].filter(Boolean).join('\n\n');

/** Hashtags typed by people: "#a b, #c" → "#a #b #c". */
export const tagsText = (s: string) =>
  s
    .split(/[\s,]+/)
    .map((t) => t.trim().replace(/^#*/, ''))
    .filter(Boolean)
    .map((t) => `#${t}`)
    .join(' ');

const pad = (n: number) => String(n).padStart(2, '0');
export const localInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** Tomorrow 10:00 – the default time for a post. */
export function tomorrowTen(now = new Date()) {
  const d = new Date(now.getTime() + 864e5);
  d.setHours(10, 0, 0, 0);
  return localInput(d);
}

/** Character limit of the chosen channels (the strictest wins). */
export function limitOf(channels: { limit?: number; label?: string; name?: string }[]): { limit: number; label: string } {
  let out = { limit: Infinity, label: '' };
  for (const c of channels) if (c.limit && c.limit < out.limit) out = { limit: c.limit, label: c.label || c.name || '' };
  return out;
}
