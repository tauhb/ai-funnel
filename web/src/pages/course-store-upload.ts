import { api } from '../api';

/** AI Funnel: a course video goes from the browser straight to the shop's own R2 bucket, part by part (server: services/course-store.ts). */

export type VideoFacts = { duration: number; poster: string };

/** Length and a cover picture, read from the file itself. Fails when this browser cannot show the video: students could not either. */
export function readVideo(file: File): Promise<VideoFacts> {
  return new Promise((ok, no) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    const end = (fn: () => void) => {
      clearTimeout(timer);
      v.onerror = v.onloadeddata = v.onseeked = null;
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      fn();
    };
    const duration = () => (Number.isFinite(v.duration) ? Math.round(v.duration * 10) / 10 : 0);
    const bad = () => end(() => no(new Error('Trình duyệt không mở được video này nên học viên cũng khó xem được. Hãy xuất lại thành MP4 (H.264).')));
    // A slow disk or a strange file: upload without a picture rather than wait for ever.
    const timer = setTimeout(() => (v.videoWidth ? end(() => ok({ duration: duration(), poster: '' })) : bad()), 20_000);
    v.muted = true;
    v.preload = 'auto';
    v.onerror = bad;
    v.onloadeddata = () => {
      if (!v.videoWidth) return bad();
      v.currentTime = Math.min(10, (duration() || 1) * 0.1);
    };
    v.onseeked = () => {
      const c = document.createElement('canvas');
      c.width = Math.min(1280, v.videoWidth);
      c.height = Math.round((c.width * v.videoHeight) / v.videoWidth);
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
      const poster = c.toDataURL('image/jpeg', 0.8);
      const d = duration();
      end(() => ok({ duration: d, poster }));
    };
    v.src = url;
  });
}

/** PUT to R2. Resolves with the HTTP status, 0 = no answer (offline, or the bucket's CORS rule refuses this address). */
export const putTo = (url: string, body: Blob, onProgress?: (bytes: number) => void) =>
  new Promise<number>((ok) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    if (onProgress) x.upload.onprogress = (e) => onProgress(e.loaded);
    x.onload = () => ok(x.status);
    x.onerror = x.onabort = () => ok(0);
    x.send(body);
  });

export async function uploadToStore(file: File, meta: VideoFacts, id: string, onProgress: (share: number) => void): Promise<void> {
  const at = `/api/courses/videos/${id}`;
  const s = await api.get<{ part_size: number; done: number[]; complete: boolean }>(`${at}/parts`);
  const count = Math.ceil(file.size / s.part_size);
  const have = new Set(s.done);
  let sent = have.size * s.part_size;
  for (let n = 1; n <= count && !s.complete; n++) {
    if (have.has(n)) continue;
    const part = file.slice((n - 1) * s.part_size, n * s.part_size);
    for (let failed = 0; ; ) {
      const { url } = await api.post<{ url: string }>(`${at}/parts`, { n });
      const status = await putTo(url, part, (b) => onProgress(Math.min(1, (sent + b) / file.size)));
      if (status >= 200 && status < 300) break;
      if (++failed > 4) throw new Error(status ? `Cloudflare R2 từ chối phần ${n} (lỗi ${status}). Vào Cài đặt → Kho video bấm “Kiểm tra lại”.` : 'Mất kết nối tới Cloudflare R2. Chọn lại đúng file này để tải tiếp. Nếu lần nào cũng dừng, vào Cài đặt → Kho video bấm “Kiểm tra lại”.');
      await new Promise((r) => setTimeout(r, 1000 * failed));
    }
    sent += part.size;
    onProgress(Math.min(1, sent / file.size));
  }
  await api.post(`${at}/complete`, {});
  // The video is there; a missing length or cover picture must not look like a failed upload.
  if (meta.duration) await api.patch(at, { duration_sec: meta.duration }).catch(() => undefined);
  if (meta.poster) await api.post(`${at}/poster`, { data: meta.poster }).catch(() => undefined);
}
