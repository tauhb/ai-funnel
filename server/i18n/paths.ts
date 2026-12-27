import { viActive } from './lang.js';

/**
 * AI Funnel: the public addresses that upstream spells in German (/zertifikat/…, /mahnung/…) in Vietnamese. The routes keep
 * their names; a Vietnamese address is read as its route (inPath, core/app.ts) and links are written in Vietnamese
 * (viPath: absolute links in the modules, href/action in viHtml, redirects). The German addresses of earlier links still work.
 */
const PATHS: [vi: string, de: string][] = [
  ['/goi-dinh-ky/', '/abo/'],
  ['/nhac-thanh-toan/', '/mahnung/'],
  ['/chung-nhan/', '/zertifikat/'],
];
/** Later parts of an address, only behind these routes. */
const PARTS: [vi: string, de: string, behind: RegExp][] = [
  ['the-thanh-toan', 'karte', /^\/abo\/[^/]+\/karte$/],
  ['cam-on', 'danke', /^\/(?:buy\/[^/]+|survey\/csat\/[^/]+)\/danke$/],
  ['chao-mung', 'willkommen', /^\/c\/[^/]+\/willkommen$/],
  ['goi-dinh-ky', 'abo', /^\/portal\/[^/]+\/abo$/],
  ['bai-tap', 'aufgabe', /^\/portal\/[^/]+\/c\/[^/]+\/[^/]+\/aufgabe(?:\/datei\/[^/]+)?$/],
  ['tep', 'datei', /^\/portal\/[^/]+\/c\/[^/]+\/[^/]+\/aufgabe\/datei\/[^/]+$/],
  ['thong-tin-phap-ly', 'impressum', /^(?:\/cloud)?\/legal\/(?:[^/]+\/)?impressum$/],
  ['bao-mat', 'datenschutz', /^(?:\/cloud)?\/legal\/(?:[^/]+\/)?datenschutz$/],
  ['doi-tra', 'widerruf', /^\/legal\/[^/]+\/widerruf$/],
  ['dieu-khoan', 'agb', /^\/cloud\/legal\/agb$/],
  ['xu-ly-du-lieu', 'avv', /^\/cloud\/legal\/avv$/],
];
const swap = (path: string, from: string, to: string) => path.split('/').map((s, i) => (i > 1 && s === from ? to : s)).join('/');

/** An incoming path as the route that answers it. */
export function inPath(path: string): string {
  let p = path;
  for (const [vi, de] of PATHS) if (p.startsWith(vi)) p = de + p.slice(vi.length);
  for (const [vi, de, behind] of [...PARTS].reverse()) {
    const next = swap(p, vi, de);
    if (next !== p && behind.test(next)) p = next;
  }
  // both parts of /bai-tap/tep/… at once
  const both = swap(swap(p, 'bai-tap', 'aufgabe'), 'tep', 'datei');
  return both !== p && PARTS.some(([, , re]) => re.test(both)) ? both : p;
}

/** A link (absolute or not, with query) as people see it. */
export function viPath(link: string): string {
  if (!link || !viActive()) return link;
  const m = /^((?:https?:\/\/[^/?#]+)?)([^?#]*)(.*)$/s.exec(link)!;
  const path = m[2];
  let p = path;
  for (const [vi, de, behind] of PARTS) if (behind.test(path)) p = swap(p, de, vi);
  for (const [vi, de] of PATHS) if (p.startsWith(de)) p = vi + p.slice(de.length);
  return p === path ? link : m[1] + p + m[3];
}
