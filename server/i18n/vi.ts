import { viPath } from './paths.js';
import { makeTranslator, type Translator } from './translate.js';
import VI_SERVER from './vi-server.js';

/**
 * AI Funnel: what the server sends to people in Vietnamese – e-mails and SMS, the messages it writes into conversations,
 * public pages (booking, forms, webinar, shop …) and error answers.
 *
 * The server builds its texts in German (upstream). Instead of changing hundreds of upstream files, the German texts are
 * listed in a dictionary (server/i18n/vi-server.ts, generated – German → Vietnamese, `{0}` … for the values of a template
 * literal) and translated where they leave the server. Only whole texts (or a template's fixed parts) are replaced; what
 * people wrote themselves is left alone unless it is exactly one of the app's own German texts.
 *
 * Language: Vietnamese. German is no longer an option; PGHL_SERVER_LANG=de is for upstream's tests only, which check the
 * German source texts.
 */
export const serverLang = (): string => ((process.env.VITEST ? process.env.PGHL_SERVER_LANG : '') || 'vi').trim().toLowerCase();
export const viActive = () => serverLang() === 'vi';

let tr: Translator | undefined;
const translator = () =>
  (tr ??= makeTranslator(Object.fromEntries(Object.entries(VI_SERVER as Record<string, string>).map(([de, vi]) => [de.replace(/\{(\d+)\}/g, '{v$1}'), vi.replace(/\{(\d+)\}/g, '{v$1}')]))));

/** One text, kept with its surrounding spaces; line by line when the whole text is not known. */
export function viText(s: string, force = false): string {
  if (!s || (!force && !viActive()) || !/\p{L}/u.test(s)) return s;
  const t = translator();
  const one = (x: string) => {
    const core = x.trim();
    if (!core) return x;
    const out = t(core);
    if (out === core) return x;
    return x.slice(0, x.indexOf(core)) + out + x.slice(x.indexOf(core) + core.length);
  };
  // a whole text, else line by line, else sentence by sentence (messages built from several known sentences)
  const sentences = (x: string) => {
    const w = one(x);
    if (w !== x || !/[.!?…]\s+\S/.test(x)) return w;
    return x.split(/(?<=[.!?…])(\s+)/).map((part) => (/^\s+$/.test(part) ? part : one(part))).join('');
  };
  // several lines: the whole message before any short pattern whose gaps would swallow the breaks
  const laidOut = Object.hasOwn(VI_SERVER, s.trim()) ? undefined : viMessage(s, force);
  if (laidOut !== undefined) return laidOut;
  const whole = one(s);
  if (whole !== s) return whole;
  if (!s.includes('\n')) return sentences(s);
  return s.split('\n').map(sentences).join('\n');
}

/** Breaks of a German template put back into its one-line translation: around the placeholders, and after the same sentence. */
function withBreaks(de: string, vi: string, PH = /(\{\{[^}]*\}\})/): string {
  const a = de.trim().split(PH);
  const b = vi.trim().split(PH);
  const key = (x: string) => x.replace(/[{}\s]|\|.*$/g, '');
  if (a.length !== b.length || a.some((x, i) => i % 2 === 1 && key(x) !== key(b[i]))) return vi;
  const SENTENCE = /([.!?:,…]["“”]?)(\s+)(?=\S)/g;
  return b
    .map((seg, i) => {
      if (i % 2 === 1) return seg;
      const src = a[i];
      const core = seg.trim();
      const lead = /^\s*/.exec(src)![0];
      const trail = src.trim() ? /\s*$/.exec(src)![0] : '';
      const breaks = [...src.trim().matchAll(SENTENCE)].map((m) => m[2]);
      const same = [...core.matchAll(SENTENCE)].length === breaks.length;
      let n = 0;
      let text = same ? core.replace(SENTENCE, (_m, end: string) => end + breaks[n++]) : core.replace(SENTENCE, (_m, end: string, sp: string) => end + (/\n/.test(breaks.join('')) && n++ === 0 ? breaks.find((x) => x.includes('\n'))! : sp));
      // the greeting at the end keeps its own line, also when the sentences above were joined differently
      if (!same && /\n\s*Viele Grüße$/.test(src.trim())) text = text.replace(/\s+(?=Trân trọng,?$)/, '\n\n');
      return (lead.includes('\n') ? lead : /^\s/.test(seg) ? ' ' : '') + text + (trail.includes('\n') ? trail : src.trim() && /\s$/.test(seg) ? ' ' : '');
    })
    .join('');
}
type Message = { re: RegExp; slots: string[]; vi: string; must: string; size: number };
let messages: Message[] | undefined;
/**
 * A message of several lines (an e-mail). The dictionary keeps such texts on one line, so it is compared with the breaks
 * read as spaces, and the breaks are put back. Undefined when it is none of the app's own messages.
 */
function viMessage(s: string, force: boolean): string | undefined {
  const core = s.trim();
  if (!core.includes('\n') || core.length > 4000) return undefined;
  const SLOT = /(\{\{[^}]*\}\}|\{\d+\})/;
  const flat = (x: string) => x.replace(/\s+/g, ' ');
  messages ??= Object.entries(VI_SERVER as Record<string, string>)
    .map(([k, vi]) => {
      const parts = flat(k.trim()).split(SLOT);
      const fixed = parts.filter((_, i) => i % 2 === 0);
      return {
        parts,
        slots: parts.filter((_, i) => i % 2 === 1),
        vi: vi.trim(),
        must: fixed.reduce((a, b) => (b.trim().length > a.length ? b.trim() : a), ''),
        size: fixed.join('').length,
      };
    })
    // short frames ("{0}: {1}") would match anything; only texts with a space can hold a break
    .filter((m) => m.size >= 20 && m.must.length >= 8 && m.parts.some((p, i) => i % 2 === 0 && p.includes(' ')))
    .sort((a, b) => b.size - a.size)
    .map(({ parts, ...m }) => ({ ...m, re: new RegExp(`^${parts.map((p, i) => (i % 2 ? '([\\s\\S]*?)' : `(${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')})`)).join('')}$`) }));
  const line = flat(core);
  for (const m of messages) {
    if (!line.includes(m.must)) continue;
    const hit = m.re.exec(core);
    if (!hit) continue;
    const de = hit.slice(1).map((x, i) => (i % 2 ? m.slots[(i - 1) / 2] : x)).join('');
    // a value is a part of its own (a list with its heading) or lines that each stand alone
    const part = (v: string) => viMessage(v, force) ?? v.split('\n').map((x) => viText(x, force)).join('\n');
    const value = new Map(m.slots.map((slot, i) => [slot, part((hit[2 * i + 2] ?? '').replace(/^Hallo(?=$| \S)/, 'Xin chào').replace(/„([^„“]*)“/g, '“$1”'))]));
    const out = (m.vi.includes('\n') ? m.vi : withBreaks(de, m.vi, SLOT)).replace(/\{\d+\}/g, (slot) => value.get(slot) ?? '');
    return s.slice(0, s.indexOf(core)) + out + s.slice(s.indexOf(core) + core.length);
  }
  return undefined;
}
let whole: Map<string, string> | undefined;
/**
 * One of the app's own German message templates (`Hallo {{contact.first_name}}, …`) before its placeholders are filled:
 * afterwards the values would keep the dictionary from knowing it. Any other template stays as it is.
 */
export function viTemplate(tpl: string): string {
  if (!tpl || !viActive() || !tpl.includes('{{')) return tpl;
  whole ??= new Map(Object.entries(VI_SERVER as Record<string, string>).filter(([k]) => k.includes('{{')).map(([k, v]) => [k.replace(/\s+/g, ' ').trim(), v.replace(/„([^„“]*)“/g, '“$1”')]));
  const hit = whole.get(tpl.replace(/\s+/g, ' ').trim());
  return hit === undefined ? tpl : /\n/.test(tpl.trim()) ? withBreaks(tpl, hit) : hit;
}

const ENT: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#x27;': "'", '&nbsp;': ' ' };
const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|nbsp|#39|#x27);/g, (m) => ENT[m] ?? m);
const encodeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const encodeAttr = (s: string) => encodeText(s).replace(/"/g, '&quot;');
const ATTRS = /\b(title|placeholder|alt|aria-label|data-tip|label)="([^"]*)"/g;

/** A text between tags (entities decoded for the lookup, encoded again afterwards). */
function textNode(raw: string, force: boolean): string {
  if (!/\p{L}/u.test(raw)) return raw;
  const plain = decode(raw);
  const out = viText(plain, force);
  return out === plain ? raw : encodeText(out);
}

/** String literals in an inline script that are exactly a known German text ('Senden', "Bitte wählen …"). */
function scriptLiterals(js: string, force: boolean): string {
  return js.replace(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g, (m, a?: string, b?: string) => {
    const lit = (a ?? b)!; // short ones ('>') are read too, else the quotes get out of step and the next text is missed
    // dates and numbers of the page's own script in Vietnamese format (AI Funnel, V4)
    if (lit === 'de-DE' || lit === 'de') return m.replace(lit, lit === 'de' ? 'vi' : 'vi-VN');
    if (lit.length < 3 || lit.length > 200 || !/\p{L}{2}/u.test(lit) || /\\/.test(lit)) return m;
    // a literal of whole tags ('<strong>…</strong>') is read like a piece of a page
    const out = lit.includes('<') && /^(?:[^<>]|<[^<>]+>)*$/.test(lit) ? viHtml(lit, force) : viText(lit, force);
    if (out === lit) return m;
    const q = a !== undefined ? "'" : '"';
    return q + out.replace(/\\/g, '\\\\').replace(new RegExp(q, 'g'), '\\' + q).replace(/\n/g, '\\n') + q;
  });
}

/** A script file of a public page: its literals like those of an inline script. */
export const viScript = (js: string): string => (viActive() ? scriptLiterals(js, false) : js);

/** JSON settings of a page (<script type="application/json">): string values that are known German texts. Keys of JSON-LD
 *  ("@type": "Article", "@context") are schema.org names, never translated. */
function jsonBlock(src: string, force: boolean): string {
  try {
    const walk = (v: unknown): unknown => (typeof v === 'string' ? viText(v, force) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k.startsWith('@') ? x : walk(x)])) : v);
    return JSON.stringify(walk(JSON.parse(src))).replace(/</g, '\\u003c');
  } catch {
    return src;
  }
}

/** An HTML page or mail: texts between tags, UI attributes, inline scripts' literals and JSON settings. */
export function viHtml(html: string, force = false): string {
  if (!html || (!force && !viActive())) return html;
  let out = '';
  const re = /<(script|style|textarea|pre|code)\b([^>]*)>([\s\S]*?)<\/\1\s*>|<[^>]+>|[^<]+/gi;
  for (const m of html.matchAll(re)) {
    const [tok, tag, attrs, body] = m;
    if (tag) {
      const t = tag.toLowerCase();
      const open = tok.slice(0, tok.indexOf('>') + 1).replace(ATTRS, (a, k: string, v: string) => `${k}="${encodeAttr(viText(decode(v), force))}"`);
      const close = tok.slice(tok.lastIndexOf('</'));
      if (t === 'script') out += open + (/application\/(ld\+)?json/i.test(attrs ?? '') ? jsonBlock(body!, force) : scriptLiterals(body!, force)) + close;
      else out += t === 'textarea' ? open + body + close : tok;
    } else if (tok.startsWith('<')) {
      out += (/^<html\b/i.test(tok) ? tok.replace(/\blang="de(-DE)?"/i, 'lang="vi"') : tok).replace(/\b(href|action)="([^"]+)"/g, (a, k: string, v: string) => (force && !viActive() ? a : `${k}="${viPath(v)}"`)).replace(ATTRS, (a, k: string, v: string) => {
        const plain = decode(v);
        const tv = viText(plain, force);
        return tv === plain ? a : `${k}="${encodeAttr(tv)}"`;
      }).replace(/(<input\b[^>]*\btype="(?:submit|button)"[^>]*\bvalue=")([^"]*)"/i, (a, pre: string, v: string) => pre + encodeAttr(viText(decode(v), force)) + '"')
        // AI Funnel: the page description search engines and link previews show
        .replace(/^(<meta\b[^>]*\b(?:name|property)="(?:description|og:description|og:title|twitter:description|twitter:title)"[^>]*\bcontent=")([^"]*)"/i, (a, pre: string, v: string) => pre + encodeAttr(viText(decode(v), force)) + '"');
    } else out += textNode(tok, force);
  }
  return out;
}

/** The instruction for AI answers: the language people are written to in. */
export const aiLanguageRule = (): string =>
  viActive()
    ? 'Antworte auf Vietnamesisch (Tiếng Việt, mit allen diakritischen Zeichen). Schreibt die Person erkennbar in einer anderen Sprache, antworte in ihrer Sprache.'
    : 'Antworte auf Deutsch. Schreibt die Person erkennbar in einer anderen Sprache, antworte in ihrer Sprache.';

/**
 * Added to every model request (services/anthropic.ts, services/agent-llm.ts): upstream's prompts are German and many say
 * "auf Deutsch" – for a Vietnamese instance everything people read is written in Vietnamese. Empty otherwise.
 */
export const aiLanguageNote = (): string =>
  viActive()
    ? 'Sprache: Alles, was Menschen lesen (Antworten, Entwürfe, E-Mails, SMS, Posts, Seiten, Zusammenfassungen, Titel), schreibst du auf Vietnamesisch (Tiếng Việt, mit allen diakritischen Zeichen) – auch wenn oben „auf Deutsch“ steht. Schreibt die Person erkennbar in einer anderen Sprache, antworte in ihrer Sprache. JSON-Schlüssel, Werte aus festen Listen, Platzhalter wie {{contact.first_name}} und Code bleiben unverändert.'
    : '';
