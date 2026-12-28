import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { berlinDay, startTestApp } from './helpers.js';
import { memberGet, memberLogin, memberPost } from './creatordepth-helpers.js';

/** AI Funnel: the class – shared work with approval, hearts, the week's list – and the reminders. */
const JPEG = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), Buffer.from('JFIF\0'), Buffer.alloc(60, 1)]).toString('base64')}`;

let t: Awaited<ReturnType<typeof startTestApp>>;
let loc = '';
let co: any;
let other: any;
const who: Record<string, { id: string; c: string }> = {};
const mk = async (title: string, settings: any) => {
  const x = (await t.api.post('/api/courses', { title, empty: true })).data;
  await t.api.patch(`/api/courses/${x.id}`, { status: 'published', settings });
  const mod = (await t.api.post(`/api/courses/${x.id}/modules`, { title: 'M' })).data;
  const lessons: any[] = [];
  for (const l of ['A', 'B']) lessons.push((await t.api.post(`/api/courses/${x.id}/lessons`, { module_id: mod.id, title: l })).data);
  return { ...x, lessons };
};
const html = async (path: string, c: string) => (await memberGet(t, path, c)).text();
const path = (x: any, l: any, rest = '') => `/portal/${loc}/c/${x.slug}/${l.id}${rest}`;
const share = (c: string, data: Record<string, string>) => memberPost(t, path(co, co.lessons[0], '/share'), data, c);
const klass = () => `/portal/${loc}/class`;
const shares = async () => (await t.api.get(`/api/courses/${co.id}/shares`)).data;

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  loc = t.api.location;
  co = await mk('Klasse', { class_enabled: true });
  other = await mk('Ohne', {});
  for (const [k, course, name] of [['an', co, 'An Nguyen'], ['bo', co, 'Bo Tran'], ['zu', other, 'Zu Le']] as const) {
    const id = (await t.api.post(`/api/courses/${course.id}/enrollments`, { email: `${k}@example.de`, name })).data.contact_id;
    who[k] = { id, c: await memberLogin(t, id) };
  }
}, 60_000);
afterAll(() => t.close());

describe('shared work', () => {
  let sid = '';
  it('waits for the approval; until then only the author sees it', async () => {
    expect((await share(who.an.c, { body: 'Fertig <script>', image: JPEG })).headers.get('location')).toContain('arbeit=wartet');
    const s = await shares();
    expect(s.pending).toBe(1);
    expect(s.shares[0]).toMatchObject({ author_name: 'An N.', has_image: true, status: 'pending', lesson_title: 'A' });
    sid = s.shares[0].id;
    expect(await html(klass(), who.an.c)).toContain('Wartet auf Freigabe');
    expect(await html(klass(), who.bo.c)).not.toContain('Fertig');
    expect((await memberGet(t, `${klass()}/image/${sid}`, who.bo.c)).status).toBe(404);
    expect((await memberPost(t, `${klass()}/${sid}/like`, { on: '1' }, who.bo.c)).status).toBe(404);
    expect((await memberGet(t, `${klass()}/image/${sid}`, who.an.c)).status).toBe(200);
    expect((await t.api.get(`/api/courses/${co.id}/shares/${sid}/image`)).status).toBe(200);
    expect((await t.api.raw(`/api/courses/${co.id}/shares/${sid}/image`)).status).toBe(401);
    expect((await t.api.get(`/api/courses/${other.id}/shares/${sid}/image`)).status).toBe(404);
  });

  it('approved: classmates see it and can give one heart each', async () => {
    expect((await t.api.patch(`/api/courses/${co.id}/shares/${sid}`, { status: 'nein' })).status).toBe(400);
    expect((await t.api.patch(`/api/courses/${co.id}/shares/${sid}`, { status: 'visible' })).data.status).toBe('visible');
    const h = await html(klass(), who.bo.c);
    expect(h).toContain('Fertig &lt;script&gt;');
    expect(h).toContain('An N.');
    expect(h).not.toContain('Nguyen');
    const r = await memberGet(t, `${klass()}/image/${sid}`, who.bo.c);
    expect(r.headers.get('content-type')).toBe('image/jpeg');
    for (let i = 0; i < 2; i++) await memberPost(t, `${klass()}/${sid}/like`, { on: '1' }, who.bo.c);
    expect((await shares()).shares[0].likes).toBe(1);
    await memberPost(t, `${klass()}/${sid}/like`, { on: '0' }, who.bo.c);
    expect((await shares()).shares[0].likes).toBe(0);
    expect(await html(`/portal/${loc}`, who.bo.c)).toContain('Neu im Klassenraum');
    expect(await html(`/portal/${loc}/me`, who.an.c)).toContain('Erste Arbeit geteilt');
  });

  it('nobody outside the course gets in', async () => {
    expect((await memberGet(t, klass(), who.zu.c)).status).toBe(404);
    expect((await memberGet(t, `${klass()}/image/${sid}`, who.zu.c)).status).toBe(404);
    expect((await memberPost(t, `${klass()}/${sid}/like`, { on: '1' }, who.zu.c)).status).toBe(404);
    expect((await memberPost(t, path(other, other.lessons[0], '/share'), { body: 'x' }, who.zu.c)).status).toBe(404);
    expect(await html(path(other, other.lessons[0]), who.zu.c)).not.toContain('Zeig es deiner Klasse');
    expect((await memberGet(t, klass(), '')).status).toBe(401);
    await memberPost(t, `${klass()}/${sid}/delete`, {}, who.bo.c);
    expect((await shares()).shares).toHaveLength(1);
  });

  it('takes no empty post and nothing that is not a JPEG', async () => {
    expect((await share(who.bo.c, { body: '  ' })).headers.get('location')).toContain('arbeit=leer');
    const fake = `data:image/jpeg;base64,${Buffer.from('<svg onload=alert(1)>').toString('base64')}`;
    expect((await share(who.bo.c, { image: fake })).headers.get('location')).toContain('arbeit=fehler');
    expect((await share(who.bo.c, { image: 'data:image/svg+xml;base64,AAAA' })).headers.get('location')).toContain('arbeit=fehler');
    expect((await shares()).shares).toHaveLength(1);
  });

  it('without approval it is there at once; deleting takes the photo along', async () => {
    await t.api.patch(`/api/courses/${co.id}`, { settings: { class_moderation: false } });
    expect((await share(who.bo.c, { image: JPEG })).headers.get('location')).toContain('arbeit=ok');
    const dir = join(t.app.config.dataDir, 'course-shares');
    expect(readdirSync(dir)).toHaveLength(2);
    const mine = (await shares()).shares.find((s: any) => s.author_name === 'Bo T.');
    await memberPost(t, `${klass()}/${mine.id}/delete`, {}, who.bo.c);
    expect(readdirSync(dir)).toHaveLength(1);
  });

  it('erasing a contact takes the posts and photos along', async () => {
    const id = (await t.api.post(`/api/courses/${co.id}/enrollments`, { email: 'weg@example.de', name: 'Weg Da' })).data.contact_id;
    await share(await memberLogin(t, id), { body: 'w', image: JPEG });
    const image = t.app.db.get<any>('SELECT image FROM course_shares WHERE contact_id = ?', id)!.image;
    await t.api.del(`/api/contacts/${id}`);
    expect(t.app.db.get('SELECT 1 FROM course_shares WHERE contact_id = ?', id)).toBeUndefined();
    expect(existsSync(join(t.app.config.dataDir, 'course-shares', image))).toBe(false);
  });
});

describe("the week's list", () => {
  it('counts finished lessons and leaves out who does not want to be shown', async () => {
    for (const l of co.lessons) await memberPost(t, path(co, l, '/complete'), { done: '1' }, who.an.c);
    await memberPost(t, path(co, co.lessons[0], '/complete'), { done: '1' }, who.bo.c);
    const h = await html(klass(), who.bo.c);
    const board = h.slice(h.indexOf('<ol>'), h.indexOf('</ol>'));
    expect(board.indexOf('An N.')).toBeGreaterThan(0);
    expect(board).toMatch(/2 Lektionen.*Du.*1 Lektion/s);
    await memberPost(t, `/portal/${loc}/me/reminders`, { hour: '', idle: '1' }, who.an.c);
    expect((await html(klass(), who.bo.c)).match(/<ol>.*<\/ol>/s)![0]).not.toContain('An N.');
    expect((await html(klass(), who.an.c)).match(/<ol>.*<\/ol>/s)![0]).toContain('Du');
  });
});

describe('reminders', () => {
  const mails = (id: string) => t.app.db.all<any>(`SELECT subject, body FROM messages WHERE contact_id = ? AND direction = 'out' AND channel = 'email' AND (subject LIKE 'Zeit%' OR subject LIKE 'Mach weiter%')`, id);
  const at = (day: number, hm: string) => new Date(`${berlinDay(day)}T${hm}:00Z`);
  let c = '';
  let cookie = '';
  let course: any;
  beforeAll(async () => {
    course = await mk('Erinnern', { idle_days: 5 });
    c = (await t.api.post(`/api/courses/${course.id}/enrollments`, { email: 'rem@example.de', name: 'Rem Ind' })).data.contact_id;
    cookie = await memberLogin(t, c);
  });

  it('daily: at the hour of the member, once, and not after learning', async () => {
    const { daily } = t.app.services.courseReminders;
    await daily(at(1, '18:30'));
    expect(mails(c)).toHaveLength(0);
    await memberPost(t, `/portal/${loc}/me/reminders`, { hour: '19', idle: '1' }, cookie);
    await daily(at(1, '15:00'));
    expect(mails(c)).toHaveLength(0);
    await daily(at(1, '18:30'));
    await daily(at(1, '18:31'));
    expect(mails(c)).toHaveLength(1);
    expect(mails(c)[0].subject).toBe('Zeit für deine Lektion: A');
    expect(mails(c)[0].body).toContain('/me#erinnerungen');
    t.app.db.run('INSERT INTO course_learning_days (location_id, contact_id, day) VALUES (?, ?, ?)', loc, c, berlinDay(2));
    await daily(at(2, '18:30'));
    expect(mails(c)).toHaveLength(1);
  });

  it('after a pause: one mail, in the daytime, unless switched off; nobody whose pause is long past', async () => {
    const { idle } = t.app.services.courseReminders;
    const seen = (at: Date) => t.app.db.run('UPDATE course_enrollments SET last_seen_at = ? WHERE contact_id = ?', at.toISOString(), c);
    const nudges = () => mails(c).filter((m) => m.subject.startsWith('Mach')).length;
    seen(at(-20, '10:00'));
    await idle(at(0, '12:00'));
    expect(nudges()).toBe(0);
    seen(at(-6, '10:00'));
    await idle(at(0, '02:00'));
    expect(nudges()).toBe(0);
    await memberPost(t, `/portal/${loc}/me/reminders`, { hour: '' }, cookie);
    seen(at(-6, '10:00'));
    await idle(at(0, '12:00'));
    expect(nudges()).toBe(0);
    await memberPost(t, `/portal/${loc}/me/reminders`, { hour: '', idle: '1' }, cookie);
    seen(at(-6, '10:00'));
    await idle(at(0, '12:00'));
    await idle(at(0, '12:01'));
    await idle(at(1, '12:00'));
    expect(nudges()).toBe(1);
  });
});
