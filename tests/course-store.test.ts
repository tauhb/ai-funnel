import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { memberGet, memberLogin, urlsIn } from './creatordepth-helpers.js';
import { S3_CREDS, startFakeS3 } from './s3-fake.js';
import { S3Client, presignUrl } from '../server/services/s3-lite.js';
import { PART, parseAddress } from '../server/services/course-store.js';
import { sweepUploads } from '../server/services/course-video.js';
import { storageUsedBytes } from '../server/modules/cloud.js';
import { contentSecurityPolicy } from '../server/core/app.js';

/** AI Funnel: course videos in the shop's own Cloudflare R2 bucket. The "browser" here is a plain fetch to the presigned addresses. */
let t: Awaited<ReturnType<typeof startTestApp>>;
let r2: Awaited<ReturnType<typeof startFakeS3>>;
let loc = '';
let course: any;
let lesson: any;
let video: any;
let anna = '';
const HOST = `https://${'0a'.repeat(16)}.r2.cloudflarestorage.com`;
const KEYS = { endpoint: HOST, bucket: S3_CREDS.bucket, access_key: S3_CREDS.accessKey, secret_key: S3_CREDS.secretKey };
const put = (url: string, body: Buffer | string) => fetch(url, { method: 'PUT', body: body as any });
const connect = async () => {
  const r = await t.api.put('/api/courses/store', KEYS);
  await put(r.data.test_url, r.data.test_body);
  return t.api.post('/api/courses/store/checked', {});
};
const start = async (body: Buffer, name = 'bai-1.mp4') => (await t.api.post('/api/courses/videos', { name, size: body.length })).data;
const sendPart = async (id: string, n: number, body: Buffer) => (await put((await t.api.post(`/api/courses/videos/${id}/parts`, { n })).data.url, body)).status;
const file = Buffer.alloc(PART + 1000, 7);

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  loc = t.api.location;
  r2 = await startFakeS3();
  t.app.services.courseStoreS3 = (c: any) => new S3Client({ ...c, endpoint: r2.endpoint, region: S3_CREDS.region });
  course = (await t.api.post('/api/courses', { title: 'R2' })).data;
  await t.api.patch(`/api/courses/${course.id}`, { status: 'published' });
  const mod = (await t.api.get(`/api/courses/${course.id}`)).data.modules[0];
  lesson = (await t.api.post(`/api/courses/${course.id}/lessons`, { module_id: mod.id, title: 'Bài 1' })).data;
  const contact = (await t.api.post(`/api/courses/${course.id}/enrollments`, { email: 'anna@example.de', name: 'Anna' })).data.contact_id;
  anna = await memberLogin(t, contact);
}, 60_000);
afterAll(async () => {
  await t.close();
  await r2.close();
});

describe('connecting', () => {
  it("signs an address like AWS's published example", () => {
    const url = presignUrl({ method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'), expires: 86400, accessKey: 'AKIAIOSFODNN7EXAMPLE', secretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1', date: new Date('2013-05-24T00:00:00Z') });
    expect(url).toContain('X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404');
  });

  it("only takes R2's own addresses, with or without the bucket", () => {
    expect(parseAddress(`${HOST}/video-khoa-hoc`, '')).toEqual({ endpoint: HOST, bucket: 'video-khoa-hoc' });
    expect(parseAddress(HOST.replace('https://', '').replace('.r2', '.eu.r2'), 'abc')).toEqual({ endpoint: HOST.replace('.r2', '.eu.r2'), bucket: 'abc' });
    for (const bad of ['http://127.0.0.1:9000', 'https://evil.example', `${HOST}.evil.example`, 'https://user@localhost', HOST.replace('.com', '.com:8443')]) expect(() => parseAddress(bad, 'abc'), bad).toThrow(/Địa chỉ S3/);
    expect(() => parseAddress(HOST, '../x')).toThrow(/bucket/);
  });

  it('says what is wrong with the key or the bucket and stores nothing', async () => {
    const wrong = await t.api.put('/api/courses/store', { ...KEYS, secret_key: 'falsch' });
    expect(wrong.status).toBe(400);
    expect(wrong.data.error).toContain('Object Read & Write');
    expect((await t.api.put('/api/courses/store', { ...KEYS, bucket: 'khong-co' })).data.error).toContain('tên bucket');
    expect((await t.api.get('/api/courses/store')).data.connected).toBe(false);
  });

  it('is ready only after a browser reached the bucket; the secret never comes back', async () => {
    const r = await t.api.put('/api/courses/store', KEYS);
    expect(r.data).toMatchObject({ connected: true, ready: false });
    expect((await t.api.post('/api/courses/store/checked', {})).status).toBe(409);
    expect((await t.api.get('/api/courses/media/info')).data).toMatchObject({ upload: false, store: '' });
    await put(r.data.test_url, r.data.test_body);
    const ok = await t.api.post('/api/courses/store/checked', {});
    expect(ok.data).toMatchObject({ ready: true, videos: 0 });
    expect(JSON.stringify([r.data, ok.data])).not.toContain(S3_CREDS.secretKey);
    expect(t.app.db.get('SELECT secret_key FROM course_video_store')!.secret_key).not.toContain(S3_CREDS.secretKey);
    expect(r2.keys()).toEqual([]);
    expect((await t.api.get('/api/courses/media/info')).data).toMatchObject({ upload: true, store: 'r2', max_mb: 5120 });
    expect(contentSecurityPolicy(t.app)).toMatch(/connect-src [^;]*https:\/\/\*\.r2\.cloudflarestorage\.com/);
  });
});

describe('upload', () => {
  it('goes to R2 in parts and is resumed where it stopped', async () => {
    video = await start(file);
    expect(video).toMatchObject({ store: 'r2', chunk_size: PART });
    expect(await sendPart(video.id, 1, file.subarray(0, PART))).toBe(200);
    expect((await t.api.get(`/api/courses/videos/${video.id}/parts`)).data).toEqual({ part_size: PART, done: [1], complete: false });
    expect((await t.api.post(`/api/courses/videos/${video.id}/complete`, {})).status).toBe(409);
    // A part cut short does not count.
    await sendPart(video.id, 2, file.subarray(PART, PART + 10));
    expect((await t.api.get(`/api/courses/videos/${video.id}/parts`)).data.done).toEqual([1]);
    await sendPart(video.id, 2, file.subarray(PART));
    const done = await t.api.post(`/api/courses/videos/${video.id}/complete`, {});
    expect(done.data).toMatchObject({ status: 'complete', store: 'r2', available: true, received: file.length });
    expect(r2.objects.get(`ai-funnel/${loc}/${video.id}.mp4`)!.body.equals(file)).toBe(true);
    expect((await t.api.post(`/api/courses/videos/${video.id}/parts`, { n: 1 })).status).toBe(400);
  });

  it('refuses what cannot work', async () => {
    expect((await t.api.post('/api/courses/videos', { name: 'a.pdf', size: 10 })).status).toBe(400);
    expect((await t.api.post('/api/courses/videos', { name: 'a.mp4', size: 6 * 1024 ** 3 })).data.error).toContain('5 GB');
    expect((await t.api.post(`/api/courses/videos/${video.id}/hls`, {})).status).toBe(409);
    expect((await t.api.post(`/api/courses/videos/${video.id}/poster`, { at: 3 })).status).toBe(409);
  });

  it('takes a cover picture and does not count as storage of this server', async () => {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect((await t.api.post(`/api/courses/videos/${video.id}/poster`, { data: `data:image/png;base64,${png}` })).data.has_poster).toBe(true);
    expect(storageUsedBytes(t.app, loc)).toBe(0);
  });
});

describe('watching', () => {
  const lessonHtml = async () => (await memberGet(t, `/portal/${loc}/c/${course.slug}/${lesson.id}`, anna)).text();
  const src = (html: string) => urlsIn(html, /(?:src|poster)="([^"]*video\.mp4[^"]*)"/)[0];

  it('sends an enrolled member on to a signed address, nobody else', async () => {
    expect((await t.api.patch(`/api/courses/${course.id}/lessons/${lesson.id}`, { video_id: video.id, complete_percent: 90 })).status).toBe(200);
    const html = await lessonHtml();
    expect(html).toContain('data-cvp=');
    expect(html).not.toContain(r2.endpoint);
    const go = await memberGet(t, src(html), anna);
    expect(go.status).toBe(302);
    expect(go.headers.get('cache-control')).toBe('no-store');
    const target = go.headers.get('location')!;
    expect(new URL(target).searchParams.get('X-Amz-Expires')).toBe('21600');
    const part = await fetch(target, { headers: { range: 'bytes=0-9' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-type')).toBe('video/mp4');
    expect((await fetch(target.replace(video.id, 'x'.repeat(24)))).status).toBe(403);
    expect((await memberGet(t, src(html), '')).status).toBe(401);
    t.app.db.run(`UPDATE course_enrollments SET status = 'revoked' WHERE course_id = ?`, course.id);
    expect((await memberGet(t, src(html), anna)).status).toBe(404);
    t.app.db.run(`UPDATE course_enrollments SET status = 'active' WHERE course_id = ?`, course.id);
  });

  it('a disconnected bucket takes its videos off the page and brings them back', async () => {
    await t.api.del('/api/courses/store');
    expect((await t.api.get(`/api/courses/videos/${video.id}`)).data.available).toBe(false);
    expect(await lessonHtml()).not.toContain('data-cvp=');
    await connect();
    expect(await lessonHtml()).toContain('data-cvp=');
  });

  it('another sub-account sees neither the connection nor the video', async () => {
    const other = (await t.api.post('/api/locations', { name: 'Khác' })).data.id;
    t.api.setLocation(other);
    expect((await t.api.get('/api/courses/store')).data.connected).toBe(false);
    expect((await t.api.post(`/api/courses/videos/${video.id}/parts`, { n: 1 })).status).toBe(404);
    t.api.setLocation(loc);
  });
});

describe('cleaning up', () => {
  it('deleting a video deletes it at R2; when R2 refuses, the video stays listed', async () => {
    r2.refuse((m) => m === 'DELETE');
    expect((await t.api.del(`/api/courses/videos/${video.id}`)).status).toBe(502);
    expect((await t.api.get(`/api/courses/videos/${video.id}`)).status).toBe(200);
    r2.refuse();
    expect((await t.api.del(`/api/courses/videos/${video.id}`)).status).toBe(200);
    expect(r2.keys()).toEqual([]);
  });

  it('gives up an upload nobody finished after a day', async () => {
    const v = await start(file, 'bo-do.mp4');
    expect(r2.uploads.size).toBe(1);
    t.app.db.run('UPDATE course_videos SET created_at = ? WHERE id = ?', new Date(Date.now() - 2 * 864e5).toISOString(), v.id);
    sweepUploads(t.app);
    await expect.poll(() => r2.uploads.size).toBe(0);
    expect((await t.api.get(`/api/courses/videos/${v.id}`)).status).toBe(404);
  });
});
