import type { App, Module } from '../core/app.js';
import { HttpError, bad, notFound, str, type Ctx } from '../core/http.js';
import { cleanPermissions, tenantRole } from '../core/permissions.js';
import { hashPasswordAsync, id, now } from '../core/util.js';
import { limitMessage, limitOf } from '../services/saas.js';
import { forgetUser } from '../services/user-erase.js';
import { cloudEnabled } from './cloud.js';
import { accountOf, stockCount } from './saas.js';

/**
 * AI Funnel: Cài đặt → Nhân viên và quyền for a customer's own admin (self-hosted agency that sells sub-accounts by hand).
 *
 * The agency's /api/users is admin-only, so a customer could not add their own staff. These routes let a sub-account ADMIN
 * (a member with every area or with the settings area – core/permissions.ts tenantRole) manage the logins of exactly this
 * sub-account:
 *   · only logins that belong to this one sub-account and to nothing else (never an agency admin, never a login that also
 *     reaches another client) are listed or changed;
 *   · nobody gets more areas than the person granting them has; nobody becomes an agency admin;
 *   · the plan's user limit counts as on /api/users; every change is in the audit log.
 * Cloud mode has its own team screen (cloud-account.ts, cloud_members) – there these routes answer 404.
 */

type Row = { id: string; email: string; name: string; role: string; locations: string; permissions: string | null; created_at: string; totp_enabled?: number };

const parse = (r: Row) => ({ locations: JSON.parse(r.locations || '[]') as string[], permissions: r.permissions ? (JSON.parse(r.permissions) as string[]) : null });

const out = (r: Row & { last_login?: string | null }) => {
  const p = parse(r);
  return { id: r.id, email: r.email, name: r.name, role: 'member' as const, tenant_role: tenantRole({ role: r.role, permissions: p.permissions }), locations: p.locations, permissions: p.permissions, created_at: r.created_at, totp_enabled: !!r.totp_enabled, last_login: r.last_login ?? null };
};

/** A login this sub-account's admin may see and change: a member of exactly this one sub-account. */
const ownedBy = (r: Row | undefined, loc: string): r is Row => {
  if (!r || r.role !== 'member') return false;
  const l = parse(r).locations;
  return l.length === 1 && l[0] === loc;
};

function caller(app: App, ctx: Ctx) {
  if (cloudEnabled(app)) throw notFound();
  const u = ctx.user;
  if (!u || !ctx.locationId) throw new HttpError(403, 'Chỉ dành cho tài khoản đăng nhập');
  if (u.role !== 'admin' && (tenantRole(u) === 'MEMBER' || !u.locations.includes(ctx.locationId))) throw new HttpError(403, 'Chỉ quản trị viên của doanh nghiệp mới quản lý được nhân viên');
  return { u, loc: ctx.locationId };
}

/** The areas the caller may hand out: their own (null = every area). Nobody grants more than they have. */
function grantable(granter: { role: string; permissions: string[] | null }, wanted: unknown): string[] | null {
  const want = cleanPermissions(wanted);
  if (granter.role === 'admin' || granter.permissions === null) return want;
  if (want === null) throw bad('Bạn chỉ giao được những khu vực chính bạn đang có');
  const extra = want.filter((p) => !granter.permissions!.includes(p) && !(p === 'tasks' && granter.permissions!.includes('contacts')));
  if (extra.length) throw bad('Bạn chỉ giao được những khu vực chính bạn đang có');
  return want;
}

function checkPassword(v: unknown): string {
  const pw = str(v, 'Mật khẩu', { required: true });
  if (pw.length < 8) throw bad('Mật khẩu cần ít nhất 8 ký tự');
  if (pw.length > 1024) throw bad('Mật khẩu quá dài');
  return pw;
}

export const locationTeamModule: Module = {
  name: 'location-team',
  register(app) {
    const { db, router } = app;
    const audit = (ctx: Ctx, action: string, summary: string, loc: string, entityId?: string) => app.services.audit?.({ ctx, action, summary, locationId: loc, entityId });

    router.get('/api/location-team', 'location', (ctx) => {
      const { u, loc } = caller(app, ctx);
      const rows = db.all<Row & { last_login: string | null }>(
        `SELECT u.*, (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = u.id) AS last_login FROM users u
          WHERE u.role = 'member' AND EXISTS (SELECT 1 FROM json_each(u.locations) WHERE value = ?) ORDER BY u.created_at`,
        loc,
      );
      return rows.filter((r) => ownedBy(r, loc) || r.id === u.id).map(out);
    });

    router.post('/api/location-team', 'location', async (ctx) => {
      const { u, loc } = caller(app, ctx);
      const b = ctx.body ?? {};
      const email = str(b.email, 'Email', { required: true, max: 200 }).trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) throw bad('Email không hợp lệ');
      if (db.get('SELECT id FROM users WHERE email = ?', email)) throw bad('Email này đã có tài khoản');
      const password = checkPassword(b.password);
      const permissions = grantable(u, b.permissions);
      const acc = accountOf(app, loc);
      const limit = limitOf(acc?.plan, 'users');
      if (acc && limit !== null && stockCount(app, loc, 'users') >= limit) throw new HttpError(403, limitMessage('users', limit, acc.plan.name));
      const row = { id: id(), email, name: str(b.name, 'Tên', { max: 120 }) || email, role: 'member', locations: JSON.stringify([loc]), permissions: permissions === null ? null : JSON.stringify(permissions), created_at: now() };
      db.insert('users', { ...row, password_hash: await hashPasswordAsync(password) });
      audit(ctx, 'team.user.create', `Thêm nhân viên ${email}`, loc, row.id);
      return out(row as Row);
    });

    router.patch('/api/location-team/:id', 'location', async (ctx) => {
      const { u, loc } = caller(app, ctx);
      const target = db.get<Row>('SELECT * FROM users WHERE id = ?', ctx.params.id);
      const self = target?.id === u.id;
      if (!ownedBy(target, loc) && !self) throw notFound('Không tìm thấy nhân viên');
      const b = ctx.body ?? {};
      const patch: Record<string, unknown> = {};
      if (b.name !== undefined) patch.name = str(b.name, 'Tên', { max: 120 });
      // Your own areas are the agency's to change (or another admin's) – never narrowed or widened by yourself here.
      if (b.permissions !== undefined && !self) {
        const p = grantable(u, b.permissions);
        if (p === null) db.run('UPDATE users SET permissions = NULL WHERE id = ?', target!.id);
        else patch.permissions = JSON.stringify(p);
      }
      if (b.password && !self) patch.password_hash = await hashPasswordAsync(checkPassword(b.password));
      if (Object.keys(patch).length) db.update('users', target!.id, patch);
      // A password set by the admin signs the person out everywhere.
      if (patch.password_hash) db.run('DELETE FROM sessions WHERE user_id = ?', target!.id);
      audit(ctx, 'team.user.update', `Sửa nhân viên ${target!.email}${patch.password_hash ? ' (đặt lại mật khẩu)' : ''}`, loc, target!.id);
      return out(db.get<Row>('SELECT * FROM users WHERE id = ?', target!.id)!);
    });

    router.delete('/api/location-team/:id', 'location', (ctx) => {
      const { u, loc } = caller(app, ctx);
      if (ctx.params.id === u.id) throw bad('Bạn không thể tự xóa chính mình');
      const target = db.get<Row>('SELECT * FROM users WHERE id = ?', ctx.params.id);
      if (!ownedBy(target, loc)) throw notFound('Không tìm thấy nhân viên');
      db.tx(() => {
        if (db.run('DELETE FROM users WHERE id = ?', target.id).changes) forgetUser(app, target.id);
      });
      audit(ctx, 'team.user.delete', `Xóa nhân viên ${target.email}`, loc, target.id);
      return { ok: true };
    });

    router.post('/api/location-team/:id/sessions/revoke', 'location', (ctx) => {
      const { loc } = caller(app, ctx);
      const target = db.get<Row>('SELECT * FROM users WHERE id = ?', ctx.params.id);
      if (!ownedBy(target, loc)) throw notFound('Không tìm thấy nhân viên');
      db.run('DELETE FROM sessions WHERE user_id = ?', target.id);
      audit(ctx, 'team.user.signout', `Đăng xuất mọi thiết bị của ${target.email}`, loc, target.id);
      return { ok: true };
    });
  },
};
