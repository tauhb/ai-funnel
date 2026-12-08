import type { Module } from '../core/app.js';
import { ymdInTz } from '../core/time.js';
import { defaultCurrency, defaultTimezone } from '../i18n/locale.js';
import { viText } from '../i18n/vi.js';
import { mayRead } from '../services/area-access.js';
import { contactName } from '../services/contacts.js';
import { catalog } from '../services/store-catalog.js';
import { getQuote, quoteOut } from '../services/quote-engine.js';
import { resolve, scopeClause } from '../services/record-access.js';

/**
 * Bán hàng (shell v2, research/revamp phase 3): the three pages beside Cơ hội, Hóa đơn and Đơn hàng.
 *
 *   GET /api/selling/quotes    location – quotes from deals (deal_quotes) and plain estimates (invoices of kind estimate), newest first,
 *                              with the figures of the last 30 days. Area: opportunities; estimates only for people with payments.
 *   GET /api/billing/payments  location – money that came in (invoice payments, newest 50) and VietQR transfers nobody has confirmed yet.
 *   GET /api/billing/products  location – products with what was sold in 30 days and, where stock is counted, what is left.
 */

const DAY = 864e5;

/** Units sold per product, from invoice lines: by product id where a line has one, else by its exact name. */
export function soldByProduct(products: { id: string; name: string }[], lines: { product_id?: string | null; name?: string | null; qty?: unknown }[]): Map<string, number> {
  const ids = new Set(products.map((p) => p.id));
  const byName = new Map(products.map((p) => [p.name.trim().toLowerCase(), p.id]));
  const out = new Map<string, number>();
  for (const l of lines) {
    const key = l.product_id && ids.has(l.product_id) ? l.product_id : byName.get((l.name ?? '').trim().toLowerCase());
    if (key) out.set(key, (out.get(key) ?? 0) + (Number(l.qty) || 0));
  }
  return out;
}

export const sellingOverviewModule: Module = {
  name: 'selling-overview',
  register(app) {
    const { db, router } = app;
    const iso = (ms: number) => new Date(ms).toISOString();
    const person = 'c.first_name, c.last_name, c.email, c.phone, c.company';
    const who = (r: any) => contactName(r) || r.company || 'Khách lẻ';
    const todayOf = (loc: string) => ymdInTz(new Date(), app.location(loc)?.timezone || defaultTimezone());

    router.get('/api/selling/quotes', 'location', (ctx) => {
      const loc = ctx.locationId;
      const scope = scopeClause(resolve(app, ctx), 'deals', 'o');
      const own = scope ? ` AND ${scope.sql}` : '';
      const op = scope?.params ?? [];
      const today = todayOf(loc);
      const quotes = db
        .all<{ id: string }>(`SELECT q.id FROM deal_quotes q JOIN opportunities o ON o.id = q.deal_id WHERE q.location_id = ? AND q.status != 'void'${own} ORDER BY q.updated_at DESC LIMIT 60`, loc, ...op)
        .map(({ id }) => {
          const q = getQuote(app, loc, id)!;
          const o = quoteOut(app, q);
          return { kind: 'quote' as const, id, number: q.number, name: o.contact?.name || 'Khách lẻ', contact_id: q.contact_id, title: viText(q.title || o.deal?.name || ''), total_cents: q.accepted_total_cents ?? o.totals.total_cents, currency: q.currency, status: o.expired && ['sent', 'viewed'].includes(q.status) ? 'expired' : q.status, at: q.accepted_at ?? q.declined_at ?? q.viewed_at ?? q.sent_at ?? q.created_at, valid_until: q.valid_until, revision: q.revision, paid: !!q.paid_at };
        });
      // Estimates without a quote behind them (an accepted quote writes its own estimate); an estimate can only be sent, accepted or void.
      const estimates = mayRead(app, ctx, '/api/invoices')
        ? db
            .all<any>(
              `SELECT i.id, i.number, i.title, i.total_cents, i.currency, i.status, i.due_at, i.sent_at, i.created_at, i.contact_id, ${person}
               FROM invoices i LEFT JOIN contacts c ON c.id = i.contact_id
               WHERE i.location_id = ? AND i.kind = 'estimate' AND i.status != 'void' AND i.id NOT IN (SELECT estimate_id FROM deal_quotes WHERE location_id = ? AND estimate_id IS NOT NULL)
               ORDER BY i.updated_at DESC LIMIT 60`,
              loc,
              loc,
            )
            .map((r) => ({ kind: 'estimate' as const, id: r.id, number: r.status === 'draft' ? '' : r.number, name: who(r), contact_id: r.contact_id, title: viText(r.title ?? ''), total_cents: r.total_cents, currency: r.currency, status: r.status, at: r.sent_at ?? r.created_at, valid_until: r.due_at }))
        : [];
      const rows = [...quotes, ...estimates].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 60);
      const since = iso(Date.now() - 30 * DAY);
      const n = (col: string) => Number(db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM deal_quotes q JOIN opportunities o ON o.id = q.deal_id WHERE q.location_id = ? AND q.sent_at >= ? AND q.status != 'void' AND q.${col} IS NOT NULL${own}`, loc, since, ...op)!.n);
      return { today, rows, last30: { sent: n('sent_at'), viewed: n('viewed_at'), accepted: n('accepted_at') } };
    });

    router.get('/api/billing/payments', 'location', (ctx) => {
      const loc = ctx.locationId;
      const now = Date.now();
      // Opened VietQR pages of the last two weeks (the newest per thing to pay), and transfers that were too small.
      const waiting = db
        .all<any>(
          `SELECT s.id, s.purpose, s.ref_id, s.amount_cents, s.currency, s.description, s.created_at, json_extract(s.meta, '$.vietqr_code') AS code, json_extract(s.meta, '$.vietqr_underpaid') AS short,
             json_extract(s.meta, '$.name') AS payer, i.number, i.status AS invoice_status, ${person}
           FROM pay_sessions s LEFT JOIN invoices i ON s.purpose = 'invoice' AND i.id = s.ref_id AND i.location_id = s.location_id LEFT JOIN contacts c ON c.id = i.contact_id
           WHERE s.location_id = ? AND s.provider = 'vietqr' AND s.created_at >= ?
             AND (s.status IN ('open', 'pending') OR (s.status IN ('expired', 'cancelled', 'failed') AND json_extract(s.meta, '$.vietqr_underpaid') IS NOT NULL))
           ORDER BY s.created_at DESC`,
          loc,
          iso(now - 14 * DAY),
        )
        .filter((r, i, all) => (r.purpose !== 'invoice' || r.invoice_status === 'sent') && all.findIndex((x) => x.purpose === r.purpose && x.ref_id === r.ref_id) === i)
        .slice(0, 20)
        .map((r) => ({ id: r.id, name: contactName(r) || r.company || r.payer || 'Khách lẻ', at: r.created_at, amount_cents: r.amount_cents, short_cents: r.short === null ? null : Math.round(Number(r.short) * 100), currency: r.currency, ref: r.number || r.description || '', invoice_id: r.purpose === 'invoice' ? r.ref_id : null, code: r.code ?? '' }));
      const paid = db
        .all<any>(
          `SELECT p.id, p.amount_cents, p.paid_at, p.method, p.source, i.id AS invoice_id, i.number, i.title, i.currency, ${person}
           FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id LEFT JOIN contacts c ON c.id = i.contact_id
           WHERE p.location_id = ? AND p.kind = 'payment' AND NOT EXISTS (SELECT 1 FROM invoice_payments x WHERE x.reverses_id = p.id)
           ORDER BY p.paid_at DESC LIMIT 50`,
          loc,
        )
        .map((r) => ({ id: r.id, name: who(r), at: r.paid_at, amount_cents: r.amount_cents, currency: r.currency, number: r.number, invoice_id: r.invoice_id, method: r.method ?? '', auto: r.source !== 'manual' }));
      const acc = db.get<{ hint: string }>(`SELECT hint FROM pay_accounts WHERE location_id = ? AND provider = 'vietqr'`, loc);
      const currency = paid[0]?.currency ?? defaultCurrency();
      const sum = (from: number, to: number) =>
        Number(
          db.get<{ v: number }>(
            `SELECT COALESCE(SUM(p.amount_cents), 0) AS v FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id
             WHERE p.location_id = ? AND i.currency = ? AND p.kind = 'payment' AND p.paid_at >= ? AND p.paid_at < ?
               AND NOT EXISTS (SELECT 1 FROM invoice_payments x WHERE x.reverses_id = p.id)`,
            loc,
            currency,
            iso(from),
            iso(to),
          )!.v,
        );
      return { currency, last7: sum(now - 7 * DAY, now + DAY), bank: acc?.hint ?? null, waiting, paid };
    });

    router.get('/api/billing/products', 'location', (ctx) => {
      const loc = ctx.locationId;
      // ?all=1 (the Sản phẩm screen of shell v2): products taken off sale too, with their store fields (kind, picture, collections)
      const all = ctx.query.get('all') === '1';
      const list = db.all<any>(`SELECT id, name, description, price_cents, currency, tax_rate, recurring, active, payment_link FROM products WHERE location_id = ?${all ? '' : ' AND active = 1'} ORDER BY name`, loc);
      const lines = db
        .all<{ items: string }>(`SELECT items FROM invoices WHERE location_id = ? AND kind = 'invoice' AND status IN ('sent', 'paid') AND issued_at >= ?`, loc, iso(Date.now() - 30 * DAY))
        .flatMap((r) => JSON.parse(r.items || '[]') as { product_id?: string; name?: string; qty?: unknown }[]);
      const sold = soldByProduct(list, lines);
      const stock = !mayRead(app, ctx, '/api/inventory/stock')
        ? new Map<string, { qty: number; low: number }>()
        : new Map(
            db
              .all<{ product_id: string; qty: number; low: number }>(
                `SELECT x.product_id, SUM(x.qty) AS qty, MAX(x.min_stock > 0 AND x.qty <= x.min_stock) AS low FROM
                   (SELECT a.product_id, a.min_stock, COALESCE((SELECT SUM(s.qty) FROM inv_stock s WHERE s.article_id = a.id), 0) AS qty
                    FROM inv_articles a WHERE a.location_id = ? AND a.active = 1 AND a.track = 1 AND a.product_id IS NOT NULL) x GROUP BY x.product_id`,
                loc,
              )
              .map((r) => [r.product_id, r]),
          );
      const store = all ? new Map(catalog(app, loc).map((c) => [c.id, c])) : null;
      const inStore = all ? new Set(db.all<{ product_id: string }>('SELECT product_id FROM store_products WHERE location_id = ?', loc).map((r) => r.product_id)) : null;
      const shop = (id: string, own: number | null) => {
        const c = store?.get(id);
        if (!c) return {};
        // variants carry the stock when there are some (the product's own article has none then)
        const vstock = c.variants.some((v) => v.stock !== null) ? c.variants.reduce((n, v) => n + (v.stock ?? 0), 0) : null;
        return { kind: c.kind, in_store: inStore!.has(id), published: c.published, image: c.images[0] ?? null, collection_ids: c.collection_ids, variants: c.variants.length, allow_backorder: c.allow_backorder, stock: own ?? (mayRead(app, ctx, '/api/inventory/stock') ? vstock : null) };
      };
      const products = list
        .map((p) => {
          const own = stock.has(p.id) ? Math.round(stock.get(p.id)!.qty * 1000) / 1000 : null;
          return { ...p, active: p.active !== 0, name: viText(p.name), description: viText(p.description ?? ''), sold30: sold.get(p.id) ?? 0, stock: own, low: !!stock.get(p.id)?.low, ...shop(p.id, own) };
        })
        .sort((a, b) => Number(b.low) - Number(a.low) || b.sold30 - a.sold30 || a.name.localeCompare(b.name, 'vi'));
      return { products };
    });
  },
};
