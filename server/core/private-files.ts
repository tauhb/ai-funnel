import { createHmac } from 'node:crypto';
import { SESSION_COOKIE, type App } from './app.js';
import type { Ctx } from './http.js';
import { safeEqual, sha256 } from './util.js';

/**
 * Private files of the media library (uploads.visibility = 'private'): contracts, documents, attachments of records.
 *
 * Public files (pictures of funnels, sites, e-mails) stay at their permanent `/uploads/<file>` link. A private file is only
 * answered to
 *   - a signed-in person (session cookie) or an API key with access to the file's sub-account, or
 *   - a link with a short-lived HMAC token (`?t=<expiry>.<signature>`, 15 minutes) – for embedding or downloading where no
 *     cookie goes along (PDF viewer, mail client, a link handed to an integration).
 * Answers are never cached by shared caches (`cache-control: private, no-store`).
 */

export const PRIVATE_LINK_TTL_MS = 15 * 60_000;
export type Visibility = 'public' | 'private';

export const cleanVisibility = (v: unknown, fallback: Visibility = 'public'): Visibility => (v === 'private' ? 'private' : v === 'public' ? 'public' : fallback);

const sign = (app: Pick<App, 'config'>, file: string, exp: number) => createHmac('sha256', `private-file:${app.config.secret}`).update(`${file}\n${exp}`).digest('base64url');

/** `<expiry seconds>.<signature>` for one stored file name. */
export function fileToken(app: Pick<App, 'config'>, file: string, at = Date.now(), ttlMs = PRIVATE_LINK_TTL_MS): string {
  const exp = Math.floor((at + ttlMs) / 1000);
  return `${exp}.${sign(app, file, exp)}`;
}

/** ok – valid and not expired; expired – signature fine, time over; invalid – anything else. */
export function checkFileToken(app: Pick<App, 'config'>, file: string, token: string, at = Date.now()): 'ok' | 'expired' | 'invalid' {
  const m = String(token ?? '').match(/^(\d{1,12})\.([\w-]{20,})$/);
  if (!m) return 'invalid';
  const exp = Number(m[1]);
  if (!safeEqual(m[2], sign(app, file, exp))) return 'invalid';
  return exp * 1000 < at ? 'expired' : 'ok';
}

/** The link of a media library row: permanent for public files, signed and short-lived for private ones. */
export function uploadPath(app: Pick<App, 'config'>, row: { file: string; visibility?: string | null }): string {
  const base = `/uploads/${row.file}`;
  return row.visibility === 'private' ? `${base}?t=${fileToken(app, row.file)}` : base;
}
export const uploadUrl = (app: Pick<App, 'config' | 'baseUrl'>, row: { file: string; visibility?: string | null }): string => `${app.baseUrl()}${uploadPath(app, row)}`;

/**
 * Who is asking for a private file of `locationId` without a token: 'ok' (signed in / API key with access), 'anon' (no login
 * at all → 401) or 'denied' (a login of somebody else → answered like a missing file).
 */
export function readerAccess(app: App, ctx: Ctx, locationId: string): 'ok' | 'anon' | 'denied' {
  const bearer = String(ctx.req.headers.authorization ?? '').match(/^Bearer\s+(.+)$/i)?.[1];
  if (bearer) {
    const key = app.db.get<{ location_id: string }>('SELECT location_id FROM api_keys WHERE key_hash = ?', sha256(bearer));
    if (!key) return 'anon';
    return key.location_id === locationId ? 'ok' : 'denied';
  }
  const sid = ctx.cookies[SESSION_COOKIE];
  const u = sid
    ? app.db.get<{ role: string; locations: string }>(
        'SELECT u.role, u.locations FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
        sha256(sid),
        new Date().toISOString(),
      )
    : undefined;
  if (!u) return 'anon';
  if (u.role === 'admin') {
    // Cloud mode: the operator only sees customers that opened their account for support.
    const hidden = app.services.hiddenLocations?.({ role: u.role }) as Set<string> | undefined;
    return hidden?.has(locationId) ? 'denied' : 'ok';
  }
  let locs: string[] = [];
  try {
    locs = JSON.parse(u.locations || '[]');
  } catch {
    /* no access */
  }
  return locs.includes(locationId) ? 'ok' : 'denied';
}

/** Headers for a private file: never in a shared cache, no referrer leaks of the token link. */
export const PRIVATE_FILE_HEADERS = { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' } as const;
