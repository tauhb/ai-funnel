import type { LocationRow, Module } from '../core/app.js';
import { HttpError, html, redirect, str } from '../core/http.js';
import { publicPage } from '../core/page.js';
import { escapeHtml } from '../core/template.js';
import { hashPasswordAsync, now, sha256, token } from '../core/util.js';
import { hostMethods } from '../services/login-policy.js';
import { deliverEmail, type OutMail } from '../services/messaging.js';
import { getBranding } from './agency.js';

/**
 * AI Funnel: "Quên mật khẩu?" on the login page.
 *
 * A self-hosted agency that sells sub-accounts by hand had no way for a customer to get back in without asking the agency.
 * Now the login page asks for the e-mail address and a single-use link (30 minutes) goes out; it opens a page where the person
 * sets a new password. Afterwards every session of that login ends and they sign in normally – so two-factor authentication
 * still applies. Rules as for the e-mail login link (modules/magic-link.ts): the answer never tells whether an account exists,
 * at most 3 links per address and 10 requests per IP in 15 minutes, only where password login is switched on, and never past
 * a required single sign-on. Requests and resets are in the audit log.
 */

const TTL = 30 * 60_000;
const WINDOW = 15 * 60_000;
const MAX_PER_EMAIL = 3;
const MAX_PER_IP = 10;
const ANSWER = { ok: true, message: 'Nếu email này có tài khoản, link đặt lại mật khẩu đang được gửi tới. Link dùng được trong 30 phút.' };

export const passwordResetModule: Module = {
  name: 'password-reset',
  migrations: [
    [
      '001-init',
      `
      CREATE TABLE password_resets (
        token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, email TEXT NOT NULL,
        ip TEXT NOT NULL DEFAULT '', expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL
      );
      CREATE INDEX password_resets_email ON password_resets(email, created_at);
      `,
    ],
  ],
  register(app) {
    const { db, router } = app;
    const lp = () => app.services.loginPolicy;
    const mailer = (loc: LocationRow, mail: OutMail): Promise<{ status: string }> => (app.services.authMailer ?? deliverEmail)(loc, mail);

    /** Whose e-mail settings send the link: chosen in the login settings, else the client of this domain, the user's first sub-account, the oldest one. */
    function sender(user: any, locationId?: string): LocationRow | undefined {
      const want = lp()?.get().mail_location_id;
      if (want && app.location(want)) return app.location(want);
      if (locationId && app.location(locationId)) return app.location(locationId);
      const mine: string[] = JSON.parse(user.locations || '[]');
      if (mine[0] && app.location(mine[0])) return app.location(mine[0]);
      const first = db.get('SELECT id FROM locations ORDER BY created_at LIMIT 1');
      return first ? app.location(first.id) : undefined;
    }

    const ipHits = new Map<string, number[]>();
    const ipThrottled = (ip: string) => {
      const t = Date.now();
      const list = (ipHits.get(ip) ?? []).filter((x) => t - x < WINDOW);
      list.push(t);
      ipHits.set(ip, list);
      if (ipHits.size > 20_000) ipHits.clear();
      return list.length > MAX_PER_IP;
    };

    router.post('/api/auth/password-reset', 'public', async (ctx) => {
      const h = lp()?.hostInfo(ctx) ?? { origin: app.baseUrl(), locationId: undefined };
      if (lp() && !hostMethods(lp().get(), h.locationId).password) throw new HttpError(403, 'Đăng nhập bằng mật khẩu đang tắt ở đây');
      if (ipThrottled(ctx.ip)) throw new HttpError(429, 'Quá nhiều yêu cầu, vui lòng thử lại sau vài phút');
      const email = str(ctx.body?.email, 'Email', { required: true, max: 200 }).trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) throw new HttpError(400, 'Vui lòng nhập một địa chỉ email hợp lệ');
      // Single sign-on required for this domain: the password is not how this person signs in – same answer, no mail.
      if (app.services.ssoEnforced?.(email) && !lp()?.breakGlass()) return ANSWER;
      const recent = db.get<{ n: number }>('SELECT COUNT(*) n FROM password_resets WHERE email = ? AND created_at > ?', email, new Date(Date.now() - WINDOW).toISOString())!.n;
      if (recent >= MAX_PER_EMAIL) return ANSWER;
      const user = db.get('SELECT * FROM users WHERE email = ?', email);
      if (!user) return ANSWER;
      const t = token(32);
      db.insert('password_resets', { token_hash: sha256(t), user_id: user.id, email, ip: ctx.ip, expires_at: new Date(Date.now() + TTL).toISOString(), created_at: now() });
      const link = `${h.origin}/reset/${t}`;
      const b = getBranding(app);
      const text = `Xin chào${user.name ? ` ${user.name}` : ''},\n\nBạn (hoặc ai đó) vừa yêu cầu đặt lại mật khẩu ${b.name} cho ${email}. Mở link dưới đây để đặt mật khẩu mới – link dùng được 30 phút và chỉ một lần:\n${link}\n\nNếu bạn không yêu cầu, cứ bỏ qua email này, mật khẩu cũ vẫn giữ nguyên.\n\n${b.name}`;
      const subject = `Đặt lại mật khẩu ${b.name}`;
      const loc = sender(user, h.locationId);
      let status = 'skipped';
      if (loc) {
        const body = `<!doctype html><html><body style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">${escapeHtml(text)
          .replace(/\n/g, '<br>')
          .replace(escapeHtml(link), `<a href="${escapeHtml(link)}" style="display:inline-block;background:#0E7C66;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Đặt mật khẩu mới</a>`)}</body></html>`;
        try {
          status = (await mailer(loc, { to: email, subject, text, html: body })).status;
        } catch (e) {
          console.error('[password-reset]', (e as Error).message);
          status = 'failed';
        }
      }
      app.services.audit?.({ ctx, action: 'login.password_reset_requested', summary: `${email} (${status})`, userId: user.id });
      return ANSWER;
    });

    // --- the link: a small page to set the new password ----------------------------------------------------------------
    const page = (title: string, inner: string, status = 200) => {
      const b = getBranding(app);
      const color = /^#[0-9a-f]{6}$/i.test(b.color ?? '') ? b.color : '#0E7C66';
      return html(publicPage({ title: `${title} – ${b.name}`, color, body: `<main style="max-width:440px;margin:48px auto;padding:0 16px"><p style="font-weight:700;font-size:18px">${escapeHtml(b.name)}</p>${inner}</main>` }), status);
    };
    const usable = (t: string) => {
      if (!/^[A-Za-z0-9_-]{20,100}$/.test(t)) return undefined;
      const row = db.get('SELECT * FROM password_resets WHERE token_hash = ?', sha256(t));
      if (!row || row.used_at || row.expires_at <= now()) return undefined;
      const user = db.get('SELECT * FROM users WHERE id = ?', row.user_id);
      return user && user.email === row.email ? { row, user } : undefined;
    };
    const expired = () =>
      page('Link đã hết hạn', `<h1 style="font-size:24px">Link đã hết hạn</h1><p>Link đặt lại mật khẩu chỉ dùng được một lần trong 30 phút. Hãy yêu cầu link mới ở trang đăng nhập.</p><p><a class="btn" href="/app">Về trang đăng nhập</a></p>`, 410);
    const form = (t: string, email: string, error = '', status = 200) =>
      page(
        'Đặt mật khẩu mới',
        `<h1 style="font-size:24px">Đặt mật khẩu mới</h1><p>Cho tài khoản <strong>${escapeHtml(email)}</strong>.</p>
${error ? `<div class="error" role="alert">${escapeHtml(error)}</div>` : ''}
<form method="post" action="/reset/${escapeHtml(t)}">
<label for="p1">Mật khẩu mới (ít nhất 8 ký tự)</label><input id="p1" name="password" type="password" minlength="8" required autocomplete="new-password" autofocus>
<label for="p2">Nhập lại mật khẩu mới</label><input id="p2" name="password2" type="password" minlength="8" required autocomplete="new-password">
<button type="submit">Lưu mật khẩu mới</button></form>`,
        status,
      );

    router.get('/reset/:token', 'public', (ctx) => {
      const found = usable(ctx.params.token);
      return found ? form(ctx.params.token, found.user.email) : expired();
    });

    router.post('/reset/:token', 'public', async (ctx) => {
      const found = usable(ctx.params.token);
      if (!found) return expired();
      if (ipThrottled(`set:${ctx.ip}`)) return form(ctx.params.token, found.user.email, 'Quá nhiều lần thử, vui lòng đợi một chút.', 429);
      const pw = String(ctx.body?.password ?? '');
      if (pw.length < 8) return form(ctx.params.token, found.user.email, 'Mật khẩu cần ít nhất 8 ký tự.', 400);
      if (pw.length > 1024) return form(ctx.params.token, found.user.email, 'Mật khẩu quá dài.', 400);
      if (pw !== String(ctx.body?.password2 ?? '')) return form(ctx.params.token, found.user.email, 'Hai mật khẩu không giống nhau.', 400);
      // Claim the link first: two parallel posts can't both use one single-use link. Every other open link of this login dies too.
      if (!db.run('UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL', now(), found.row.token_hash).changes) return expired();
      db.run('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL', now(), found.user.id);
      db.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPasswordAsync(pw), found.user.id);
      db.run('DELETE FROM sessions WHERE user_id = ?', found.user.id);
      app.services.audit?.({ ctx, action: 'login.password_reset', summary: found.user.email, userId: found.user.id });
      return redirect('/app/?reset=1', 303);
    });
  },
};
