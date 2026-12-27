import type { App, Module } from '../core/app.js';
import { HttpError, bad, str } from '../core/http.js';
import { sealSecret } from '../core/secrets.js';
import { now } from '../core/util.js';
import { STORE_MAX_MB, TEST_BODY, TEST_KEY, parseAddress, r2, s3Of, storeOf, storeRef, type CourseStore } from '../services/course-store.js';

/** AI Funnel: Cài đặt → Kho video. A shop connects its own Cloudflare R2 bucket for course videos (docs/courses.md#r2). */
export const courseStoreModule: Module = {
  name: 'course-store',
  migrations: [
    [
      '001-init',
      `CREATE TABLE course_video_store (
        location_id TEXT PRIMARY KEY REFERENCES locations(id) ON DELETE CASCADE,
        endpoint TEXT NOT NULL, bucket TEXT NOT NULL, access_key TEXT NOT NULL, secret_key TEXT NOT NULL,
        checked_at TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL
      );`,
    ],
  ],
  register(app: App) {
    const { db, router } = app;
    // The browser uploads to R2 itself.
    const csp = app.services.cspExtra ?? {};
    app.services.cspExtra = { ...csp, connect: [...(csp.connect ?? []), 'https://*.r2.cloudflarestorage.com'] };

    const out = (loc: string) => {
      const s = storeOf(app, loc);
      if (!s) return { connected: false, max_mb: STORE_MAX_MB };
      const sum = db.get<{ n: number; bytes: number }>(`SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM course_videos WHERE location_id = ? AND store = ? AND status = 'complete'`, loc, storeRef(s))!;
      return { connected: true, ready: !!s.checked_at, endpoint: s.endpoint, bucket: s.bucket, access_key: s.access_key, videos: sum.n, bytes: sum.bytes, max_mb: STORE_MAX_MB };
    };
    /** Can the key write and read? Returns the address the browser then tries itself (only that shows whether the CORS rule is there). */
    const test = async (s: Pick<CourseStore, 'endpoint' | 'bucket' | 'access_key' | 'secret_key'>) => {
      const s3 = s3Of(app, s);
      await r2(async () => {
        await s3.putBuffer(TEST_KEY, Buffer.from('server'), 'text/plain');
        await s3.getBuffer(TEST_KEY);
      });
      return s3.presign('PUT', TEST_KEY, 600);
    };
    const must = (loc: string) => {
      const s = storeOf(app, loc);
      if (!s) throw new HttpError(409, 'Chưa kết nối kho video');
      return s;
    };

    router.get('/api/courses/store', 'location', (ctx) => out(ctx.locationId));
    router.put('/api/courses/store', 'location', async (ctx) => {
      const loc = ctx.locationId;
      const b = ctx.body ?? {};
      const where = parseAddress(str(b.endpoint, 'Địa chỉ S3', { required: true, max: 300 }).trim(), str(b.bucket, 'Tên bucket', { max: 100 }).trim());
      const access_key = str(b.access_key, 'Access Key ID', { required: true, max: 200 }).trim();
      const typed = str(b.secret_key, 'Secret Access Key', { max: 300 }).trim();
      const cur = storeOf(app, loc);
      if (!typed && !(cur && cur.access_key === access_key && storeRef(cur) === storeRef(where))) throw bad('Dán Secret Access Key của token này');
      const row = { ...where, access_key, secret_key: typed ? sealSecret(app, typed) : cur!.secret_key, checked_at: '', updated_at: now() };
      const test_url = await test(row);
      db.tx(() => {
        db.run('DELETE FROM course_video_store WHERE location_id = ?', loc);
        db.insert('course_video_store', { location_id: loc, ...row });
      });
      return { ...out(loc), test_url, test_body: TEST_BODY };
    });
    router.post('/api/courses/store/check', 'location', async (ctx) => ({ test_url: await test(must(ctx.locationId)), test_body: TEST_BODY }));
    /** The browser says its test upload went through: look whether it really arrived. */
    router.post('/api/courses/store/checked', 'location', async (ctx) => {
      const s = must(ctx.locationId);
      const s3 = s3Of(app, s);
      const got = await r2(() => s3.getBuffer(TEST_KEY));
      if (got.toString() !== TEST_BODY) throw new HttpError(409, 'Trình duyệt chưa ghi được vào bucket. Kiểm tra lại CORS Policy.');
      db.run('UPDATE course_video_store SET checked_at = ? WHERE location_id = ?', now(), ctx.locationId);
      await s3.delete(TEST_KEY).catch(() => undefined);
      return out(ctx.locationId);
    });
    router.delete('/api/courses/store', 'location', (ctx) => {
      db.run('DELETE FROM course_video_store WHERE location_id = ?', ctx.locationId);
      return { ok: true };
    });
  },
};
