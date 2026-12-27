import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { App, Module } from '../core/app.js';
import { parseJson } from '../core/db.js';
import { HttpError, bad, notFound, str, type RawResult } from '../core/http.js';
import { escapeHtml } from '../core/template.js';
import { id, now } from '../core/util.js';
import { decodeImage } from '../services/community.js';
import { imgTag } from '../services/site-blocks.js';
import { storeByKey, storeKey } from '../services/store-catalog.js';
import { throttled } from './store-public.js';
import type { ReviewStats, StoreReviews } from './store-site.js';

/**
 * Product reviews (docs/store.md#reviews): only who received the goods writes one – on the page of the order, one per product – with
 * stars, text and photos. The shop answers; it can hide a review only for a reason from the list, and the product page says how many
 * are hidden and why. The average counts every review that is shown.
 */

export const HIDE_REASONS = [
  ['tuc-tiu', 'Ngôn từ tục tĩu, xúc phạm'],
  ['ca-nhan', 'Lộ thông tin cá nhân'],
  ['quang-cao', 'Quảng cáo, chèn liên kết'],
  ['lac-de', 'Không nói về sản phẩm'],
  ['trai-luat', 'Nội dung trái pháp luật'],
] as const;
const reasonText = (k: string) => HIDE_REASONS.find(([x]) => x === k)?.[1] ?? '';
const MAX_IMAGES = 4;
const IMAGE_BYTES = 1.5 * 1024 * 1024;
const SHOWN = 20;

const day = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

/** Has the buyer got this line? Goods once they are delivered, digital products once they are paid; gift cards have no reviews. */
export const canReview = (o: { status: string; delivered_at: string | null }, item: { kind: string }) => item.kind !== 'gift_card' && (!!o.delivered_at || (item.kind === 'digital' && o.status === 'paid'));

export const storeReviewsModule: Module = {
  name: 'store-reviews',
  migrations: [
    [
      '001-reviews',
      `CREATE TABLE store_reviews (
        id TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        order_id TEXT NOT NULL REFERENCES store_orders(id) ON DELETE CASCADE, product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        variant TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5), body TEXT NOT NULL DEFAULT '',
        images TEXT NOT NULL DEFAULT '[]', hidden_reason TEXT NOT NULL DEFAULT '', reply TEXT NOT NULL DEFAULT '', replied_at TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        UNIQUE (order_id, product_id)
      );
      CREATE INDEX store_reviews_product ON store_reviews(location_id, product_id, hidden_reason);`,
    ],
  ],
  register(app: App) {
    const { db, router } = app;
    const dir = () => join(app.config.dataDir, 'store-reviews');
    const drop = (files: string[]) => files.forEach((f) => /^[\w-]+\.\w+$/.test(f) && rmSync(join(dir(), f), { force: true }));
    app.services.bodyLimits = [...(app.services.bodyLimits ?? []), { match: (m: string, p: string) => m === 'POST' && /^\/api\/public\/store\/[^/]+\/order\/[^/]+\/review$/.test(p), bytes: Math.ceil(MAX_IMAGES * IMAGE_BYTES * 1.4) + 64 * 1024 }];

    const imageUrl = (loc: string, file: string) => `/store/${encodeURIComponent(storeKey(app, loc))}/review/${file}`;
    const starsHtml = (n: number) => `<span class="rst" role="img" aria-label="${n} trên 5 sao">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
    const shownOf = (loc: string, productId: string, limit = SHOWN) => db.all<any>(`SELECT * FROM store_reviews WHERE location_id = ? AND product_id = ? AND hidden_reason = '' ORDER BY created_at DESC LIMIT ?`, loc, productId, limit).map((r) => parseJson(r, ['images']));

    const service: StoreReviews = {
      stats: (loc) =>
        new Map(db.all<any>(`SELECT product_id, COUNT(*) AS n, AVG(rating) AS avg FROM store_reviews WHERE location_id = ? AND hidden_reason = '' GROUP BY product_id`, loc).map((r): [string, ReviewStats] => [r.product_id, { n: r.n, avg: Math.round(r.avg * 10) / 10 }])),
      schema: (loc, productId) =>
        shownOf(loc, productId, 5).map((r) => ({ '@type': 'Review', reviewRating: { '@type': 'Rating', ratingValue: r.rating }, author: { '@type': 'Person', name: r.name }, datePublished: r.created_at.slice(0, 10), ...(r.body ? { reviewBody: r.body } : {}) })),
      html: (env, p) => {
        const st = service.stats(env.locationId).get(p.id);
        const hidden = db.all<{ hidden_reason: string; n: number }>(`SELECT hidden_reason, COUNT(*) AS n FROM store_reviews WHERE location_id = ? AND product_id = ? AND hidden_reason != '' GROUP BY hidden_reason`, env.locationId, p.id);
        if (!st && !hidden.length) return '';
        const count = new Map(db.all<{ rating: number; n: number }>(`SELECT rating, COUNT(*) AS n FROM store_reviews WHERE location_id = ? AND product_id = ? AND hidden_reason = '' GROUP BY rating`, env.locationId, p.id).map((r) => [r.rating, r.n]));
        const list = shownOf(env.locationId, p.id)
          .map(
            (r) => `<article class="rv"><p class="rvh">${starsHtml(r.rating)} <b>${escapeHtml(r.name)}</b> <span class="muted">${day(r.created_at)}${r.variant ? `, loại ${escapeHtml(r.variant)}` : ''}</span></p>${r.body ? `<p class="rvb">${escapeHtml(r.body)}</p>` : ''}${r.images.length ? `<div class="rvi">${r.images.map((f: string, i: number) => `<a href="${escapeHtml(imageUrl(env.locationId, f))}" target="_blank" rel="noopener">${imgTag(env, { src: imageUrl(env.locationId, f), alt: `Ảnh ${i + 1} của ${r.name}`, count: false })}</a>`).join('')}</div>` : ''}${r.reply ? `<div class="rvr"><b>Cửa hàng trả lời</b><p class="rvb">${escapeHtml(r.reply)}</p></div>` : ''}</article>`,
          )
          .join('');
        const bars = st ? `<ul class="rbar">${[5, 4, 3, 2, 1].map((n) => `<li><span>${n} sao</span><progress max="${st.n}" value="${count.get(n) ?? 0}" aria-label="${n} sao"></progress><span>${count.get(n) ?? 0}</span></li>`).join('')}</ul>` : '';
        const hiddenNote = hidden.length ? `<p class="muted">${hidden.reduce((n, h) => n + h.n, 0)} đánh giá bị ẩn: ${hidden.map((h) => `${escapeHtml(reasonText(h.hidden_reason).toLowerCase())} (${h.n})`).join(', ')}.</p>` : '';
        return `<style>.srev{max-width:none}.rsum{display:grid;grid-template-columns:auto minmax(0,360px);gap:1em 3em;align-items:center;margin-bottom:2em}@media (max-width:560px){.rsum{grid-template-columns:1fr}}.ravg{font-size:var(--fs-4);font-weight:700;margin:0;line-height:1.1}.rst{color:var(--text);letter-spacing:.05em}.rst i{font-style:normal;opacity:.25}.rbar{list-style:none;margin:0;padding:0}.rbar li{display:grid;grid-template-columns:3.6em 1fr 2em;gap:.8em;align-items:center}.rbar progress{width:100%;height:.6em;appearance:none;border:0;background:var(--c-surface)}.rbar progress::-webkit-progress-bar{background:var(--c-surface)}.rbar progress::-webkit-progress-value{background:var(--text)}.rbar progress::-moz-progress-bar{background:var(--text)}.rv{margin:0 0 2em;max-width:68ch}.rvh{margin:0 0 .3em}.rvb{white-space:pre-line;margin:0}.rvi{display:flex;gap:.5em;margin-top:.7em;flex-wrap:wrap}.rvi img{width:92px;height:92px;object-fit:cover;border-radius:var(--r-sm);display:block}.rvr{background:var(--c-surface);border-radius:var(--r-md);padding:.8em 1em;margin-top:.8em}</style>
<section class="smore srev" id="danh-gia"><h2>Đánh giá của người mua</h2>${st ? `<div class="rsum"><div><p class="ravg">${String(st.avg).replace('.', ',')}/5</p><p class="muted" style="margin:0">${st.n} đánh giá từ đơn đã giao</p></div>${bars}</div>` : ''}${list}${st && st.n > SHOWN ? `<p class="muted">Đang hiện ${SHOWN} đánh giá mới nhất trên ${st.n}.</p>` : ''}${hiddenNote}</section>`;
      },
    };
    app.services.storeReviews = service;

    // --- the buyer: on the page of the order -----------------------------------------------------------------------------------------
    const orderOf = (key: string, token: string) => {
      const found = storeByKey(app, key);
      return found ? parseJson(db.get<any>('SELECT * FROM store_orders WHERE token = ? AND location_id = ?', token, found.locationId), ['items']) : undefined;
    };
    /** The review forms of an order: one per product the buyer has received. */
    app.services.storeReviewForms = (o: any): string => {
      const items = [...new Map((o.items as any[]).filter((i) => canReview(o, i)).map((i) => [i.product_id, i])).values()].filter((i) => db.get('SELECT 1 AS x FROM products WHERE id = ? AND location_id = ?', i.product_id, o.location_id));
      if (!items.length) return '';
      const given = String(o.name ?? '').trim().split(/\s+/).pop() ?? '';
      const forms = items
        .map((it) => {
          const r = parseJson(db.get<any>('SELECT * FROM store_reviews WHERE location_id = ? AND order_id = ? AND product_id = ?', o.location_id, o.id, it.product_id), ['images']);
          const n = escapeHtml(it.product_id);
          return `<form class="rvf" data-product="${n}"><h3>${escapeHtml(it.name)}</h3>${r?.hidden_reason ? `<p class="error">Đánh giá này đang bị ẩn: ${escapeHtml(reasonText(r.hidden_reason))}. Sửa lại nội dung để cửa hàng xem lại.</p>` : ''}
<fieldset class="rvs"><legend>Số sao</legend>${[1, 2, 3, 4, 5].map((s) => `<label><input type="radio" name="rating" value="${s}" required${r?.rating === s ? ' checked' : ''}><span>${s}</span></label>`).join('')}</fieldset>
<label for="b-${n}">Nhận xét</label><textarea id="b-${n}" name="body" maxlength="2000" placeholder="Hàng có đúng mô tả không? Dùng thế nào?">${escapeHtml(r?.body ?? '')}</textarea>
<label for="n-${n}">Tên hiện trên đánh giá</label><input id="n-${n}" name="name" maxlength="40" required value="${escapeHtml(r?.name ?? given)}">
<label for="i-${n}">Ảnh, tối đa ${MAX_IMAGES}</label><input id="i-${n}" type="file" name="files" accept="image/*" multiple>${r?.images?.length ? `<p class="muted">Đã có ${r.images.length} ảnh. Chọn ảnh mới sẽ thay ảnh cũ.</p>` : ''}
<p><button type="submit">${r ? 'Cập nhật đánh giá' : 'Gửi đánh giá'}</button></p><p class="rvm" role="status"></p></form>`;
        })
        .join('');
      return `<div class="card" id="danh-gia" style="margin-top:16px"><style>.rvs{border:0;padding:0;margin:0}.rvs legend{font-weight:600;font-size:14px;padding:0 0 6px}.rvs label{display:inline-block;margin:0 6px 0 0;cursor:pointer}.rvs input{position:absolute;opacity:0;width:1px}.rvs span{display:inline-grid;place-items:center;width:46px;height:46px;border-radius:9px;background:#f3f4f6;font-size:16px}.rvs input:checked+span{background:var(--brand);color:#fff}.rvs input:focus-visible+span{outline:2px solid var(--brand);outline-offset:2px}.rvf+.rvf{margin-top:32px}</style>
<h2>Đánh giá hàng đã nhận</h2><p class="muted">Mỗi sản phẩm một đánh giá, hiện công khai trên trang sản phẩm.</p>${forms}</div>
<script>(function(){var url=${JSON.stringify(`/api/public/store/${encodeURIComponent(storeKey(app, o.location_id))}/order/${o.token}/review`)};
/* photos are scaled down here: small uploads, and the camera's place and time data stays on the phone */
function shrink(f){return new Promise(function(ok,no){var u=URL.createObjectURL(f),i=new Image();i.onload=function(){var k=Math.min(1,1400/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=Math.round(i.width*k);c.height=Math.round(i.height*k);var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(u);ok(c.toDataURL('image/jpeg',.82))};i.onerror=function(){no(new Error('Không đọc được ảnh '+f.name))};i.src=u})}
document.querySelectorAll('.rvf').forEach(function(f){f.onsubmit=function(e){e.preventDefault();var b=f.querySelector('button'),m=f.querySelector('.rvm');b.disabled=true;m.className='rvm';m.textContent='Đang gửi';
var r=f.querySelector('input[name=rating]:checked');Promise.all([].slice.call(f.files.files,0,${MAX_IMAGES}).map(shrink)).then(function(im){return fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({product_id:f.dataset.product,rating:r?Number(r.value):0,body:f.elements.body.value,name:f.elements.name.value,images:im.length?im:undefined})})}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error||'Chưa gửi được. Hãy thử lại.');m.className='rvm ok';m.textContent=j.hidden?'Đã gửi. Cửa hàng sẽ xem lại.':'Cảm ơn bạn. Đánh giá đã hiện trên trang sản phẩm.'})}).catch(function(x){m.className='rvm error';m.textContent=x.message}).then(function(){b.disabled=false})}})})()</script>`;
    };

    router.post('/api/public/store/:key/order/:token/review', 'public', (ctx) => {
      if (throttled(`rev:${ctx.ip}`, 30)) throw new HttpError(429, 'Bạn gửi quá nhanh. Hãy thử lại sau ít phút.');
      const o = orderOf(ctx.params.key, ctx.params.token);
      if (!o) throw notFound('Không tìm thấy đơn hàng');
      const b = ctx.body ?? {};
      const item = (o.items as any[]).find((i) => i.product_id === b.product_id);
      if (!item) throw bad('Đơn này không có sản phẩm đó');
      if (!canReview(o, item)) throw new HttpError(403, 'Chỉ đánh giá được sau khi đã nhận hàng');
      const rating = Number(b.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw bad('Hãy chọn số sao từ 1 đến 5');
      const body = str(b.body, 'Nhận xét', { max: 2000 }).trim();
      const name = str(b.name, 'Tên', { max: 40 }).trim() || 'Người mua';
      const images = Array.isArray(b.images) ? b.images : undefined;
      if (images && images.length > MAX_IMAGES) throw bad(`Tối đa ${MAX_IMAGES} ảnh`);
      let decoded: ReturnType<typeof decodeImage>[] | undefined;
      try {
        decoded = images?.map((d: unknown) => decodeImage(String(d), IMAGE_BYTES));
      } catch (e) {
        throw bad((e as Error).message);
      }
      const cur = parseJson(db.get<any>('SELECT * FROM store_reviews WHERE location_id = ? AND order_id = ? AND product_id = ?', o.location_id, o.id, item.product_id), ['images']);
      const files = decoded?.map((img) => {
        mkdirSync(dir(), { recursive: true });
        const file = `${id(24)}${img.ext}`;
        writeFileSync(join(dir(), file), img.buf);
        return file;
      });
      const row = { variant: String(item.variant ?? ''), name, rating, body, ...(files ? { images: files } : {}), updated_at: now() };
      if (cur) {
        db.update('store_reviews', cur.id, row, o.location_id);
        if (files) drop(cur.images);
      } else db.insert('store_reviews', { id: id(), location_id: o.location_id, order_id: o.id, product_id: item.product_id, images: [], created_at: now(), ...row });
      return { ok: true, hidden: !!cur?.hidden_reason };
    });

    /** A photo is public only while its review is shown. */
    const photo = (file: string): RawResult => {
      const path = join(dir(), file);
      if (!existsSync(path)) throw notFound();
      const mime = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' }[file.split('.')[1]] ?? 'application/octet-stream';
      return { __raw: true, status: 200, headers: { 'content-type': mime, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" }, body: readFileSync(path) };
    };
    const FILE = /^[\w-]{10,40}\.(jpg|png|gif|webp)$/;
    router.get('/store/:key/review/:file', 'public', (ctx) => {
      const found = storeByKey(app, ctx.params.key);
      if (!found || !FILE.test(ctx.params.file) || !db.get(`SELECT 1 AS x FROM store_reviews, json_each(store_reviews.images) j WHERE location_id = ? AND hidden_reason = '' AND j.value = ?`, found.locationId, ctx.params.file)) throw notFound();
      return photo(ctx.params.file);
    });

    // --- the shop --------------------------------------------------------------------------------------------------------------------
    router.get('/api/store/reviews', 'location', (ctx) => {
      const rows = db.all<any>(`SELECT r.*, p.name AS product_name, o.number AS order_number FROM store_reviews r JOIN products p ON p.id = r.product_id JOIN store_orders o ON o.id = r.order_id WHERE r.location_id = ? ORDER BY r.created_at DESC LIMIT 500`, ctx.locationId);
      return { reasons: HIDE_REASONS, reviews: rows.map((r) => parseJson(r, ['images'])).map((r) => ({ ...r, hidden_label: reasonText(r.hidden_reason), images: r.images.map((f: string) => `/api/store/reviews/image/${f}?locationId=${ctx.locationId}`) })) };
    });
    router.get('/api/store/reviews/image/:file', 'location', (ctx) => {
      if (!FILE.test(ctx.params.file) || !db.get('SELECT 1 AS x FROM store_reviews, json_each(store_reviews.images) j WHERE location_id = ? AND j.value = ?', ctx.locationId, ctx.params.file)) throw notFound();
      return photo(ctx.params.file);
    });
    router.patch('/api/store/reviews/:id', 'location', (ctx) => {
      const r = db.get<any>('SELECT * FROM store_reviews WHERE id = ? AND location_id = ?', ctx.params.id, ctx.locationId);
      if (!r) throw notFound('Không tìm thấy đánh giá');
      const b = ctx.body ?? {};
      const patch: Record<string, unknown> = { updated_at: now() };
      if (b.reply !== undefined) {
        patch.reply = str(b.reply, 'Trả lời', { max: 2000 }).trim();
        patch.replied_at = patch.reply ? now() : null;
      }
      if (b.hidden_reason !== undefined) {
        const why = String(b.hidden_reason);
        if (why && !reasonText(why)) throw bad('Chỉ được ẩn đánh giá khi có lý do trong danh sách');
        patch.hidden_reason = why;
      }
      db.update('store_reviews', r.id, patch, ctx.locationId);
      if (patch.hidden_reason !== undefined && patch.hidden_reason !== r.hidden_reason) app.services.audit?.({ ctx, action: patch.hidden_reason ? 'store.review_hidden' : 'store.review_shown', locationId: ctx.locationId, entityId: r.id, summary: patch.hidden_reason ? `Ẩn đánh giá ${r.rating} sao: ${reasonText(String(patch.hidden_reason))}` : `Hiện lại đánh giá ${r.rating} sao` });
      return { ok: true };
    });

    /** Deleting a contact takes their reviews along (name, words, photos). */
    app.services.privacyErase = [
      (_a: App, loc: string, contact: { id: string; email?: string }) => {
        const email = String(contact.email ?? '').trim().toLowerCase();
        const rows = db.all<any>(`SELECT r.id, r.images FROM store_reviews r JOIN store_orders o ON o.id = r.order_id WHERE r.location_id = ? AND (o.contact_id = ? OR (? != '' AND lower(o.email) = ?))`, loc, contact.id, email, email).map((r) => parseJson(r, ['images']));
        for (const r of rows) {
          drop(r.images);
          db.run('DELETE FROM store_reviews WHERE id = ? AND location_id = ?', r.id, loc);
        }
      },
      ...(app.services.privacyErase ?? []), // before the orders lose their contact
    ];
    app.services.privacyExport = [
      ...(app.services.privacyExport ?? []),
      (_a: App, loc: string, contact: { id: string; email?: string }) => {
        const rows = db.all(`SELECT o.number, r.rating, r.name, r.body, r.reply, r.created_at FROM store_reviews r JOIN store_orders o ON o.id = r.order_id WHERE r.location_id = ? AND (o.contact_id = ? OR (? != '' AND lower(o.email) = lower(?)))`, loc, contact.id, contact.email ?? '', contact.email ?? '');
        return rows.length ? { store_reviews: rows } : {};
      },
    ];
  },
};
