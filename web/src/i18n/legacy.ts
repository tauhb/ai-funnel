/**
 * AI Funnel: translation of the screens that are not wrapped in t() yet (most pages are German in the source).
 *
 * Instead of touching hundreds of upstream files – which would make every upstream merge a conflict – the German texts of
 * those files are listed in a dictionary (web/src/i18n/legacy/<lang>-*.json, German → target language) and translated
 * where they are shown: text nodes and UI attributes in the DOM, document.title, alert/confirm/prompt, server messages
 * (serverText) and the tours/handbook (legacyText). Only whole texts are replaced, so user data is left alone unless it is
 * exactly one of the app's own German labels. Editable areas (inputs, contenteditable, code) are never touched.
 *
 * Keys may hold `{0}`, `{1}` … for the variable parts of template strings (`${n} Kontakte importiert`).
 * The dictionaries are loaded only for a language that has them (lazy chunks, not part of the first download).
 */

import { ownWords } from '../single-business';
import { CATALOGS, type Catalog } from './registry';

type Dict = Record<string, string>;
/** A t() catalog as a flat dictionary (plural forms → their `other`) – pages that show a catalog's text without t() get it too. */
const flat = (c: Catalog): Dict => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, typeof v === 'string' ? v : v.other]));
const catalogsOf = (lang: 'vi') => Promise.all(Object.values(CATALOGS[lang]).map((load) => load().then((m) => flat(m.default))));
const LOADERS: Record<string, () => Promise<Dict[]>> = {
  vi: () => viDicts(),
  // English: the screens outside t() have no English texts – they show Vietnamese. What the English catalogs themselves say
  // ("Name", "Status" … are German words too) stays as it is.
  en: () =>
    Promise.all([viDicts(), Promise.all(Object.values(CATALOGS.en).map((load) => load().then((m) => Object.values(m.default).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v))))))]).then(([dicts, shown]) => {
      const english = new Set(shown.flat());
      return dicts.map((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !english.has(k))));
    }),
};
const viDicts = () =>
    Promise.all([import('./legacy/vi-web.json'), import('./legacy/vi-server.json'), import('./legacy/vi-extra.json'), catalogsOf('vi'), import('./legacy/vi-boards.json')]).then(([web, server, extra, cats, boards]) => [boards.default as Dict, web.default as Dict, server.default as Dict, ...cats, extra.default as Dict]);

/** A pattern with hardly a word of its own (`{0} und {1}`, `Hallo {0}, hier`) may only join short texts: it would tear a long sentence apart. */
interface Pattern {
  re: RegExp;
  to: string;
  weak: boolean;
}
const WEAK_WORDS = 12;
const WEAK_TEXT = 60;

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
let exact: Map<string, string> | null = null;
/** Template keys indexed by their longest literal word, so a text is only tried against a few patterns. */
let patterns: Map<string, Pattern[]> | null = null;
let activeLang: string | null = null;
const cache = new Map<string, Promise<void>>();
const built = new Map<string, { exact: Map<string, string>; patterns: Map<string, Pattern[]> }>();

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordsOf = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];

function build(dicts: Dict[]) {
  const ex = new Map<string, string>();
  const pat = new Map<string, Pattern[]>();
  for (const d of dicts)
    for (const [from, raw] of Object.entries(d)) {
      if (!raw || from === raw) continue;
      const to = raw
        .replace(/„([^„“]*)“/g, '“$1”') // German quotation marks
        .replace(/&amp;/g, '&')
        .replace(/Tài khoản con/g, 'Doanh nghiệp')
        .replace(/tài khoản con/g, 'doanh nghiệp'); // the app's word for a sub-account
      const k = norm(from.replace(/&amp;/g, '&')); // JSX sources keep the entity
      if (!/\{\d+\}/.test(k)) {
        if (!ex.has(k)) ex.set(k, to.trim());
        continue;
      }
      const parts = k.split(/\{(\d+)\}/);
      const literal = parts.filter((_, i) => i % 2 === 0).join(' ');
      const key = wordsOf(literal).sort((a, b) => b.length - a.length)[0];
      if (!key) continue; // a pattern without words ("{0} – {1}") would match anything
      const order: number[] = [];
      let src = '^';
      parts.forEach((p, i) => {
        if (i % 2 === 0) src += esc(p);
        else {
          order.push(Number(p));
          src += '(.+?)';
        }
      });
      const re = new RegExp(src + '$', 's');
      const list = pat.get(key) ?? [];
      list.push({ re, weak: literal.replace(/[^\p{L}]/gu, '').length <= WEAK_WORDS, to: to.trim().replace(/\{(\d+)\}/g, (_, n) => `\u0000${order.indexOf(Number(n))}\u0000`) });
      pat.set(key, list);
    }
  // more fixed text first: "{0} ist angelegt" must win over "{0} angelegt"
  for (const list of pat.values()) list.sort((a, b) => b.re.source.length - a.re.source.length);
  return { exact: ex, patterns: pat };
}

/** The translation of a whole German text, or undefined. */
function lookup(text: string): string | undefined {
  const hit = find(text);
  return hit === undefined ? hit : ownWords(hit);
}
function find(text: string): string | undefined {
  if (!exact || !patterns) return undefined;
  const k = norm(text);
  if (!k || !/\p{L}/u.test(k)) return undefined;
  const hit = exact.get(k);
  if (hit !== undefined) return hit;
  // Strong patterns first: "{0} von {1} Anbietern" must win over "{0} von {1}".
  // The longest word first: "von {0} Anfragen" must win over "von {0}".
  const words = new Set(wordsOf(k).sort((a, b) => b.length - a.length));
  for (const weak of k.length > WEAK_TEXT ? [false] : [false, true])
    for (const w of words)
      for (const p of patterns.get(w) ?? []) {
        if (p.weak !== weak) continue;
        const m = p.re.exec(k);
        if (m) return p.to.replace(/\u0000(\d+)\u0000/g, (_, i) => translateText(m[Number(i) + 1] ?? ''));
      }
  // "Bereit – Schlüssel anlegen · 0 von 6 …": joined texts, each part on its own.
  if (k.includes(' · ')) {
    const parts = k.split(' · ');
    const done = parts.map(translateText);
    if (done.some((x, i) => x !== parts[i])) return done.join(' · ');
  }
  return undefined;
}

/** A German text in the active language (unchanged when it has no translation or no dictionary is active). */
export function legacyText(text: string): string {
  if (!activeLang) return text;
  return lookup(text) ?? text;
}
function translateText(text: string): string {
  return lookup(text) ?? text;
}

/** Keeps the spaces around a text node's words (React puts `{n} Kontakte` into two nodes: "5" and " Kontakte"). */
function swap(value: string): string | undefined {
  const hit = lookup(value);
  if (hit === undefined) return undefined;
  const lead = /^\s*/.exec(value)![0];
  const trail = /\s*$/.exec(value)![0];
  return (lead ? ' ' : '') + hit + (trail ? ' ' : '');
}

// --- DOM ----------------------------------------------------------------------------------------------------------
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-tip', 'label'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT', 'svg']);
/** The German original of every node and attribute changed, to put back on a switch to another language. */
const originals = new WeakMap<Node, string>();
const attrOriginals = new WeakMap<Element, Map<string, string>>();
const touched = new Set<WeakRef<Node>>();
let observer: MutationObserver | null = null;

function skipped(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP.has(e.tagName)) return true;
    if ((e as HTMLElement).isContentEditable) return true;
    if (e.getAttribute('translate') === 'no' || e.hasAttribute('data-no-translate')) return true;
  }
  return false;
}

function doText(n: Text) {
  const v = n.nodeValue;
  if (!v || !/\p{L}/u.test(v)) return;
  if (skipped(n.parentElement)) return;
  const to = swap(v);
  if (to === undefined || to === v) return;
  originals.set(n, v);
  touched.add(new WeakRef(n));
  n.nodeValue = to;
}

function doAttrs(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const to = lookup(v);
    if (to === undefined || to === v) continue;
    const m = attrOriginals.get(el) ?? new Map<string, string>();
    m.set(a, v);
    attrOriginals.set(el, m);
    touched.add(new WeakRef(el));
    el.setAttribute(a, to);
  }
  if (el instanceof HTMLInputElement && (el.type === 'button' || el.type === 'submit') && el.value) {
    const to = lookup(el.value);
    if (to !== undefined) el.value = to;
  }
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return doText(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
  if (root.nodeType === Node.ELEMENT_NODE) {
    if ((root as Element).tagName === 'TEXTAREA' && !skipped((root as Element).parentElement)) doAttrs(root as Element);
    if (skipped(root as Element)) return;
    doAttrs(root as Element);
  }
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => (n.nodeType === Node.ELEMENT_NODE && (SKIP.has((n as Element).tagName) || (n as HTMLElement).isContentEditable || (n as Element).getAttribute('translate') === 'no') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) doText(n as Text);
    else doAttrs(n as Element);
  }
  if (root instanceof Element || root instanceof Document) root.querySelectorAll('textarea').forEach((x) => skipped(x.parentElement) || doAttrs(x));
}

function start() {
  if (observer || typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  walk(document.documentElement);
  observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') doText(r.target as Text);
      else if (r.type === 'attributes') doAttrs(r.target as Element);
      else r.addedNodes.forEach(walk);
    }
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

function stop() {
  observer?.disconnect();
  observer = null;
  for (const ref of touched) {
    const n = ref.deref();
    if (!n) continue;
    const v = originals.get(n);
    if (v !== undefined) n.nodeValue = v;
    const m = n instanceof Element ? attrOriginals.get(n) : undefined;
    if (m) for (const [a, val] of m) (n as Element).setAttribute(a, val);
  }
  touched.clear();
}

// alert/confirm/prompt show German texts directly
let patched = false;
function patchDialogs() {
  if (patched || typeof window === 'undefined') return;
  patched = true;
  const { alert, confirm, prompt } = window;
  window.alert = (m?: unknown) => alert.call(window, typeof m === 'string' ? legacyText(m) : m);
  window.confirm = (m?: string) => confirm.call(window, typeof m === 'string' ? legacyText(m) : m);
  window.prompt = (m?: string, d?: string) => prompt.call(window, typeof m === 'string' ? legacyText(m) : m, d);
}

/** Loads the dictionary of a language (no-op for a language without one). */
export function loadLegacy(lang: string): Promise<void> {
  const loader = LOADERS[lang];
  if (!loader || built.has(lang)) return Promise.resolve();
  let p = cache.get(lang);
  if (!p) {
    p = loader().then(
      (dicts) => void built.set(lang, build(dicts)),
      () => void cache.delete(lang), // a failed load leaves the texts German; the next switch tries again
    );
    cache.set(lang, p);
  }
  return p;
}

/** Turns the translation on for a language with a (loaded) dictionary, off for any other. */
export function applyLegacy(lang: string) {
  const b = built.get(lang);
  if (activeLang === lang && b) return;
  stop();
  activeLang = b ? lang : null;
  exact = b?.exact ?? null;
  patterns = b?.patterns ?? null;
  if (b) {
    patchDialogs();
    start();
  }
}
