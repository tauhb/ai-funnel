/**
 * AI Funnel: walks a piece of ready-made content (a template) and translates its texts in place; shared by the server
 * (i18n/content.ts) and the app (the few templates it builds itself).
 *
 * Machine words (ids, field names, slugs, enum values: lower case, no spaces) and the keys in SKIP stay. The same text gets the
 * same translation everywhere in a template, so options, points and conditions match.
 */
const SKIP = new Set(['id', 'key', 'type', 'kind', 'op', 'slug', 'url', 'href', 'src', 'icon', 'color', 'colors', 'fonts', 'action', 'goto', 'permissions', 'readonly', 'metric', 'format', 'viz', 'preset', 'html_id', 'anchor', 'image', 'category', 'expression', 'formula', 'code', 'source', 'css', 'script', 'tokens', 'legal', 'needs', 'group_key', 'timezone', 'currency', 'locale', 'language']);
const MACHINE = /^[a-z0-9_.:#/@{}-]*$/;
const TAGS: Record<string, string> = {
  'demo-anfrage': 'yeu-cau-demo',
  'webinar:angemeldet': 'webinar:da-dang-ky',
  'warenkorbabbruch': 'bo-gio-hang',
  'umfrage:nps': 'khao-sat:nps',
  'termin-gebucht': 'da-dat-lich',
  'support:anfrage': 'ho-tro:yeu-cau',
  'rechner:maler': 'bao-gia:son-nha',
  'quiz:profi': 'quiz:chuyen-gia',
  'quiz:fortgeschritten': 'quiz:nang-cao',
  'quiz:einsteiger': 'quiz:moi-bat-dau',
  'probetraining': 'tap-thu',
  'lead:warm': 'khach:am',
  'lead:kalt': 'khach:lanh',
  'lead:heiss': 'khach:nong',
  'kurs:angemeldet': 'khoa-hoc:da-dang-ky',
  'kunde': 'khach-hang',
  'immobilie:suche': 'bat-dong-san:dang-tim',
  'gewinnspiel': 'minigame',
  'event:angemeldet': 'su-kien:da-dang-ky',
  'coaching:erstgespraech': 'coaching:tu-van-dau',
  'bewerbung': 'ung-tuyen',
  'bestellung:formular': 'don-hang:bieu-mau',
  'anfrage:umzug': 'yeu-cau:chuyen-nha',
  'anfrage:steuerberatung': 'yeu-cau:tu-van-thue',
  'anfrage:handwerk': 'yeu-cau:tho-sua',
  'anfrage:foto': 'yeu-cau:chup-anh',
  'quelle:empfehlung': 'nguon:gioi-thieu',
  'ki-website': 'ai-website',
};

export const viTag = (s: string): string => (Object.hasOwn(TAGS, s) ? TAGS[s] : s);

export const isMachineWord = (s: string) => MACHINE.test(s);

export function localizeWith<T>(value: T, tr: (s: string) => string): T {
  const seen = new Set<object>();
  const walk = (v: any, key: string): any => {
    if (typeof v === 'string') return SKIP.has(key) ? v : (Object.hasOwn(TAGS, v) ? TAGS[v] : (MACHINE.test(v) ? v : tr(v)));
    if (typeof v === 'function') {
      // a builder: what it returns is translated
      return Object.assign((...a: unknown[]) => walk(v(...a), key), v);
    }
    if (!v || typeof v !== 'object' || seen.has(v)) return v;
    seen.add(v);
    if (v instanceof Map || v instanceof Set || v instanceof RegExp || v instanceof Date) return v;
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        v[i] = walk(x, key);
      });
      return v;
    }
    for (const k of Object.keys(v)) {
      const next = walk(v[k], k);
      // points keyed by an option's text
      const nk = /\s|\p{Lu}/u.test(k) && !/^[a-z]\w*$/.test(k) ? tr(k) : k;
      if (nk !== k) {
        delete v[k];
        v[nk] = next;
      } else v[k] = next;
    }
    return v;
  };
  return walk(value, '');
}
