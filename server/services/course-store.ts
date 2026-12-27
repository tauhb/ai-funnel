import type { App } from '../core/app.js';
import { HttpError, bad } from '../core/http.js';
import { openSecret } from '../core/secrets.js';
import { id, now } from '../core/util.js';
import { mimeOfVideo } from './course-media.js';
import { checkUpload, type CourseVideo } from './course-video.js';
import { S3Client, type S3Config } from './s3-lite.js';
import { extOf } from './webinar-video.js';

/**
 * AI Funnel: course videos in the shop's own Cloudflare R2 bucket (docs/courses.md#r2). The browser sends the file straight to R2
 * and members play from R2, both through signed, expiring addresses: this server only signs, it never carries the video.
 */

export interface CourseStore {
  location_id: string;
  endpoint: string;
  bucket: string;
  access_key: string;
  /** Sealed. */
  secret_key: string;
  /** When a browser last reached the bucket ('' = the CORS rule is still missing). */
  checked_at: string;
  updated_at: string;
}

/** All parts but the last must have the same size at R2. */
export const PART = 16 * 1024 * 1024;
export const STORE_MAX_MB = 5 * 1024;
const PART_URL_SEC = 3600;
/** The object the connection test writes. */
export const TEST_KEY = 'ai-funnel/ket-noi.txt';
export const TEST_BODY = 'ai-funnel';

export const storeOf = (app: App, locationId: string) => app.db.get<CourseStore>('SELECT * FROM course_video_store WHERE location_id = ?', locationId);
export const readyStore = (app: App, locationId: string) => {
  const s = storeOf(app, locationId);
  return s?.checked_at ? s : undefined;
};
/** Which bucket a video lies in; a video of another bucket than the connected one cannot be played. */
export const storeRef = (s: Pick<CourseStore, 'endpoint' | 'bucket'>) => `${s.endpoint}/${s.bucket}`;

/** The S3 address as Cloudflare shows it, with or without the bucket at the end. Only R2's own hosts: the server calls this address. */
export function parseAddress(address: string, bucket: string): { endpoint: string; bucket: string } {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`);
  } catch {
    throw bad('Địa chỉ S3 không đúng. Dán nguyên dòng có đuôi r2.cloudflarestorage.com mà Cloudflare hiện ra.');
  }
  if (!/^[0-9a-f]{32}(\.(eu|us|fedramp))?\.r2\.cloudflarestorage\.com$/.test(u.host)) throw bad('Địa chỉ S3 không đúng. Dán nguyên dòng có đuôi r2.cloudflarestorage.com mà Cloudflare hiện ra.');
  const name = bucket || u.pathname.split('/')[1] || '';
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name)) throw bad('Tên bucket gồm 3–63 ký tự: chữ thường, số và dấu gạch ngang');
  return { endpoint: `https://${u.host}`, bucket: name };
}

export function s3Of(app: App, s: Pick<CourseStore, 'endpoint' | 'bucket' | 'access_key' | 'secret_key'>): S3Client {
  const cfg: S3Config = { endpoint: s.endpoint, bucket: s.bucket, region: 'auto', accessKey: s.access_key, secretKey: openSecret(app, s.secret_key), pathStyle: true };
  return (app.services.courseStoreS3 as ((c: S3Config) => S3Client) | undefined)?.(cfg) ?? new S3Client(cfg, 20_000);
}

/** Runs a call to R2 and says in plain words what went wrong. */
export async function r2<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) throw e;
    const m = String((e as Error).message);
    if (/NoSuchUpload/.test(m)) throw new HttpError(409, 'Lần tải này đã hết hạn ở R2. Xóa video dở dang rồi tải lại từ đầu.');
    if (/NoSuchBucket/.test(m)) throw bad('R2 không có bucket tên này trong tài khoản. Kiểm tra lại tên bucket.');
    if (/HTTP 40[0-3]/.test(m)) throw bad('R2 không nhận khóa này. Kiểm tra lại Access Key ID, Secret Access Key, và token phải có quyền “Object Read & Write” trên đúng bucket.');
    console.error('[course-store]', m);
    throw new HttpError(502, 'Không liên lạc được với Cloudflare R2. Thử lại sau ít phút.');
  }
}

const keyOf = (v: Pick<CourseVideo, 'location_id' | 'file'>) => `ai-funnel/${v.location_id}/${v.file}`;
/** The connection a video needs, or undefined when the shop has disconnected it or moved to another bucket. */
const connection = (app: App, v: CourseVideo) => {
  const s = storeOf(app, v.location_id);
  return s && storeRef(s) === v.store ? s3Of(app, s) : undefined;
};
const need = (app: App, v: CourseVideo) => {
  const s3 = connection(app, v);
  if (!s3) throw new HttpError(409, 'Video này nằm ở kho đã ngắt kết nối. Kết nối lại đúng bucket đó trong Cài đặt → Kho video.');
  return s3;
};

export async function startStoreUpload(app: App, s: CourseStore, name: string, size: number): Promise<CourseVideo> {
  if (size > STORE_MAX_MB * 1024 * 1024) throw bad('Video lớn hơn 5 GB. Hãy xuất lại ở 720p hoặc chia thành nhiều bài.');
  const n = checkUpload(app, s.location_id, name, size, STORE_MAX_MB);
  const vid = id(24);
  const file = `${vid}${extOf(n)}`;
  const upload_id = await r2(() => s3Of(app, s).createUpload(keyOf({ location_id: s.location_id, file }), mimeOfVideo(file)));
  const row = { id: vid, location_id: s.location_id, name: n, file, size, status: 'open', mime: mimeOfVideo(file), store: storeRef(s), upload_id, created_at: now() };
  app.db.insert('course_videos', row);
  return app.db.get<CourseVideo>('SELECT * FROM course_videos WHERE id = ? AND location_id = ?', vid, s.location_id)!;
}

const partCount = (v: CourseVideo) => Math.ceil(v.size / PART);
const partSize = (v: CourseVideo, n: number) => (n < partCount(v) ? PART : v.size - PART * (partCount(v) - 1));

/** The parts R2 already holds in full. */
export async function partsDone(app: App, v: CourseVideo): Promise<{ n: number; etag: string }[]> {
  const got = (await r2(() => need(app, v).listParts(keyOf(v), v.upload_id))).filter((p) => p.size === partSize(v, p.n));
  app.db.run('UPDATE course_videos SET received = ? WHERE id = ? AND location_id = ?', got.reduce((sum, p) => sum + partSize(v, p.n), 0), v.id, v.location_id);
  return got;
}

export function partUrl(app: App, v: CourseVideo, n: number): string {
  if (v.status !== 'open') throw bad('Video này đã tải xong');
  if (!Number.isInteger(n) || n < 1 || n > partCount(v)) throw bad('Phần tải lên không hợp lệ');
  return need(app, v).presign('PUT', keyOf(v), PART_URL_SEC, { partNumber: String(n), uploadId: v.upload_id });
}

export async function finishStoreUpload(app: App, v: CourseVideo): Promise<void> {
  if (v.status === 'complete') return;
  const parts = await partsDone(app, v);
  if (parts.length !== partCount(v)) throw new HttpError(409, 'Video chưa tải lên đủ. Tải lại cùng file để tiếp tục.');
  await r2(() => need(app, v).completeUpload(keyOf(v), v.upload_id, parts));
  app.db.run(`UPDATE course_videos SET status = 'complete', received = size, upload_id = '' WHERE id = ? AND location_id = ?`, v.id, v.location_id);
}

/** Takes the file (or the unfinished upload) out of the bucket. Nothing to do when that bucket is no longer connected. */
export async function dropFromStore(app: App, v: CourseVideo): Promise<void> {
  const s3 = connection(app, v);
  if (s3) await r2(() => (v.status === 'open' ? s3.abortUpload(keyOf(v), v.upload_id) : s3.delete(keyOf(v))));
}

export const playUrl = (app: App, v: CourseVideo, ttlMs: number) => need(app, v).presign('GET', keyOf(v), Math.min(604_800, Math.round(ttlMs / 1000)));
