import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { App, Module } from '../core/app.js';
import { contentMatches } from '../core/files.js';
import { bad, notFound, redirect, text as textResult, type Ctx, type RawResult } from '../core/http.js';
import { escapeHtml } from '../core/template.js';
import { daysBetweenYmd, hmInTz, localDayStart } from '../core/time.js';
import { id, now } from '../core/util.js';
import { viScript, viText } from '../i18n/vi.js';
import { logActivity } from '../services/contacts.js';
import { cleanText } from '../services/course-community.js';
import { learningDays, mondayOf, todayIn } from '../services/course-habit.js';
import { courseSettings, getCourse, portalUrl } from '../services/courses.js';
import { clip, deDate, limiter } from '../services/creator-kit.js';
import { notifyTeam, sendToContact } from '../services/messaging.js';
import { ICON } from '../services/portal-ui.js';
import { memberName } from './course-discuss.js';

/**
 * The class (/portal/<x>/class): what members share from a lesson (text, one photo), hearts, and who finished the most lessons this
 * week. A course joins with the setting `class_enabled`; with `class_moderation` (the default) the team approves before anybody else
 * sees a post. Members see only classmates: people with a seat in the same course. Also here: the reminders a member sets for
 * themselves and the one mail to a member who stopped (`idle_days`). Docs: docs/courses.md.
 */

const STATUS = ['pending', 'visible', 'hidden'];
const BODY_MAX = 1000;
const IMAGE_MAX = 3 * 1024 * 1024;
const PAGE = 20;
const DAY = 864e5;

const CSS = `<style>
.sh .h{display:flex;gap:12px;align-items:center;margin-bottom:12px}.sh .av{width:40px;height:40px;border-radius:50%;background:var(--t2);color:var(--bi);display:grid;place-items:center;font-size:13px;font-weight:600;flex:none}
.sh .h b{display:block;font-weight:600;line-height:1.35}.sh .h div{min-width:0}.sh p.t{margin:0 0 12px;white-space:pre-wrap;overflow-wrap:anywhere}.sh>img{display:block;width:100%;max-height:520px;object-fit:cover;border-radius:10px;margin:0 0 12px}
.sh .f{display:flex;gap:16px;align-items:center}.sh form{margin:0}.like{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:99px;border:1px solid var(--line);background:var(--panel);color:var(--text);font:inherit;font-size:14px;cursor:pointer;font-variant-numeric:tabular-nums}
.like:hover{border-color:var(--brand)}.like[aria-pressed=true]{background:var(--soft);color:var(--bi);border-color:var(--t2)}.like[aria-pressed=true] svg{fill:currentColor}
.share form{margin:0}.share textarea{width:100%;min-height:88px;padding:12px;border:1px solid var(--ctl);border-radius:10px;font:inherit;background:var(--panel);color:var(--text);resize:vertical;margin:10px 0}.share .row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.share input[type=file]{position:absolute;opacity:0;width:1px;height:1px}.share input[type=file]:focus-visible+label{outline:2px solid var(--brand);outline-offset:2px}.share img{display:block;max-width:160px;max-height:160px;border-radius:10px;margin:0 0 12px}.share .mine{width:auto;height:auto;background:none;color:inherit;display:block;border-radius:0;font-size:15px;font-weight:400;border-top:1px solid var(--line);padding:12px 0 0;margin-top:14px}
.board ol{list-style:none;margin:0;padding:0}.board li{display:flex;gap:14px;padding:10px 0;border-top:1px solid var(--line);font-variant-numeric:tabular-nums}.board li:first-child{border-top:0}.board .no{width:18px;color:var(--muted)}.board .n{flex:1;min-width:0;overflow-wrap:anywhere}.board .me{font-weight:600}
.remind form{margin:0;display:flex;flex-direction:column;gap:14px}.remind label{display:flex;gap:12px;align-items:center;min-height:44px}.remind label.col1{justify-content:space-between}.remind select{appearance:none;min-height:44px;padding:0 36px 0 14px;border:1px solid var(--ctl);border-radius:10px;font:inherit;color:var(--text);background:var(--panel) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%23808590' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m4 6 4 4 4-4'/%3E%3C/svg%3E") no-repeat right 12px center}.remind input{width:22px;height:22px;accent-color:var(--brand);flex:none}
</style>`;
const HEART = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7.5-4.6-9-9.4C2 7.2 4.2 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.8 1.1-1.7 2.7-2.8 4.7-2.8 3.1 0 5.3 2.7 4.3 6.1-1.5 4.8-9 9.4-9 9.4z"/></svg>';

/** The photo is made smaller in the browser (and loses its location data on the way); hearts count without a reload. */
const SCRIPT = `(function(){
function each(q,fn){Array.prototype.forEach.call(document.querySelectorAll(q),fn)}
each('input[data-photo]',function(i){var f=i.form,h=f.elements.image,p=f.querySelector('[data-pic]'),m=f.querySelector('[data-msg]'),b=f.querySelector('button');
i.addEventListener('change',function(){var file=i.files&&i.files[0];h.value='';p.hidden=true;m.textContent='';if(!file)return;b.disabled=true;
function fail(){b.disabled=false;i.value='';m.textContent='Dieses Bild konnte nicht gelesen werden. Nimm bitte ein anderes.'}
var r=new FileReader();r.onerror=fail;r.onload=function(){var g=new Image();g.onerror=fail;g.onload=function(){var s=Math.min(1,1600/Math.max(g.width,g.height)),c=document.createElement('canvas');c.width=Math.round(g.width*s);c.height=Math.round(g.height*s);var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(g,0,0,c.width,c.height);
try{h.value=c.toDataURL('image/jpeg',0.82)}catch(e){return fail()}p.src=h.value;p.hidden=false;b.disabled=false};g.src=String(r.result)};r.readAsDataURL(file)})});
each('form[data-like]',function(f){f.addEventListener('submit',function(e){e.preventDefault();var b=f.querySelector('button'),n=b.querySelector('span'),i=f.elements.on,on=i.value==='1';if(b.getAttribute('aria-busy'))return;b.setAttribute('aria-busy','true');
fetch(f.action,{method:'POST',credentials:'same-origin',redirect:'manual',headers:{'content-type':'application/x-www-form-urlencoded'},body:'on='+i.value}).then(function(r){if(r.type!=='opaqueredirect'&&!r.ok)return location.reload();b.setAttribute('aria-pressed',String(on));n.textContent=String(Math.max(0,parseInt(n.textContent,10)+(on?1:-1)));i.value=on?'0':'1';b.removeAttribute('aria-busy')}).catch(function(){location.reload()})})});
})();`;

type Prefs = { remind_hour: number | null; idle_off: number; hide_board: number; last_remind_day: string; nudged_at: string | null };

export const courseClassModule: Module = {
  name: 'course-class',
  migrations: [
    [
      '001-init',
      `
      CREATE TABLE course_shares (
        id TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE, lesson_id TEXT NOT NULL REFERENCES course_lessons(id) ON DELETE CASCADE,
        contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE, author_name TEXT NOT NULL,
        body TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL
      );
      CREATE INDEX course_shares_course ON course_shares(course_id, status, created_at);
      CREATE INDEX course_shares_contact ON course_shares(contact_id);
      CREATE TABLE course_share_likes (
        share_id TEXT NOT NULL REFERENCES course_shares(id) ON DELETE CASCADE,
        contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
        location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL, PRIMARY KEY (share_id, contact_id)
      );
      CREATE TABLE course_member_prefs (
        contact_id TEXT PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE,
        location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        remind_hour INTEGER, idle_off INTEGER NOT NULL DEFAULT 0, hide_board INTEGER NOT NULL DEFAULT 0,
        last_remind_day TEXT NOT NULL DEFAULT '', nudged_at TEXT
      );
      `,
    ],
  ],
  register(app) {
    const { db, router } = app;
    const dir = join(app.config.dataDir, 'course-shares');
    const portal = () => app.services.portalKit;
    const kit = () => app.services.courseKit;
    const shareLimit = limiter(10, 3600_000);
    const mailedAt = new Map<string, number>();
    app.services.bodyLimits = [...(app.services.bodyLimits ?? []), { match: (m: string, p: string) => m === 'POST' && /^\/portal\/[^/]+\/c\/[^/]+\/[^/]+\/share$/.test(p), bytes: 5 * 1024 * 1024 }];
    app.services.contactFiles = [
      ...(app.services.contactFiles ?? []),
      (_a: unknown, loc: string, cid: string) => db.all<{ image: string }>(`SELECT image FROM course_shares WHERE location_id = ? AND contact_id = ? AND image != ''`, loc, cid).map((r) => join(dir, r.image)),
    ];

    /** The published courses with a class in which the member has a seat. */
    const classCourses = (loc: string, contactId: string): { id: string; title: string; slug: string }[] =>
      db
        .all<any>(`SELECT c.id, c.title, c.slug, c.settings FROM course_enrollments e JOIN courses c ON c.id = e.course_id WHERE e.location_id = ? AND e.contact_id = ? AND e.status = 'active' AND c.status = 'published'`, loc, contactId)
        .filter((c) => courseSettings({ settings: JSON.parse(c.settings || '{}') }).class_enabled);
    app.services.courseClass = {
      on: (loc: string, contactId: string) => classCourses(loc, contactId).length > 0,
      firstShare: (loc: string, contactId: string) => db.get<{ at: string | null }>(`SELECT MIN(created_at) AS at FROM course_shares WHERE location_id = ? AND contact_id = ? AND status = 'visible'`, loc, contactId)?.at,
    };
    /** A quiz lesson has nothing to show. */
    const canShare = (s: any, l: { id: string }) => courseSettings(s.course).class_enabled && !db.get('SELECT 1 FROM quizzes WHERE lesson_id = ? AND location_id = ?', l.id, s.course.location_id);
    const marks = (list: unknown[]) => list.map(() => '?').join(',');
    const imageResult = (image: string): RawResult => {
      const path = join(dir, image);
      if (!/^[A-Za-z0-9_-]{10,40}\.jpg$/.test(image) || !existsSync(path)) throw notFound('Bild nicht gefunden');
      return { __raw: true, status: 200, headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" }, body: readFileSync(path) };
    };
    const remove = (s: { id: string; location_id: string; image: string }) => {
      db.run('DELETE FROM course_shares WHERE id = ? AND location_id = ?', s.id, s.location_id);
      if (s.image) rmSync(join(dir, s.image), { force: true });
    };

    // --- the team: approve, hide, delete ------------------------------------------------------------------------------------------
    const mustCourse = (ctx: Ctx) => {
      const c = getCourse(app, ctx.locationId, ctx.params.id);
      if (!c) throw notFound('Kurs nicht gefunden');
      return c;
    };
    const mustShare = (ctx: Ctx) => {
      const s = db.get<any>('SELECT * FROM course_shares WHERE id = ? AND course_id = ? AND location_id = ?', ctx.params.sid, mustCourse(ctx).id, ctx.locationId);
      if (!s) throw notFound('Beitrag nicht gefunden');
      return s;
    };
    const out = (s: any) => ({ ...s, image: undefined, has_image: !!s.image });
    router.get('/api/courses/:id/shares', 'location', (ctx) => {
      const c = mustCourse(ctx);
      const rows = db.all<any>(
        `SELECT s.*, l.title AS lesson_title, (SELECT COUNT(*) FROM course_share_likes k WHERE k.share_id = s.id) AS likes
         FROM course_shares s JOIN course_lessons l ON l.id = s.lesson_id WHERE s.course_id = ? AND s.location_id = ? ORDER BY s.status = 'pending' DESC, s.created_at DESC LIMIT 200`,
        c.id,
        ctx.locationId,
      );
      return { pending: rows.filter((r) => r.status === 'pending').length, shares: rows.map(out) };
    });
    router.get('/api/courses/:id/shares/:sid/image', 'location', (ctx) => imageResult(mustShare(ctx).image));
    router.patch('/api/courses/:id/shares/:sid', 'location', (ctx) => {
      const s = mustShare(ctx);
      if (!STATUS.includes(ctx.body?.status)) throw bad('Unbekannter Status');
      db.run('UPDATE course_shares SET status = ? WHERE id = ? AND location_id = ?', ctx.body.status, s.id, ctx.locationId);
      return out({ ...s, status: ctx.body.status });
    });
    router.delete('/api/courses/:id/shares/:sid', 'location', (ctx) => {
      remove(mustShare(ctx));
      return { ok: true };
    });

    // --- members -------------------------------------------------------------------------------------------------------------------------
    type Who = { p: any; m: any };
    const withMember = (ctx: Ctx, fn: (w: Who) => RawResult): RawResult => {
      const p = portal()?.resolve(ctx.params.p);
      if (!p) return portal().unknownPortal();
      const m = portal().memberOf(ctx, p);
      if (!m) return ctx.method === 'GET' ? portal().loginPage(p, { status: 401, next: ctx.path === `${p.base}/class` ? ctx.path : '' }) : redirect(p.base, 303);
      if (ctx.method !== 'GET' && !portal().sameOrigin(ctx)) return portal().notFoundPage(p, m);
      return fn({ p, m });
    };
    /** A post the member may see: their own, or an approved one of a classmate. */
    const visibleShare = (w: Who, sid: string) => {
      const s = db.get<any>('SELECT * FROM course_shares WHERE id = ? AND location_id = ?', sid, w.p.locationId);
      if (!s) return undefined;
      if (s.contact_id === w.m.contact.id) return s;
      return s.status === 'visible' && classCourses(w.p.locationId, w.m.contact.id).some((c) => c.id === s.course_id) ? s : undefined;
    };

    router.post('/portal/:p/c/:course/:lesson/share', 'public', (ctx) =>
      withMember(ctx, ({ p, m }) => {
        const s = kit().seat(p, m.contact.id, ctx.params.course);
        const l = s?.lessons.find((x: any) => x.id === ctx.params.lesson);
        if (!s || !l || !kit().open(s, l) || !canShare(s, l)) return portal().notFoundPage(p, m);
        const back = (q: string) => redirect(`${kit().lessonHref(p, s.course, l)}?arbeit=${q}#arbeit`, 303);
        if (shareLimit(m.contact.id)) return back('zuviele');
        const data = String(ctx.body?.image ?? '');
        let body: string;
        let buf: Buffer | undefined;
        try {
          body = cleanText(ctx.body?.body, 'Beitrag', { max: BODY_MAX });
          if (data) {
            const b64 = data.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/)?.[1];
            buf = Buffer.from(b64 ?? '', 'base64');
            if (!buf.length || buf.length > IMAGE_MAX || !contentMatches('image/jpeg', buf)) throw bad('Bild nicht lesbar');
          }
        } catch {
          return back('fehler');
        }
        if (!body && !buf) return back('leer');
        let image = '';
        if (buf) {
          mkdirSync(dir, { recursive: true });
          image = `${id(20)}.jpg`;
          writeFileSync(join(dir, image), buf);
        }
        const wait = courseSettings(s.course).class_moderation;
        const row = { id: id(), location_id: p.locationId, course_id: s.course.id, lesson_id: l.id, contact_id: m.contact.id, author_name: memberName(m.contact), body, image, status: wait ? 'pending' : 'visible', created_at: now() };
        db.insert('course_shares', row);
        logActivity(app, p.locationId, m.contact.id, 'course.share', `Arbeit zu „${l.title}“ geteilt (${s.course.title})`);
        const title = `Neue Arbeit in „${s.course.title}“`;
        const text = `${row.author_name} in „${l.title}“:\n${clip(body, 300) || 'Foto'}${wait ? '\n(wartet auf Freigabe)' : ''}`;
        void Promise.resolve(app.services.pushNotify?.({ locationId: p.locationId, kind: 'courses', title: title.slice(0, 100), body: text, url: `/app/courses/${s.course.id}`, tag: `course-${s.course.id}` })).catch(() => undefined);
        if (Date.now() - (mailedAt.get(s.course.id) ?? 0) > 30 * 60_000) {
          mailedAt.set(s.course.id, Date.now());
          void notifyTeam(app, p.locationId, title, `${text}\n\n${app.baseUrl()}/app/courses/${s.course.id}`).catch((e) => console.error('[course-class] mail', (e as Error).message));
        }
        return back(wait ? 'wartet' : 'ok');
      }),
    );
    router.get('/portal/:p/class/image/:id', 'public', (ctx) =>
      withMember(ctx, (w) => {
        const s = visibleShare(w, ctx.params.id);
        return s?.image ? imageResult(s.image) : portal().notFoundPage(w.p, w.m);
      }),
    );
    router.post('/portal/:p/class/:id/like', 'public', (ctx) =>
      withMember(ctx, (w) => {
        const s = visibleShare(w, ctx.params.id);
        if (!s || s.status !== 'visible') return portal().notFoundPage(w.p, w.m);
        if (String(ctx.body?.on ?? '1') !== '0') db.run('INSERT OR IGNORE INTO course_share_likes (share_id, contact_id, location_id, created_at) VALUES (?, ?, ?, ?)', s.id, w.m.contact.id, w.p.locationId, now());
        else db.run('DELETE FROM course_share_likes WHERE share_id = ? AND contact_id = ? AND location_id = ?', s.id, w.m.contact.id, w.p.locationId);
        return redirect(`${w.p.base}/class#s-${s.id}`, 303);
      }),
    );
    router.post('/portal/:p/class/:id/delete', 'public', (ctx) =>
      withMember(ctx, (w) => {
        const s = visibleShare(w, ctx.params.id);
        if (s?.contact_id === w.m.contact.id) remove(s);
        return redirect(`${w.p.base}/class`, 303);
      }),
    );
    router.get('/portal-class.js', 'public', () => {
      const r = textResult(viScript(SCRIPT), 'text/javascript; charset=utf-8');
      r.headers['cache-control'] = 'public, max-age=3600';
      return r;
    });

    const WAITING: Record<string, string> = { pending: 'Wartet auf Freigabe. Bis dahin siehst nur du den Beitrag.', hidden: 'Dieser Beitrag wird der Klasse nicht gezeigt.' };
    const initials = (name: string) => escapeHtml(name.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase());
    const card = (w: Who, s: any) => {
      const own = s.contact_id === w.m.contact.id;
      return `<article class="panel sh" id="s-${s.id}"><div class="h"><span class="av" aria-hidden="true">${initials(s.author_name)}</span><div><b>${escapeHtml(s.author_name)}</b><span class="small muted"><span>${escapeHtml(s.lesson_title)}</span> · <time datetime="${s.created_at}">${escapeHtml(deDate(s.created_at, w.p.loc.timezone))}</time></span></div></div>
${s.body ? `<p class="t">${escapeHtml(s.body)}</p>` : ''}${s.image ? `<img src="${w.p.base}/class/image/${s.id}" alt="${escapeHtml(`Foto von ${s.author_name}`)}" loading="lazy">` : ''}
<div class="f">${s.status === 'visible' ? `<form method="post" action="${w.p.base}/class/${s.id}/like" data-like><input type="hidden" name="on" value="${s.liked ? '0' : '1'}"><button class="like" aria-pressed="${!!s.liked}" aria-label="Gefällt mir">${HEART}<span>${s.likes}</span></button></form>` : `<span class="small muted">${WAITING[s.status]}</span>`}${own ? `<form method="post" action="${w.p.base}/class/${s.id}/delete"><button class="linkbtn">Löschen</button></form>` : ''}</div></article>`;
    };

    /** Finished lessons since Monday, among the classmates who show themselves. */
    const board = (w: Who, courseIds: string[]): string => {
      const me = w.m.contact.id;
      const tz = w.p.loc.timezone;
      const today = todayIn(app, w.p.locationId);
      const since = localDayStart(tz, new Date(), -daysBetweenYmd(mondayOf(today), today));
      const rows = db.all<any>(
        `SELECT k.id, k.first_name, k.last_name, COUNT(*) AS n FROM course_progress cp JOIN course_enrollments e ON e.id = cp.enrollment_id JOIN contacts k ON k.id = e.contact_id
         LEFT JOIN course_member_prefs f ON f.contact_id = k.id
         WHERE e.location_id = ? AND e.status = 'active' AND e.course_id IN (${marks(courseIds)}) AND cp.completed_at >= ? AND (COALESCE(f.hide_board, 0) = 0 OR k.id = ?)
         GROUP BY k.id ORDER BY n DESC, MAX(cp.completed_at)`,
        w.p.locationId,
        ...courseIds,
        since,
        me,
      );
      const list = rows.map((r, i) => ({ ...r, no: i + 1 })).filter((r) => r.no <= 5 || r.id === me);
      const items = list.map((r) => `<li${r.id === me ? ' class="me"' : ''}><span class="no">${r.no}</span><span class="n">${r.id === me ? 'Du selbst' : escapeHtml(memberName(r))}</span><span>${r.n === 1 ? '1 Lektion' : `${r.n} Lektionen`}</span></li>`).join('');
      return `<section class="panel board"><h2 style="margin:0">Diese Woche am fleißigsten</h2><p class="small muted" style="margin:2px 0 8px">Gezählt werden abgeschlossene Lektionen. Montags geht es neu los.</p>${items ? `<ol>${items}</ol>` : '<p class="small" style="margin:0">Diese Woche hat noch niemand eine Lektion abgeschlossen.</p>'}</section>`;
    };

    const feed = (w: Who, ids: string[], before: string, limit: number) =>
      db.all<any>(
        `SELECT s.*, l.title AS lesson_title, (SELECT COUNT(*) FROM course_share_likes k WHERE k.share_id = s.id) AS likes,
           EXISTS (SELECT 1 FROM course_share_likes k WHERE k.share_id = s.id AND k.contact_id = ?) AS liked
         FROM course_shares s JOIN course_lessons l ON l.id = s.lesson_id
         WHERE s.location_id = ? AND s.course_id IN (${marks(ids)}) AND (s.status = 'visible' OR s.contact_id = ?) AND (? = '' OR s.created_at < ?) ORDER BY s.created_at DESC LIMIT ?`,
        w.m.contact.id,
        w.p.locationId,
        ...ids,
        w.m.contact.id,
        before,
        before,
        limit,
      );
    router.get('/portal/:p/class', 'public', (ctx) =>
      withMember(ctx, (w) => {
        const { p, m } = w;
        const ids = classCourses(p.locationId, m.contact.id).map((c) => c.id);
        if (!ids.length) return portal().notFoundPage(p, m);
        const before = String(ctx.query.get('before') ?? '').slice(0, 30);
        const rows = feed(w, ids, before, PAGE + 1);
        const list = rows.slice(0, PAGE);
        const more = rows.length > PAGE ? `<a class="btn ghost" href="${p.base}/class?before=${encodeURIComponent(list[list.length - 1].created_at)}">Ältere Beiträge</a>` : '';
        const community = kit().communityLink(p, m) as string | undefined;
        const empty = '<div class="panel empty"><h2>Noch keine Beiträge</h2><p class="muted">Öffne eine Lektion und zeig der Klasse, was du daraus gemacht hast.</p></div>';
        return portal().page(p, {
          title: 'Klassenraum',
          member: m,
          tab: 'class',
          head: CSS,
          scripts: ['/portal-class.js'],
          body: `<h1>Klassenraum</h1><div class="cols" style="margin-top:20px"><div class="col">${list.map((s) => card(w, s)).join('') || empty}${more}</div><aside class="col">${board(w, ids)}${community ? `<section class="panel list"><a class="li" href="${community}"><span class="t">Community</span>${ICON.right}</a></section>` : ''}</aside></div>`,
        });
      }),
    );

    // --- in the lesson, after it, on the start page ---------------------------------------------------------------------------------
    const flash: Record<string, string> = {
      ok: 'Danke! Deine Klasse sieht den Beitrag jetzt.',
      wartet: 'Danke! Sobald das Team den Beitrag freigibt, sieht ihn deine Klasse.',
      leer: 'Schreib etwas dazu oder wähle ein Foto.',
      fehler: `Der Beitrag konnte nicht gespeichert werden. Erlaubt sind ${BODY_MAX} Zeichen und ein Foto.`,
      zuviele: 'Das waren viele Beiträge in kurzer Zeit. Bitte versuch es später noch einmal.',
    };
    app.services.lessonExtras = [
      ...((app.services.lessonExtras as unknown[] | undefined) ?? []),
      (p: any, m: any, s: any, l: any, query: URLSearchParams) => {
        const st = courseSettings(s.course);
        if (!canShare(s, l)) return undefined;
        const mine = db.all<any>('SELECT * FROM course_shares WHERE location_id = ? AND lesson_id = ? AND contact_id = ? ORDER BY created_at DESC LIMIT 5', p.locationId, l.id, m.contact.id);
        const msg = flash[query?.get('arbeit') ?? ''];
        return {
          scripts: ['/portal-class.js'],
          html: `${CSS}<section class="panel share" id="arbeit"><h2 style="margin:0 0 2px">Zeig es deiner Klasse</h2><p class="small muted" style="margin:0">${st.class_moderation ? 'Nach der Freigabe sieht die Klasse deinen Namen und deinen Beitrag.' : 'Die Klasse sieht deinen Namen und deinen Beitrag.'}</p>${msg ? `<div class="notice" role="status" style="margin:12px 0 0">${escapeHtml(msg)}</div>` : ''}
<form method="post" action="${kit().lessonHref(p, s.course, l)}/share"><textarea name="body" maxlength="${BODY_MAX}" aria-label="Dein Beitrag" placeholder="Was hast du ausprobiert, was kam heraus?"></textarea><input type="hidden" name="image"><img data-pic alt="Ausgewähltes Foto" hidden><p class="small" data-msg role="status" style="margin:0"></p>
<div class="row"><input type="file" id="photo" accept="image/*" data-photo><label class="btn ghost" for="photo">Foto hinzufügen</label><button class="btn">Beitrag senden</button></div></form>
${mine.map((x) => `<div class="mine"><span class="small muted">${x.status === 'visible' ? `<a href="${p.base}/class#s-${x.id}">Im Klassenraum ansehen</a>` : WAITING[x.status]}</span><br>${escapeHtml(clip(x.body, 160)) || 'Foto'}</div>`).join('')}</section>`,
        };
      },
    ];
    app.services.lessonDoneNote = [
      ...((app.services.lessonDoneNote as unknown[] | undefined) ?? []),
      (p: any, _m: any, s: any, l: any): string => (canShare(s, l) ? `<a class="btn ghost wide" href="${kit().lessonHref(p, s.course, l)}#arbeit">Der Klasse zeigen</a>` : ''),
    ];
    app.services.portalDashboard = [
      ...((app.services.portalDashboard as unknown[] | undefined) ?? []),
      (p: any, m: any): string => {
        const ids = classCourses(p.locationId, m.contact.id).map((c) => c.id);
        const last = ids.length ? feed({ p, m }, ids, '', 10).find((s) => s.contact_id !== m.contact.id && Date.now() - Date.parse(s.created_at) < 7 * DAY) : undefined;
        return last ? `<section class="panel"><h2>Neu im Klassenraum</h2><p style="margin:0 0 6px;overflow-wrap:anywhere"><b>${escapeHtml(last.author_name)}</b>: ${escapeHtml(clip(last.body, 120)) || 'Foto'}</p><a class="linkbtn" href="${p.base}/class">Zum Klassenraum</a></section>` : '';
      },
    ];

    // --- reminders ------------------------------------------------------------------------------------------------------------------------
    const prefsOf = (loc: string, contactId: string): Prefs => db.get<Prefs>('SELECT * FROM course_member_prefs WHERE location_id = ? AND contact_id = ?', loc, contactId) ?? { remind_hour: null, idle_off: 0, hide_board: 0, last_remind_day: '', nudged_at: null };
    app.services.portalMeAfter = [
      ...((app.services.portalMeAfter as unknown[] | undefined) ?? []),
      (p: any, m: any): string => {
        if (!kit().seats(p, m.contact.id).length) return '';
        const f = prefsOf(p.locationId, m.contact.id);
        const hours = Array.from({ length: 17 }, (_, i) => i + 6).map((h) => `<option value="${h}"${f.remind_hour === h ? ' selected' : ''}>${h}:00</option>`).join('');
        const check = (name: string, on: boolean, label: string) => `<label><input type="checkbox" name="${name}" value="1"${on ? ' checked' : ''}><span>${label}</span></label>`;
        return `${CSS}<section id="erinnerungen"><h2>Lernerinnerungen</h2><div class="panel remind"><form method="post" action="${p.base}/me/reminders"><label class="col1"><span>Täglich ans Lernen erinnern</span><select name="hour"><option value="">Nicht erinnern</option>${hours}</select></label>
${check('idle', !f.idle_off, 'E-Mail bekommen, wenn ich länger nicht gelernt habe')}${classCourses(p.locationId, m.contact.id).length ? check('board', !f.hide_board, 'Mich in der Wochenliste der Klasse zeigen') : ''}<button class="btn ghost">Speichern</button></form></div></section>`;
      },
    ];
    router.post('/portal/:p/me/reminders', 'public', (ctx) =>
      withMember(ctx, ({ p, m }) => {
        const h = Number(ctx.body?.hour);
        const hour = ctx.body?.hour && Number.isInteger(h) && h >= 6 && h <= 22 ? h : null;
        const cur = prefsOf(p.locationId, m.contact.id);
        const hide = classCourses(p.locationId, m.contact.id).length ? (ctx.body?.board ? 0 : 1) : cur.hide_board;
        db.run(
          `INSERT INTO course_member_prefs (contact_id, location_id, remind_hour, idle_off, hide_board) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(contact_id) DO UPDATE SET remind_hour = excluded.remind_hour, idle_off = excluded.idle_off, hide_board = excluded.hide_board`,
          m.contact.id, p.locationId, hour, ctx.body?.idle ? 0 : 1, hide,
        );
        return redirect(`${p.base}/me#erinnerungen`, 303);
      }),
    );

    const off = (loc: string) => `Erinnerungen ändern oder abstellen: ${portalUrl(app, loc)}/me#erinnerungen`;
    const mail = (loc: string, contactId: string, subject: string, body: string) =>
      sendToContact(app, loc, { contactId, channel: 'email', subject, body, source: 'Kurse', purpose: 'transactional' }).catch((e) => console.error('[course-class] reminder', (e as Error).message));

    /** The daily reminder members asked for: at their hour, once, only if they have not learned yet and something is open. */
    const daily = async (at: Date) => {
      const due = db.all<{ id: string }>('SELECT id FROM locations').flatMap((l) => db.all<any>('SELECT * FROM course_member_prefs WHERE location_id = ? AND remind_hour IS NOT NULL', l.id));
      for (const f of due) {
        const p = portal().resolve(f.location_id);
        if (!p) continue;
        const today = todayIn(app, f.location_id, at);
        const h = Number(hmInTz(at, p.loc.timezone).slice(0, 2));
        // After a longer outage the hour has passed: better none than one at midnight.
        if (f.last_remind_day === today || h < f.remind_hour || h > f.remind_hour + 2) continue;
        db.run('UPDATE course_member_prefs SET last_remind_day = ? WHERE contact_id = ? AND location_id = ?', today, f.contact_id, f.location_id);
        const next = kit().goOn(kit().seats(p, f.contact_id));
        if (!next || learningDays(app, f.location_id, f.contact_id).includes(today)) continue;
        const url = `${portalUrl(app, f.location_id)}/c/${encodeURIComponent(next.s.course.slug)}/${encodeURIComponent(next.l.id)}`;
        const push = app.services.contactPushRaw as { send(loc: string, cid: string, p: { title: string; body: string; url?: string; tag?: string }): Promise<number> } | undefined;
        const sent = await push?.send(f.location_id, f.contact_id, { title: viText('Zeit für deine Lektion'), body: next.l.title, url, tag: 'learn' }).catch(() => 0);
        if (!sent) await mail(f.location_id, f.contact_id, `Zeit für deine Lektion: ${next.l.title}`, `Heute wartet „${next.l.title}“ aus dem Kurs „${next.s.course.title}“ auf dich.\n\nZur Lektion:\n${url}\n\n${off(f.location_id)}`);
      }
    };
    /** One mail to a member who stopped, `idle_days` after they were last there. Not again until they come back; nobody gets one for a pause long past. */
    const idle = async (at: Date) => {
      for (const c of db.all<any>(`SELECT id, location_id, settings FROM courses WHERE status = 'published' AND json_extract(settings, '$.idle_days') > 0`)) {
        const days = courseSettings({ settings: JSON.parse(c.settings) }).idle_days;
        const p = portal().resolve(c.location_id);
        const h = p ? Number(hmInTz(at, p.loc.timezone).slice(0, 2)) : 0;
        if (!p || h < 9 || h >= 20) continue;
        const rows = db.all<{ contact_id: string; last: string }>(
          `SELECT e.contact_id, (SELECT MAX(COALESCE(x.last_seen_at, x.enrolled_at)) FROM course_enrollments x WHERE x.contact_id = e.contact_id AND x.status = 'active') AS last
           FROM course_enrollments e LEFT JOIN course_member_prefs f ON f.contact_id = e.contact_id
           WHERE e.location_id = ? AND e.course_id = ? AND e.status = 'active' AND e.completed_at IS NULL AND COALESCE(f.idle_off, 0) = 0
             AND last <= ? AND last > ? AND (f.nudged_at IS NULL OR f.nudged_at < last)`,
          c.location_id,
          c.id,
          new Date(at.getTime() - days * DAY).toISOString(),
          new Date(at.getTime() - (days + 7) * DAY).toISOString(),
        );
        for (const r of rows) {
          const next = kit().goOn(kit().seats(p, r.contact_id).filter((s: any) => s.course.id === c.id));
          if (!next) continue;
          db.run('INSERT INTO course_member_prefs (contact_id, location_id, nudged_at) VALUES (?, ?, ?) ON CONFLICT(contact_id) DO UPDATE SET nudged_at = excluded.nudged_at', r.contact_id, c.location_id, at.toISOString());
          const url = `${portalUrl(app, c.location_id)}/c/${encodeURIComponent(next.s.course.slug)}/${encodeURIComponent(next.l.id)}`;
          await mail(c.location_id, r.contact_id, `Mach weiter mit „${next.s.course.title}“`, `Du hast schon länger nicht mehr in „${next.s.course.title}“ gelernt. Geschafft hast du bisher ${next.s.progress.done} von ${next.s.progress.total} Lektionen.\n\nAls Nächstes kommt „${next.l.title}“:\n${url}\n\n${off(c.location_id)}`);
        }
      }
    };
    app.services.courseReminders = { daily, idle };
    let lastRun = 0;
    app.onTick(() => {
      if (Date.now() - lastRun < 60_000) return;
      lastRun = Date.now();
      const at = new Date();
      return daily(at).then(() => idle(at)).catch((e) => console.error('[course-class] reminders', (e as Error).message));
    });

    app.services.privacyExport = [
      ...(app.services.privacyExport ?? []),
      (_a: App, loc: string, c: { id: string }) => {
        const shares = db.all('SELECT course_id, lesson_id, body, status, created_at FROM course_shares WHERE location_id = ? AND contact_id = ?', loc, c.id);
        return shares.length ? { course_shares: shares } : {};
      },
    ];
  },
};
