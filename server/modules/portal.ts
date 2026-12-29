import { createHmac, randomInt } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LocationRow, Module } from '../core/app.js';
import { parseJson } from '../core/db.js';
import { html, redirect, text as textResult, type Ctx, type RawResult } from '../core/http.js';
import { escapeHtml } from '../core/template.js';
import { viActive, viScript } from '../i18n/vi.js';
import { normalizeEmail, now, safeEqual, sha256, token } from '../core/util.js';
import { getContact, logActivity } from '../services/contacts.js';
import { firstRun, learningDays, mondayOf, recordLearningDay, streakOf, tickTask, tickedTasks, todayIn, type LessonTask } from '../services/course-habit.js';
import { courseOutline, courseSettings, flatLessons, computeProgress, completedLessonIds, dripOrigin, openingTimes, portalUrl, type OutlineLesson, type OutlineModule } from '../services/courses.js';
import { cssUrl, embedHtml, renderMarkdown, videoEmbed } from '../services/markdown.js';
import { isWatchedEnough, resumeAt } from '../services/course-media.js';
import { getPlayback } from '../services/course-video.js';
import { deliverEmail, type OutMail } from '../services/messaging.js';
import { brandCss, confetti, CSS, ICON, LEARN_JS, lessonStrip, type Mark } from '../services/portal-ui.js';
import { addDaysYmd, dateLocale } from '../core/time.js';

/**
 * The member portal (/portal/<sub-account id or slug>): passwordless login by email link, the
 * member's courses, a lesson player with drip, progress and "resume where you left off".
 * Member sessions are their own cookie per sub-account and never grant access to the admin app.
 *
 * Other member-area features (community) plug in through app.services: `portalKit` (lookup, session,
 * page frame), `portalHead` (extra styles), `portalHeader` (links in the top bar), `portalDashboard` (sections on the start page)
 * and `portalMemberCheck` (who may log in besides course members). Lessons are extended the same way: `lessonGates` (lock a lesson with
 * a reason, e.g. until a quiz is passed), `lessonExtras` (HTML after the lesson text, e.g. the quiz form) and `lessonCompleteBlock`
 * (a lesson that something else completes cannot be ticked off by hand) – see modules/quiz-portal.ts.
 *
 * Creator depth (hosted video, discussion, reviews, learning paths, cohorts, the installable app) plugs in the same way:
 * `lessonVideo` (the player of a hosted video instead of the embed), `courseExtras` (blocks on the course page: {top, bottom}),
 * (both get the page's query string as the last argument, for "saved" notices), `courseHead` / `courseScripts` (markup and script files on the member's course pages; the scripts get a CSP that allows our own
 * files only) and `courseKit` (seat lookup, completing a lesson) for modules that need the member's seat.
 *
 * Three places, the same on phone and desktop: learning (the start page), the community (when the member has a group) and "me"
 * (/portal/<x>/me: `portalMe` sections such as certificates, and every other `portalHeader` link). After a lesson the member lands on
 * /c/<course>/<lesson>/done; `portalMeAfter` adds sections below the milestones on "me", `courseClass` (modules/course-class.ts) the class; `lessonDoneNote` adds a line there (the quiz result). The look lives in services/portal-ui.ts.
 */

const LINK_TTL_MS = 30 * 60_000;
/** The six digits in the same mail: shorter than the link, five tries per mail and a cap per address and day. */
const CODE_TTL_MS = 10 * 60_000;
const CODE_TRIES = 5;
const CODE_TRIES_PER_DAY = 30;
const SESSION_DAYS = 30;
const LINKS_PER_EMAIL = 3; // per 15 minutes
const REQUESTS_PER_IP = 20; // per 15 minutes
const WINDOW_MS = 15 * 60_000;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const HEX = /^#[0-9a-f]{6}$/i;

export interface Portal {
  locationId: string;
  loc: LocationRow;
  base: string;
  title: string;
  name: string;
  color: string;
  logo: string;
  favicon: string;
  welcome: string;
  support: string;
}

export interface Member {
  contact: any;
  sessionHash: string;
}

const fmtDate = (d: Date, tz: string) => {
  try {
    return new Intl.DateTimeFormat(dateLocale(), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: tz }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
};
const duration = (min: number) => (min > 0 ? (min >= 60 ? `${Math.floor(min / 60)} Std. ${min % 60 ? `${min % 60} Min.` : ''}`.trim() : `${min} Min.`) : '');

type LessonExtra = { html: string; hideMark?: boolean; last?: boolean; scripts?: string[] };
type Tab = 'home' | 'class' | 'me';
type PageOpts = { title: string; body: string; member?: Member; status?: number; preview?: boolean; head?: string; scripts?: string[]; tab?: Tab; /** 'focus' hides the bars on a phone (a lesson); 'solo' is one narrow column. */ cls?: string };

export const portalModule: Module = {
  name: 'portal',
  migrations: [
    [
      '001-init',
      `
      CREATE TABLE member_login_tokens (
        token_hash TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE, email TEXT NOT NULL,
        created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, ip TEXT NOT NULL DEFAULT '', next TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX member_login_tokens_email ON member_login_tokens(location_id, email, created_at);
      CREATE TABLE member_sessions (
        token_hash TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL, expires_at TEXT NOT NULL, last_seen_at TEXT
      );
      `,
    ],
    ['002-code', `ALTER TABLE member_login_tokens ADD COLUMN code_hash TEXT NOT NULL DEFAULT ''; ALTER TABLE member_login_tokens ADD COLUMN tries INTEGER NOT NULL DEFAULT 0;`],
  ],
  register(app) {
    const { db, router } = app;
    const uploadDir = join(app.config.dataDir, 'uploads');
    const ipHits = new Map<string, number[]>();
    const ipLimited = (ip: string) => {
      const t = Date.now();
      const list = (ipHits.get(ip) ?? []).filter((x) => t - x < WINDOW_MS);
      list.push(t);
      ipHits.set(ip, list);
      if (ipHits.size > 20_000) ipHits.clear();
      return list.length > REQUESTS_PER_IP;
    };
    /** Test hook: tests capture the login mail instead of sending it. */
    const mailer = (loc: LocationRow, mail: OutMail): Promise<{ status: string }> => (app.services.memberMailer ?? deliverEmail)(loc, mail);

    // --- portal lookup & branding ----------------------------------------------------
    const resolve = (key: string): Portal | undefined => {
      const row = parseJson(db.get('SELECT * FROM course_portals WHERE slug = ? OR location_id = ?', key, key), ['settings']);
      const loc = app.location(row?.location_id ?? key);
      if (!loc) return undefined;
      const s = row?.settings ?? {};
      const brand = loc.settings?.branding ?? {};
      const name = brand.name || loc.name;
      return {
        locationId: loc.id,
        loc,
        base: `/portal/${encodeURIComponent(row?.slug || loc.id)}`,
        title: s.title || `${name} – Mitgliederbereich`,
        name,
        color: [s.color, brand.color].find((c) => HEX.test(c ?? '')) ?? '#2563eb',
        logo: s.logo_url || brand.logo_url || loc.logo_url || '',
        favicon: brand.favicon_url || '',
        welcome: s.welcome || '',
        support: s.support_email || brand.support_email || loc.email || '',
      };
    };
    const cookieName = (p: Portal) => `pm_${p.locationId}`;
    /** After login, back to the page the member wanted (only pages of this portal). */
    const safeNext = (p: Portal, v: unknown) => {
      const s = String(v ?? '');
      // Other member pages register their path prefix (app.services.portalNextPrefixes, e.g. 'tickets').
      const extra = (app.services.portalNextPrefixes ?? []).some((x: string) => s === `${p.base}/${x}` || s.startsWith(`${p.base}/${x}/`));
      return (s.startsWith(`${p.base}/c/`) || s.startsWith(`${p.base}/community`) || s === `${p.base}/me` || s === `${p.base}/class` || extra) && /^[\w\-/%.]+$/.test(s) && !s.includes('..') && !s.includes('//') ? s : '';
    };

    /** What other modules put into the member's navigation: the community, its bell and messages, and links for the "me" page. */
    const memberLinks = (p: Portal, m: Member) => {
      const all = ((app.services.portalHeader ?? []) as ((p: Portal, m: Member) => string)[]).map((fn) => fn(p, m)).join('').match(/<a\b[\s\S]*?<\/a>/g) ?? [];
      const has = (a: string, cls: string) => a.startsWith(`<a class="${cls}"`);
      const href = (a: string) => /\bhref="([^"]*)"/.exec(a)?.[1] ?? p.base;
      const community = all.find((a) => has(a, 'pn-link'));
      return {
        community: community && href(community),
        icons: all.filter((a) => has(a, 'pn-bell') || has(a, 'pn-msg')).join(''),
        rows: all.filter((a) => !/^<a class="pn-/.test(a)).map((a) => `<a class="li" href="${href(a)}"><span class="t">${a.replace(/<svg[\s\S]*?<\/svg>|<[^>]+>/g, '').trim()}</span>${ICON.right}</a>`),
      };
    };
    const page = (p: Portal, opts: PageOpts): RawResult => {
      let nav = '';
      let who = '';
      if (opts.member) {
        const c = opts.member.contact;
        const links = memberLinks(p, opts.member);
        const inClass = !!app.services.courseClass?.on(p.locationId, c.id);
        const tab = (id: Tab, href: string, icon: string, label: string) => `<a href="${href}"${opts.tab === id ? ' aria-current="page"' : ''}>${icon}<span>${label}</span></a>`;
        nav = `<nav class="tabs" aria-label="Navigation">${tab('home', p.base, ICON.home, 'Lernen')}${inClass ? tab('class', `${p.base}/class`, ICON.users, 'Klassenraum') : links.community ? tab('class', links.community, ICON.users, 'Community') : ''}${tab('me', `${p.base}/me`, ICON.user, 'Mein Bereich')}</nav>`;
        const initials = [c.last_name, c.first_name].map((x) => String(x ?? '').trim().slice(0, 1)).join('') || String(c.email ?? '?').slice(0, 1);
        who = `<div class="who">${links.icons}<a class="mine" href="${p.base}/me" aria-label="Mein Bereich">${escapeHtml(initials.toUpperCase())}</a></div>`;
      }
      const brand = p.logo ? `<img src="${escapeHtml(p.logo)}" alt="${escapeHtml(p.name)}">` : `<span class="mark">${escapeHtml(p.name.slice(0, 1).toUpperCase())}</span><span>${escapeHtml(p.name)}</span>`;
      const doc = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(opts.title === p.title ? p.title : `${opts.title} · ${p.title}`)}</title>
<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="same-origin"><meta name="theme-color" content="${p.color}">
${p.favicon ? `<link rel="icon" href="${escapeHtml(p.favicon)}">` : ''}
<style>${brandCss(p.color)}${CSS}</style>${(app.services.portalHead ?? []).map((fn: (p: Portal) => string) => fn(p)).join('')}${opts.head ?? ''}${(opts.scripts ?? []).map((src) => `<script src="${escapeHtml(src)}" defer></script>`).join('')}</head>
<body${opts.cls ? ` class="${opts.cls}"` : ''}>${opts.preview ? '<div class="preview-flag">Vorschau – so sehen Mitglieder diese Lektion</div>' : ''}
<header class="top"><div class="in"><a class="brand" href="${opts.preview ? '#' : p.base}">${brand}</a>${nav}${who}</div></header>
<main>${opts.body}</main></body></html>`;
      const r = html(doc, opts.status ?? 200);
      Object.assign(r.headers, {
        'cache-control': 'no-store',
        'x-frame-options': 'DENY',
        'content-security-policy':
          "default-src 'none'; img-src * data:; media-src 'self' https: blob:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com https://iframe.mediadelivery.net; style-src 'unsafe-inline'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      });
      // Pages that bring script files of ours (video player, installable app): those files and this server only.
      if (opts.scripts?.length) r.headers['content-security-policy'] = r.headers['content-security-policy'].replace("default-src 'none';", "default-src 'none'; script-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self';");
      return r;
    };
    const notFoundPage = (p: Portal, member?: Member) =>
      page(p, { title: 'Nicht gefunden', member, status: 404, body: `<div class="panel empty"><h1>Nicht gefunden</h1><p class="muted">Diese Seite gibt es nicht oder du hast keinen Zugang.</p><a class="btn" href="${p.base}">Zu meinen Kursen</a></div>` });
    const unknownPortal = () => html('<!doctype html><meta charset="utf-8"><title>Nicht gefunden</title><p style="font-family:system-ui;padding:40px;text-align:center">Diesen Mitgliederbereich gibt es nicht.</p>', 404);

    // --- sessions ----------------------------------------------------------------------
    const memberOf = (ctx: Ctx, p: Portal): Member | undefined => {
      const raw = ctx.cookies[cookieName(p)];
      if (!raw) return undefined;
      const hash = sha256(raw);
      const s = db.get('SELECT * FROM member_sessions WHERE token_hash = ? AND location_id = ? AND expires_at > ?', hash, p.locationId, now());
      if (!s) return undefined;
      const contact = getContact(app, p.locationId, s.contact_id);
      if (!contact) return undefined;
      if (!s.last_seen_at || Date.now() - Date.parse(s.last_seen_at) > 5 * 60_000) db.run('UPDATE member_sessions SET last_seen_at = ? WHERE token_hash = ?', now(), hash);
      return { contact, sessionHash: hash };
    };
    // Browsers send Origin on form posts (or at least Sec-Fetch-Site); a foreign origin is refused.
    const sameOrigin = (ctx: Ctx) => {
      const o = ctx.req.headers.origin;
      if (ctx.req.headers['sec-fetch-site'] === 'same-origin' && (!o || o === 'null')) return true;
      if (!o || o === 'null') return !o;
      try {
        return new URL(String(o)).host === String(ctx.req.headers.host ?? '');
      } catch {
        return false;
      }
    };

    const codeHash = (locationId: string, email: string, code: string) => createHmac('sha256', `${app.config.secret}:member-code`).update(`${locationId}:${normalizeEmail(email)}:${code}`).digest('hex');
    /** Creates a single-use login link (30 minutes) with a six-digit code (10 minutes) and mails both. */
    const sendLoginLink = async (locationId: string, contactId: string, ip = '', next = ''): Promise<{ status: string; link: string }> => {
      const p = resolve(locationId)!;
      const contact = getContact(app, locationId, contactId);
      if (!contact?.email) throw new Error('Kontakt hat keine E-Mail-Adresse');
      const raw = token(32);
      const code = String(randomInt(1_000_000)).padStart(6, '0');
      db.insert('member_login_tokens', { token_hash: sha256(raw), code_hash: codeHash(locationId, contact.email, code), location_id: locationId, contact_id: contactId, email: contact.email, created_at: now(), expires_at: new Date(Date.now() + LINK_TTL_MS).toISOString(), ip, next });
      const link = `${portalUrl(app, locationId)}/auth?token=${encodeURIComponent(raw)}`;
      const hello = contact.first_name ? `Hallo ${contact.first_name}` : 'Hallo';
      const text = `${hello},\n\ndein Code für „${p.title}“ ist: ${code}\nEr gilt 10 Minuten.\n\nOder melde dich mit diesem Link an:\n${link}\n\nDer Link gilt 30 Minuten und funktioniert genau einmal. Wenn du ihn nicht angefordert hast, kannst du diese E-Mail ignorieren.\n\n${p.name}`;
      const htmlMail = `<!doctype html><html><body style="margin:0;background:#f6f7fb;font-family:Arial,sans-serif;color:#0f172a">
<div style="max-width:520px;margin:0 auto;padding:32px 20px"><div style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:28px">
<h2 style="margin:0 0 12px;font-size:20px">${escapeHtml(p.title)}</h2>
<p style="margin:0 0 8px;line-height:1.5">Hallo${contact.first_name ? ` ${escapeHtml(contact.first_name)}` : ''}, hier ist dein Code. Er gilt 10 Minuten.</p>
<p style="margin:0 0 22px;font-size:32px;font-weight:bold;letter-spacing:8px">${code}</p>
<p style="margin:0 0 12px;line-height:1.5">Oder melde dich mit diesem Knopf an:</p>
<p style="margin:0 0 22px"><a href="${escapeHtml(link)}" style="display:inline-block;background:${p.color};color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px">Jetzt anmelden</a></p>
<p style="margin:0;font-size:13px;color:#64748b;line-height:1.5">Der Link gilt 30 Minuten und funktioniert genau einmal. Wenn du ihn nicht angefordert hast, ignoriere diese E-Mail einfach.</p>
</div><p style="font-size:12px;color:#94a3b8;text-align:center">${escapeHtml(p.name)}</p></div></body></html>`;
      const r = await mailer(p.loc, { to: contact.email, subject: `Dein Login-Link für ${p.title}`, text, html: htmlMail });
      logActivity(app, locationId, contactId, 'portal.login_link', 'Login-Link für den Mitgliederbereich gesendet');
      return { status: r.status, link };
    };
    app.services.sendMemberLoginLink = (locationId: string, contactId: string) => sendLoginLink(locationId, contactId);

    // --- member data -----------------------------------------------------------------
    type Seat = { enrollment: any; course: any; outline: OutlineModule[]; lessons: (OutlineLesson & { module: OutlineModule })[]; done: Set<string>; progress: ReturnType<typeof computeProgress>; /** What the drip counts from: the enrollment date, or the start of the member's cohort. */ origin: string; opens: Map<string, Date>; daily: boolean };
    const seatFor = (enrollment: any, course: any): Seat => {
      const outline = courseOutline(app, course.id, { publishedOnly: true });
      const lessons = flatLessons(outline);
      const done = completedLessonIds(app, enrollment.id);
      const origin = dripOrigin(app, enrollment);
      const opens = openingTimes(course, lessons, origin, app.location(enrollment.location_id)!.timezone);
      return { enrollment, course, outline, lessons, done, progress: computeProgress(lessons.map((l) => l.id), done), origin, opens, daily: courseSettings(course).pacing === 'daily' };
    };
    const seats = (p: Portal, contactId: string): Seat[] =>
      db
        .all(
          `SELECT e.*, c.id AS cid FROM course_enrollments e JOIN courses c ON c.id = e.course_id
           WHERE e.location_id = ? AND e.contact_id = ? AND e.status = 'active' AND c.status = 'published' ORDER BY c.position, c.created_at`,
          p.locationId,
          contactId,
        )
        .map((e) => seatFor(e, parseJson(db.get('SELECT * FROM courses WHERE id = ?', e.cid), ['access', 'settings'])));
    const seat = (p: Portal, contactId: string, courseSlug: string): Seat | undefined => seats(p, contactId).find((s) => s.course.slug === courseSlug);
    // Other modules may lock lessons (quiz/assignment gates): app.services.lessonGates = [(seat, lesson) => reason | undefined].
    const gateOf = (s: Seat, l: { id?: string }): string => {
      for (const fn of (app.services.lessonGates ?? []) as ((s: Seat, l: { id?: string }) => string | undefined)[]) {
        const why = fn(s, l);
        if (why) return why;
      }
      return '';
    };
    const unlocked = (s: Seat, l: { id: string }) => (s.opens.get(l.id)?.getTime() ?? 0) <= Date.now();
    const open = (s: Seat, l: { id: string }) => unlocked(s, l) && !gateOf(s, l);
    /** Where "continue" goes: the last opened lesson if unfinished, else the first open unfinished one. */
    const resumeLesson = (s: Seat) => {
      const last = s.lessons.find((l) => l.id === s.enrollment.last_lesson_id);
      if (last && !s.done.has(last.id) && open(s, last)) return last;
      return s.lessons.find((l) => !s.done.has(l.id) && open(s, l)) ?? last ?? s.lessons[0];
    };
    /** The course to go on with: the one last opened that still has something to learn. */
    const goOn = (list: Seat[]) =>
      list
        .map((s) => ({ s, l: s.progress.percent < 100 ? resumeLesson(s) : undefined }))
        .filter((x) => x.l && !x.s.done.has(x.l.id) && open(x.s, x.l))
        .sort((a, b) => String(b.s.enrollment.last_seen_at ?? '').localeCompare(String(a.s.enrollment.last_seen_at ?? '')))[0];
    /** Head markup and script files other modules add to the member's course pages (app.services.courseHead / courseScripts). */
    const courseAssets = (p: Portal) => ({ head: ((app.services.courseHead ?? []) as ((p: Portal) => string)[]).map((fn) => fn(p)).join(''), scripts: [...((app.services.courseScripts ?? []) as string[])] });
    const courseHref = (p: Portal, c: any) => `${p.base}/c/${encodeURIComponent(c.slug)}`;
    const lessonHref = (p: Portal, c: any, l: { id: string }) => `${courseHref(p, c)}/${encodeURIComponent(l.id)}`;
    const cover = (c: any) => `<div class="cover"${c.cover_image ? ` style="background-image:url('${cssUrl(c.cover_image)}')"` : ''}>${c.cover_image ? '' : escapeHtml(String(c.title).slice(0, 1).toUpperCase())}</div>`;
    const count = (s: Seat) => `${s.progress.done} von ${s.progress.total} Lektionen`;
    const strip = (s: Seat, just = '') => {
      const next = s.progress.percent < 100 ? resumeLesson(s)?.id : undefined;
      const mark = (l: OutlineLesson & { module: OutlineModule }): Mark => (s.done.has(l.id) ? (l.id === just ? 'd new' : 'd') : !open(s, l) ? 'l' : l.id === next ? 'n' : '');
      return lessonStrip(s.outline.map((mod) => mod.lessons.map((l) => mark({ ...l, module: mod }))), count(s));
    };
    const started = (s: Seat) => !!(s.progress.done || s.enrollment.started_at);
    const hour = (s: Seat) => `${courseSettings(s.course).daily_hour}:00`;
    const opensOn = (p: Portal, s: Seat, l: { id: string }, time = false) => fmtDate(s.opens.get(l.id) ?? new Date(), p.loc.timezone) + (time && s.daily && l.id !== s.lessons[0].id ? `, ${hour(s)}` : '');
    const dayNo = (s: Seat, id: string) => s.lessons.findIndex((l) => l.id === id) + 1;
    /** A course with one lesson a day: the days as a calendar, seven to a row. */
    const dayGrid = (p: Portal, s: Seat): string => {
      if (!s.daily || !s.lessons.length) return '';
      const today = todayIn(app, p.locationId);
      const short = (d: Date) => new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric', timeZone: p.loc.timezone }).formatToParts(d).filter((x) => x.type !== 'literal').map((x) => x.value).join('/');
      const weeks = Array.from({ length: Math.ceil(s.lessons.length / 7) }, (_, w) => s.lessons.slice(w * 7, w * 7 + 7));
      const rows = weeks.map((week, w) => {
        const cells = week.map((l, i) => {
          const n = w * 7 + i + 1;
          const at = s.opens.get(l.id)!;
          const isToday = todayIn(app, p.locationId, at) === today;
          const done = s.done.has(l.id);
          const cls = ['dy', done ? 'd' : open(s, l) ? 'o' : '', isToday ? 't' : ''].filter(Boolean).join(' ');
          return `<a class="${cls}" href="${lessonHref(p, s.course, l)}" aria-label="${escapeHtml(`Tag ${n}: ${l.title}`)}"${isToday ? ' aria-current="date"' : ''}><b>${done ? ICON.check : n}</b><small>${short(at)}</small></a>`;
        });
        return `<div class="wk"><h3><span>Woche ${w + 1}</span> <small>${week.filter((l) => s.done.has(l.id)).length}/${week.length}</small></h3><div class="days">${cells.join('')}</div></div>`;
      });
      const soon = s.lessons.find((l) => !unlocked(s, l));
      const tomorrow = soon && todayIn(app, p.locationId, s.opens.get(soon.id)) === addDaysYmd(today, 1);
      const up = soon ? `<section class="panel up"><h2>${tomorrow ? 'Morgen' : 'Als Nächstes'}</h2><b>${escapeHtml(soon.title)}</b><br><span class="small muted">Öffnet am ${opensOn(p, s, soon, true)}</span></section>` : '';
      return `<section class="panel"><p class="small muted" style="margin:0 0 14px">${`Jeden Tag öffnet sich um ${hour(s)} Uhr eine Lektion.`}</p>${rows.join('')}</section>${up}`;
    };

    /** The member's days in a row and this week – only when one of their courses counts them, and not before the first lesson. */
    const habit = (p: Portal, m: Member, list: Seat[]) => {
      if (!list.some((s) => courseSettings(s.course).streak_enabled)) return undefined;
      const days = learningDays(app, p.locationId, m.contact.id);
      const today = todayIn(app, p.locationId);
      return days.length ? { days, today, streak: streakOf(days, today) } : undefined;
    };
    const inRow = (n: number) => (n === 1 ? '1 Tag in Folge gelernt' : `${n} Tage in Folge gelernt`);
    const weekCard = (h: NonNullable<ReturnType<typeof habit>>, canLearn: boolean, cls: string) => {
      const monday = mondayOf(h.today);
      // With the dot: the bare word is also a name (Mi, Sa, Di) and its translation would hit those customers' mails.
      const set = new Set(h.days);
      const cells = ['Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.', 'So.'].map((name, i) => {
        const day = addDaysYmd(monday, i);
        const on = set.has(day);
        return `<span class="wd${on ? ' d' : ''}${day === h.today ? ' t' : ''}"><i>${on ? ICON.check : ''}</i><small>${name}</small></span>`;
      });
      const n = h.streak.days;
      const hint = h.streak.today || !canLearn ? '' : `<p class="small muted">${n ? `Lerne heute eine Lektion, dann sind es ${n + 1} Tage.` : 'Lerne heute eine Lektion und starte eine neue Serie.'}</p>`;
      return `<section class="panel week ${cls}"><h2>Diese Woche</h2>${n ? `<p class="small"><b>${inRow(n)}</b></p>` : ''}<div class="wds" aria-hidden="true">${cells.join('')}</div>${hint}</section>`;
    };
    /** What to learn after this lesson: the next open unfinished one, else one left out before it. */
    const nextToLearn = (s: Seat, id: string) => {
      const at = s.lessons.findIndex((x) => x.id === id);
      return [...s.lessons.slice(at + 1), ...s.lessons.slice(0, at)].find((x) => !s.done.has(x.id) && open(s, x));
    };
    /** Whether finishing this course brings a certificate (modules/quiz-certificates.ts). */
    const certificate = (p: Portal, c: any): boolean => !!app.services.certificates?.onCompletion(p.locationId, c.id);

    const lessonRow = (p: Portal, s: Seat, l: OutlineLesson & { module: OutlineModule }, current = '', next = '') => {
      const isOpen = open(s, l);
      const done = s.done.has(l.id);
      const isNext = !done && isOpen && l.id === (current || next);
      const cls = ['li', done ? 'done' : '', isOpen ? '' : 'locked', isNext ? 'now' : '', l.id === current ? 'current' : ''].filter(Boolean).join(' ');
      const st = done ? ICON.check : !isOpen ? ICON.lock : isNext ? ICON.play : '';
      const right = isOpen ? duration(l.duration_min) : gateOf(s, l) ? 'gesperrt' : `ab ${opensOn(p, s, l)}`;
      return `<a class="${cls}" href="${lessonHref(p, s.course, l)}"${l.id === current ? ' aria-current="page"' : ''}><span class="st">${st}</span><span class="t">${escapeHtml(l.title)}</span><span class="d">${escapeHtml(right)}</span></a>`;
    };

    // --- pages ------------------------------------------------------------------------
    const loginPage = (p: Portal, opts: { error?: string; email?: string; status?: number; next?: string } = {}) =>
      page(p, {
        title: 'Anmelden',
        status: opts.status,
        body: `<div class="auth"><div class="panel">
  ${p.logo ? `<img class="logo" src="${escapeHtml(p.logo)}" alt="">` : ''}
  <h1>${escapeHtml(p.title)}</h1>
  <p class="muted">${p.welcome ? escapeHtml(p.welcome) : 'Melde dich mit deiner E-Mail-Adresse an. Du bekommst einen Code, mit dem du ohne Passwort hineinkommst.'}</p>
  <form method="post" action="${p.base}/login">
    <label for="email">E-Mail-Adresse</label>
    <input id="email" name="email" type="email" required autocomplete="email" value="${escapeHtml(opts.email ?? '')}" placeholder="du@beispiel.de" autofocus>
    ${opts.error ? `<p class="err">${escapeHtml(opts.error)}</p>` : ''}
    ${opts.next ? `<input type="hidden" name="next" value="${escapeHtml(opts.next)}">` : ''}
    <button class="btn wide">Code senden</button>
  </form>
  ${p.support ? `<p class="muted small" style="margin:18px 0 0">Fragen? <a href="mailto:${escapeHtml(p.support)}">${escapeHtml(p.support)}</a></p>` : ''}
</div></div>`,
      });

    const dashboard = (p: Portal, m: Member) => {
      const list = seats(p, m.contact.id);
      const now = goOn(list);
      let next = '';
      if (now) {
        const { s } = now;
        const l = now.l!;
        const at = l.video_id ? resumeAt(getPlayback(app, s.enrollment.id, l.id)) : 0;
        const label = at ? `Weiter ab ${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}` : started(s) ? 'Weiter lernen' : 'Kurs starten';
        const left = (Number(l.duration_min) || 0) - Math.floor(at / 60);
        next = `<section class="panel next">${cover(s.course)}<div class="body"><div><p class="small muted">${escapeHtml(s.course.title)}</p><h2>${escapeHtml(l.title)}</h2></div>
<div>${strip(s)}<p class="small muted" style="margin-top:8px"><span>${count(s)}</span>${left > 0 ? ` · <span>noch etwa ${duration(left)}</span>` : ''}</p></div><a class="btn" href="${lessonHref(p, s.course, l)}">${ICON.play}<span>${label}</span></a></div></section>`;
      }
      const rows = list
        .map((s) => `<a class="li" href="${courseHref(p, s.course)}">${cover(s.course)}<span class="cinfo"><b>${escapeHtml(s.course.title)}</b>${strip(s)}<span class="small muted">${s.progress.percent >= 100 ? `<span class="pill ok">${ICON.check}<span>Kurs abgeschlossen</span></span>` : count(s)}</span></span>${ICON.right}</a>`)
        .join('');
      const name = m.contact.first_name ? `, ${escapeHtml(m.contact.first_name)}` : '';
      // The week stands right below "go on" on a phone and at the side on a wide screen.
      const h = habit(p, m, list);
      const week = (cls: string) => (h && (now || h.streak.today) ? weekCard(h, !!now, cls) : '');
      const extras = week('wide-only') + (app.services.portalDashboard ?? []).map((fn: (p: Portal, m: Member) => string) => fn(p, m)).join('');
      // Without a course the start page is where tickets, appointments and files are found.
      const links = list.length ? [] : memberLinks(p, m).rows;
      const none = !list.length && !extras;
      const main = `${next}${week('phone-only')}${rows ? `<section><h2>Meine Kurse</h2><div class="panel list">${rows}</div></section>` : ''}${none ? `<div class="panel empty"><h2>Noch kein Kurs freigeschaltet</h2><p class="muted">Sobald du Zugang zu einem Kurs hast, erscheint er hier.${p.support ? ` Fragen? <a href="mailto:${escapeHtml(p.support)}">${escapeHtml(p.support)}</a>` : ''}</p></div>` : ''}${links.length ? `<section class="panel list">${links.join('')}</section>` : ''}`;
      return page(p, {
        ...courseAssets(p),
        title: p.title,
        member: m,
        tab: 'home',
        body: `<h1>${now && started(now.s) ? `Weiter geht es${name}` : `Hallo${name}`}</h1>${p.welcome ? `<p class="muted" style="margin:0;max-width:70ch">${escapeHtml(p.welcome)}</p>` : ''}
<div class="cols${main && extras ? '' : ' one'}" style="margin-top:20px">${main ? `<div class="col">${main}</div>` : ''}${extras ? `<aside class="col">${extras}</aside>` : ''}</div>`,
      });
    };

    const mePage = (p: Portal, m: Member) => {
      const c = m.contact;
      // Vietnamese names put the family name first.
      const name = (viActive() ? [c.last_name, c.first_name] : [c.first_name, c.last_name]).filter(Boolean).join(' ') || c.email;
      const sections = ((app.services.portalMe ?? []) as ((p: Portal, m: Member) => string)[]).map((fn) => fn(p, m)).join('');
      const ahead = seats(p, c.id)
        .filter((s) => s.progress.total && s.progress.percent < 100 && certificate(p, s.course))
        .map((s) => `<a class="li" href="${courseHref(p, s.course)}"><span class="cinfo" style="gap:2px"><b>${escapeHtml(s.course.title)}</b><span class="small muted">${toCertificate(s)}</span></span>${ICON.right}</a>`)
        .join('');
      const stones = milestones(p, m)
        .map((x) => `<div class="li${x.on ? ' done' : ''}"><span class="st">${x.on ? ICON.check : ''}</span><span class="t">${x.title}</span><span class="d">${x.on ? fmtDate(new Date(`${x.on}T12:00:00Z`), 'UTC') : x.left}</span></div>`)
        .join('');
      const support = p.support ? `<a class="li" href="mailto:${escapeHtml(p.support)}"><span class="t">Hilfe per E-Mail</span>${ICON.right}</a>` : '';
      const main = `${sections}${ahead ? `<section><h2>Nächstes Zertifikat</h2><div class="panel list">${ahead}</div></section>` : ''}${stones ? `<section><h2>Meilensteine</h2><div class="panel list">${stones}</div></section>` : ''}${((app.services.portalMeAfter ?? []) as ((p: Portal, m: Member) => string)[]).map((fn) => fn(p, m)).join('')}`;
      const links = memberLinks(p, m);
      const community = links.community && app.services.courseClass?.on(p.locationId, c.id) ? `<a class="li" href="${links.community}"><span class="t">Community</span>${ICON.right}</a>` : '';
      const side = `<section class="panel list">${community}${links.rows.join('')}${support}<form method="post" action="${p.base}/logout"><button class="li"><span class="t">Abmelden</span></button></form></section>`;
      return page(p, {
        ...courseAssets(p),
        title: 'Mein Bereich',
        member: m,
        tab: 'me',
        body: `<h1>${escapeHtml(name)}</h1>${name === c.email ? '' : `<p class="muted small" style="margin:0">${escapeHtml(c.email)}</p>`}<div class="cols${main ? '' : ' one'}" style="margin-top:20px">${main ? `<div class="col">${main}</div>` : ''}<aside class="col">${side}</aside></div>`,
      });
    };
    /** First lesson, first course, seven days in a row, first shared work – worked out from what happened, nothing to award. */
    const milestones = (p: Portal, m: Member): { title: string; on?: string; left: string }[] => {
      const list = seats(p, m.contact.id);
      const days = learningDays(app, p.locationId, m.contact.id);
      if (!list.length && !days.length) return [];
      const course = db.get<{ at: string | null }>('SELECT MIN(completed_at) AS at FROM course_enrollments WHERE location_id = ? AND contact_id = ?', p.locationId, m.contact.id)?.at;
      const local = (at?: string | null) => (at ? todayIn(app, p.locationId, new Date(at)) : undefined);
      const open = 'Noch offen';
      const run = firstRun(days, 7);
      const shared = app.services.courseClass?.on(p.locationId, m.contact.id) ? [{ title: 'Erste Arbeit geteilt', on: local(app.services.courseClass.firstShare(p.locationId, m.contact.id)), left: open }] : [];
      const streak = list.some((s) => courseSettings(s.course).streak_enabled) ? [{ title: '7 Tage in Folge gelernt', on: run.on, left: `${streakOf(days, todayIn(app, p.locationId)).days}/7 Tage` }] : [];
      return [{ title: 'Erste Lektion', on: days[0], left: open }, { title: 'Erster Kurs abgeschlossen', on: local(course), left: open }, ...shared, ...streak];
    };
    const toCertificate = (s: Seat) => {
      const left = s.progress.total - s.progress.done;
      return left === 1 ? 'Noch 1 Lektion bis zu deinem Zertifikat.' : `Noch ${left} Lektionen bis zu deinem Zertifikat.`;
    };

    const back = (href: string, label: string) => `<div class="crumb"><a href="${href}">${ICON.left}<span>${label}</span></a></div>`;

    const coursePage = (p: Portal, m: Member, s: Seat, query = new URLSearchParams()) => {
      const next = resumeLesson(s);
      const totalMin = s.lessons.reduce((n, l) => n + (Number(l.duration_min) || 0), 0);
      const modules = s.outline
        .filter((mod) => mod.lessons.length)
        .map((mod) => {
          const doneHere = mod.lessons.filter((l) => s.done.has(l.id)).length;
          return `<section class="panel mod"><h2><span>${escapeHtml(mod.title)}</span> <small>${doneHere}/${mod.lessons.length}</small></h2>${mod.lessons.map((l) => lessonRow(p, s, { ...l, module: mod }, '', next?.id)).join('')}</section>`;
        })
        .join('');
      const more = ((app.services.courseExtras ?? []) as ((p: Portal, m: Member, s: Seat, q: URLSearchParams) => { top?: string; bottom?: string } | undefined)[]).map((fn) => fn(p, m, s, query)).filter(Boolean) as { top?: string; bottom?: string }[];
      const full = s.progress.percent >= 100;
      // Everything open is done and the rest opens later: say when instead of sending the member back into a finished lesson.
      const waiting = full || (next && !s.done.has(next.id) && open(s, next)) ? undefined : s.lessons.find((l) => !s.done.has(l.id) && !unlocked(s, l));
      const cta = waiting ? `<p class="small" style="margin:14px 0 0">Nächste Lektion: ab ${opensOn(p, s, waiting, true)}</p>` : next ? `<a class="btn wide" href="${lessonHref(p, s.course, next)}">${ICON.play}<span>${full ? 'Noch einmal ansehen' : s.daily && next && !s.done.has(next.id) ? `Tag ${dayNo(s, next.id)} lernen` : started(s) ? 'Weiter lernen' : 'Kurs starten'}</span></a>` : '';
      const cert = !certificate(p, s.course) || !s.progress.total ? '' : `<section class="panel"><h2>Dein Zertifikat</h2><p class="muted" style="margin:0">${full ? `<a href="${p.base}/me#zertifikate">Zum Zertifikat</a>` : toCertificate(s)}</p></section>`;
      return page(p, {
        ...courseAssets(p),
        title: s.course.title,
        member: m,
        tab: 'home',
        body: `${back(p.base, 'Meine Kurse')}<div class="cols"><aside class="col first"><section class="panel about">${cover(s.course)}<h1>${escapeHtml(s.course.title)}</h1>
<p class="small muted"><span>${count(s)}</span>${totalMin ? ` · <span>${duration(totalMin)}</span>` : ''}</p>${strip(s)}${cta}</section>${cert}</aside>
<div class="col">${more.map((x) => x.top ?? '').join('')}${dayGrid(p, s)}${modules || '<div class="panel empty"><p class="muted">Dieser Kurs hat noch keine Lektionen.</p></div>'}${s.course.description ? `<section class="panel"><h2>Über diesen Kurs</h2><div class="prose">${renderMarkdown(s.course.description)}</div></section>` : ''}${more.map((x) => x.bottom ?? '').join('')}</div></div>`,
      });
    };

    const lessonBody = (p: Portal, l: any, fileHref: (d: any) => string, hosted = '') => {
      const embed = l.video_url ? videoEmbed(l.video_url) : null;
      const video = hosted ? hosted : embed ? `<div class="player">${embedHtml(embed, l.title)}</div>` : l.video_url ? `<p><a class="btn ghost" href="${escapeHtml(l.video_url)}" target="_blank" rel="noopener">Video öffnen ${ICON.right}</a></p>` : '';
      const files = (l.downloads ?? []).length
        ? `<section class="panel files"><h2>Downloads</h2>${l.downloads.map((d: any) => `<a class="li" href="${fileHref(d)}">${ICON.file}<span>${escapeHtml(d.name)}</span></a>`).join('')}</section>`
        : '';
      const text = String(l.body ?? '').trim();
      return { video, rest: `${text ? `<div class="prose">${renderMarkdown(text, { embeds: true })}</div>` : ''}${files}` };
    };

    // --- to-dos of a lesson: the owner's list, and "watch the video" first where the lesson asks for it ---------------
    type Todo = LessonTask & { done: boolean; auto?: boolean };
    const tasksFor = (s: Seat, l: OutlineLesson): Todo[] => {
      if (!l.tasks?.length) return [];
      const ticks = tickedTasks(app, s.enrollment.id, l.id);
      const list: Todo[] = l.tasks.map((x) => ({ ...x, done: ticks.has(x.id) }));
      if (!l.video_id || !Number(l.complete_percent)) return list;
      const pb = getPlayback(app, s.enrollment.id, l.id);
      return [{ id: 'video', title: 'Video ansehen', required: true, auto: true, done: s.done.has(l.id) || isWatchedEnough(pb, l.complete_percent!) }, ...list];
    };
    const leftText = (n: number) => (n === 0 ? 'Alles erledigt – jetzt abschließen.' : n === 1 ? 'Noch 1 Pflichtaufgabe offen' : `Noch ${n} Pflichtaufgaben offen`);
    const taskList = (p: Portal, s: Seat, l: OutlineLesson, list: Todo[]) =>
      !list.length
        ? ''
        : `<section class="panel tasks" id="aufgaben"><h2><span>Zu erledigen</span> <small>${list.filter((x) => x.done).length}/${list.length}</small></h2>${list
            .map((x) => {
              const note = x.auto ? 'Hakt sich von selbst ab, wenn du fast alles gesehen hast' : x.required ? '' : 'Freiwillig';
              const text = `<span class="st">${ICON.check}</span><span class="t">${x.auto ? x.title : escapeHtml(x.title)}${note ? `<small>${note}</small>` : ''}</span>`;
              return x.auto
                ? `<div class="li${x.done ? ' done' : ''}" data-must="1" data-watch>${text}</div>`
                : `<form method="post" action="${lessonHref(p, s.course, l)}/task" data-task><input type="hidden" name="task" value="${escapeHtml(x.id)}"><input type="hidden" name="on" value="${x.done ? '0' : '1'}"><button class="li${x.done ? ' done' : ''}"${x.required ? ' data-must="1"' : ''} aria-pressed="${x.done}">${text}</button></form>`;
            })
            .join('')}</section>`;
    // A lesson with open must-dos cannot be finished: not by hand and not by the video.
    app.services.lessonCompleteBlock = [...(app.services.lessonCompleteBlock ?? []), (s: Seat, l: OutlineLesson) => tasksFor(s, l).some((x) => x.required && !x.done && !x.auto)];

    const lessonPage = (p: Portal, m: Member, s: Seat, l: OutlineLesson & { module: OutlineModule }, query = new URLSearchParams()) => {
      const idx = s.lessons.findIndex((x) => x.id === l.id);
      const prev = s.lessons[idx - 1];
      const next = s.lessons[idx + 1];
      const toc = s.outline
        .filter((mod) => mod.lessons.length)
        .map((mod) => `<div class="mt">${escapeHtml(mod.title)}</div>${mod.lessons.map((x) => lessonRow(p, s, { ...x, module: mod }, l.id)).join('')}`)
        .join('');
      const side = `<details class="panel toc" open><summary><span><span>Kursinhalt</span><small>${count(s)}</small></span>${strip(s)}</summary>${toc}</details>`;
      const crumb = back(courseHref(p, s.course), escapeHtml(s.course.title));
      const head = `<div><h1>${escapeHtml(l.title)}</h1>${l.duration_min ? `<div class="muted small">${duration(l.duration_min)}</div>` : ''}</div>`;
      const frame = (main: string, finish = '', o: { solo?: boolean; scripts?: string[] } = {}) => {
        const assets = courseAssets(p);
        const body = o.solo ? `${crumb}<div class="col">${main}${finish}</div>` : `${crumb}<div class="cols"><article class="col">${main}</article><aside class="col">${finish}${side}</aside></div>`;
        return page(p, { head: assets.head, scripts: [...assets.scripts, ...(o.scripts ?? [])], title: l.title, member: m, tab: 'home', cls: `focus${o.solo ? ' solo' : ''}`, body });
      };
      if (!open(s, l)) {
        const gate = gateOf(s, l);
        return frame(`${head}<div class="panel locked-box">${ICON.lock}<h2>Noch nicht freigeschaltet</h2><p class="muted">${gate && unlocked(s, l) ? escapeHtml(gate) : `Diese Lektion steht dir ab dem <strong>${opensOn(p, s, l, true)}</strong> zur Verfügung.`}</p></div>`);
      }
      const done = s.done.has(l.id);
      // Other modules add to a lesson (quiz, assignment): app.services.lessonExtras = [(p, member, seat, lesson) => { html, hideMark?, last? } | undefined]; `last` (the discussion) stands below the others.
      const extras = ((app.services.lessonExtras ?? []) as ((p: Portal, m: Member, s: Seat, l: unknown, q: URLSearchParams) => LessonExtra | undefined)[]).map((fn) => fn(p, m, s, l, query)).filter((x) => !!x).sort((a, b) => Number(!!a.last) - Number(!!b.last));
      const byHand = !extras.some((x) => x.hideMark);
      const todo = byHand ? tasksFor(s, l) : [];
      const left = todo.filter((x) => x.required && !x.done).length;
      const mark = (label: string, cls: string) => `<form method="post" action="${lessonHref(p, s.course, l)}/complete"><input type="hidden" name="done" value="${done ? '0' : '1'}"><button class="${cls}"${!done && left ? ' disabled' : ''}>${label}</button></form>${!done && todo.length ? `<p class="small muted hint" role="status">${leftText(left)}</p>` : ''}`;
      const after = nextToLearn(s, l.id);
      const finish = done
        ? `<section class="panel finish">${after ? `<a class="btn wide" href="${lessonHref(p, s.course, after)}">Nächste Lektion</a>` : `<a class="btn wide" href="${courseHref(p, s.course)}">Zum Kurs</a>`}${byHand ? mark(`${ICON.check}<span>Erledigt – zurücksetzen</span>`, 'linkbtn') : ''}</section>`
        : byHand
          ? `<section class="panel finish">${mark('Als erledigt markieren', 'btn wide')}</section>`
          : '';
      const nav = prev || next ? `<div class="nav">${prev ? `<a class="linkbtn" href="${lessonHref(p, s.course, prev)}">${ICON.left}<span>Vorige Lektion</span></a>` : ''}${next ? `<a class="linkbtn next-l" href="${lessonHref(p, s.course, next)}"><span>Folgende Lektion</span>${ICON.right}</a>` : ''}</div>` : '';
      const fileHref = (d: any) => `${p.base}/files/${encodeURIComponent(l.id)}/${encodeURIComponent(d.upload_id)}`;
      // A hosted video (modules/course-video.ts) brings its own player: app.services.lessonVideo = [(p, member, seat, lesson) => html | undefined].
      const hosted = ((app.services.lessonVideo ?? []) as ((p: Portal, m: Member, s: Seat, l: unknown) => string | undefined)[]).map((fn) => fn(p, m, s, l)).find(Boolean) ?? '';
      const body = lessonBody(p, l, fileHref, hosted);
      // A quiz or an assignment without a video gets the page to itself.
      const solo = !body.video && !byHand;
      return frame(`${body.video}${head}${body.rest}${taskList(p, s, l, todo)}${extras.map((x) => x.html).join('')}${solo ? '' : nav}`, finish, { solo, scripts: [...(byHand && !todo.length ? [] : ['/portal-learn.js']), ...extras.flatMap((x) => x.scripts ?? [])] });
    };

    /** The page after a finished lesson: what is done, what comes next, and a good place to stop for today. */
    const donePage = (p: Portal, m: Member, s: Seat, l: OutlineLesson & { module: OutlineModule }) => {
      const first = m.contact.first_name ? `, ${escapeHtml(m.contact.first_name)}` : '';
      const full = s.progress.percent >= 100;
      const left = s.progress.total - s.progress.done;
      const cert = certificate(p, s.course);
      const next = nextToLearn(s, l.id);
      const waiting = next ? undefined : s.lessons.find((x) => !s.done.has(x.id) && !unlocked(s, x));
      const notes = ((app.services.lessonDoneNote ?? []) as ((p: Portal, m: Member, s: Seat, l: unknown) => string)[]).map((fn) => fn(p, m, s, l)).join('');
      const streak = courseSettings(s.course).streak_enabled ? (habit(p, m, [s])?.streak.days ?? 0) : 0;
      const title = full ? `Glückwunsch${first}!` : `Lektion ${s.lessons.findIndex((x) => x.id === l.id) + 1} geschafft${first}!`;
      const sub = full ? 'Du hast den ganzen Kurs abgeschlossen.' : cert ? toCertificate(s) : left === 1 ? 'Noch 1 Lektion in diesem Kurs.' : `Noch ${left} Lektionen in diesem Kurs.`;
      const up = next
        ? `<div class="panel up"><span class="small muted">Nächste Lektion</span><br><b>${escapeHtml(next.title)}</b>${next.duration_min ? `<br><span class="small muted">${duration(next.duration_min)}</span>` : ''}</div>`
        : waiting
          ? `<div class="panel up"><b>${escapeHtml(waiting.title)}</b><br><span class="small muted">Öffnet am ${opensOn(p, s, waiting, true)}</span></div>`
          : '';
      const go = next
        ? `<a class="btn wide" href="${lessonHref(p, s.course, next)}">Nächste Lektion lernen</a>`
        : full && cert
          ? `<a class="btn wide" href="${p.base}/me#zertifikate">Zum Zertifikat</a>`
          : `<a class="btn wide" href="${courseHref(p, s.course)}">Zum Kurs</a>`;
      return page(p, {
        ...courseAssets(p),
        title: 'Lektion geschafft',
        member: m,
        tab: 'home',
        cls: 'focus',
        body: `<div class="finale">${confetti()}<div class="box"><div><h1>${title}</h1><p class="muted">${sub}</p></div>${strip(s, l.id)}
<div class="counts"><div class="panel count"><b>${s.progress.done}/${s.progress.total}</b><span class="small muted">${escapeHtml(s.course.title)}</span></div>${streak ? `<div class="panel count"><b>${streak}</b><span class="small muted">${streak === 1 ? 'Tag in Folge gelernt' : 'Tage in Folge gelernt'}</span></div>` : ''}</div>${notes}${up}<div class="acts">${go}<a class="linkbtn" href="${p.base}">${full ? 'Zu meinen Kursen' : 'Für heute genug'}</a></div></div></div>`,
      });
    };

    app.services.renderLessonPreview = (locationId: string, course: any, lesson: any): string => {
      const p = resolve(locationId)!;
      const view = lessonBody(p, lesson, () => '#');
      const tasks = lesson.tasks?.length ? `<section class="panel tasks"><h2>Zu erledigen</h2>${lesson.tasks.map((x: LessonTask) => `<div class="li"><span class="st"></span><span class="t">${escapeHtml(x.title)}${x.required ? '' : '<small>Freiwillig</small>'}</span></div>`).join('')}</section>` : '';
      const head = `<div class="muted small">${escapeHtml(course.title)}</div><h1>${escapeHtml(lesson.title)}</h1>${lesson.duration_min ? `<div class="muted small">${duration(Number(lesson.duration_min))}</div>` : ''}`;
      return String(page(p, { title: lesson.title, preview: true, body: `<article class="col" style="max-width:760px;margin:0 auto">${view.video}<div>${head}</div>${view.rest}${tasks}</article>` }).body);
    };

    // --- progress ---------------------------------------------------------------------
    const markViewed = (s: Seat, lessonId: string) => {
      const e = s.enrollment;
      db.run('INSERT INTO course_progress (enrollment_id, lesson_id, last_viewed_at) VALUES (?, ?, ?) ON CONFLICT(enrollment_id, lesson_id) DO UPDATE SET last_viewed_at = excluded.last_viewed_at', e.id, lessonId, now());
      db.run('UPDATE course_enrollments SET last_lesson_id = ?, last_seen_at = ? WHERE id = ?', lessonId, now(), e.id);
      if (!e.started_at && db.run('UPDATE course_enrollments SET started_at = ? WHERE id = ? AND started_at IS NULL', now(), e.id).changes) {
        logActivity(app, e.location_id, e.contact_id, 'course.started', `Kurs „${s.course.title}“ begonnen`);
        app.events.emit(e.location_id, 'course.started', { contactId: e.contact_id, courseId: s.course.id, course: { id: s.course.id, title: s.course.title } });
      }
    };
    const setDone = (s: Seat, l: OutlineLesson, done: boolean) => {
      const e = s.enrollment;
      if (!done) {
        db.run('UPDATE course_progress SET completed_at = NULL WHERE enrollment_id = ? AND lesson_id = ?', e.id, l.id);
        return;
      }
      const changed = db.run(
        'INSERT INTO course_progress (enrollment_id, lesson_id, completed_at, last_viewed_at) VALUES (?, ?, ?, ?) ON CONFLICT(enrollment_id, lesson_id) DO UPDATE SET completed_at = excluded.completed_at WHERE completed_at IS NULL',
        e.id,
        l.id,
        now(),
        now(),
      ).changes;
      if (!changed) return;
      recordLearningDay(app, e.location_id, e.contact_id);
      const progress = computeProgress(s.lessons.map((x) => x.id), completedLessonIds(app, e.id));
      const course = { id: s.course.id, title: s.course.title };
      logActivity(app, e.location_id, e.contact_id, 'lesson.completed', `Lektion „${l.title}“ abgeschlossen (${s.course.title}, ${progress.percent} %)`);
      app.events.emit(e.location_id, 'lesson.completed', { contactId: e.contact_id, courseId: course.id, lessonId: l.id, course, lesson: { id: l.id, title: l.title }, progress });
      if (progress.total && progress.done >= progress.total && db.run('UPDATE course_enrollments SET completed_at = ? WHERE id = ? AND completed_at IS NULL', now(), e.id).changes) {
        logActivity(app, e.location_id, e.contact_id, 'course.completed', `Kurs „${s.course.title}“ abgeschlossen`);
        app.events.emit(e.location_id, 'course.completed', { contactId: e.contact_id, courseId: course.id, course });
      }
    };

    // --- routes -------------------------------------------------------------------------
    router.get('/portal/:p', 'public', (ctx) => {
      const p = resolve(ctx.params.p);
      if (!p) return unknownPortal();
      const m = memberOf(ctx, p);
      return m ? dashboard(p, m) : loginPage(p);
    });

    router.post('/portal/:p/login', 'public', async (ctx) => {
      const p = resolve(ctx.params.p);
      if (!p) return unknownPortal();
      if (!sameOrigin(ctx)) return loginPage(p, { error: 'Bitte die Seite neu laden und noch einmal versuchen.', status: 403 });
      if (ipLimited(ctx.ip)) return loginPage(p, { error: 'Zu viele Versuche – bitte in ein paar Minuten noch einmal.', status: 429 });
      const email = normalizeEmail(ctx.body?.email);
      if (!EMAIL_RE.test(email) || email.length > 200) return loginPage(p, { error: 'Bitte eine gültige E-Mail-Adresse eingeben.', email: String(ctx.body?.email ?? '').slice(0, 200), status: 400, next: safeNext(p, ctx.body?.next) });
      // Same answer whether or not the address is known (no account guessing).
      const known = db.get(
        `SELECT k.id, EXISTS (SELECT 1 FROM course_enrollments e WHERE e.contact_id = k.id AND e.status = 'active') AS enrolled
         FROM contacts k WHERE k.location_id = ? AND k.email = ?`,
        p.locationId,
        email,
      );
      // Course members, plus whoever another module lets in (e.g. community groups by tag).
      const contact = known && (known.enrolled || (app.services.portalMemberCheck ?? []).some((fn: (loc: string, cid: string) => boolean) => fn(p.locationId, known.id))) ? known : undefined;
      const recent = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM member_login_tokens WHERE location_id = ? AND email = ? AND created_at > ?', p.locationId, email, new Date(Date.now() - WINDOW_MS).toISOString())!.n;
      if (contact && recent < LINKS_PER_EMAIL) {
        try {
          await sendLoginLink(p.locationId, contact.id, ctx.ip, safeNext(p, ctx.body?.next));
        } catch (e) {
          console.error('[portal] login mail', e);
        }
      }
      return codePage(p, { email, next: safeNext(p, ctx.body?.next) });
    });
    /** "Check your mail": the code goes in here. The same page whether or not the address is known. */
    const codePage = (p: Portal, o: { email: string; next?: string; error?: string; status?: number }) => {
      const hidden = `<input type="hidden" name="email" value="${escapeHtml(o.email)}">${o.next ? `<input type="hidden" name="next" value="${escapeHtml(o.next)}">` : ''}`;
      return page(p, {
        title: 'Code eingeben',
        status: o.status,
        body: `<div class="auth"><div class="panel"><div class="icon">${ICON.mail}</div><h1>Gib deinen Code ein</h1>
<p class="muted">Wenn <strong>${escapeHtml(o.email)}</strong> freigeschaltet ist, kommt gleich eine E-Mail mit sechs Ziffern. Der Code gilt 10 Minuten.</p>
<form method="post" action="${p.base}/code">${hidden}<label for="code">Code aus der E-Mail</label>
<input id="code" class="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*" maxlength="9" required autofocus${o.error ? ' aria-invalid="true" aria-describedby="code-err"' : ''}>
${o.error ? `<p class="err" id="code-err" role="alert">${escapeHtml(o.error)}</p>` : ''}<button class="btn wide">Anmelden</button></form>
<div class="two"><form method="post" action="${p.base}/login">${hidden}<button class="linkbtn">Code erneut senden</button></form><a class="linkbtn" href="${p.base}">Andere E-Mail</a></div>
<p class="muted small" style="margin:8px 0 0">Der Link in der E-Mail funktioniert auch. Nichts angekommen? Schau im Spam-Ordner nach.</p></div></div>`,
      });
    };
    router.post('/portal/:p/code', 'public', (ctx) => {
      const p = resolve(ctx.params.p);
      if (!p) return unknownPortal();
      const email = normalizeEmail(ctx.body?.email);
      const next = safeNext(p, ctx.body?.next);
      if (!EMAIL_RE.test(email) || email.length > 200) return loginPage(p, { status: 400 });
      if (!sameOrigin(ctx)) return codePage(p, { email, next, error: 'Bitte die Seite neu laden und noch einmal versuchen.', status: 403 });
      if (ipLimited(ctx.ip)) return codePage(p, { email, next, error: 'Zu viele Versuche – bitte in ein paar Minuten noch einmal.', status: 429 });
      // One answer for a wrong code, a used-up one and an unknown address: it must not tell who has an account.
      const wrong = () => codePage(p, { email, next, error: 'Der Code stimmt nicht oder gilt nicht mehr. Nach fünf falschen Versuchen brauchst du einen neuen.', status: 400 });
      const code = String(ctx.body?.code ?? '').replace(/\s/g, '');
      // Only the newest mail counts. Every try is written down before the comparison.
      const row = db.get('SELECT * FROM member_login_tokens WHERE location_id = ? AND email = ? ORDER BY created_at DESC, rowid DESC LIMIT 1', p.locationId, email);
      if (!/^\d{6}$/.test(code) || !row?.code_hash || row.used_at || Date.now() - Date.parse(row.created_at) > CODE_TTL_MS) return wrong();
      const today = db.get<{ n: number }>('SELECT COALESCE(SUM(tries), 0) AS n FROM member_login_tokens WHERE location_id = ? AND email = ? AND created_at > ?', p.locationId, email, new Date(Date.now() - 864e5).toISOString())!.n;
      if (today >= CODE_TRIES_PER_DAY || !db.run('UPDATE member_login_tokens SET tries = tries + 1 WHERE token_hash = ? AND location_id = ? AND tries < ?', row.token_hash, p.locationId, CODE_TRIES).changes) return wrong();
      if (!safeEqual(row.code_hash, codeHash(p.locationId, email, code))) return wrong();
      return signIn(ctx, p, row, next) ?? wrong();
    });

    /** Single use: only the request that flips used_at gets a session. */
    const signIn = (ctx: Ctx, p: Portal, row: any, next = ''): RawResult | undefined => {
      if (!db.run('UPDATE member_login_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?', now(), row.token_hash, now()).changes) return undefined;
      if (!getContact(app, p.locationId, row.contact_id)) return undefined;
      const sid = token(32);
      db.insert('member_sessions', { token_hash: sha256(sid), location_id: p.locationId, contact_id: row.contact_id, created_at: now(), expires_at: new Date(Date.now() + SESSION_DAYS * 864e5).toISOString(), last_seen_at: now() });
      ctx.setCookie(cookieName(p), sid, { maxAge: SESSION_DAYS * 86400 });
      logActivity(app, p.locationId, row.contact_id, 'portal.login', 'Im Mitgliederbereich angemeldet');
      return redirect(safeNext(p, row.next) || next || p.base, 303);
    };
    const tokenRow = (p: Portal, raw: string) =>
      raw ? db.get('SELECT * FROM member_login_tokens WHERE token_hash = ? AND location_id = ? AND used_at IS NULL AND expires_at > ?', sha256(raw), p.locationId, now()) : undefined;
    const badLink = (p: Portal) =>
      page(p, {
        title: 'Link ungültig',
        status: 400,
        body: `<div class="auth"><div class="panel"><h1>Link abgelaufen</h1><p class="muted">Dieser Login-Link ist abgelaufen oder wurde schon benutzt. Fordere einfach einen neuen an.</p><a class="btn wide" href="${p.base}">Neuen Link anfordern</a></div></div>`,
      });
    // Opening the link only shows a button: mail scanners that follow links can't use it up.
    router.get('/portal/:p/auth', 'public', (ctx) => {
      const p = resolve(ctx.params.p);
      if (!p) return unknownPortal();
      const raw = String(ctx.query.get('token') ?? '');
      const row = tokenRow(p, raw);
      if (!row) return badLink(p);
      return page(p, {
        title: 'Anmelden',
        body: `<div class="auth"><div class="panel">${p.logo ? `<img class="logo" src="${escapeHtml(p.logo)}" alt="">` : ''}<h1>Willkommen zurück</h1><p class="muted">Angemeldet wirst du als <strong>${escapeHtml(row.email)}</strong>.</p>
<form method="post" action="${p.base}/auth"><input type="hidden" name="token" value="${escapeHtml(raw)}"><button class="btn wide">Jetzt anmelden ${ICON.right}</button></form></div></div>`,
      });
    });
    router.post('/portal/:p/auth', 'public', (ctx) => {
      const p = resolve(ctx.params.p);
      if (!p) return unknownPortal();
      if (!sameOrigin(ctx)) return badLink(p);
      const raw = String(ctx.body?.token ?? '');
      const row = tokenRow(p, raw);
      return (row && signIn(ctx, p, row)) || badLink(p);
    });
    router.post('/portal/:p/logout', 'public', (ctx) => {
      const p = resolve(ctx.params.p);
      if (!p) return unknownPortal();
      const m = memberOf(ctx, p);
      if (m) db.run('DELETE FROM member_sessions WHERE token_hash = ?', m.sessionHash);
      ctx.setCookie(cookieName(p), '', { maxAge: 0 });
      return redirect(p.base, 303);
    });

    const withMember = (ctx: Ctx, fn: (p: Portal, m: Member) => RawResult | Promise<RawResult>) => {
      const p = resolve(ctx.params.p);
      if (!p) return unknownPortal();
      const m = memberOf(ctx, p);
      if (!m) return ctx.method === 'GET' ? loginPage(p, { status: 401, next: safeNext(p, ctx.path) }) : redirect(p.base, 303);
      return fn(p, m);
    };
    router.get('/portal/:p/c/:course', 'public', (ctx) =>
      withMember(ctx, (p, m) => {
        const s = seat(p, m.contact.id, ctx.params.course);
        if (!s) return notFoundPage(p, m);
        return coursePage(p, m, s, ctx.query);
      }),
    );
    router.get('/portal/:p/c/:course/:lesson', 'public', (ctx) =>
      withMember(ctx, (p, m) => {
        const s = seat(p, m.contact.id, ctx.params.course);
        const l = s?.lessons.find((x) => x.id === ctx.params.lesson);
        if (!s || !l) return notFoundPage(p, m);
        if (open(s, l)) markViewed(s, l.id);
        return lessonPage(p, m, s, l, ctx.query);
      }),
    );
    router.get('/portal/:p/c/:course/:lesson/done', 'public', (ctx) =>
      withMember(ctx, (p, m) => {
        const s = seat(p, m.contact.id, ctx.params.course);
        const l = s?.lessons.find((x) => x.id === ctx.params.lesson);
        if (!s || !l) return notFoundPage(p, m);
        return s.done.has(l.id) ? donePage(p, m, s, l) : redirect(lessonHref(p, s.course, l), 303);
      }),
    );
    router.get('/portal/:p/me', 'public', (ctx) => withMember(ctx, mePage));
    router.get('/portal-learn.js', 'public', () => {
      const r = textResult(viScript(LEARN_JS), 'text/javascript; charset=utf-8');
      r.headers['cache-control'] = 'public, max-age=3600';
      return r;
    });
    router.post('/portal/:p/c/:course/:lesson/task', 'public', (ctx) =>
      withMember(ctx, (p, m) => {
        if (!sameOrigin(ctx)) return notFoundPage(p, m);
        const s = seat(p, m.contact.id, ctx.params.course);
        const l = s?.lessons.find((x) => x.id === ctx.params.lesson);
        const task = l?.tasks?.find((x) => x.id === String(ctx.body?.task ?? ''));
        if (!s || !l || !task || !open(s, l)) return notFoundPage(p, m);
        tickTask(app, s.enrollment.id, l.id, task.id, String(ctx.body?.on ?? '1') !== '0');
        return redirect(`${lessonHref(p, s.course, l)}#aufgaben`, 303);
      }),
    );
    router.post('/portal/:p/c/:course/:lesson/complete', 'public', (ctx) =>
      withMember(ctx, (p, m) => {
        if (!sameOrigin(ctx)) return notFoundPage(p, m);
        const s = seat(p, m.contact.id, ctx.params.course);
        const l = s?.lessons.find((x) => x.id === ctx.params.lesson);
        if (!s || !l || !open(s, l)) return notFoundPage(p, m);
        // A lesson that a quiz or assignment decides about cannot be ticked off by hand (app.services.lessonCompleteBlock = [(seat, lesson) => boolean]).
        if (((app.services.lessonCompleteBlock ?? []) as ((s: Seat, l: unknown) => boolean)[]).some((fn) => fn(s, l))) return redirect(lessonHref(p, s.course, l), 303);
        const done = String(ctx.body?.done ?? '1') !== '0';
        setDone(s, l, done);
        if (!done) return redirect(lessonHref(p, s.course, l), 303);
        return redirect(`${lessonHref(p, s.course, l)}/done`, 303);
      }),
    );
    /** Lesson downloads only for members with access to that (unlocked) lesson. */
    router.get('/portal/:p/files/:lesson/:upload', 'public', (ctx) =>
      withMember(ctx, (p, m) => {
        const lesson = parseJson(db.get('SELECT * FROM course_lessons WHERE id = ? AND location_id = ? AND published = 1', ctx.params.lesson, p.locationId), ['downloads']);
        const course = lesson && db.get('SELECT slug FROM courses WHERE id = ?', lesson.course_id);
        const s = course && seat(p, m.contact.id, course.slug);
        const l = s?.lessons.find((x) => x.id === ctx.params.lesson);
        const d = l?.downloads.find((x) => x.upload_id === ctx.params.upload);
        const up = d && db.get('SELECT * FROM uploads WHERE id = ? AND location_id = ?', d.upload_id, p.locationId);
        const file = up && join(uploadDir, up.file);
        if (!s || !l || !open(s, l) || !up || !file || !existsSync(file)) return notFoundPage(p, m);
        const name = String(d.name || up.name).replace(/[^\w.\- ()äöüÄÖÜß]/g, '_');
        return {
          __raw: true,
          status: 200,
          headers: {
            'content-type': up.mime,
            'content-disposition': `${up.mime === 'application/pdf' || up.mime.startsWith('image/') ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
            'cache-control': 'private, no-store',
            'x-content-type-options': 'nosniff',
            'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
          },
          body: readFileSync(file),
        } as RawResult;
      }),
    );

    // Pages of other modules (tickets, files, appointments …) are reached from "me" unless they say otherwise.
    app.services.portalKit = { resolve, memberOf, page: (p: Portal, o: PageOpts) => page(p, { tab: 'me', ...o }), loginPage, notFoundPage, unknownPortal, sameOrigin };
    /** For modules that act on a member's seat in a course (player reports, discussion, reviews): look it up, check a lesson is open, tick it off. */
    app.services.courseKit = { seat, seats, goOn, communityLink: (p: Portal, m: Member) => memberLinks(p, m).community, seatFor, open, setDone, lessonHref, courseHref, gateOf };

    // Expired links and sessions are cleaned up in the background.
    app.onTick(() => {
      db.run('DELETE FROM member_login_tokens WHERE expires_at < ?', new Date(Date.now() - 864e5).toISOString());
      db.run('DELETE FROM member_sessions WHERE expires_at < ?', now());
    });

  },
};
