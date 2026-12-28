import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { berlinDay, startTestApp } from './helpers.js';
import { memberGet, memberJson, memberLogin, memberPost } from './creatordepth-helpers.js';
import { cleanTasks, firstRun, learningDays, mondayOf, streakOf } from '../server/services/course-habit.js';
import { openingTimes } from '../server/services/courses.js';

/** AI Funnel: one lesson a day, to-dos, the streak and the milestones, signing in with a code. */

describe('rules', () => {
  const lessons = ['a', 'b', 'c'].map((id) => ({ id, drip_days: 9, module: { drip_days: 0 } }));
  const daily = (hour: number) => ({ settings: { pacing: 'daily', daily_hour: hour } });

  it('opens the first lesson at once and one more each day at the hour of the shop', () => {
    // 23:30 on 1 March in Vietnam
    const t = openingTimes(daily(6), lessons, '2026-03-01T16:30:00.000Z', 'Asia/Ho_Chi_Minh');
    expect([...t.values()].map((d) => d.toISOString())).toEqual(['2026-03-01T16:30:00.000Z', '2026-03-01T23:00:00.000Z', '2026-03-02T23:00:00.000Z']);
    // the clock change in Berlin: still six in the morning
    const b = openingTimes(daily(6), lessons, '2026-03-28T10:00:00.000Z', 'Europe/Berlin');
    expect([...b.values()].map((d) => d.toISOString()).slice(1)).toEqual(['2026-03-29T04:00:00.000Z', '2026-03-30T04:00:00.000Z']);
    // a course without the setting keeps its days per lesson
    expect(openingTimes({}, lessons, '2026-03-01T10:00:00.000Z', 'Europe/Berlin').get('a')!.toISOString()).toBe('2026-03-10T10:00:00.000Z');
  });

  it('counts days in a row; today not learned yet does not break them', () => {
    const days = ['2026-02-27', '2026-02-28', '2026-03-01'];
    expect(streakOf(days, '2026-03-01')).toEqual({ days: 3, today: true });
    expect(streakOf(days, '2026-03-02')).toEqual({ days: 3, today: false });
    expect(streakOf(days, '2026-03-03')).toEqual({ days: 0, today: false });
    expect(firstRun(['2026-01-01', ...days, '2026-03-02'], 4)).toEqual({ on: '2026-03-02', best: 4 });
    expect(firstRun([], 7)).toEqual({ on: undefined, best: 0 });
    expect(mondayOf('2026-03-01')).toBe('2026-02-23');
  });

  it('cleans the to-dos', () => {
    expect(cleanTasks([{ id: 'abcd', title: '  a  b ' }, { id: 'abcd', title: 'twice' }, { title: ' ' }, { id: '<x>', title: 'c', required: false }])).toMatchObject([{ id: 'abcd', title: 'a b', required: true }, { title: 'c', required: false }]);
    expect(() => cleanTasks('x')).toThrow();
  });
});

let t: Awaited<ReturnType<typeof startTestApp>>;
let loc = '';
beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  loc = t.api.location;
}, 60_000);
afterAll(() => t.close());

const mk = async (title: string, titles: string[], settings: any = {}) => {
  const co = (await t.api.post('/api/courses', { title, empty: true })).data;
  await t.api.patch(`/api/courses/${co.id}`, { status: 'published', settings });
  const mod = (await t.api.post(`/api/courses/${co.id}/modules`, { title: 'M' })).data;
  const lessons: any[] = [];
  for (const x of titles) lessons.push((await t.api.post(`/api/courses/${co.id}/lessons`, { module_id: mod.id, title: x })).data);
  return { ...co, mod, lessons };
};
const enroll = async (co: any, email: string) => (await t.api.post(`/api/courses/${co.id}/enrollments`, { email, name: email.split('@')[0] })).data.contact_id as string;
const html = async (path: string, c: string) => (await memberGet(t, path, c)).text();
const path = (co: any, l: any, rest = '') => `/portal/${loc}/c/${co.slug}/${l.id}${rest}`;
const back = (co: any, contact: string, days: number) => t.app.db.run('UPDATE course_enrollments SET enrolled_at = ? WHERE course_id = ? AND contact_id = ?', new Date(Date.now() - days * 864e5).toISOString(), co.id, contact);

describe('one lesson a day', () => {
  it('shows the days, opens today and keeps tomorrow closed', async () => {
    const co = await mk('Daily', Array.from({ length: 9 }, (_, i) => `L${i + 1}`), { pacing: 'daily', daily_hour: 0 });
    const c = await enroll(co, 'day@example.de');
    back(co, c, 2);
    const cookie = await memberLogin(t, c);
    const h = await html(`/portal/${loc}/c/${co.slug}`, cookie);
    expect(h.match(/class="wk"/g)).toHaveLength(2);
    expect(h).toContain('aria-label="Tag 3: L3" aria-current="date"');
    expect(h).toContain('Tag 1 lernen');
    expect(await html(path(co, co.lessons[2]), cookie)).not.toContain('Noch nicht freigeschaltet');
    const closed = await html(path(co, co.lessons[3]), cookie);
    expect(closed).toContain('Noch nicht freigeschaltet');
    expect(closed).toContain(', 0:00</strong>');
    // closed also means: not to be finished by a request of one's own
    await memberPost(t, path(co, co.lessons[3], '/complete'), { done: '1' }, cookie);
    expect(t.app.db.get('SELECT 1 FROM course_progress WHERE lesson_id = ? AND completed_at IS NOT NULL', co.lessons[3].id)).toBeUndefined();
  });

  it('a quiz opens for a member of a cohort when its lesson does', async () => {
    const co = await mk('Cohort quiz', ['A', 'Q']);
    await t.api.patch(`/api/courses/${co.id}/lessons/${co.lessons[1].id}`, { drip_days: 5 });
    const quiz = (await t.api.post('/api/quizzes', { course_id: co.id, lesson_id: co.lessons[1].id, title: 'Q', questions: [{ kind: 'single', text: '?', options: [{ text: 'x', correct: true }, { text: 'y' }] }] })).data;
    const cohort = (await t.api.post(`/api/courses/${co.id}/cohorts`, { name: 'K', starts_at: berlinDay(-10) })).data;
    const c = (await t.api.post(`/api/courses/${co.id}/cohorts/${cohort.id}/members`, { email: 'coq@example.de' })).data.contact_id;
    const cookie = await memberLogin(t, c);
    const q = quiz.questions[0];
    await memberPost(t, path(co, co.lessons[1], '/quiz'), { [`q_${q.id}`]: q.options[0].id }, cookie);
    expect(t.app.db.get<any>('SELECT COUNT(*) AS n FROM quiz_attempts WHERE quiz_id = ?', quiz.id)!.n).toBe(1);
  });
});

describe('to-dos', () => {
  it('a lesson is finished only when the must-dos are ticked', async () => {
    const co = await mk('Todo', ['A', 'B']);
    const l = co.lessons[0];
    const saved = (await t.api.patch(`/api/courses/${co.id}/lessons/${l.id}`, { tasks: [{ title: 'Must <b>' }, { title: 'May', required: false }] })).data;
    expect(saved.tasks).toHaveLength(2);
    const [must, may] = saved.tasks;
    const c = await enroll(co, 'todo@example.de');
    const cookie = await memberLogin(t, c);
    const done = () => !!t.app.db.get('SELECT 1 FROM course_progress WHERE lesson_id = ? AND completed_at IS NOT NULL', l.id);
    let h = await html(path(co, l), cookie);
    expect(h).toContain('Must &lt;b&gt;');
    expect(h).toContain('0/2');
    expect(h).toContain('Noch 1 Pflichtaufgabe offen');
    expect(h).toMatch(/<button class="btn[^"]*" disabled>/);
    await memberPost(t, path(co, l, '/complete'), { done: '1' }, cookie);
    expect(done()).toBe(false);
    await memberPost(t, path(co, l, '/task'), { task: may.id, on: '1' }, cookie);
    await memberPost(t, path(co, l, '/complete'), { done: '1' }, cookie);
    expect(done()).toBe(false);
    expect((await memberPost(t, path(co, l, '/task'), { task: must.id, on: '1' }, cookie)).headers.get('location')).toContain('#aufgaben');
    h = await html(path(co, l), cookie);
    expect(h).toContain('2/2');
    expect(h).not.toMatch(/<button class="btn[^"]*" disabled>/);
    await memberPost(t, path(co, l, '/complete'), { done: '1' }, cookie);
    expect(done()).toBe(true);
    expect((await memberPost(t, path(co, l, '/task'), { task: 'fremd', on: '1' }, cookie)).status).toBe(404);
    expect((await memberPost(t, path(co, l, '/task'), { task: must.id, on: '0' }, cookie, { origin: 'https://evil.example' })).status).toBe(404);
  });

  it('with a hosted video: watching ticks the first entry, the must-dos still decide', async () => {
    const co = await mk('Video todo', ['A', 'B']);
    const l = co.lessons[0];
    const task = (await t.api.patch(`/api/courses/${co.id}/lessons/${l.id}`, { tasks: [{ title: 'Must' }] })).data.tasks[0];
    t.app.db.run(`INSERT INTO course_videos (id, location_id, name, file, size, status, duration_sec, created_at) VALUES ('vidtodo00001', ?, 'V', 'v.mp4', 1, 'ready', 100, ?)`, loc, new Date().toISOString());
    t.app.db.run(`UPDATE course_lessons SET video_id = 'vidtodo00001', complete_percent = 90 WHERE id = ?`, l.id);
    const cookie = await memberLogin(t, await enroll(co, 'vid@example.de'));
    const watch = async (body: any) => (await memberJson(t, path(co, l, '/playback'), body, cookie, { 'x-course-player': '1' })).json();
    const done = () => !!t.app.db.get('SELECT 1 FROM course_progress WHERE lesson_id = ? AND completed_at IS NOT NULL', l.id);
    expect(await html(path(co, l), cookie)).toContain('Noch 2 Pflichtaufgaben offen');
    // to-dos done, video not: by hand it does not go
    await memberPost(t, path(co, l, '/task'), { task: task.id, on: '1' }, cookie);
    await memberPost(t, path(co, l, '/complete'), { done: '1' }, cookie);
    expect(done()).toBe(false);
    await memberPost(t, path(co, l, '/task'), { task: task.id, on: '0' }, cookie);
    // watched to the end, to-do open: the video ticks itself and does not finish the lesson
    await watch({ position: 1, duration: 100 });
    t.app.db.run('UPDATE course_playback SET watched_sec = 95 WHERE lesson_id = ?', l.id);
    expect(await watch({ position: 96, duration: 100 })).toMatchObject({ watched: true, completed: false });
    expect(done()).toBe(false);
    expect(await html(path(co, l), cookie)).toContain('Noch 1 Pflichtaufgabe offen');
    await memberPost(t, path(co, l, '/task'), { task: task.id, on: '1' }, cookie);
    await memberPost(t, path(co, l, '/complete'), { done: '1' }, cookie);
    expect(done()).toBe(true);
  });

  it('a copy of the course keeps to-dos and pace', async () => {
    const co = await mk('Copy me', ['A'], { pacing: 'daily', daily_hour: 7 });
    await t.api.patch(`/api/courses/${co.id}/lessons/${co.lessons[0].id}`, { tasks: [{ title: 'T1' }] });
    const r = await t.api.post(`/api/courses/${co.id}/copy`, {});
    expect(r.status).toBe(200);
    const twin = t.app.db.get<any>(`SELECT id FROM courses WHERE title LIKE 'Copy me%' AND id != ?`, co.id)!;
    const copy = (await t.api.get(`/api/courses/${twin.id}`)).data;
    expect(copy.settings).toMatchObject({ pacing: 'daily', daily_hour: 7 });
    expect(copy.modules[0].lessons[0].tasks).toMatchObject([{ title: 'T1', required: true }]);
  });
});

describe('streak and milestones', () => {
  it('shows the week, the days in a row and what was reached; off means off', async () => {
    const co = await mk('Streak', ['A', 'B', 'C']);
    const c = await enroll(co, 'streak@example.de');
    const cookie = await memberLogin(t, c);
    expect(await html(`/portal/${loc}`, cookie)).not.toContain('Diese Woche');
    for (const d of [-1, -2]) t.app.db.run('INSERT INTO course_learning_days (location_id, contact_id, day) VALUES (?, ?, ?)', loc, c, berlinDay(d));
    expect(await html(`/portal/${loc}`, cookie)).toContain('dann sind es 3 Tage');
    await memberPost(t, path(co, co.lessons[0], '/complete'), { done: '1' }, cookie);
    expect(learningDays(t.app, loc, c)).toContain(berlinDay(0));
    expect(await html(path(co, co.lessons[0], '/done'), cookie)).toContain('<b>3</b>');
    const me = await html(`/portal/${loc}/me`, cookie);
    expect(me).toContain('Meilensteine');
    expect(me).toContain('3/7 Tage');
    // taking a lesson back does not take the day away
    await memberPost(t, path(co, co.lessons[0], '/complete'), { done: '0' }, cookie);
    expect(learningDays(t.app, loc, c)).toHaveLength(3);
    await t.api.patch(`/api/courses/${co.id}`, { settings: { streak_enabled: false } });
    expect(await html(`/portal/${loc}`, cookie)).not.toContain('Diese Woche');
    expect(await html(`/portal/${loc}/me`, cookie)).not.toContain('/7 Tage');
  });
});

describe('signing in with a code', () => {
  const mails: { to: string; text: string; html?: string }[] = [];
  const ask = async (email: string) => {
    t.app.db.run('DELETE FROM member_login_tokens');
    mails.length = 0;
    await memberPost(t, `/portal/${loc}/login`, { email }, '');
    await expect.poll(() => mails.length).toBeGreaterThan(0);
    return mails.at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? '';
  };
  const send = (email: string, code: string, extra: Record<string, string> = {}) => memberPost(t, `/portal/${loc}/code`, { email, code, ...extra }, '');
  let co: any;
  beforeAll(async () => {
    co = await mk('Code', ['A']);
    await enroll(co, 'code@example.de');
    t.app.services.memberMailer = async (_l: unknown, m: any) => {
      mails.push(m);
      return { status: 'sent' };
    };
  });

  it('works once and leads to where the member wanted to go', async () => {
    const code = await ask('code@example.de');
    const next = `/portal/${loc}/me`;
    const r = await send('CODE@example.de', `${code.slice(0, 3)} ${code.slice(3)}`, { next });
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe(next);
    expect(r.headers.get('set-cookie')).toMatch(/^pm_/);
    expect((await send('code@example.de', code)).status).toBe(400);
    expect(t.app.db.get<any>('SELECT code_hash FROM member_login_tokens')!.code_hash).not.toContain(code);
  });

  it('is used up after five wrong tries, the link still works; ten minutes and it is over', async () => {
    const code = await ask('code@example.de');
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) expect((await send('code@example.de', wrong)).status).toBe(400);
    expect((await send('code@example.de', code)).status).toBe(400);
    const token = new URL(mails.at(-1)!.text.match(/https?:\/\/\S+token=\S+/)![0]).searchParams.get('token')!;
    expect((await memberPost(t, `/portal/${loc}/auth`, { token }, '')).status).toBe(303);
    const late = await ask('code@example.de');
    t.app.db.run('UPDATE member_login_tokens SET created_at = ?', new Date(Date.now() - 11 * 60_000).toISOString());
    expect((await send('code@example.de', late)).status).toBe(400);
  });

  it('does not tell whether an address is known', async () => {
    const strip = (h: string, mail: string) => h.replaceAll(mail, 'X');
    const known = await (await send('code@example.de', '123456')).text();
    const unknown = await (await send('wer@example.de', '123456')).text();
    expect(strip(known, 'code@example.de')).toBe(strip(unknown, 'wer@example.de'));
  });
});
