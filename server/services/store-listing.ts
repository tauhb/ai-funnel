import { bySize, type CatalogProduct } from './store-catalog.js';
import { terms, fold } from './site-search.js';

/**
 * The product list a visitor filters (pure, docs/store.md#website): what the query string asks for, the filters the products offer
 * (price, the parts of the variant labels such as size and colour, in stock), sorting and paging. No script: everything is a link or a GET form.
 */

export const SORTS = [
  ['', 'Nổi bật'],
  ['moi', 'Mới nhất'],
  ['gia-tang', 'Giá thấp đến cao'],
  ['gia-giam', 'Giá cao đến thấp'],
  ['ten', 'Tên A–Z'],
] as const;

export interface ListQuery {
  q: string;
  /** Price from / to in cents; 0 = open. */
  min: number;
  max: number;
  /** Chosen values per part of the variant label: "M / Đỏ" has part 0 (M) and part 1 (Đỏ). */
  opts: string[][];
  stock: boolean;
  sort: string;
  page: number;
}
export interface ListItem {
  p: CatalogProduct;
  /** The lowest price the buyer sees. */
  price: number;
}

const PARTS = 3;
/** "M / Đỏ" → ["M", "Đỏ"]. */
export const labelParts = (label: string): string[] => String(label ?? '').split(/\s*[/,|]\s*/).map((x) => x.trim()).filter(Boolean).slice(0, PARTS);

/** An amount somebody typed ("200.000", "200000đ") in cents; decimals only exist for currencies that have them. */
export function amountCents(raw: string | null, currency: string): number {
  const s = String(raw ?? '').trim().slice(0, 20);
  const n = currency === 'VND' ? Number(s.replace(/\D/g, '')) : Number(s.replace(/[^\d.,]/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n * 100), 1e13) : 0;
}

export function readQuery(q: URLSearchParams, currency: string): ListQuery {
  const sort = String(q.get('sort') ?? '');
  return {
    q: String(q.get('q') ?? '').trim().slice(0, 80),
    min: amountCents(q.get('min'), currency),
    max: amountCents(q.get('max'), currency),
    opts: Array.from({ length: PARTS }, (_, i) => [...new Set(q.getAll(`o${i}`).map((x) => x.trim().slice(0, 80)).filter(Boolean))].slice(0, 20)),
    stock: q.get('con') === '1',
    sort: SORTS.some(([k]) => k === sort) ? sort : '',
    page: Math.max(1, Math.min(1000, Math.round(Number(q.get('page')) || 1))),
  };
}

/** The query string of a list state (only what is set). */
export function writeQuery(s: ListQuery, currency: string): string {
  const u = new URLSearchParams();
  const amount = (c: number) => String(currency === 'VND' ? Math.round(c / 100) : c / 100);
  if (s.q) u.set('q', s.q);
  if (s.min) u.set('min', amount(s.min));
  if (s.max) u.set('max', amount(s.max));
  s.opts.forEach((vals, i) => vals.forEach((v) => u.append(`o${i}`, v)));
  if (s.stock) u.set('con', '1');
  if (s.sort) u.set('sort', s.sort);
  if (s.page > 1) u.set('page', String(s.page));
  return u.toString();
}

export const isFiltered = (s: ListQuery) => !!(s.q || s.min || s.max || s.stock || s.opts.some((o) => o.length));

/** Nothing of it can be bought right now. */
export const soldOut = (p: CatalogProduct) =>
  p.kind !== 'gift_card' && !p.allow_backorder && (p.variants.length ? p.variants.every((v) => v.stock !== null && v.stock <= 0) : p.stock !== null && p.stock <= 0);

const SIZE = /^(?:[2-6]?X{0,4}[SML]|free ?size|\d{1,3}(?:[.,]\d)?(?:\s?(?:cm|mm|ml|l|g|kg|gr))?)$/i;
const COLOURS = 'do den trang xanh vang hong tim cam nau be xam kem bac ghi navy reu nude'.split(' ');
const groupName = (vals: string[]) => {
  const most = (f: (v: string) => boolean) => vals.filter(f).length * 2 > vals.length;
  return most((v) => SIZE.test(v)) ? 'Kích cỡ' : most((v) => COLOURS.includes(fold(v).split(/\s/)[0])) ? 'Màu' : 'Phân loại';
};
/** The parts of the variant labels of these products, as filter groups (a group with one value only filters nothing). */
export function facets(items: ListItem[]): { part: number; name: string; values: string[] }[] {
  const groups: Map<string, string>[] = Array.from({ length: PARTS }, () => new Map());
  for (const { p } of items) for (const v of p.variants) labelParts(v.label).forEach((x, i) => groups[i].set(fold(x), groups[i].get(fold(x)) ?? x));
  return groups.map((g, part) => ({ part, values: [...g.values()].sort(bySize).slice(0, 30) })).filter((g) => g.values.length > 1).map((g) => ({ ...g, name: groupName(g.values) }));
}

/** Filter, sort and cut out the page. The words of the search must all be in the name, brand, SKU or description. */
export function listProducts(items: ListItem[], s: ListQuery, per: number): { rows: ListItem[]; total: number; page: number; pages: number } {
  const words = terms(s.q);
  const want = s.opts.map((o) => o.map(fold));
  const hasOpts = want.some((o) => o.length);
  const hit = ({ p, price }: ListItem) => {
    if (s.min && price < s.min) return false;
    if (s.max && price > s.max) return false;
    if (words.length) {
      const text = fold([p.name, p.brand, p.sku, ...p.variants.map((v) => `${v.sku} ${v.label}`), p.description].join(' '));
      if (!words.every((w) => text.includes(w))) return false;
    }
    if (hasOpts) {
      // One and the same variant must fit – size M in red, not M in blue and L in red.
      const fits = p.variants.filter((v) => {
        const parts = labelParts(v.label).map(fold);
        return want.every((o, i) => !o.length || o.includes(parts[i]));
      });
      return s.stock && !p.allow_backorder ? fits.some((v) => v.stock === null || v.stock > 0) : fits.length > 0;
    }
    return !s.stock || !soldOut(p);
  };
  const rows = items.filter(hit);
  const name = (a: ListItem, b: ListItem) => a.p.name.localeCompare(b.p.name, 'vi');
  if (s.sort === 'gia-tang') rows.sort((a, b) => a.price - b.price || name(a, b));
  else if (s.sort === 'gia-giam') rows.sort((a, b) => b.price - a.price || name(a, b));
  else if (s.sort === 'moi') rows.sort((a, b) => b.p.created_at.localeCompare(a.p.created_at) || name(a, b));
  else if (s.sort === 'ten') rows.sort(name);
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const page = Math.min(s.page, pages);
  return { rows: rows.slice((page - 1) * per, page * per), total: rows.length, page, pages };
}
