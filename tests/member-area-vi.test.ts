import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { memberGet, memberLogin, memberPost } from './creatordepth-helpers.js';
import { embedHtml, videoEmbed } from '../server/services/markdown.js';
import { viText } from '../server/i18n/vi.js';

/** AI Funnel: what a student sees – in Vietnamese, the quiz above the discussion, videos that play – and the website chat's defaults. */
const GERMAN = /[äöüÄÖÜß„]|\b(der|die|das|und|oder|nicht|ist|dein|deine|diese[rsn]?|Aus|Kurs|Lektion(?:en)?|Fragen|Starten|gesperrt|richtig|falsch|Bestanden|Erledigt|Hallo)\b/;
const visible = (h: string) => h.replace(/<(style|script)\b[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ');

describe('member area in Vietnamese', () => {
  const before = process.env.PGHL_SERVER_LANG;
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let loc = '';
  let course: any;
  let quiz: any;
  let l1: any;
  let lq: any;
  let late: any;
  let cookie = '';
  const text = async (path: string, c = cookie) => (await memberGet(t, path, c)).text();
  const url = (l: any, rest = '') => `/portal/${loc}/c/${course.slug}/${l.id}${rest}`;

  beforeAll(async () => {
    process.env.PGHL_SERVER_LANG = 'vi';
    t = await startTestApp();
    await t.setup();
    loc = t.api.location;
    course = (await t.api.post('/api/courses', { title: 'Phối đồ đi làm' })).data;
    await t.api.patch(`/api/courses/${course.id}`, { status: 'published' });
    const mod = (await t.api.get(`/api/courses/${course.id}`)).data.modules[0];
    l1 = mod.lessons[0];
    lq = (await t.api.post(`/api/courses/${course.id}/lessons`, { module_id: mod.id, title: 'Bài kiểm tra' })).data;
    late = (await t.api.post(`/api/courses/${course.id}/lessons`, { module_id: mod.id, title: 'Bài mở sau', drip_days: 30 })).data;
    quiz = (await t.api.post('/api/quizzes', { course_id: course.id, lesson_id: lq.id, title: 'Ôn tập', questions: [{ kind: 'single', text: 'Màu nào dễ phối?', options: [{ text: 'Trắng', correct: true }, { text: 'Cam' }] }] })).data;
    const mai = (await t.api.post(`/api/courses/${course.id}/enrollments`, { email: 'mai@example.com', name: 'Trần Mai' })).data.contact_id;
    cookie = await memberLogin(t, mai);
  });
  afterAll(async () => {
    await t.close();
    if (before === undefined) delete process.env.PGHL_SERVER_LANG;
    else process.env.PGHL_SERVER_LANG = before;
  });

  it('start page, course, lesson and locked lesson have no German left', async () => {
    const pages = [`/portal/${loc}`, `/portal/${loc}/c/${course.slug}`, url(l1), url(lq), url(late)];
    for (const p of pages) expect(visible(await text(p)).match(GERMAN)?.[0], p).toBeUndefined();
  });

  it('has the same places on every page: learning and me, the open one marked', async () => {
    const home = await text(`/portal/${loc}`);
    expect(home).toContain(`<a href="/portal/${loc}" aria-current="page">`);
    expect(home).not.toContain('Cộng đồng');
    const me = await text(`/portal/${loc}/me`);
    expect(me).toContain(`<a href="/portal/${loc}/me" aria-current="page">`);
    expect(me).toContain('Trần Mai');
    expect(me).toContain('Đăng xuất');
    expect(visible(me).match(GERMAN)?.[0]).toBeUndefined();
    expect((await memberGet(t, `/portal/${loc}/me`, '')).status).toBe(401);
  });

  it('the start page goes on where the video stopped', async () => {
    await text(url(l1));
    const e = t.app.db.get('SELECT id FROM course_enrollments WHERE course_id = ?', course.id)!;
    t.app.db.run('UPDATE course_lessons SET video_id = ? WHERE id = ?', 'video0000001', l1.id);
    t.app.db.run('INSERT INTO course_playback (enrollment_id, lesson_id, position_sec, duration_sec, updated_at) VALUES (?, ?, 200, 480, ?)', e.id, l1.id, new Date().toISOString());
    const home = await text(`/portal/${loc}`);
    t.app.db.run('UPDATE course_lessons SET video_id = NULL WHERE id = ?', l1.id);
    expect(home).toContain('Xem tiếp từ 3:20');
    expect(home).toContain('Hôm nay học tiếp nhé, Mai');
    expect(home).toContain('0/3 bài học');
  });

  it('asks the questions one by one with a script of its own', async () => {
    expect(await text(url(lq))).toContain('<script src="/portal-learn.js" defer>');
    const js = await text('/portal-learn.js');
    expect(js).toContain('Câu {0}/{1}');
    expect(js).not.toMatch(/Frage|Antworten/);
    expect(() => new Function(js)).not.toThrow();
  });

  it('shows the quiz above the discussion', async () => {
    const h = await text(url(lq));
    expect(h.indexOf('id="quiz"')).toBeGreaterThan(0);
    expect(h.indexOf('id="diskussion"')).toBeGreaterThan(h.indexOf('id="quiz"'));
  });

  it('the result of a quiz is Vietnamese and numbers each question once', async () => {
    const q = quiz.questions[0];
    await memberPost(t, url(lq, '/quiz'), { [`q_${q.id}`]: q.options[0].id }, cookie);
    const done = await text(url(lq, '/done'));
    expect(done).toContain('Xong bài 2 rồi, Mai!');
    expect(done).toContain('Đạt – 100 %');
    expect(visible(done).match(GERMAN)?.[0]).toBeUndefined();
    const h = await text(url(lq));
    expect(h).toContain('Đạt – 100 %');
    expect(h).toContain('✓ Đúng');
    expect(h).not.toContain('<b>1. ');
    expect(visible(h).match(GERMAN)?.[0]).toBeUndefined();
  });

  it('one lesson a day, to-dos, the class, the code page and the mails are Vietnamese', async () => {
    const mails: any[] = [];
    t.app.services.memberMailer = async (_l: unknown, m: any) => (mails.push(m), { status: 'sent' });
    await t.api.patch(`/api/courses/${course.id}`, { settings: { pacing: 'daily', daily_hour: 6, class_enabled: true, idle_days: 5 } });
    await t.api.patch(`/api/courses/${course.id}/lessons/${l1.id}`, { tasks: [{ title: 'Chụp lại kết quả' }, { title: 'Đọc thêm', required: false }, { title: 'Thử lại' }] });
    const pages: Record<string, string> = {};
    const see = async (name: string, path: string) => (pages[name] = await text(path));
    await see('lesson', url(l1));
    expect(pages.lesson).toContain('Còn 2 việc bắt buộc');
    expect(pages.lesson).toContain('Khoe bài với lớp');
    await see('empty class', `/portal/${loc}/class`);
    for (const q of ['ok', 'wartet', 'leer', 'fehler', 'zuviele']) await see(q, `${url(l1)}?arbeit=${q}`);
    await memberPost(t, url(l1, '/share'), { body: 'Em làm xong rồi' }, cookie);
    await see('waiting', `/portal/${loc}/class`);
    expect(pages.waiting).toContain('Đang chờ duyệt');
    t.app.db.run(`UPDATE course_shares SET status = 'visible'`);
    // more than one lesson this week
    t.app.db.run(`INSERT INTO course_progress (enrollment_id, lesson_id, completed_at) SELECT id, ?, ? FROM course_enrollments WHERE course_id = ? ON CONFLICT DO UPDATE SET completed_at = excluded.completed_at`, l1.id, new Date().toISOString(), course.id);
    await see('class', `/portal/${loc}/class`);
    expect(pages.class).toContain('2 bài');
    await see('course', `/portal/${loc}/c/${course.slug}`);
    expect(pages.course).toContain('Tuần 1');
    expect(pages.course).toContain('Mỗi ngày mở một bài lúc 6:00');
    await see('home', `/portal/${loc}`);
    expect(pages.home).toMatch(/<small>T2<\/small>.*<small>CN<\/small>/s);
    await see('me', `/portal/${loc}/me`);
    expect(pages.me).toContain('Cột mốc');
    await see('done', url(lq, '/done'));
    pages.login = await text(`/portal/${loc}`, '');
    pages.code = await (await memberPost(t, `/portal/${loc}/login`, { email: 'mai@example.com' }, '')).text();
    pages.wrong = await (await memberPost(t, `/portal/${loc}/code`, { email: 'mai@example.com', code: '1' }, '')).text();
    expect(pages.wrong).toContain('Mã không đúng');
    await expect.poll(() => mails.length).toBeGreaterThan(0);
    pages.mail = `${viText(mails[0].subject)} ${viText(mails[0].text)}`;
    const c = t.app.db.get<any>('SELECT contact_id AS id FROM course_enrollments WHERE course_id = ?', course.id)!.id;
    await memberPost(t, `/portal/${loc}/me/reminders`, { hour: '6', idle: '1' }, cookie);
    t.app.db.run('DELETE FROM course_progress');
    t.app.db.run('DELETE FROM course_learning_days');
    const { daily, idle } = t.app.services.courseReminders;
    const day = (d: number, hour: number) => new Date(Math.floor(Date.now() / 864e5) * 864e5 + d * 864e5 + hour * 36e5);
    await daily(day(1, -1));
    t.app.db.run('UPDATE course_enrollments SET last_seen_at = ?', day(-6, 10).toISOString());
    await idle(day(0, 11));
    const sent = t.app.db.all<any>(`SELECT subject, body FROM messages WHERE contact_id = ? AND source = 'Kurse'`, c);
    expect(sent.map((x) => x.subject).join()).toMatch(/Đến giờ học rồi: .*Học tiếp “/);
    pages.reminders = sent.map((x) => `${x.subject} ${x.body}`).join(' ');
    for (const [name, h] of Object.entries(pages)) expect(visible(h).match(GERMAN)?.[0], name).toBeUndefined();
    const js = await text('/portal-class.js');
    expect(() => new Function(js)).not.toThrow();
    expect(js + (await text('/portal-learn.js'))).not.toMatch(/Bild konnte|Pflichtaufgabe|erledigt/);
    await t.api.patch(`/api/courses/${course.id}`, { settings: { pacing: 'free', class_enabled: false } });
  });

  it('the green button is not painted in its own colour', async () => {
    expect(await text(url(lq))).not.toMatch(/\.qz \.ok\{/);
  });

  it('script files speak Vietnamese and stay valid', async () => {
    for (const p of ['/portal-pwa.js', '/portal-assignments.js', '/portal-course.js']) {
      const r = await memberGet(t, p, cookie);
      expect(r.status, p).toBe(200);
      const js = await r.text();
      expect(() => new Function(js), p).not.toThrow();
      expect(js, p).not.toMatch(/Als App|Installieren|Benachrichtigungen|als erledigt|größer als/);
    }
  });

  it('website chat: Vietnamese defaults, also when the German ones were saved; own texts stay', async () => {
    const get = async () => (await t.api.get('/api/livechat')).data;
    expect(await get()).toMatchObject({ title: 'Bạn cần hỗ trợ? Nhắn cho chúng tôi!', greeting: 'Xin chào 👋 Chúng tôi có thể giúp gì cho bạn?' });
    await t.api.patch('/api/location', { settings: { chat: { enabled: true, title: 'Fragen? Schreib uns!', greeting: 'Tiệm Mộc xin chào!' } } });
    expect(await get()).toMatchObject({ title: 'Bạn cần hỗ trợ? Nhắn cho chúng tôi!', greeting: 'Tiệm Mộc xin chào!' });
    expect(visible(await text(`/chat/${loc}/frame`, '')).match(GERMAN)?.[0]).toBeUndefined();
    expect(await text(`/chat/${loc}/widget.js`, '')).toContain('Mở chat');
  });

  it('the login mail is Vietnamese as a whole', () => {
    const de = 'Hallo Mai,\n\nhier ist dein Login-Link für „Lớp học“:\nhttps://a/x\n\nDer Link gilt 30 Minuten und funktioniert genau einmal. Wenn du ihn nicht angefordert hast, kannst du diese E-Mail ignorieren.\n\nTiệm Mộc';
    expect(viText(de)).toBe('Xin chào Mai,\n\nđây là liên kết đăng nhập của bạn vào “Lớp học”:\nhttps://a/x\n\nLiên kết có hiệu lực 30 phút và chỉ dùng được một lần. Nếu bạn không yêu cầu, bạn có thể bỏ qua email này.\n\nTiệm Mộc');
  });
});

it('YouTube gets the site address it asks for (error 153 otherwise)', () => {
  expect(embedHtml(videoEmbed('https://youtu.be/aqz-KE-bpKQ')!)).toContain('referrerpolicy="strict-origin-when-cross-origin"');
});
