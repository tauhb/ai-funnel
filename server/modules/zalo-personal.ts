import type { Module } from '../core/app.js';
import { bad, notFound, str, type Ctx } from '../core/http.js';
import { render } from '../core/template.js';
import { now } from '../core/util.js';
import {
  contactForUser,
  deleteAccount,
  finishOutbound,
  getAccount,
  identityOf,
  identityOfContact,
  noteError,
  noteWebhook,
  receiveChat,
  recordOutbound,
  saveAccount,
  serveMedia,
  channelFetch,
  type ChannelAccount,
} from '../services/channel-kit.js';
import { getContact } from '../services/contacts.js';
import { safeFetch } from '../services/net.js';

/**
 * AI Funnel: a personal Zalo account as an inbox channel ("Zalo cá nhân"), through the unofficial library zca-js (MIT) – Zalo has
 * no official API for personal accounts. The person scans a QR code with the Zalo app (like Zalo Web); the session (cookies, imei,
 * user agent) is sealed per sub-account and the server keeps one listener per account. Direct chats become contacts and
 * conversations; messages the owner sends from the phone show up as sent. Groups stay out.
 *
 * Risk, stated on the settings card and accepted before the QR code appears: this way of logging in is not allowed by Zalo's
 * terms; Zalo can lock the account, and a change on Zalo's side can stop it until the library is updated. Zalo allows one web
 * session per account – opening Zalo Web elsewhere ends ours (shown as such, no fight over the session). Sends are spaced out.
 *
 * `PGHL_ZALO_PERSONAL=0` switches the channel off for the whole server. Tests fake the library: `app.services.zaloPersonalFactory`.
 */

const CH = 'zalo';
const SETUP = 'Zalo cá nhân chưa được kết nối (Cài đặt → Kênh khác → Zalo cá nhân)';
const TEXT_LIMIT = 2000;
const SEND_GAP_MS = 1500;
const MEDIA_MAX = 20 * 1024 * 1024;
const QR_TTL_MS = 5 * 60_000;
const USER = 0; // ThreadType.User
const ZALO_HOST = /(^|\.)(zdn\.vn|zadn\.vn|zalo\.me|zaloapp\.com|zalo\.vn)$/i;

// --- the library, behind a small interface (tests fake it) --------------------------------------------------------------

export interface ZaloListenerLike {
  on(event: string, fn: (...args: any[]) => void): unknown;
  start(o?: { retryOnClose?: boolean }): void;
  stop(): void;
}
export interface ZaloApiLike {
  listener: ZaloListenerLike;
  getOwnId(): string;
  sendMessage(m: { msg: string; attachments?: { data: Buffer; filename: string; metadata: { totalSize: number } }[] } | string, threadId: string, type?: number): Promise<{ message: { msgId: number | string } | null; attachment: { msgId: number | string }[] }>;
  getUserInfo(id: string): Promise<{ changed_profiles?: Record<string, { displayName?: string; zaloName?: string; avatar?: string; phoneNumber?: string }> }>;
}
export type ZaloQrEvent = { type: 'qr'; image: string; retry?: () => unknown; abort?: () => unknown } | { type: 'expired' } | { type: 'scanned'; name: string; avatar: string } | { type: 'declined' } | { type: 'credentials'; cookie: unknown; imei: string; userAgent: string };
export interface ZaloFactory {
  loginQR(onEvent: (e: ZaloQrEvent) => void): Promise<ZaloApiLike>;
  login(creds: { cookie: unknown; imei: string; userAgent: string }): Promise<ZaloApiLike>;
}

const realFactory: ZaloFactory = {
  async loginQR(onEvent) {
    const { Zalo, LoginQRCallbackEventType: T } = (await import('zca-js')) as any;
    const z = new Zalo({ selfListen: true, checkUpdate: false, logging: false });
    return z.loginQR({}, (e: any) => {
      if (e.type === T.QRCodeGenerated) onEvent({ type: 'qr', image: e.data.image, retry: e.actions?.retry, abort: e.actions?.abort });
      else if (e.type === T.QRCodeExpired) onEvent({ type: 'expired' });
      else if (e.type === T.QRCodeScanned) onEvent({ type: 'scanned', name: e.data.display_name, avatar: e.data.avatar });
      else if (e.type === T.QRCodeDeclined) onEvent({ type: 'declined' });
      else if (e.type === T.GotLoginInfo) onEvent({ type: 'credentials', cookie: e.data.cookie, imei: e.data.imei, userAgent: e.data.userAgent });
    });
  },
  async login(creds) {
    const { Zalo } = (await import('zca-js')) as any;
    return new Zalo({ selfListen: true, checkUpdate: false, logging: false }).login(creds);
  },
};

// --- inbound messages ---------------------------------------------------------------------------------------------------

export interface ZaloInbound {
  threadId: string;
  fromId: string;
  isSelf: boolean;
  msgId: string;
  name: string;
  body: string;
  media: Record<string, any> | null;
  at: string;
}

/** A message of the listener → what the inbox stores; null for groups and anything without an id. */
export function parseZaloMessage(m: any): ZaloInbound | null {
  if (!m || m.type !== USER || !m.data?.msgId || !m.threadId) return null;
  const d = m.data;
  const c = d.content;
  const t = String(d.msgType ?? '');
  let body = '';
  let media: Record<string, any> | null = null;
  const href = c && typeof c === 'object' && typeof c.href === 'string' && /^https:\/\//i.test(c.href) ? c.href : '';
  const title = c && typeof c === 'object' && typeof c.title === 'string' ? c.title : '';
  if (typeof c === 'string') body = c;
  else if (t === 'chat.photo') {
    body = title || '📷 Ảnh';
    if (href) media = { kind: 'image', url: href };
  } else if (t === 'chat.sticker') body = '[Sticker]';
  else if (t === 'chat.gif') body = '[GIF]';
  else if (t === 'share.file') {
    body = `📎 ${title || 'Tệp'}`;
    if (href) media = { kind: 'file', url: href, filename: title.slice(0, 200) };
  } else if (t === 'chat.voice') {
    body = '🎤 Tin nhắn thoại';
    if (href) media = { kind: 'audio', url: href };
  } else if (t === 'chat.video.msg') {
    body = '🎬 Video';
    if (href) media = { kind: 'video', url: href };
  } else if (t === 'chat.link' || t === 'chat.recommended') body = [title, href].filter(Boolean).join('\n') || '[Liên kết]';
  else if (t === 'chat.location.new') body = '📍 Vị trí';
  else body = title || '[Tin nhắn Zalo]';
  const ts = Number(d.ts);
  return {
    threadId: String(m.threadId),
    fromId: String(d.uidFrom ?? ''),
    isSelf: !!m.isSelf,
    msgId: String(d.msgId),
    name: String(d.dName ?? '').slice(0, 120),
    body: body.slice(0, 20_000),
    media,
    at: Number.isFinite(ts) && ts > 0 ? new Date(ts).toISOString() : now(),
  };
}

// --- module -------------------------------------------------------------------------------------------------------------

type Session = { api: ZaloApiLike; state: 'online' | 'offline'; error: string | null; kicked: boolean; queue: Promise<unknown>; lastSend: number };
type Pending = { status: 'waiting' | 'scanned' | 'expired' | 'declined' | 'done' | 'error'; qr: string; name: string; error: string; started: number; abort?: () => unknown; cancelled: boolean };

export const zaloPersonalModule: Module = {
  name: 'zalo-personal',
  register(app) {
    if (process.env.PGHL_ZALO_PERSONAL === '0') return;
    const { router } = app;
    const factory = (): ZaloFactory => app.services.zaloPersonalFactory ?? realFactory;
    const sessions = new Map<string, Session>();
    const pending = new Map<string, Pending>();
    const configured = (a: ChannelAccount | undefined): a is ChannelAccount => !!a?.enabled && !!a.secrets.imei && !!a.secrets.cookie;
    const audit = (ctx: Ctx, action: string, summary: string) => app.services.audit?.({ ctx, action, summary, locationId: ctx.locationId });

    const out = (loc: string) => {
      const a = getAccount(app, loc, CH);
      const s = sessions.get(loc);
      return {
        configured: configured(a),
        enabled: a ? a.enabled : true,
        account: a?.info.own_id ? { id: a.info.own_id, name: a.info.name ?? '', avatar: a.info.avatar ?? '' } : null,
        online: s?.state === 'online',
        connected_at: a?.info.connected_at ?? null,
        risk_accepted_at: a?.config.risk_accepted_at ?? null,
        last_webhook_at: a?.last_webhook_at ?? null,
        last_error: s?.error ?? a?.last_error ?? null,
      };
    };

    // --- the session: listener and inbound --------------------------------------------------------------------------------
    const handle = async (loc: string, s: Session, raw: any) => {
      const m = parseZaloMessage(raw);
      if (!m) return;
      const a = getAccount(app, loc, CH);
      if (!a?.enabled) return;
      noteWebhook(app, loc, CH);
      // The other person of a direct chat is the thread; a new one gets name (and phone, when Zalo shares it) from the profile.
      const other = m.threadId;
      let name = m.isSelf ? '' : m.name;
      let phone = '';
      if (!identityOf(app, loc, CH, other)) {
        try {
          const p = (await s.api.getUserInfo(other))?.changed_profiles?.[other];
          name = p?.displayName || p?.zaloName || name;
          phone = String(p?.phoneNumber ?? '').replace(/[^\d+]/g, '');
        } catch {
          /* the profile is optional */
        }
      }
      const base = { channel: CH, externalUser: other, name: name || undefined, chatId: other, fields: phone ? { phone } : undefined };
      if (!m.isSelf) {
        receiveChat(app, loc, { ...base, body: m.body, externalId: `zl:${m.msgId}`, media: m.media, at: m.at });
        return;
      }
      // Sent by the owner – from the phone, or the echo of a message sent from here (that one has its provider id already).
      await new Promise((r) => setTimeout(r, app.services.zaloEchoDelayMs ?? 2500));
      if (app.db.get('SELECT id FROM messages WHERE location_id = ? AND channel = ? AND provider_id = ?', loc, CH, m.msgId)) return;
      const { contact } = contactForUser(app, loc, base);
      const rec = recordOutbound(app, loc, contact, CH, m.body, { source: 'Điện thoại', media: m.media });
      finishOutbound(app, rec, { ok: true, providerId: m.msgId, activity: 'Tin Zalo gửi từ điện thoại' });
    };

    const attach = (loc: string, api: ZaloApiLike) => {
      sessions.get(loc)?.api.listener.stop();
      const s: Session = { api, state: 'online', error: null, kicked: false, queue: Promise.resolve(), lastSend: 0 };
      sessions.set(loc, s);
      api.listener.on('message', (msg: any) => void handle(loc, s, msg).catch((e) => noteError(app, loc, CH, `Nhận tin lỗi: ${(e as Error).message}`)));
      api.listener.on('connected', () => {
        s.state = 'online';
        s.error = null;
      });
      api.listener.on('closed', (code: number) => {
        s.state = 'offline';
        // 3000: the account opened Zalo Web somewhere else; 3003: Zalo ended the session. Not retried – that would fight the person.
        s.kicked = code === 3000 || code === 3003;
        s.error = s.kicked ? 'Zalo Web đang mở ở nơi khác (hoặc Zalo đã ngắt phiên) nên AI Funnel bị ngắt. Bấm “Kết nối lại” khi muốn nhận tin ở đây.' : 'Mất kết nối với Zalo – đang thử lại.';
        noteError(app, loc, CH, s.error);
      });
      api.listener.on('error', (e: unknown) => {
        s.error = `Lỗi kết nối Zalo: ${String((e as Error)?.message ?? e).slice(0, 200)}`;
      });
      api.listener.start({ retryOnClose: true });
      noteError(app, loc, CH, null);
      return s;
    };

    const connect = async (loc: string) => {
      const a = getAccount(app, loc, CH);
      if (!configured(a)) return;
      try {
        let cookie: unknown = a.secrets.cookie;
        try {
          cookie = JSON.parse(a.secrets.cookie);
        } catch {
          /* stored as text */
        }
        const api = await factory().login({ cookie, imei: a.secrets.imei, userAgent: a.secrets.user_agent });
        attach(loc, api);
      } catch (e) {
        const msg = `Không đăng nhập lại được Zalo (phiên có thể đã hết hạn – hãy quét QR lại): ${(e as Error).message}`.slice(0, 400);
        sessions.set(loc, { api: null as unknown as ZaloApiLike, state: 'offline', error: msg, kicked: true, queue: Promise.resolve(), lastSend: 0 });
        noteError(app, loc, CH, msg);
      }
    };

    // Saved sessions come back on the first scheduler tick after the start (the scheduler stops before the database closes – a timer
    // of its own would outlive app.close()); dropped ones (not pushed out by Zalo Web) every ten minutes.
    let lastRetry = Date.now();
    let booted = !!app.services.zaloPersonalNoAutostart;
    app.onTick(() => {
      if (!booted) {
        booted = true;
        for (const row of app.db.all<{ location_id: string }>(`SELECT location_id FROM channel_accounts WHERE channel = ? AND enabled = 1`, CH)) void connect(row.location_id);
      }
      if (Date.now() - lastRetry < 10 * 60_000) return;
      lastRetry = Date.now();
      for (const s of sessions.values()) if (s.state === 'offline' && !s.kicked && s.api) s.api.listener.start({ retryOnClose: true });
      for (const [loc, p] of pending) if (Date.now() - p.started > QR_TTL_MS * 2) pending.delete(loc);
    });

    // --- settings (Cài đặt → Kênh khác) -----------------------------------------------------------------------------------
    router.get('/api/settings/channels/zalo', 'location', (ctx) => out(ctx.locationId));

    /** Starts a QR login; the page polls GET …/login for the code and the result. */
    router.post('/api/settings/channels/zalo/login', 'location', (ctx) => {
      if (ctx.body?.accept_risk !== true) throw bad('Hãy xác nhận đã hiểu rủi ro trước khi kết nối Zalo cá nhân');
      const loc = ctx.locationId;
      pending.get(loc)?.abort?.();
      const p: Pending = { status: 'waiting', qr: '', name: '', error: '', started: Date.now(), cancelled: false };
      pending.set(loc, p);
      let creds: { cookie: unknown; imei: string; userAgent: string } | null = null;
      factory()
        .loginQR((e) => {
          if (p.cancelled) return;
          if (e.type === 'qr') {
            p.qr = `data:image/png;base64,${e.image}`;
            p.abort = e.abort;
            p.status = 'waiting';
          } else if (e.type === 'expired') p.status = 'expired';
          else if (e.type === 'scanned') {
            p.status = 'scanned';
            p.name = String(e.name ?? '').slice(0, 120);
          } else if (e.type === 'declined') p.status = 'declined';
          else if (e.type === 'credentials') creds = { cookie: e.cookie, imei: e.imei, userAgent: e.userAgent };
        })
        .then((api) => {
          if (p.cancelled) return api.listener.stop();
          if (!creds) throw new Error('Zalo không trả về phiên đăng nhập');
          const ownId = String(api.getOwnId() ?? '');
          const a = saveAccount(app, loc, CH, {
            secrets: { cookie: JSON.stringify(creds.cookie), imei: creds.imei, user_agent: creds.userAgent },
            info: { own_id: ownId, name: p.name, connected_at: now() },
            config: { risk_accepted_at: now(), risk_accepted_by: ctx.user?.id ?? null },
            enabled: true,
          });
          attach(loc, api);
          p.status = 'done';
          p.qr = '';
          audit(ctx, 'channel.zalo.connect', `Kết nối Zalo cá nhân ${a.info.name || ownId}`);
        })
        .catch((e) => {
          if (p.cancelled) return;
          if (p.status !== 'expired' && p.status !== 'declined') {
            p.status = 'error';
            const msg = String((e as Error)?.message ?? e);
            p.error = (/fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|blockiert/i.test(msg) ? `Máy chủ không kết nối được tới Zalo (${msg})` : msg).slice(0, 300);
          }
        });
      return { status: p.status };
    });

    router.get('/api/settings/channels/zalo/login', 'location', (ctx) => {
      const p = pending.get(ctx.locationId);
      if (!p) return { status: 'none' };
      if (p.status === 'waiting' && Date.now() - p.started > QR_TTL_MS) p.status = 'expired';
      return { status: p.status, qr: p.status === 'waiting' ? p.qr : '', name: p.name, error: p.error || null, ...(p.status === 'done' ? out(ctx.locationId) : {}) };
    });

    router.delete('/api/settings/channels/zalo/login', 'location', (ctx) => {
      const p = pending.get(ctx.locationId);
      if (p) {
        p.cancelled = true;
        p.abort?.();
        pending.delete(ctx.locationId);
      }
      return { ok: true };
    });

    router.post('/api/settings/channels/zalo/reconnect', 'location', async (ctx) => {
      if (!configured(getAccount(app, ctx.locationId, CH))) throw bad(SETUP);
      await connect(ctx.locationId);
      return out(ctx.locationId);
    });

    router.put('/api/settings/channels/zalo', 'location', (ctx) => {
      const a = getAccount(app, ctx.locationId, CH);
      if (!a) throw bad(SETUP);
      const enabled = !!ctx.body?.enabled;
      saveAccount(app, ctx.locationId, CH, { enabled });
      if (!enabled) sessions.get(ctx.locationId)?.api?.listener.stop();
      else if (sessions.get(ctx.locationId)?.state !== 'online') void connect(ctx.locationId);
      return out(ctx.locationId);
    });

    router.delete('/api/settings/channels/zalo', 'location', (ctx) => {
      sessions.get(ctx.locationId)?.api?.listener.stop();
      sessions.delete(ctx.locationId);
      deleteAccount(app, ctx.locationId, CH);
      audit(ctx, 'channel.zalo.disconnect', 'Ngắt kết nối Zalo cá nhân');
      return { ok: true };
    });

    // --- sending ----------------------------------------------------------------------------------------------------------
    /** One message after another per account, with a gap – bursts are what gets personal accounts locked. */
    const spaced = <T>(s: Session, fn: () => Promise<T>): Promise<T> => {
      const run = s.queue.then(async () => {
        const wait = s.lastSend + (app.services.zaloSendGapMs ?? SEND_GAP_MS) - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        try {
          return await fn();
        } finally {
          s.lastSend = Date.now();
        }
      });
      s.queue = run.catch(() => undefined);
      return run;
    };

    const sendZalo = async (loc: string, input: { contactId: string; body?: string; mediaUrl?: string; userId?: string | null; source?: string; ignoreDnd?: boolean }) => {
      const a = getAccount(app, loc, CH);
      if (!configured(a)) throw bad(SETUP);
      const c = getContact(app, loc, input.contactId);
      if (!c) throw notFound('Không tìm thấy khách hàng');
      const ident = identityOfContact(app, loc, c.id, CH);
      if (!ident?.chat_id) throw bad('Khách này chưa nhắn Zalo cá nhân với bạn');
      const body = String(input.body ?? '').trim();
      const mediaUrl = String(input.mediaUrl ?? '').trim();
      if (!body && !mediaUrl) throw bad('Thiếu nội dung tin nhắn');
      if (body.length > TEXT_LIMIT) throw bad(`Tin Zalo quá dài: ${body.length}/${TEXT_LIMIT} ký tự`);
      if (mediaUrl && (!/^https:\/\/[^\s]+$/i.test(mediaUrl) || mediaUrl.length > 2000)) throw bad('Link tệp phải bắt đầu bằng https://');
      const rec = recordOutbound(app, loc, c, CH, body || `📎 ${mediaUrl.split(/[?#]/)[0].split('/').pop()}`, { userId: input.userId, source: input.source, media: mediaUrl ? { kind: 'file', url: mediaUrl } : null });
      if (c.dnd && !input.ignoreDnd) return finishOutbound(app, rec, { ok: false, error: 'Khách đang bật “Không làm phiền”' });
      const s = sessions.get(loc);
      if (!s?.api || s.state !== 'online') return finishOutbound(app, rec, { ok: false, error: s?.error ?? 'Zalo cá nhân đang mất kết nối' });
      try {
        let attachments: { data: Buffer; filename: string; metadata: { totalSize: number } }[] | undefined;
        if (mediaUrl) {
          const r = await safeFetch(mediaUrl, { maxBytes: MEDIA_MAX, timeoutMs: 20_000 });
          if (!r.ok || !r.buffer) throw new Error(`Không tải được tệp (${r.status})`);
          const data = await r.buffer();
          const name = (mediaUrl.split(/[?#]/)[0].split('/').pop() || 'tep').replace(/[^\w.-]/g, '_').slice(-80);
          attachments = [{ data, filename: /\.\w{2,5}$/.test(name) ? name : `${name}.bin`, metadata: { totalSize: data.length } }];
        }
        const r = await spaced(s, () => s.api.sendMessage(attachments ? { msg: body, attachments } : { msg: body }, ident.chat_id, USER));
        const id = r?.message?.msgId ?? r?.attachment?.[0]?.msgId;
        return finishOutbound(app, rec, { ok: true, providerId: id !== undefined ? String(id) : null, activity: 'Đã gửi tin Zalo' });
      } catch (e) {
        return finishOutbound(app, rec, { ok: false, error: `Zalo: ${(e as Error).message}`.slice(0, 400) });
      }
    };
    app.services.zaloSend = sendZalo;

    app.services.messageChannels = {
      ...(app.services.messageChannels ?? {}),
      zalo: (ctx: Ctx) =>
        sendZalo(ctx.locationId, {
          contactId: str(ctx.body?.contact_id, 'Khách hàng', { required: true }),
          body: ctx.body?.body === undefined ? undefined : str(ctx.body.body, 'Tin nhắn', { max: 10_000 }),
          mediaUrl: ctx.body?.media_url === undefined ? undefined : str(ctx.body.media_url, 'Link tệp', { max: 2000 }),
          userId: ctx.user?.id,
          source: typeof ctx.body?.source === 'string' ? ctx.body.source.slice(0, 60) : undefined,
          ignoreDnd: !!ctx.body?.ignoreDnd,
        }),
    };

    app.services.channelStatus = {
      ...(app.services.channelStatus ?? {}),
      zalo: (loc: string, c: { id: string }) => {
        const a = getAccount(app, loc, CH);
        if (!configured(a)) return { configured: false };
        const ident = identityOfContact(app, loc, c.id, CH);
        const online = sessions.get(loc)?.state === 'online';
        return { configured: true, reachable: !!ident?.chat_id && online, reason: !ident?.chat_id ? 'Khách này chưa nhắn Zalo cá nhân với bạn' : online ? undefined : 'Zalo cá nhân đang mất kết nối', limit: TEXT_LIMIT, media: true, handle: ident?.name ?? '', bot: a.info.name ?? '' };
      },
    };

    app.services.channelMedia = {
      ...(app.services.channelMedia ?? {}),
      zalo: async (_loc: string, media: any) => {
        const url = String(media?.url ?? '');
        let host = '';
        try {
          host = new URL(url).hostname;
        } catch {
          throw notFound();
        }
        if (!url.startsWith('https://') || !ZALO_HOST.test(host)) throw notFound();
        return serveMedia(channelFetch(app), url, { allowHost: (h) => ZALO_HOST.test(h), mime: media.mime, filename: media.filename });
      },
    };

    app.services.workflowActions = {
      ...(app.services.workflowActions ?? {}),
      zalo_send: async (run: any, step: any, vars: Record<string, any>) => {
        const r = await sendZalo(run.location_id, { contactId: run.contact_id, body: render(String(step.body ?? ''), vars), mediaUrl: render(String(step.media_url ?? ''), vars).trim() || undefined, source: 'Workflow' });
        if (r.status === 'failed') throw new Error(r.error);
        return 'Đã gửi Zalo';
      },
    };

    app.services.catalogExtra = [
      ...(app.services.catalogExtra ?? []),
      {
        entry: { key: 'zalo', name: 'Zalo cá nhân', category: 'Kommunikation', icon: 'chat', scope: 'location', setup: { location: 'settings/more-channels' }, description: 'Tài khoản Zalo cá nhân trong hộp tin nhắn: quét QR như Zalo Web, nhận và trả lời tin nhắn 1-1. Không chính thức – Zalo có thể khóa tài khoản.', credentials: 'Quét mã QR bằng ứng dụng Zalo ở Cài đặt → Kênh khác.', docs: 'docs/channels.md#zalo' },
        location: (_ctx: Ctx, loc: string) => {
          const a = getAccount(app, loc, CH);
          if (!configured(a)) return { status: 'missing', detail: 'Chưa quét QR' };
          const s = sessions.get(loc);
          return s?.state === 'online' ? { status: 'ok', detail: a.info.name || 'Đang nhận tin' } : { status: 'partial', detail: (s?.error ?? 'Đang kết nối').slice(0, 80) };
        },
      },
    ];

    app.services.zaloPersonalSessions = sessions;
  },
};
