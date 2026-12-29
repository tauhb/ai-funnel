import { viActive } from '../i18n/vi.js';

/**
 * AI Funnel – the AI notice on messages an AI sends on its own (research/compliance/bao-cao-tuan-thu-vn.md §2.3, owner's decision of
 * 12/2026: the lighter route).
 *
 * - Only messages an AI sends WITHOUT a person approving them (agent auto-replies, the website chat bot, AI workflow steps that send).
 *   What a person sends – also an AI draft the person reviewed, or a campaign a person scheduled – carries nothing.
 * - Once per conversation thread (contact + channel): the first automatic AI message starts with one sentence; it comes back after 30 days
 *   without an AI message in the thread or after a person wrote in the thread and the AI takes over again (modules/ai-consent.ts keeps
 *   the state per thread).
 * - Identity on the channel itself: the chat widget shows a "Trợ lý AI" badge, automatic AI e-mails go out as "{business} (Trợ lý AI)".
 * - A sub-account picks one of the safe wordings below or writes its own sentence, which has to say "AI" (ownDisclosureProblem) – it cannot
 *   switch the notice off.
 * The wording still has to be checked against the guidance to the law on artificial intelligence (cần luật sư xác nhận).
 */

/** Safe wordings a sub-account may choose from (index = stored choice). Vietnamese on a Vietnamese instance, German otherwise. */
export const DISCLOSURE_VARIANTS = {
  vi: ['Đây là trợ lý AI của {brand}.', 'Xin chào, mình là trợ lý AI của {brand}.', 'Tin nhắn này do trợ lý AI của {brand} tự động trả lời.'],
  de: ['Hier schreibt der KI-Assistent von {brand}.', 'Hallo, hier ist der KI-Assistent von {brand}.', 'Diese Nachricht beantwortet der KI-Assistent von {brand} automatisch.'],
} as const;

/** Wordings of wave 1 (12/2026) – still recognised so a retry never doubles the notice. */
const OLD = ['Tin nhắn do trợ lý AI soạn.', 'Tin nhắn này được trợ lý AI tự động soạn và gửi.', 'Trả lời tự động bởi trợ lý AI của', 'Diese Nachricht wurde von einem KI-Assistenten verfasst.', 'Diese Nachricht wurde automatisch von einem KI-Assistenten verfasst und gesendet.', 'Automatische Antwort des KI-Assistenten von'];

/** The conversation thread needs the sentence again after this long without an AI message. */
export const DISCLOSURE_SILENCE_DAYS = 30;

export const disclosureLang = (): 'vi' | 'de' => (viActive() || process.env.PGHL_VN_COMPLIANCE === '1' ? 'vi' : 'de');

export const clampVariant = (v: unknown): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n < DISCLOSURE_VARIANTS.vi.length ? n : 0;
};

export function disclosureText(variant = 0, brand = 'AI Funnel', lang = disclosureLang()): string {
  return DISCLOSURE_VARIANTS[lang][clampVariant(variant)].replace('{brand}', brand.trim() || 'AI Funnel');
}

/** The stored choice of a sub-account that wrote its own sentence. */
export const OWN_DISCLOSURE = -1;
export const OWN_DISCLOSURE_MAX = 160;

/** Why an own sentence may not be used, or null: it has to name the AI plainly, and may not deny it ("không phải AI"). */
export function ownDisclosureProblem(text: string): string | null {
  if (!text) return 'Hãy viết câu giới thiệu.';
  if (text.length > OWN_DISCLOSURE_MAX) return `Câu giới thiệu dài tối đa ${OWN_DISCLOSURE_MAX} ký tự.`;
  // Case-sensitive on purpose: Vietnamese "ai" (who) must not count as "AI".
  if (!/(?<![\p{L}\p{N}])(AI|KI|trí tuệ nhân tạo|Trí tuệ nhân tạo)(?![\p{L}\p{N}])/u.test(text)) return 'Câu cần có chữ “AI” để khách biết mình không nói với người.';
  if (/(không phải|chẳng phải|đâu phải|kein|nicht|\bnot\b)/iu.test(text)) return 'Câu cần nói rõ đây là AI, không dùng cách nói phủ định.';
  return null;
}

/** Sender name of automatic AI e-mails: "{business} (Trợ lý AI)". */
export const aiSenderName = (name: string, lang = disclosureLang()): string => {
  const tag = lang === 'vi' ? '(Trợ lý AI)' : '(KI-Assistent)';
  const n = name.trim();
  return n.includes(tag) ? n : `${n || 'AI Funnel'} ${tag}`;
};

/** The badge in the website chat's header while the AI answers (modules/livechat.ts). */
export const aiBadgeLabel = (lang = disclosureLang()): string => (lang === 'vi' ? 'Trợ lý AI' : 'KI-Assistent');

/** Every wording in every language – to see whether a text already carries the notice (idempotent, also after a retry). */
const ALL = [...DISCLOSURE_VARIANTS.vi, ...DISCLOSURE_VARIANTS.de].map((s) => s.split('{brand}')[0].trim()).concat(OLD);
export const hasDisclosure = (body: string, own = ''): boolean => ALL.some((s) => body.includes(s)) || (!!own && (body.includes(own) || body.includes(escapeHtml(own))));

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The body with the sentence in front: the live chat keeps its 🤖 marker (the widget and the inbox show the assistant's bubble by it),
 * an HTML mail gets a small first paragraph, every other text a first line.
 */
export function withAiDisclosure(body: string, o: { channel: string; isHtml?: boolean; text: string }): string {
  if (hasDisclosure(body, o.text)) return body;
  if (o.channel === 'chat') {
    const rest = body.trimStart().replace(/^🤖\s*/u, '');
    return `🤖 ${o.text}\n${rest}`;
  }
  if (o.isHtml) {
    const p = `<p style="margin:0 0 12px;font-size:13px;color:#6b7280">${escapeHtml(o.text)}</p>`;
    return /<body[^>]*>/i.test(body) ? body.replace(/<body[^>]*>/i, (m) => `${m}${p}`) : `${p}${body}`;
  }
  return `${o.text}\n\n${body.replace(/^\s+/, '')}`;
}

/**
 * How an outgoing message relates to AI, from the request that sends it:
 * - 'auto': an AI sends it without a person approving the text (the agent's own tool call, `ai_generated: true` from an API client) →
 *   the notice rules apply;
 * - 'assisted': a person approved the AI's text (agent confirmation / Freigabe, `ai_assisted: true`) → recorded only;
 * - null: a person's message.
 */
export function aiSendKind(ctx: { via?: string; aiReviewed?: boolean; body?: any }): 'auto' | 'assisted' | null {
  if (ctx.body?.ai_generated === true) return 'auto';
  if (ctx.via === 'agent') return ctx.aiReviewed ? 'assisted' : 'auto';
  return ctx.body?.ai_assisted === true ? 'assisted' : null;
}

// --- voice ---------------------------------------------------------------------------------------------------------

/** Words that already say "an AI / a digital assistant is speaking" in a greeting. */
// Case-sensitive on purpose: Vietnamese "ai" (who) must not count as "AI".
const VOICE_AI = /(trợ lý AI|[Tt]rí tuệ nhân tạo|\bAI\b|\bKI\b|KI-Assistent|digitalen? Assistent|virtuelle[rn]? Assistent|[Vv]irtual assistant)/;

export const voiceDisclosure = (lang = disclosureLang()) => (lang === 'vi' ? 'Đây là trợ lý AI của {{location.name}}.' : 'Hier spricht der KI-Assistent von {{location.name}}.');

/** A greeting that always says an AI is speaking: a custom greeting without it gets the sentence in front (it cannot be removed). */
export function ensureVoiceDisclosure(greeting: string, lang = disclosureLang()): string {
  const g = greeting.trim();
  if (!g) return voiceDisclosure(lang);
  return VOICE_AI.test(g) ? g : `${voiceDisclosure(lang)} ${g}`;
}
