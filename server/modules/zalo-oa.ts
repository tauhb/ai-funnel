import { createHash, randomBytes } from 'node:crypto';
import type { Module } from '../core/app.js';
import { HttpError, bad, notFound, redirect, str, type Ctx } from '../core/http.js';
import { render } from '../core/template.js';
import { now } from '../core/util.js';
import {
  MASK,
  channelFetch,
  contactForUser,
  deleteAccount,
  finishOutbound,
  firstSeen,
  getAccount,
  header,
  identityOf,
  identityOfContact,
  noteError,
  noteWebhook,
  publicUrl,
  receiveChat,
  recordOutbound,
  safeEqual,
  saveAccount,
  secretsSet,
  serveMedia,
  sha256hex,
  type ChannelAccount,
} from '../services/channel-kit.js';
import { getContact } from '../services/contacts.js';

/**
 * AI Funnel: Zalo Official Account as an inbox channel ("Zalo OA"), through Zalo's official Open API.
 *
 * Setup (Cài đặt → Kênh khác → Zalo OA): an app on developers.zalo.me linked to the OA; its App ID and secret key, plus the
 * OA secret key (Webhook page) that signs events. "Kết nối OA" runs Zalo's OAuth v4 with PKCE – the OA admin grants the app,
 * Zalo calls back with a code, the server swaps it for tokens. Access tokens live 25 hours, refresh tokens 3 months and
 * rotate on every use; the tick refreshes before expiry. A token pair can also be pasted (from Zalo's API Explorer).
 *
 * Inbound: the webhook /hooks/zalo-oa/<sub-account> (events user_send_*, checked against X-ZEvent-Signature =
 * sha256(app_id + body + timestamp + OA secret key)); oa_send_* events (replies typed in the OA's own chat) show as sent.
 * Outbound: consultation messages (tin tư vấn, /v3.0/oa/message/cs) – only within 7 days of the person's last interaction,
 * free inside 48 hours. Template messages (ZNS) are a separate product and not part of this channel.
 */

const CH = 'zalo_oa';
const SETUP = 'Zalo OA chưa được kết nối (Cài đặt → Kênh khác → Zalo OA)';
const OAUTH = 'https://oauth.zaloapp.com/v4/oa';
const API = 'https://openapi.zalo.me';
const TEXT_LIMIT = 2000;
const WINDOW_DAYS = 7;
const ZALO_HOST = /(^|\.)(zdn\.vn|zadn\.vn|zalo\.me|zaloapp\.com|zalo\.vn)$/i;

const ERRORS: Record<string, string> = {
  '-230': `Khách chưa tương tác với OA trong ${WINDOW_DAYS} ngày qua – Zalo chỉ cho gửi tin tư vấn trong ${WINDOW_DAYS} ngày kể từ lần khách nhắn gần nhất`,
  '-232': 'Khách chưa tương tác với OA hoặc lần tương tác đã hết hạn',
  '-213': 'Khách chưa quan tâm (follow) OA',
  '-227': 'Tài khoản Zalo của khách bị khóa hoặc không hoạt động quá 45 ngày',
  '-216': 'Access token không hợp lệ – hãy kết nối lại OA',
  '-220': 'Access token đã hết hạn – hãy kết nối lại OA',
  '-248': 'Zalo chặn tin vì vi phạm chính sách nền tảng',
  '-32': 'Vượt giới hạn tốc độ của Zalo – thử lại sau ít phút',
};
export const zaloOaError = (code: unknown, message?: string) => ERRORS[String(code)] ?? `Zalo OA lỗi ${code}${message ? `: ${message}` : ''}`;

export class ZaloOaError extends Error {
  constructor(
    public code: number,
    message: string,
  ) {
    super(message);
  }
}

/** PKCE (Zalo: Base64 of SHA-256 of the verifier, no padding). */
export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier, 'ascii').digest('base64').replace(/=+$/, '');

/** Zalo's event signature: sha256(app_id + raw body + timestamp + OA secret key), hex; header may carry a "mac=" prefix. */
export function zaloOaSignatureOk(sig: string, appId: string, raw: string, timestamp: string, oaSecret: string): boolean {
  const got = String(sig ?? '').replace(/^mac=/i, '').trim().toLowerCase();
  if (!got) return false;
  return safeEqual(got, sha256hex(`${appId}${raw}${timestamp}${oaSecret}`));
}

export interface ZaloOaEvent {
  event: string;
  userId: string;
  fromOa: boolean;
  msgId: string;
  body: string;
  media: Record<string, any> | null;
  at: string;
}

/** A webhook event → what the inbox stores; null for events that are not messages. */
export function parseZaloOaEvent(b: any): ZaloOaEvent | null {
  const event = String(b?.event_name ?? '');
  const m = /^(user|oa)_send_(\w+)$/.exec(event);
  if (!m) return null;
  const fromOa = m[1] === 'oa';
  const userId = String((fromOa ? b?.recipient?.id : b?.sender?.id) ?? '');
  const msg = b?.message ?? {};
  if (!userId || !msg.msg_id) return null;
  const kind = m[2];
  const att = Array.isArray(msg.attachments) ? msg.attachments[0] : null;
  const p = att?.payload ?? {};
  const url = typeof p.url === 'string' && /^https:\/\//i.test(p.url) ? p.url : '';
  const text = typeof msg.text === 'string' ? msg.text : '';
  let body = text;
  let media: Record<string, any> | null = null;
  if (kind === 'image' || kind === 'gif') {
    body = text || '📷 Ảnh';
    if (url) media = { kind: 'image', url };
  } else if (kind === 'file') {
    body = `📎 ${String(p.name ?? 'Tệp').slice(0, 200)}`;
    if (url) media = { kind: 'file', url, filename: String(p.name ?? '').slice(0, 200) };
  } else if (kind === 'audio') {
    body = '🎤 Tin nhắn thoại';
    if (url) media = { kind: 'audio', url };
  } else if (kind === 'video') {
    body = text || '🎬 Video';
    if (url) media = { kind: 'video', url };
  } else if (kind === 'sticker') body = '[Sticker]';
  else if (kind === 'location') {
    const c = p.coordinates ?? {};
    body = c.latitude && c.longitude ? `📍 https://maps.google.com/?q=${Number(c.latitude)},${Number(c.longitude)}` : '📍 Vị trí';
  } else if (kind === 'business_card') body = '[Danh thiếp]';
  else if (kind === 'link') body = text || String(p.url ?? '[Liên kết]');
  else if (!body) body = '[Tin nhắn Zalo OA]';
  const ts = Number(b?.timestamp);
  return { event, userId, fromOa, msgId: String(msg.msg_id), body: body.slice(0, 20_000), media, at: Number.isFinite(ts) && ts > 1e12 ? new Date(ts).toISOString() : now() };
}

export const zaloOaModule: Module = {
  name: 'zalo-oa',
  register(app) {
    const { router } = app;
    const fetcher = () => channelFetch(app);
    const configured = (a: ChannelAccount | undefined): a is ChannelAccount => !!a?.enabled && !!a.secrets.access_token && !!a.config.app_id;
    const hookUrl = (loc: string) => publicUrl(app, `/hooks/zalo-oa/${loc}`);
    const callbackUrl = () => publicUrl(app, '/oauth/zalo-oa/return');
    const audit = (ctx: Ctx, action: string, summary: string) => app.services.audit?.({ ctx, action, summary, locationId: ctx.locationId });

    const out = (loc: string) => {
      const a = getAccount(app, loc, CH);
      return {
        configured: configured(a),
        enabled: a ? a.enabled : true,
        app_id: a?.config.app_id ?? '',
        secrets: secretsSet(a, ['secret_key', 'oa_secret_key', 'access_token']),
        secret_key: a?.secrets.secret_key ? MASK : '',
        oa_secret_key: a?.secrets.oa_secret_key ? MASK : '',
        oa: a?.info.oa_id ? { id: a.info.oa_id, name: a.info.name ?? '', avatar: a.info.avatar ?? '' } : null,
        token_expires_at: a?.info.expires_at ?? null,
        webhook_url: hookUrl(loc),
        callback_url: callbackUrl(),
        last_webhook_at: a?.last_webhook_at ?? null,
        last_error: a?.last_error ?? null,
      };
    };

    // --- Zalo calls ---------------------------------------------------------------------------------------------------------
    const tokenCall = async (a: ChannelAccount, form: Record<string, string>) => {
      let r: Response;
      try {
        r = await fetcher()(`${OAUTH}/access_token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', secret_key: a.secrets.secret_key }, body: new URLSearchParams({ app_id: String(a.config.app_id), ...form }).toString(), signal: AbortSignal.timeout(15_000) });
      } catch (e) {
        throw new HttpError(502, `Không gọi được Zalo: ${(e as Error).message}`);
      }
      const j: any = await r.json().catch(() => ({}));
      if (!j?.access_token) throw new HttpError(502, `Zalo từ chối cấp token: ${j?.error_description || j?.message || j?.error || r.status}`);
      return { access_token: String(j.access_token), refresh_token: String(j.refresh_token ?? ''), expires_in: Number(j.expires_in) || 90_000 };
    };
    const storeTokens = (loc: string, t: { access_token: string; refresh_token: string; expires_in: number }) =>
      saveAccount(app, loc, CH, { secrets: { access_token: t.access_token, ...(t.refresh_token ? { refresh_token: t.refresh_token } : {}) }, info: { ...(getAccount(app, loc, CH)?.info ?? {}), expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString() } });

    const api = async (a: ChannelAccount, path: string, init: { method?: string; body?: unknown } = {}) => {
      let r: Response;
      try {
        r = await fetcher()(`${API}${path}`, { method: init.method ?? 'GET', headers: { access_token: a.secrets.access_token, ...(init.body ? { 'content-type': 'application/json' } : {}) }, body: init.body ? JSON.stringify(init.body) : undefined, signal: AbortSignal.timeout(15_000) });
      } catch (e) {
        throw new ZaloOaError(0, `Không gọi được Zalo: ${(e as Error).message}`);
      }
      const j: any = await r.json().catch(() => ({}));
      if (Number(j?.error ?? 0) !== 0) throw new ZaloOaError(Number(j.error), zaloOaError(j.error, j.message));
      if (!r.ok) throw new ZaloOaError(r.status, `Zalo OA lỗi HTTP ${r.status}`);
      return j?.data ?? {};
    };

    const loadOaInfo = async (loc: string) => {
      const a = getAccount(app, loc, CH);
      if (!a?.secrets.access_token) return;
      try {
        const d = await api(a, '/v2.0/oa/getoa');
        saveAccount(app, loc, CH, { info: { ...a.info, oa_id: String(d.oa_id ?? a.info.oa_id ?? ''), name: String(d.name ?? ''), avatar: String(d.avatar ?? '') } });
      } catch {
        /* the name is cosmetic */
      }
    };

    // --- settings -----------------------------------------------------------------------------------------------------------
    router.get('/api/settings/channels/zalo-oa', 'location', (ctx) => out(ctx.locationId));

    router.put('/api/settings/channels/zalo-oa', 'location', async (ctx) => {
      const loc = ctx.locationId;
      const b = ctx.body ?? {};
      const a = getAccount(app, loc, CH);
      const secret = (k: string) => (typeof b[k] === 'string' && b[k] && b[k] !== MASK ? str(b[k], k, { max: 200 }).trim() : undefined);
      const secrets: Record<string, string> = {};
      for (const k of ['secret_key', 'oa_secret_key', 'access_token', 'refresh_token']) {
        const v = secret(k);
        if (v) secrets[k] = v;
      }
      const appId = b.app_id === undefined ? a?.config.app_id : str(b.app_id, 'App ID', { max: 40 }).trim();
      if (appId && !/^\d{5,30}$/.test(appId)) throw bad('App ID của Zalo chỉ gồm chữ số');
      saveAccount(app, loc, CH, {
        config: { ...(a?.config ?? {}), app_id: appId ?? '' },
        secrets,
        ...(b.enabled === undefined ? {} : { enabled: !!b.enabled }),
        ...(secrets.access_token ? { info: { ...(a?.info ?? {}), expires_at: new Date(Date.now() + 90_000_000).toISOString() } } : {}),
      });
      if (secrets.access_token) {
        await loadOaInfo(loc);
        audit(ctx, 'channel.zalo_oa.token', 'Dán token Zalo OA');
      }
      return out(loc);
    });

    router.delete('/api/settings/channels/zalo-oa', 'location', (ctx) => {
      deleteAccount(app, ctx.locationId, CH);
      audit(ctx, 'channel.zalo_oa.disconnect', 'Ngắt kết nối Zalo OA');
      return { ok: true };
    });

    /** The OA admin's permission link (OAuth v4 + PKCE). The state carries the sub-account; the verifier stays sealed here. */
    router.post('/api/settings/channels/zalo-oa/authorize', 'location', (ctx) => {
      const loc = ctx.locationId;
      const a = getAccount(app, loc, CH);
      if (!a?.config.app_id || !a.secrets.secret_key) throw bad('Nhập App ID và Secret Key của ứng dụng Zalo trước');
      const verifier = randomBytes(32).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 43).padEnd(43, 'A');
      const nonce = randomBytes(12).toString('hex');
      saveAccount(app, loc, CH, { secrets: { pkce_verifier: verifier, pkce_state: nonce }, config: { ...a.config, pkce_at: now() } });
      const q = new URLSearchParams({ app_id: String(a.config.app_id), redirect_uri: callbackUrl(), code_challenge: pkceChallenge(verifier), state: `${loc}.${nonce}` });
      return { url: `${OAUTH}/permission?${q}` };
    });

    router.get('/oauth/zalo-oa/return', 'public', async (ctx) => {
      const back = (msg: string) => redirect(`/settings/more-channels?zalo_oa=${encodeURIComponent(msg)}`);
      const [loc, nonce] = String(ctx.query.get('state') ?? '').split('.');
      const code = String(ctx.query.get('code') ?? '');
      const a = loc ? getAccount(app, loc, CH) : undefined;
      if (!a || !nonce || !a.secrets.pkce_state || !safeEqual(nonce, a.secrets.pkce_state)) return back('Liên kết cấp quyền không hợp lệ hoặc đã dùng – hãy bấm “Kết nối OA” lại');
      if (!code) return back('Zalo không trả về mã cấp quyền');
      if (Date.now() - Date.parse(a.config.pkce_at ?? '') > 15 * 60_000) return back('Liên kết cấp quyền đã hết hạn – hãy bấm “Kết nối OA” lại');
      // The link works once, whatever Zalo answers.
      saveAccount(app, loc, CH, { secrets: { pkce_verifier: null, pkce_state: null } });
      try {
        const t = await tokenCall(a, { code, grant_type: 'authorization_code', code_verifier: a.secrets.pkce_verifier });
        storeTokens(loc, t);
        saveAccount(app, loc, CH, { info: { ...(getAccount(app, loc, CH)?.info ?? {}), oa_id: String(ctx.query.get('oa_id') ?? ''), connected_at: now() }, enabled: true });
        noteError(app, loc, CH, null);
        await loadOaInfo(loc);
        app.services.audit?.({ action: 'channel.zalo_oa.connect', locationId: loc, actor: 'Zalo OAuth', summary: `Kết nối Zalo OA ${String(ctx.query.get('oa_id') ?? '')}` });
        return back('ok');
      } catch (e) {
        noteError(app, loc, CH, (e as Error).message);
        return back((e as Error).message.slice(0, 200));
      }
    });

    // Tokens: refreshed an hour before they run out. Refresh tokens rotate – the new pair is stored before anything else.
    const refresh = async (loc: string) => {
      const a = getAccount(app, loc, CH);
      if (!a?.secrets.refresh_token || !a.secrets.secret_key) return;
      try {
        storeTokens(loc, await tokenCall(a, { refresh_token: a.secrets.refresh_token, grant_type: 'refresh_token' }));
        noteError(app, loc, CH, null);
      } catch (e) {
        noteError(app, loc, CH, `Không gia hạn được token Zalo OA (cần kết nối lại): ${(e as Error).message}`.slice(0, 400));
      }
    };
    app.services.zaloOaRefresh = refresh;
    let lastCheck = 0;
    app.onTick(async () => {
      if (Date.now() - lastCheck < 5 * 60_000) return;
      lastCheck = Date.now();
      for (const r of app.db.all<{ location_id: string }>('SELECT location_id FROM channel_accounts WHERE channel = ? AND enabled = 1', CH)) {
        const a = getAccount(app, r.location_id, CH);
        const exp = Date.parse(a?.info.expires_at ?? '');
        if (a?.secrets.refresh_token && Number.isFinite(exp) && exp - Date.now() < 60 * 60_000) await refresh(r.location_id);
      }
    });

    // --- inbound ------------------------------------------------------------------------------------------------------------
    const profile = async (a: ChannelAccount, userId: string) => {
      try {
        const d = await api(a, `/v3.0/oa/user/detail?data=${encodeURIComponent(JSON.stringify({ user_id: userId }))}`);
        return { name: String(d.display_name ?? '').slice(0, 120), phone: String(d.shared_info?.phone ?? '').replace(/[^\d+]/g, '') };
      } catch {
        return { name: '', phone: '' };
      }
    };

    router.post('/hooks/zalo-oa/:loc', 'public', async (ctx) => {
      const a = getAccount(app, ctx.params.loc, CH);
      if (!a || !a.secrets.oa_secret_key || !a.config.app_id) throw notFound();
      const b = ctx.body ?? {};
      const ts = String(b.timestamp ?? header(ctx.req.headers, 'x-zevent-timestamp') ?? '');
      if (!zaloOaSignatureOk(String(header(ctx.req.headers, 'x-zevent-signature') ?? ''), String(b.app_id ?? a.config.app_id), ctx.rawBody, ts, a.secrets.oa_secret_key)) throw new HttpError(401, 'Chữ ký Zalo không khớp');
      noteWebhook(app, a.location_id, CH);
      if (!a.enabled) return { ok: true, skipped: 'tắt' };
      const e = parseZaloOaEvent(b);
      if (!e) return { ok: true, skipped: true };
      if (!firstSeen(app, a.location_id, CH, `m:${e.msgId}`)) return { ok: true, duplicate: true };
      const loc = a.location_id;
      try {
        // Zalo wants 200 within two seconds; the profile lookup only runs for people not seen before.
        const known = identityOf(app, loc, CH, e.userId);
        const p = known ? { name: '', phone: '' } : await profile(a, e.userId);
        const base = { channel: CH, externalUser: e.userId, name: p.name || undefined, chatId: e.userId, fields: p.phone ? { phone: p.phone } : undefined };
        if (!e.fromOa) receiveChat(app, loc, { ...base, body: e.body, externalId: `zoa:${e.msgId}`, media: e.media, at: e.at });
        else if (!app.db.get('SELECT id FROM messages WHERE location_id = ? AND channel = ? AND provider_id = ?', loc, CH, e.msgId)) {
          const { contact } = contactForUser(app, loc, base);
          const rec = recordOutbound(app, loc, contact, CH, e.body, { source: 'Zalo OA', media: e.media });
          finishOutbound(app, rec, { ok: true, providerId: e.msgId, activity: 'Tin gửi từ trang quản lý Zalo OA' });
        }
      } catch (err) {
        console.error('[zalo-oa] event failed', err);
        noteError(app, loc, CH, `Nhận tin lỗi: ${(err as Error).message}`);
      }
      return { ok: true };
    });

    // --- sending ------------------------------------------------------------------------------------------------------------
    const lastInbound = (loc: string, contactId: string) =>
      app.db.get<{ at: string }>(`SELECT MAX(created_at) AS at FROM messages WHERE location_id = ? AND contact_id = ? AND channel = ? AND direction = 'in'`, loc, contactId, CH)?.at ?? null;
    const inWindow = (at: string | null) => !!at && Date.now() - Date.parse(at) < WINDOW_DAYS * 86_400_000;

    const sendZaloOa = async (loc: string, input: { contactId: string; body?: string; mediaUrl?: string; userId?: string | null; source?: string; ignoreDnd?: boolean }) => {
      const a = getAccount(app, loc, CH);
      if (!configured(a)) throw bad(SETUP);
      const c = getContact(app, loc, input.contactId);
      if (!c) throw notFound('Không tìm thấy khách hàng');
      const ident = identityOfContact(app, loc, c.id, CH);
      if (!ident?.chat_id) throw bad('Khách này chưa nhắn cho Zalo OA của bạn');
      const body = String(input.body ?? '').trim();
      const mediaUrl = String(input.mediaUrl ?? '').trim();
      if (!body && !mediaUrl) throw bad('Thiếu nội dung tin nhắn');
      if (body.length > TEXT_LIMIT) throw bad(`Tin Zalo OA quá dài: ${body.length}/${TEXT_LIMIT} ký tự`);
      if (mediaUrl && (!/^https:\/\/[^\s]+$/i.test(mediaUrl) || mediaUrl.length > 2000)) throw bad('Link ảnh phải bắt đầu bằng https://');
      const rec = recordOutbound(app, loc, c, CH, body || '📷 Ảnh', { userId: input.userId, source: input.source, media: mediaUrl ? { kind: 'image', url: mediaUrl } : null });
      if (c.dnd && !input.ignoreDnd) return finishOutbound(app, rec, { ok: false, error: 'Khách đang bật “Không làm phiền”' });
      const message = mediaUrl ? { ...(body ? { text: body } : {}), attachment: { type: 'template', payload: { template_type: 'media', elements: [{ media_type: /\.gif(\?|$)/i.test(mediaUrl) ? 'gif' : 'image', url: mediaUrl }] } } } : { text: body };
      const send = (acc: ChannelAccount) => api(acc, '/v3.0/oa/message/cs', { method: 'POST', body: { recipient: { user_id: ident.chat_id }, message } });
      try {
        let d: any;
        try {
          d = await send(a);
        } catch (e) {
          // An expired token is refreshed once, then the send is tried again.
          if (!(e instanceof ZaloOaError) || (e.code !== -216 && e.code !== -220) || !a.secrets.refresh_token) throw e;
          await refresh(loc);
          d = await send(getAccount(app, loc, CH)!);
        }
        return finishOutbound(app, rec, { ok: true, providerId: d?.message_id ? String(d.message_id) : null, activity: 'Đã gửi tin Zalo OA' });
      } catch (e) {
        return finishOutbound(app, rec, { ok: false, error: (e as Error).message.slice(0, 400) });
      }
    };
    app.services.zaloOaSend = sendZaloOa;

    app.services.messageChannels = {
      ...(app.services.messageChannels ?? {}),
      zalo_oa: (ctx: Ctx) =>
        sendZaloOa(ctx.locationId, {
          contactId: str(ctx.body?.contact_id, 'Khách hàng', { required: true }),
          body: ctx.body?.body === undefined ? undefined : str(ctx.body.body, 'Tin nhắn', { max: 10_000 }),
          mediaUrl: ctx.body?.media_url === undefined ? undefined : str(ctx.body.media_url, 'Link ảnh', { max: 2000 }),
          userId: ctx.user?.id,
          source: typeof ctx.body?.source === 'string' ? ctx.body.source.slice(0, 60) : undefined,
          ignoreDnd: !!ctx.body?.ignoreDnd,
        }),
    };

    app.services.channelStatus = {
      ...(app.services.channelStatus ?? {}),
      zalo_oa: (loc: string, c: { id: string }) => {
        const a = getAccount(app, loc, CH);
        if (!configured(a)) return { configured: false };
        const ident = identityOfContact(app, loc, c.id, CH);
        const open = inWindow(lastInbound(loc, c.id));
        return {
          configured: true,
          reachable: !!ident?.chat_id && open,
          reason: !ident?.chat_id ? 'Khách này chưa nhắn cho Zalo OA của bạn' : open ? undefined : `Đã quá ${WINDOW_DAYS} ngày từ lần khách nhắn gần nhất – Zalo không cho gửi tin tư vấn`,
          limit: TEXT_LIMIT,
          media: true,
          handle: ident?.name ?? '',
          bot: a.info.name ?? '',
        };
      },
    };

    app.services.channelMedia = {
      ...(app.services.channelMedia ?? {}),
      zalo_oa: async (_loc: string, media: any) => serveMedia(fetcher(), String(media?.url ?? ''), { allowHost: (h) => ZALO_HOST.test(h), mime: media?.mime, filename: media?.filename }),
    };

    app.services.workflowActions = {
      ...(app.services.workflowActions ?? {}),
      zalo_oa_send: async (run: any, step: any, vars: Record<string, any>) => {
        const r = await sendZaloOa(run.location_id, { contactId: run.contact_id, body: render(String(step.body ?? ''), vars), mediaUrl: render(String(step.media_url ?? ''), vars).trim() || undefined, source: 'Workflow' });
        if (r.status === 'failed') throw new Error(r.error);
        return 'Đã gửi Zalo OA';
      },
    };

    app.services.catalogExtra = [
      ...(app.services.catalogExtra ?? []),
      {
        entry: { key: 'zalo_oa', name: 'Zalo OA', category: 'Kommunikation', icon: 'chat', scope: 'location', setup: { location: 'settings/more-channels' }, description: 'Zalo Official Account trong hộp tin nhắn qua API chính thức: nhận tin, trả lời tin tư vấn trong 7 ngày kể từ lần khách nhắn.', credentials: 'App ID, Secret Key và OA Secret Key từ developers.zalo.me, rồi bấm “Kết nối OA”.', docs: 'docs/channels.md#zalo-oa' },
        location: (_ctx: Ctx, loc: string) => {
          const a = getAccount(app, loc, CH);
          if (!configured(a)) return { status: 'missing', detail: 'Chưa kết nối' };
          if (a.last_error) return { status: 'partial', detail: a.last_error.slice(0, 80) };
          return a.last_webhook_at ? { status: 'ok', detail: a.info.name || 'Đang nhận tin' } : { status: 'partial', detail: 'Chưa nhận sự kiện webhook nào' };
        },
      },
    ];
  },
};
