import type { Module } from '../core/app.js';
import { grants } from '../core/permissions.js';
import { HttpError, bad, html, type Ctx } from '../core/http.js';
import { id, now } from '../core/util.js';
import { presetById } from '../services/ai-presets.js';
import { AI_TRANSFER_TEXT, CONSENT_PATH, DP_TERMS_TEXT, EMAIL_SENDERS, PROVIDER_PROCESSING, SUBPROCESSORS_PATH, consentRequiredMessage, defaultAllowed, processingOf, subprocessors, type ProcessingInfo } from '../services/ai-transfer.js';
import { DISCLOSURE_SILENCE_DAYS, DISCLOSURE_VARIANTS, aiSenderName, clampVariant, disclosureLang, disclosureText, hasDisclosure, withAiDisclosure, OWN_DISCLOSURE, ownDisclosureProblem } from '../services/ai-disclosure.js';
import { subprocessorsPage } from '../services/ai-subprocessors-page.js';

/**
 * AI Funnel – consent for AI providers abroad and the AI notice on outgoing messages (docs/ai-consent.md).
 *
 * - `ai_transfer_settings`: per sub-account the current switch ("Cho phép gửi dữ liệu tới nhà cung cấp AI ở nước ngoài") and the
 *   chosen wording of the AI notice. No row = the default (services/ai-transfer.ts `defaultAllowed`).
 * - `ai_consent_log`: every grant, withdrawal and the data-processing terms of the cloud signup – only ever added (a trigger refuses
 *   UPDATE). location_id, user_id, action, text version, providers, IP, time, source (`signup` / `app`). Kept when a sub-account is
 *   deleted (proof).
 * - Who may grant or withdraw: a person of that business – a signed-in member of the sub-account with the area "settings" (in cloud
 *   mode also a member of the tenant that owns it). The operator's and agency admins' logins (role admin, also during support access)
 *   never can; neither can API keys, the agent or MCP. `PGHL_AI_CONSENT_ADMIN_GRANT=1` lifts the admin rule for a self-hosted install
 *   whose admin IS the business.
 * - `ai_consent_prompts`: the one-time question per sub-account and person (first login in shell v2, "Để sau", the re-ask on AI use at
 *   most every 7 days, the question about a new text version).
 * - `ai_disclosure_threads`: per conversation thread (conversation + channel) when an automatic AI message last went out and when the
 *   AI sentence was last in one – the notice comes once per conversation (services/ai-disclosure.ts).
 * - `app.services.aiTransfer`: the gate the outbound AI paths call (ai-assistant aiRun, ai-connections resolve, ai-subscriptions,
 *   Cognee, Gemini Live …). A refusal is HTTP 451 with `code: 'ai_consent_required'` and a link to the consent screen.
 * - `app.services.aiDisclosure`: the notice for messages an AI wrote (services/ai-disclosure.ts), used by the sending layer.
 *
 * Tenant isolation: every route reads and writes only `ctx.locationId` (the sub-account the session was checked for); there is no id
 * in a path or body that could name another sub-account.
 */

export interface TransferTarget {
  provider: string;
  baseUrl?: string;
  options?: { processing?: string } | null;
  label?: string;
}

interface SettingsRow {
  location_id: string;
  allowed: number;
  text_version: string;
  disclosure_variant: number;
  disclosure_text: string;
  updated_by: string | null;
  updated_at: string;
}

export const aiConsentModule: Module = {
  name: 'ai-consent',
  migrations: [
    [
      '001-init',
      `
      CREATE TABLE ai_transfer_settings (
        location_id TEXT PRIMARY KEY REFERENCES locations(id) ON DELETE CASCADE,
        allowed INTEGER, text_version TEXT NOT NULL DEFAULT '', disclosure_variant INTEGER NOT NULL DEFAULT 0,
        updated_by TEXT, updated_at TEXT NOT NULL
      );
      CREATE TABLE ai_consent_log (
        id TEXT PRIMARY KEY, location_id TEXT NOT NULL, user_id TEXT, action TEXT NOT NULL,
        text_version TEXT NOT NULL, providers TEXT NOT NULL DEFAULT '[]', ip TEXT NOT NULL DEFAULT '', at TEXT NOT NULL
      );
      CREATE INDEX ai_consent_log_loc ON ai_consent_log(location_id, at);
      CREATE TRIGGER ai_consent_log_append_only BEFORE UPDATE ON ai_consent_log BEGIN SELECT RAISE(ABORT, 'ai_consent_log is append-only'); END;
      ALTER TABLE messages ADD COLUMN ai_generated INTEGER NOT NULL DEFAULT 0;
      `,
    ],
    [
      '002-signup-prompt-threads',
      `
      ALTER TABLE ai_consent_log ADD COLUMN source TEXT NOT NULL DEFAULT '';
      CREATE TABLE ai_consent_prompts (
        location_id TEXT NOT NULL, user_id TEXT NOT NULL, text_version TEXT NOT NULL, answer TEXT NOT NULL, shown_at TEXT NOT NULL,
        PRIMARY KEY (location_id, user_id)
      );
      CREATE TABLE ai_disclosure_threads (
        conversation_id TEXT NOT NULL, channel TEXT NOT NULL, location_id TEXT NOT NULL, disclosed_at TEXT, last_ai_at TEXT,
        PRIMARY KEY (conversation_id, channel)
      );
      ALTER TABLE messages ADD COLUMN ai_assisted INTEGER NOT NULL DEFAULT 0;
      `,
    ],
    // the own sentence; it applies while disclosure_variant is OWN_DISCLOSURE
    ['003-own-disclosure', `ALTER TABLE ai_transfer_settings ADD COLUMN disclosure_text TEXT NOT NULL DEFAULT '';`],
  ],
  register(app) {
    const { db, router } = app;

    const row = (locId: string) => db.get<SettingsRow>('SELECT * FROM ai_transfer_settings WHERE location_id = ?', locId);
    /** The switch: an explicit decision (a consent to a voided text version no longer counts), else the default of the instance. */
    const allowed = (locId: string): boolean => {
      const r = row(locId);
      if (!r || r.allowed === null) return defaultAllowed();
      return r.allowed === 1 && !AI_TRANSFER_TEXT.void_versions.includes(r.text_version);
    };
    const save = (locId: string, patch: Partial<Pick<SettingsRow, 'allowed' | 'text_version' | 'disclosure_variant' | 'disclosure_text'>>, userId: string | null) => {
      const cur = row(locId);
      const next = { allowed: cur?.allowed ?? null, text_version: cur?.text_version ?? '', disclosure_variant: cur?.disclosure_variant ?? 0, disclosure_text: cur?.disclosure_text ?? '', ...patch };
      db.run(
        `INSERT INTO ai_transfer_settings (location_id, allowed, text_version, disclosure_variant, disclosure_text, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(location_id) DO UPDATE SET allowed = excluded.allowed, text_version = excluded.text_version, disclosure_variant = excluded.disclosure_variant, disclosure_text = excluded.disclosure_text, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        locId,
        next.allowed,
        next.text_version,
        next.disclosure_variant,
        next.disclosure_text,
        userId,
        now(),
      );
    };
    const log = (o: { locationId: string; userId: string | null; action: 'grant' | 'withdraw' | 'dp_terms'; version: string; providers: string[]; ip: string; source: 'signup' | 'app' }) =>
      db.insert('ai_consent_log', { id: id(), location_id: o.locationId, user_id: o.userId, action: o.action, text_version: o.version, providers: JSON.stringify(o.providers), ip: (o.ip || '').slice(0, 64), at: now(), source: o.source });
    const answered = (locId: string, userId: string, answer: 'granted' | 'later') =>
      db.run(
        `INSERT INTO ai_consent_prompts (location_id, user_id, text_version, answer, shown_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(location_id, user_id) DO UPDATE SET text_version = excluded.text_version, answer = excluded.answer, shown_at = excluded.shown_at`,
        locId,
        userId,
        AI_TRANSFER_TEXT.version,
        answer,
        now(),
      );
    /** Grants for a sub-account and records it (the app's button or the signup box). */
    const grant = (o: { locationId: string; userId: string | null; ip: string; source: 'signup' | 'app' }) => {
      const providers = foreignProviders(o.locationId).map((p) => `${p.label} (${p.country})`);
      save(o.locationId, { allowed: 1, text_version: AI_TRANSFER_TEXT.version }, o.userId);
      log({ ...o, action: 'grant', version: AI_TRANSFER_TEXT.version, providers });
      if (o.userId) answered(o.locationId, o.userId, 'granted');
    };

    /**
     * null = this caller may grant or withdraw for ctx.locationId; else why not. Only a person of the business, signed in: never the
     * operator / an agency admin (also not in support access), an API key, the agent or MCP.
     */
    const grantRight = (ctx: Ctx): null | 'operator' | 'no_settings' | 'not_member' | 'not_session' => {
      const u = ctx.user;
      if (!u || ctx.via !== 'session') return 'not_session';
      if (u.role === 'admin') return process.env.PGHL_AI_CONSENT_ADMIN_GRANT === '1' && process.env.PGHL_CLOUD_MODE !== '1' ? null : 'operator';
      if (!u.locations.includes(ctx.locationId)) return 'not_member';
      if (u.permissions && !grants(u.permissions, 'settings')) return 'no_settings';
      if (process.env.PGHL_CLOUD_MODE === '1') {
        let member: unknown;
        try {
          member = db.get('SELECT 1 AS ok FROM cloud_members m JOIN cloud_locations l ON l.tenant_id = m.tenant_id WHERE m.user_id = ? AND l.location_id = ?', u.id, ctx.locationId);
        } catch {
          member = undefined;
        }
        if (!member) return 'not_member';
      }
      return null;
    };
    const RIGHT_MESSAGE: Record<string, string> = {
      operator: 'Chỉ người của doanh nghiệp mới đồng ý hoặc rút lại được. Nhà vận hành và quản trị viên đại lý không thể quyết định thay khách hàng.',
      no_settings: 'Quản trị viên chưa bật AI cho doanh nghiệp – nhờ quản trị viên bật trong Cài đặt → AI.',
      not_member: 'Chỉ thành viên của doanh nghiệp này mới đồng ý được.',
      not_session: 'Chỉ người đăng nhập trong ứng dụng mới đồng ý được (không qua khóa API, agent hay MCP).',
    };
    const requireRight = (ctx: Ctx) => {
      const no = grantRight(ctx);
      if (no) throw new HttpError(403, RIGHT_MESSAGE[no], { code: 'ai_consent_not_allowed', reason: no });
    };
    const WEEK = 7 * 86400_000;

    /** Providers abroad this sub-account can use now (its own, the agency's and the implicit server keys), named for the screen and the record. */
    const foreignProviders = (locId: string): { provider: string; label: string; country: string }[] => {
      const out = new Map<string, { provider: string; label: string; country: string }>();
      let conns: any[] = [];
      try {
        conns = app.services.aiConnections?.list(locId) ?? [];
      } catch {
        conns = [];
      }
      for (const c of conns) {
        const p = processingOf({ provider: c.provider, baseUrl: c.base_url, options: c.options });
        if (p.where !== 'foreign') continue;
        out.set(c.provider, { provider: c.provider, label: presetById(c.provider)?.label ?? c.provider_label ?? c.provider, country: p.country });
      }
      // The KI-Assistent's built-in default is Claude (Anthropic) whenever a key is set for it.
      if (!out.size) out.set('anthropic', { provider: 'anthropic', label: 'Anthropic (Claude)', country: PROVIDER_PROCESSING.anthropic.country });
      return [...out.values()];
    };

    /** null = the call may go out; else why not (with the processing info). */
    const check = (locId: string, target: TransferTarget): { message: string; processing: ProcessingInfo } | null => {
      const p = processingOf(target);
      if (p.where !== 'foreign' || allowed(locId)) return null;
      const label = target.label || presetById(target.provider)?.label || target.provider;
      return { message: consentRequiredMessage(label, p.country), processing: p };
    };
    const refusal = (message: string) => new HttpError(451, message, { code: 'ai_consent_required', consent_url: CONSENT_PATH });
    /** Throws HTTP 451 when the call would send this sub-account's data abroad without consent. */
    const assert = (locId: string, target: TransferTarget) => {
      const no = check(locId, target);
      if (no) throw refusal(no.message);
    };

    app.services.aiTransfer = {
      allowed,
      check,
      assert,
      /** Cognee and other services with their own processing class. */
      assertWhere: (locId: string, where: 'foreign' | 'domestic' | 'self_hosted', label: string) => {
        if (where === 'foreign' && !allowed(locId)) throw refusal(consentRequiredMessage(label, 'nước ngoài'));
      },
      /** Cloud signup: the data-processing terms, recorded like a grant (modules/cloud-signup.ts). */
      recordDpTerms: (o: { locationId: string; userId: string | null; ip: string }) => log({ ...o, action: 'dp_terms', version: DP_TERMS_TEXT.version, providers: [], source: 'signup' }),
    };

    // --- AI notice on messages (once per conversation thread) ----------------------------------------------------------
    const brand = () => (app.services.brandName?.() as string | undefined) ?? 'AI Funnel';
    const bizName = (locId: string) => app.location(locId)?.name || brand();
    const textFor = (locId: string) => {
      const r = row(locId);
      return r?.disclosure_variant === OWN_DISCLOSURE && r.disclosure_text ? r.disclosure_text : disclosureText(r?.disclosure_variant ?? 0, bizName(locId));
    };
    const convOf = (locId: string, o: { conversationId?: string | null; contactId?: string | null }): string | undefined =>
      o.conversationId || (o.contactId ? db.get<{ id: string }>('SELECT id FROM conversations WHERE location_id = ? AND contact_id = ?', locId, o.contactId)?.id : undefined);
    /**
     * Does the next automatic AI message of this thread need the sentence? Yes for the first one, after DISCLOSURE_SILENCE_DAYS without an
     * AI message, and after a person wrote in the thread since the last AI message (a hand-over; the AI takes over again).
     */
    const due = (locId: string, o: { conversationId?: string | null; contactId?: string | null; channel: string }): boolean => {
      const conv = convOf(locId, o);
      if (!conv) return true;
      const t = db.get<{ disclosed_at: string | null; last_ai_at: string | null }>('SELECT disclosed_at, last_ai_at FROM ai_disclosure_threads WHERE conversation_id = ? AND channel = ? AND location_id = ?', conv, o.channel, locId);
      if (!t?.disclosed_at || !t.last_ai_at) return true;
      if (Date.now() - Date.parse(t.last_ai_at) > DISCLOSURE_SILENCE_DAYS * 86400_000) return true;
      const human = db.get(
        `SELECT id FROM messages WHERE conversation_id = ? AND channel = ? AND direction = 'out' AND ai_generated = 0 AND status NOT IN ('draft', 'failed') AND created_at > ? LIMIT 1`,
        conv,
        o.channel,
        t.last_ai_at,
      );
      return !!human;
    };
    app.services.aiDisclosure = {
      text: textFor,
      due,
      /**
       * The body of an automatic AI message: with the sentence in front when the thread needs it (`first` decides when the caller already
       * asked `due`), the chat always with its 🤖 marker.
       */
      apply: (locId: string, body: string, o: { channel: string; isHtml?: boolean; conversationId?: string | null; contactId?: string | null; first?: boolean }) => {
        const first = o.first ?? due(locId, o);
        if (first) return withAiDisclosure(body, { channel: o.channel, isHtml: o.isHtml, text: textFor(locId) });
        return o.channel === 'chat' && !body.trimStart().startsWith('🤖') ? `🤖 ${body}` : body;
      },
      has: hasDisclosure,
      /** Sender name of automatic AI e-mails: "{business} (Trợ lý AI)". */
      senderName: (locId: string) => {
        const email = (app.location(locId)?.settings as { email?: { fromName?: string } } | undefined)?.email;
        return aiSenderName(email?.fromName || bizName(locId));
      },
      /** Marks a stored message as sent by an AI on its own (proof for an inspection) and moves the thread's state on. */
      mark: (locId: string, messageId: string | null | undefined) => {
        if (!messageId) return;
        db.run('UPDATE messages SET ai_generated = 1 WHERE id = ? AND location_id = ?', messageId, locId);
        const m = db.get<{ conversation_id: string | null; channel: string; status: string; body: string; created_at: string }>('SELECT conversation_id, channel, status, body, created_at FROM messages WHERE id = ? AND location_id = ?', messageId, locId);
        if (!m?.conversation_id || m.status === 'failed') return;
        const disclosed = hasDisclosure(m.body, textFor(locId)) ? m.created_at : null;
        db.run(
          `INSERT INTO ai_disclosure_threads (conversation_id, channel, location_id, disclosed_at, last_ai_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(conversation_id, channel) DO UPDATE SET last_ai_at = excluded.last_ai_at, disclosed_at = COALESCE(excluded.disclosed_at, ai_disclosure_threads.disclosed_at)`,
          m.conversation_id,
          m.channel,
          locId,
          disclosed,
          m.created_at,
        );
      },
      /** An AI draft a person reviewed and sent: recorded only, no notice. */
      assisted: (locId: string, messageId: string | null | undefined) => {
        if (messageId) db.run('UPDATE messages SET ai_assisted = 1 WHERE id = ? AND location_id = ? AND ai_generated = 0', messageId, locId);
      },
    };

    // --- routes (all on ctx.locationId) ---------------------------------------------------------------------------------
    /** The one-time question for this person: 'first' (no consent yet, never asked), 'version' (consent to an older text), or null. */
    const promptFor = (ctx: Ctx): { prompt: 'first' | 'version' | null; reask_due: boolean } => {
      if (grantRight(ctx) || !ctx.user) return { prompt: null, reask_due: false };
      const r = row(ctx.locationId);
      const p = db.get<{ text_version: string; answer: string; shown_at: string }>('SELECT text_version, answer, shown_at FROM ai_consent_prompts WHERE location_id = ? AND user_id = ?', ctx.locationId, ctx.user.id);
      if (!allowed(ctx.locationId)) return { prompt: p ? null : 'first', reask_due: !!p && Date.now() - Date.parse(p.shown_at) >= WEEK };
      if (r?.allowed === 1 && r.text_version !== AI_TRANSFER_TEXT.version) return { prompt: p?.text_version === AI_TRANSFER_TEXT.version ? null : 'version', reask_due: false };
      return { prompt: null, reask_due: false };
    };
    const userName = (uid: string | null) => (uid ? (db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', uid)?.name ?? '') : '');
    const state = (ctx: Ctx) => {
      const r = row(ctx.locationId);
      const lang = disclosureLang();
      const on = allowed(ctx.locationId);
      const decided = !!r && r.allowed !== null;
      const last = on && decided ? db.get<any>(`SELECT user_id, text_version, at, source FROM ai_consent_log WHERE location_id = ? AND action = 'grant' ORDER BY at DESC LIMIT 1`, ctx.locationId) : undefined;
      const right = grantRight(ctx);
      return {
        allowed: on,
        decided,
        default_allowed: defaultAllowed(),
        accepted_version: r?.text_version ?? '',
        current_version: AI_TRANSFER_TEXT.version,
        outdated: on && decided && (r?.text_version ?? '') !== AI_TRANSFER_TEXT.version,
        granted: last ? { at: last.at, by: userName(last.user_id), source: last.source === 'signup' ? 'signup' : 'app', version: last.text_version } : null,
        can_grant: right === null,
        cannot: right,
        cannot_message: right ? RIGHT_MESSAGE[right] : '',
        ...promptFor(ctx),
        text: AI_TRANSFER_TEXT,
        providers: foreignProviders(ctx.locationId),
        subprocessors_url: SUBPROCESSORS_PATH,
        disclosure: {
          variant: r?.disclosure_variant ?? 0,
          own: r?.disclosure_text ?? '',
          options: DISCLOSURE_VARIANTS[lang].map((_, i) => disclosureText(i, bizName(ctx.locationId), lang)),
        },
        log: db
          .all<any>('SELECT id, user_id, action, text_version, providers, at, source FROM ai_consent_log WHERE location_id = ? ORDER BY at DESC LIMIT 20', ctx.locationId)
          .map((l) => ({ ...l, providers: JSON.parse(l.providers || '[]'), user_name: userName(l.user_id) })),
      };
    };
    router.get('/api/ai-consent', 'location', (ctx) => state(ctx));

    router.post('/api/ai-consent/grant', 'location', (ctx) => {
      requireRight(ctx);
      const b = ctx.body ?? {};
      if (b.confirm !== true) throw bad('Hãy đánh dấu ô xác nhận trước khi đồng ý.');
      if (b.text_version !== AI_TRANSFER_TEXT.version) throw new HttpError(409, 'Văn bản đồng ý vừa được cập nhật – hãy tải lại trang và đọc lại.');
      grant({ locationId: ctx.locationId, userId: ctx.user!.id, ip: ctx.ip, source: 'app' });
      app.services.audit?.({ ctx, action: 'ai_consent.grant', summary: `Đồng ý gửi dữ liệu tới AI nước ngoài (${AI_TRANSFER_TEXT.version})`, locationId: ctx.locationId });
      return state(ctx);
    });

    /** "Để sau" in the one-time question: foreign AI stays as it is; asked again only on AI use, at most once every 7 days. */
    router.post('/api/ai-consent/later', 'location', (ctx) => {
      requireRight(ctx);
      answered(ctx.locationId, ctx.user!.id, 'later');
      return state(ctx);
    });

    router.post('/api/ai-consent/withdraw', 'location', (ctx) => {
      requireRight(ctx);
      save(ctx.locationId, { allowed: 0 }, ctx.user!.id);
      log({ locationId: ctx.locationId, userId: ctx.user!.id, action: 'withdraw', version: row(ctx.locationId)?.text_version || AI_TRANSFER_TEXT.version, providers: [], ip: ctx.ip, source: 'app' });
      app.services.audit?.({ ctx, action: 'ai_consent.withdraw', summary: 'Rút lại đồng ý gửi dữ liệu tới AI nước ngoài', locationId: ctx.locationId });
      return state(ctx);
    });

    /** The wording of the AI notice – one of the safe variants or an own sentence that names the AI, never "none". */
    router.put('/api/ai-consent/disclosure', 'location', (ctx) => {
      if (ctx.body?.text !== undefined) {
        const text = String(ctx.body.text ?? '').replace(/\s+/g, ' ').trim();
        const problem = ownDisclosureProblem(text);
        if (problem) throw bad(problem);
        save(ctx.locationId, { disclosure_variant: OWN_DISCLOSURE, disclosure_text: text }, ctx.user?.id ?? null);
        return state(ctx);
      }
      const v = Number(ctx.body?.variant);
      if (!Number.isInteger(v) || v !== clampVariant(v)) throw bad('Chỉ chọn được một trong các câu có sẵn.');
      save(ctx.locationId, { disclosure_variant: v }, ctx.user?.id ?? null);
      return state(ctx);
    });

    // --- public sub-processor list (signup box, consent screen, /license) ---------------------------------------------
    router.get('/api/public/subprocessors', 'public', () => ({ version: AI_TRANSFER_TEXT.version, subprocessors: subprocessors(), integrations: DP_TERMS_TEXT.integrations, email: DP_TERMS_TEXT.email, email_senders: Object.values(EMAIL_SENDERS) }));
    router.get(SUBPROCESSORS_PATH, 'public', () => html(subprocessorsPage({ brand: brand(), list: subprocessors(), integrations: DP_TERMS_TEXT.integrations, email: DP_TERMS_TEXT.email, emailSenders: Object.values(EMAIL_SENDERS), version: AI_TRANSFER_TEXT.version })));
  },
};
