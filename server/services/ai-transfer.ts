import { isIP } from 'node:net';
import { viActive } from '../i18n/vi.js';
import { isPrivateIp } from './net.js';
import type { MailProvider } from './email-providers.js';

/**
 * AI Funnel – consent for sending data to AI providers outside Vietnam (research/compliance/bao-cao-tuan-thu-vn.md §2.1).
 *
 * The owner chose the consent route instead of a pseudonymisation layer: a sub-account (`location_id`) may only send data to a
 * provider that processes it abroad after someone with the area "settings" agreed on its behalf (modules/ai-consent.ts). Providers
 * that run in Vietnam or on the operator's own machines stay usable without it.
 *
 * Pure data and helpers – no database: where a provider processes data, the legal text (one constant with a version id, so a lawyer
 * can replace it), and the rule for the default.
 *
 * NOT LEGAL ADVICE. The text below was written by the developers as a placeholder for a lawyer's wording (cần luật sư xác nhận).
 */

/** Where a provider processes the data it gets. */
export type Processing = 'foreign' | 'domestic' | 'self_hosted';

export interface ProcessingInfo {
  where: Processing;
  /** Country or region in Vietnamese, for the consent screen. */
  country: string;
}

/**
 * Explicit classification of every preset (services/ai-presets.ts, ai-presets-extra.ts) – nothing is guessed from the URL except for
 * the presets meant to run on the operator's own machines. A provider missing here counts as abroad.
 */
export const PROVIDER_PROCESSING: Record<string, ProcessingInfo> = {
  openai: { where: 'foreign', country: 'Hoa Kỳ' },
  anthropic: { where: 'foreign', country: 'Hoa Kỳ' },
  gemini: { where: 'foreign', country: 'Hoa Kỳ' },
  openrouter: { where: 'foreign', country: 'Hoa Kỳ' },
  groq: { where: 'foreign', country: 'Hoa Kỳ' },
  together: { where: 'foreign', country: 'Hoa Kỳ' },
  fireworks: { where: 'foreign', country: 'Hoa Kỳ' },
  deepseek: { where: 'foreign', country: 'Trung Quốc' },
  mistral: { where: 'foreign', country: 'Pháp (EU) / toàn cầu' },
  mistral_eu: { where: 'foreign', country: 'EU' },
  xai: { where: 'foreign', country: 'Hoa Kỳ' },
  perplexity: { where: 'foreign', country: 'Hoa Kỳ' },
  cerebras: { where: 'foreign', country: 'Hoa Kỳ' },
  huggingface: { where: 'foreign', country: 'Hoa Kỳ' },
  azure: { where: 'foreign', country: 'theo vùng Azure (nước ngoài)' },
  requesty: { where: 'foreign', country: 'nước ngoài' },
  vercel: { where: 'foreign', country: 'Hoa Kỳ' },
  cloudflare: { where: 'foreign', country: 'Hoa Kỳ' },
  nebius: { where: 'foreign', country: 'EU' },
  novita: { where: 'foreign', country: 'Hoa Kỳ' },
  hyperbolic: { where: 'foreign', country: 'Hoa Kỳ' },
  sambanova: { where: 'foreign', country: 'Hoa Kỳ' },
  featherless: { where: 'foreign', country: 'Hoa Kỳ' },
  venice: { where: 'foreign', country: 'Hoa Kỳ' },
  moonshot: { where: 'foreign', country: 'Trung Quốc' },
  zai: { where: 'foreign', country: 'Trung Quốc' },
  qwen: { where: 'foreign', country: 'Trung Quốc / Singapore' },
  minimax: { where: 'foreign', country: 'Trung Quốc' },
  cohere: { where: 'foreign', country: 'Canada / Hoa Kỳ' },
  ai21: { where: 'foreign', country: 'Israel / Hoa Kỳ' },
  kie_llm: { where: 'foreign', country: 'nước ngoài' },
  ionos: { where: 'foreign', country: 'Đức (EU)' },
  stackit: { where: 'foreign', country: 'Đức (EU)' },
  ovh: { where: 'foreign', country: 'Pháp (EU)' },
  scaleway: { where: 'foreign', country: 'Pháp (EU)' },
  fal: { where: 'foreign', country: 'Hoa Kỳ' },
  kie: { where: 'foreign', country: 'nước ngoài' },
  replicate: { where: 'foreign', country: 'Hoa Kỳ' },
  stability: { where: 'foreign', country: 'Anh' },
  elevenlabs: { where: 'foreign', country: 'Hoa Kỳ' },
  runway: { where: 'foreign', country: 'Hoa Kỳ' },
  luma: { where: 'foreign', country: 'Hoa Kỳ' },
  deepgram: { where: 'foreign', country: 'Hoa Kỳ' },
  cartesia: { where: 'foreign', country: 'Hoa Kỳ' },
  assemblyai: { where: 'foreign', country: 'Hoa Kỳ' },
  azure_speech: { where: 'foreign', country: 'theo vùng Azure (nước ngoài)' },
  google_speech: { where: 'foreign', country: 'Hoa Kỳ' },
  // The person's own ChatGPT sign-in (modules/ai-subscriptions.ts).
  chatgpt_plan: { where: 'foreign', country: 'Hoa Kỳ' },
  // Presets for the operator's own machines: self-hosted only while the address really is a private/loopback one (see processingOf).
  ollama: { where: 'self_hosted', country: 'máy chủ riêng' },
  lmstudio: { where: 'self_hosted', country: 'máy chủ riêng' },
  litellm: { where: 'self_hosted', country: 'máy chủ riêng' },
  speech_local: { where: 'self_hosted', country: 'máy chủ riêng' },
  // Composio (built-in tool connector, modules/composio*.ts): on the sub-processor list. Tools a business connects itself through it or
  // through its own MCP servers are the business's own instruction (processor clause, DP_TERMS_TEXT.integrations) – no extra gate.
  composio: { where: 'foreign', country: 'Hoa Kỳ' },
  // Any server – abroad until an agency admin marks the connection "trong nước / tự host".
  custom: { where: 'foreign', country: 'không rõ (chưa đánh dấu)' },
  custom_http: { where: 'foreign', country: 'không rõ (chưa đánh dấu)' },
};

/**
 * The company behind each provider abroad, for the public sub-processor list (/legal/subprocessors). Derived from PROVIDER_PROCESSING so a
 * new foreign preset shows up there by itself (its id stands in until a name is added here).
 */
const VENDOR: Record<string, string> = {
  openai: 'OpenAI', chatgpt_plan: 'OpenAI', anthropic: 'Anthropic', gemini: 'Google', google_speech: 'Google', openrouter: 'OpenRouter', groq: 'Groq',
  together: 'Together AI', fireworks: 'Fireworks AI', deepseek: 'DeepSeek', mistral: 'Mistral AI', mistral_eu: 'Mistral AI', xai: 'xAI',
  perplexity: 'Perplexity', cerebras: 'Cerebras', huggingface: 'Hugging Face', azure: 'Microsoft (Azure)', azure_speech: 'Microsoft (Azure)',
  requesty: 'Requesty', vercel: 'Vercel', cloudflare: 'Cloudflare', nebius: 'Nebius', novita: 'Novita AI', hyperbolic: 'Hyperbolic',
  sambanova: 'SambaNova', featherless: 'Featherless', venice: 'Venice AI', moonshot: 'Moonshot AI', zai: 'Z.ai (Zhipu)', qwen: 'Alibaba Cloud (Qwen)',
  minimax: 'MiniMax', cohere: 'Cohere', ai21: 'AI21 Labs', kie_llm: 'Kie.ai', kie: 'Kie.ai', ionos: 'IONOS', stackit: 'STACKIT', ovh: 'OVHcloud',
  scaleway: 'Scaleway', fal: 'fal.ai', replicate: 'Replicate', stability: 'Stability AI', elevenlabs: 'ElevenLabs', runway: 'Runway', luma: 'Luma AI',
  deepgram: 'Deepgram', cartesia: 'Cartesia', assemblyai: 'AssemblyAI', composio: 'Composio',
};
/** Always named first – the providers the product uses by default. */
const LEADING = ['Anthropic', 'OpenAI', 'Google', 'Composio'];

export interface Subprocessor {
  name: string;
  country: string;
  /** Provider ids of the catalogue behind this entry. */
  providers: string[];
}
/** Every provider abroad the code can call, one entry per company (custom connections are the business's own choice and not listed). */
export function subprocessors(): Subprocessor[] {
  const by = new Map<string, Subprocessor>();
  for (const [id, p] of Object.entries(PROVIDER_PROCESSING)) {
    if (p.where !== 'foreign' || id === 'custom' || id === 'custom_http') continue;
    const name = VENDOR[id] ?? id;
    const cur = by.get(name);
    if (cur) {
      cur.providers.push(id);
      if (!cur.country.split(' / ').includes(p.country)) cur.country = `${cur.country} / ${p.country}`;
    } else by.set(name, { name, country: p.country, providers: [id] });
  }
  const rank = (n: string) => (LEADING.includes(n) ? LEADING.indexOf(n) : LEADING.length);
  return [...by.values()].sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
}
/** Public page with the list (modules/ai-consent.ts). */
export const SUBPROCESSORS_PATH = '/legal/subprocessors';

/** Cognee (knowledge memory) runs its own LLM and embeddings: abroad unless the operator says otherwise (PGHL_COGNEE_PROCESSING=domestic). */
export const cogneeProcessing = (env: NodeJS.ProcessEnv = process.env): Processing => (['domestic', 'self_hosted'].includes(String(env.PGHL_COGNEE_PROCESSING ?? '').trim()) ? 'domestic' : 'foreign');

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return '';
  }
};
/** Loopback / private network address (Ollama on the same machine or in the operator's LAN). Names other than localhost do not count. */
export const isLocalAddress = (url: string): boolean => {
  const h = hostOf(url);
  if (!h) return false;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) return true;
  return isIP(h) ? isPrivateIp(h) : false;
};

/**
 * Where one connection processes data: the preset's class, except
 * - a connection an agency admin marked "trong nước / tự host" (`options.processing = 'domestic'`) is domestic;
 * - a self-hosted preset pointing at a public address counts as abroad (a preset is no proof of where a server stands).
 */
export function processingOf(target: { provider: string; baseUrl?: string; options?: { processing?: string } | null }): ProcessingInfo {
  if (target.options?.processing === 'domestic') return { where: 'domestic', country: 'Việt Nam / tự host (đã đánh dấu)' };
  const known = PROVIDER_PROCESSING[target.provider] ?? { where: 'foreign' as const, country: 'nước ngoài' };
  if (known.where === 'self_hosted' && target.baseUrl && !isLocalAddress(target.baseUrl)) return { where: 'foreign', country: 'không rõ (địa chỉ công khai)' };
  return known;
}

// --- default -------------------------------------------------------------------------------------------------------

/**
 * Vietnamese compliance mode: on for an instance in Vietnamese (every production server – see server/i18n/vi.ts) unless
 * PGHL_VN_COMPLIANCE=0; PGHL_VN_COMPLIANCE=1 forces it (tests of this feature run with the German texts of upstream).
 */
export const vnCompliance = (env: NodeJS.ProcessEnv = process.env): boolean => {
  const v = String(env.PGHL_VN_COMPLIANCE ?? '').trim();
  if (v === '1') return true;
  if (v === '0') return false;
  return viActive();
};

/**
 * Whether a sub-account without a recorded decision may send data abroad.
 * - Cloud mode (PGHL_CLOUD_MODE=1) or Vietnamese compliance mode: NO – someone has to agree first.
 * - A self-hosted German/upstream install (the upstream tests): yes, as before this feature.
 * PGHL_AI_CONSENT_DEFAULT=on|off overrides both (documented in docs/ai-consent.md).
 */
export function defaultAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  const o = String(env.PGHL_AI_CONSENT_DEFAULT ?? '').trim().toLowerCase();
  if (o === 'on') return true;
  if (o === 'off') return false;
  return !(env.PGHL_CLOUD_MODE === '1' || vnCompliance(env));
}

// --- legal text (one place, versioned) ----------------------------------------------------------------------------

/**
 * The text shown on the consent screen and stored by version with every grant/withdrawal. Change the wording → raise the version:
 * old records keep pointing at the version they agreed to. PLACEHOLDER – to be replaced by a lawyer's text (cần luật sư xác nhận).
 */
export const AI_TRANSFER_TEXT = {
  version: 'vn-ai-transfer-2026-12-v2',
  title: 'Cho phép gửi dữ liệu tới nhà cung cấp AI ở nước ngoài',
  /** The short form of the consent (sent with the text to the app; the forms use `confirm`). Not asked at cloud signup. */
  checkbox: 'Tôi đồng ý cho AI Funnel xử lý dữ liệu bằng AI, bao gồm gửi tới các nhà cung cấp ở nước ngoài trong danh sách bên xử lý phụ.',
  intro: 'Một số tính năng AI chạy trên máy chủ của nhà cung cấp đặt ở nước ngoài. Khi bật, dữ liệu dưới đây của doanh nghiệp bạn có thể được gửi ra khỏi Việt Nam để xử lý.',
  data: ['Tên khách hàng và người liên hệ', 'Số điện thoại và email', 'Nội dung tin nhắn và cuộc gọi (bản ghi, bản chép lời)', 'Tài liệu, ảnh và chứng từ bạn đưa cho AI'],
  purpose: 'Chỉ để AI soạn, tóm tắt, trả lời, chép lời và phân tích theo yêu cầu của bạn. Nhà cung cấp xử lý thay bạn; AI Funnel không bán dữ liệu này.',
  withdraw: 'Bạn có thể rút lại bất cứ lúc nào trong Cài đặt → AI. Rút lại có hiệu lực ngay: từ lúc đó AI ở nước ngoài bị chặn, chỉ AI trong nước hoặc tự host còn chạy.',
  confirm: 'Tôi đồng ý thay mặt doanh nghiệp và xác nhận doanh nghiệp đã có sự đồng ý của chính khách hàng mình cho việc xử lý này.',
  without: 'Nếu chưa đồng ý, tài khoản vẫn dùng bình thường; chỉ các tính năng AI ở nước ngoài tạm tắt.',
  lawyer: 'Văn bản mẫu, chưa được luật sư xác nhận.',
  /**
   * Earlier versions whose consent no longer counts (a material change: more data, a new purpose). Empty = a consent given to an older
   * version stays valid; the people who may grant are asked once to confirm the new text (modules/ai-consent.ts, docs/ai-consent.md).
   */
  void_versions: [] as readonly string[],
} as const;

/** Data-processing terms ticked at cloud signup (modules/cloud-signup.ts) – same rules as above: one constant, one version. */
export const DP_TERMS_TEXT = {
  version: 'vn-dp-terms-2026-12-v3',
  label: 'Tôi xác nhận: doanh nghiệp của tôi là bên kiểm soát dữ liệu, AI Funnel là bên xử lý dữ liệu thay doanh nghiệp, và doanh nghiệp đã có sự đồng ý của khách hàng cuối cho việc xử lý dữ liệu của họ, kể cả việc gửi email qua nhà cung cấp gửi email ở nước ngoài.',
  /** The same confirmation as one sentence, appended to the single legal box of the signup form (services/cloud-pages.ts). */
  short: `Tôi xác nhận doanh nghiệp là bên kiểm soát dữ liệu và đã có sự đồng ý của khách hàng; AI Funnel xử lý dữ liệu thay doanh nghiệp, email được gửi qua nhà cung cấp gửi email ở nước ngoài (danh sách tại ${SUBPROCESSORS_PATH}).`,
  /** Processor clause on integrations the business connects itself (shown under the box and in the data-processing agreement). */
  integrations:
    'Các tích hợp do doanh nghiệp tự kết nối (máy chủ MCP, Composio, webhook hoặc tích hợp riêng) là lựa chọn và trách nhiệm của doanh nghiệp; AI Funnel chỉ chuyển dữ liệu tới đó theo chỉ dẫn của doanh nghiệp.',
  /** Processor clause on mail delivery (system mail and the business's own mail), shown with EMAIL_SENDERS on /legal/subprocessors. */
  email:
    'Email hệ thống (xác nhận tài khoản, đặt lại mật khẩu, thông báo) và email doanh nghiệp gửi cho khách hàng được chuyển qua nhà cung cấp gửi email. Dữ liệu chuyển đi gồm địa chỉ email, tên người nhận và nội dung thư; nhà cung cấp chỉ dùng để chuyển thư và báo trạng thái gửi, không dùng cho mục đích khác. Danh sách khách hàng và dữ liệu chính vẫn lưu trên máy chủ của AI Funnel.',
} as const;

/** Mail delivery services the code can send through (services/email-providers.ts), for the public sub-processor list. */
export const EMAIL_SENDERS: Record<MailProvider | 'smtp', { name: string; country: string }> = {
  resend: { name: 'Resend', country: 'Hoa Kỳ' },
  postmark: { name: 'Postmark (ActiveCampaign)', country: 'Hoa Kỳ' },
  ses: { name: 'Amazon SES (Amazon Web Services)', country: 'theo vùng AWS được chọn (nước ngoài)' },
  brevo: { name: 'Brevo', country: 'Pháp (EU)' },
  mailgun: { name: 'Mailgun (Sinch)', country: 'Hoa Kỳ hoặc EU, theo vùng được chọn' },
  smtp: { name: 'Máy chủ SMTP do doanh nghiệp tự cấu hình', country: 'theo máy chủ doanh nghiệp chọn' },
};

/** The consent screen's address inside the app. */
export const CONSENT_PATH = '/app/settings/ai-consent';

/** The answer when a call abroad is refused (HTTP 451 with `code: 'ai_consent_required'`). */
export const consentRequiredMessage = (label: string, country: string) =>
  `Chưa được phép gửi dữ liệu tới ${label} (xử lý tại ${country}). Người quản trị cần bật “${AI_TRANSFER_TEXT.title}” trong Cài đặt → AI → Gửi dữ liệu cho AI nước ngoài (${CONSENT_PATH}), hoặc dùng nhà cung cấp AI trong nước / tự host.`;
