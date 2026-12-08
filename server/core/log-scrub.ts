import { inspect } from 'node:util';

/**
 * AI Funnel (#16, research/compliance/bao-cao-tuan-thu-vn.md §3.2b): error logs must not carry personal data or secrets.
 * An upstream error message often quotes what was sent (an e-mail address, a phone number, a token in a URL). Before an
 * error is written to the log (500 handler, background jobs, unhandled rejections) it goes through `scrub`.
 */
const RULES: [RegExp, string][] = [
  // Authorization headers and bearer tokens
  [/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [đã ẩn]'],
  // key=value / "key": "value" for credentials
  [/((?:pass(?:word|wd)?|secret|token|api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|client[_-]?secret|authorization|auth|cookie|session|private[_-]?key|otp|totp)["']?\s*[:=]\s*["']?)([^\s"'&,;}]{3,})/gi, '$1[đã ẩn]'],
  // JWTs
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, '[jwt đã ẩn]'],
  // Well-known key prefixes (Stripe, OpenAI/Anthropic, GitHub, Slack, Google)
  [/\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}|\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bxox[abpr]-[A-Za-z0-9-]{10,}|\bAIza[A-Za-z0-9_-]{30,}/g, '[khóa đã ẩn]'],
  // E-mail addresses
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  // Vietnamese phone numbers (0xx / +84 / 84, mobile and landline, with spaces, dots or dashes)
  [/(?<![\w])(?:\+?84|0)[\s.-]?(?:\d[\s.-]?){8,9}\d?(?![\w])/g, '[sđt]'],
  // Other international numbers (+ and 8–15 digits)
  [/(?<![\w])\+\d[\d\s.-]{7,17}\d(?![\w])/g, '[sđt]'],
  // Long hex / base64 strings (keys, signatures)
  // (mixed case + digits, no '/', so file paths in stack traces stay readable)
  [/\b[A-Fa-f0-9]{40,}\b|\b(?=[A-Za-z0-9+_-]*\d)(?=[A-Za-z0-9+_-]*[A-Z])(?=[A-Za-z0-9+_-]*[a-z])[A-Za-z0-9+_-]{40,}={0,2}/g, '[chuỗi dài đã ẩn]'],
];

export function scrub(text: string): string {
  let s = text;
  for (const [re, to] of RULES) s = s.replace(re, to);
  return s;
}

/** An error (or anything thrown) as one scrubbed string – message, stack and cause. */
export function scrubError(e: unknown): string {
  const raw = e instanceof Error ? `${e.stack ?? `${e.name}: ${e.message}`}${(e as any).cause ? `\n[cause] ${inspect((e as any).cause, { depth: 2 })}` : ''}` : typeof e === 'string' ? e : inspect(e, { depth: 3 });
  return scrub(raw);
}

/** console.error with every argument scrubbed. */
export function logError(...args: unknown[]): void {
  console.error(...args.map((a) => (typeof a === 'string' ? scrub(a) : scrubError(a))));
}
