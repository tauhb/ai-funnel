import { isMachineWord, localizeWith } from './content-core.js';
import { viActive, viHtml, viTemplate, viText as viTextBase } from './vi.js';

/**
 * AI Funnel: ready-made content (form, mail, site, workflow, project, wiki … templates and the defaults of new records) in
 * Vietnamese. What a template holds is copied into a person's own records, where nothing translates it any more – so it is
 * translated once, in place, when its module loads. A no-op outside Vietnamese.
 * Only texts the dictionary knows change.
 */
/**
 * Words that mean something else in ready-made content than in the app: on a funnel "Anmeldung" is the sign-up for a webinar
 * or event, in the app it is the login.
 */
const CONTENT: Record<string, string> = {
  Anmeldung: 'Đăng ký',
  Anmelden: 'Đăng ký',
  'Jetzt anmelden': 'Đăng ký ngay',
  'Zur Anmeldung': 'Đến trang đăng ký',
  'Anmeldung bestätigt': 'Đã xác nhận đăng ký',
  // a kanban column (canvas template), not grading
  Prüfen: 'Kiểm tra',
  // short words that only make sense in a template's context
  "Was": "Nội dung",
  "Wie oft": "Bao lâu một lần",
  "Wann": "Khi nào",
  "Morgen": "Ngày mai",
  "Beginn": "Bắt đầu",
  "Ort": "Địa điểm",
  "Frei": "Còn chỗ",
  "Zeit": "Thời gian",
  "Wochen": "tuần",
  "Max": "Minh",
  "Abo": "Đăng ký theo dõi",
  "Serie": "Bộ ảnh",
  "Stimmen": "Cảm nhận",
  "Impuls": "Gợi ý",
  "Opt-in": "Đăng ký nhận tin",
  "Programm": "Chương trình",
  "Tickets": "Vé",
  "Links": "Liên kết",
  "Produkt": "Sản phẩm",
  "Verkauf": "Bán hàng",
  "Leistungen": "Dịch vụ",
  "Portfolio": "Portfolio",
  "Di–Fr": "T3–T6",
  "Sa": "T7",
  "So": "CN",
  "Mo": "T2",
  "So/Mo": "CN/T2",
  "geschlossen": "nghỉ",
  "Ruhetag": "nghỉ",
};
const viText = (s: string, force?: boolean): string => {
  const k = s.trim();
  return Object.hasOwn(CONTENT, k) ? s.replace(k, CONTENT[k]) : viTextBase(s, force);
};

/** One text of a template. */
const PREFIX = /^(?:\s|[✓✔☐•>*#|·–-]|\d+[.)]?\s)+/u;
/** A part of a line: "Label:" as "Label". */
function part(p: string): string {
  const t = viText(p);
  // a text with a filled-in part can be translated in part only: sentence by sentence
  const sentences = t.split(/((?<=(?:[^.]{11}\p{L}{2}|\))[.!?]) )(?=\p{Lu})/u);
  if (sentences.length > 1) return sentences.map(part).join('');
  if (t !== p) return t;
  const m = /^(\s*)(.+?)(:?\s*)$/s.exec(p);
  return m ? m[1] + viText(m[2]) + m[3] : p;
}
/** A line of a template: without its bullet, then part by part ("**A** · B"). */
function line(l: string): string {
  const pre = PREFIX.exec(l)?.[0] ?? '';
  const core = l.slice(pre.length);
  const full = pre ? viText(l.trim()) : l;
  if (pre && full !== l.trim()) return /^\s*/.exec(l)![0] + full;
  if (!core.trim()) return l;
  const whole = viText(core);
  if (!/[.!?] \p{Lu}| · |   |\*\*| \| |\]\(/u.test(whole)) return pre + whole;
  return pre + whole.split(/(\s+·\s+| {3,}| \| |\*\*|\]\([^)]*\)|\[)/).map((p, i) => (i % 2 || !p.trim() ? p : part(p))).join('');
}

export function viContent(s: string): string {
  if (!s || !viActive() || isMachineWord(s)) return s;
  if (/<[a-z][^>]*>/i.test(s)) return viHtml(s);
  const t = viTemplate(s);
  if (t !== s) return t.split('\n').map(line).join('\n');
  const whole = viText(s);
  return (s.includes('\n') ? s : whole).split('\n').map(line).join('\n');
}

/** Page addresses of the ready-made sites, as a Vietnamese site has them. */
const SLUGS: Record<string, string> = {
  kontakt: 'lien-he', termin: 'dat-lich', leistungen: 'dich-vu', 'team-seite': 'doi-ngu', team: 'doi-ngu', preise: 'bang-gia', impressum: 'thong-tin-phap-ly',
  datenschutz: 'bao-mat', widerruf: 'doi-tra', agb: 'dieu-khoan', barrierefreiheit: 'de-tiep-can', danke: 'cam-on', bewerbung: 'ung-tuyen', vorstand: 'ban-dieu-hanh',
  'ueber-mich': 'gioi-thieu', ueber: 'gioi-thieu', stellenangebote: 'viec-lam', stellen: 'tuyen-dung', spenden: 'quyen-gop', speisekarte: 'thuc-don',
  reservierung: 'dat-ban', 'referenzen-projekte': 'du-an-da-lam', referenzen: 'khach-hang', 'projekte-seite': 'cac-du-an', projekte: 'du-an', probetraining: 'tap-thu',
  pakete: 'goi-dich-vu', 'objekte-seite': 'nha-dat', objekte: 'bat-dong-san', mitmachen: 'tham-gia', kurs: 'khoa-hoc', kundenstimmen: 'cam-nhan', karriere: 'nghe-nghiep',
  gast: 'khach-moi', fragen: 'cau-hoi', folgen: 'tap-phat', bewertung: 'danh-gia', bestaetigung: 'xac-nhan', arbeiten: 'san-pham', anmeldung: 'dang-ky', angebote: 'uu-dai',
  angebot: 'bao-gia', start: 'bat-dau', video: 'video', links: 'lien-ket', launch: 'ra-mat', event: 'su-kien', newsletter: 'ban-tin', ablauf: 'quy-trinh', vorteile: 'loi-ich',
  galerie: 'thu-vien', rezept: 'cong-thuc', zeiten: 'gio-mo-cua', formular: 'dang-ky', kalender: 'lich', buchen: 'dat-lich', kaufen: 'mua-ngay', bestellen: 'dat-hang', preis: 'gia', anfrage: 'yeu-cau',
};
export const viSlug = (s: string): string => (viActive() && Object.hasOwn(SLUGS, s) ? SLUGS[s] : s);

/** The page addresses inside a ready-made site: slugs, `page:<path>`, `/path` and `#anchor` links. */
export function localizeSlugs<T>(value: T): T {
  if (!viActive()) return value;
  const seen = new Set<object>();
  const walk = (v: any, key: string): any => {
    if (typeof v === 'string') {
      if (key === 'slug' || key === 'thanks' || key === 'menu' || key === 'html_id' || key === 'anchor') return viSlug(v);
      const m = /^(page:|\/|#)([a-z-]+)$/.exec(v);
      return m ? m[1] + viSlug(m[2]) : v.includes('](#') || v.includes('](page:') || v.includes('](/') ? v.replace(/(\]\((?:page:|\/|#))([a-z-]+)\)/g, (_, a, b) => `${a}${viSlug(b)})`) : v;
    }
    if (!v || typeof v !== 'object' || seen.has(v)) return v;
    seen.add(v);
    for (const k of Object.keys(v)) v[k] = walk(v[k], Array.isArray(v) ? key : k);
    return v;
  };
  return walk(value, '');
}

export const localize = <T>(value: T): T => (viActive() ? localizeWith(value, viContent) : value);
