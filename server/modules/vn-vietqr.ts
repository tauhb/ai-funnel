import { timingSafeEqual } from 'node:crypto';
import type { App, Module } from '../core/app.js';
import { HttpError, bad, html, notFound, redirect, type RawResult } from '../core/http.js';
import { publicPage } from '../core/page.js';
import { escapeHtml } from '../core/template.js';
import { now } from '../core/util.js';
import { qrSvg } from '../services/giro-code.js';
import { accountOf, applyState, getSession, registerPayProvider, saveAccount, sessionByRef, type PayProvider, type PaySession } from '../services/pay-registry.js';
import { VN_BANKS, bankName, codesIn, paymentCode, vietQrPayload } from '../services/vietqr.js';

/**
 * AI Funnel (V5): VietQR as a payment provider next to Stripe, PayPal and Mollie (services/pay-registry.ts). Invoices, buy links,
 * bookings and the shop offer it like any other provider: the buyer chooses "Chuyển khoản VietQR" on /pay/<id> and gets a page
 * with the QR (bank, account, exact amount and a payment code in the transfer content) that every Vietnamese banking app scans.
 *
 * Confirmation: SePay (sepay.vn) watches the bank account and calls POST /hooks/sepay/<locationId> for every incoming transfer
 * (header "Authorization: Apikey <key>"); the payment code in the content finds the session, the amount must cover it. Without
 * SePay the team confirms the transfer by hand (POST /api/pay/vietqr/sessions/:id/confirm). Only VND.
 *
 *   GET/PUT/DELETE /api/pay/vietqr       settings of the sub-account (bank BIN, account, holder, SePay key – sealed)
 *   GET  /pay/vietqr/:id                 the QR page;  GET /pay/vietqr/:id/status  for its polling
 *   POST /hooks/sepay/:locationId        SePay webhook
 */

const ID = 'vietqr';

interface Opts {
  bin: string;
  account: string;
  holder: string;
}
const optsOf = (app: App, loc: string): Opts | null => {
  const o = accountOf(app, loc, ID)?.options as Partial<Opts> | undefined;
  return o?.bin && o.account ? { bin: o.bin, account: o.account, holder: o.holder ?? '' } : null;
};

const vnd = (cents: number) => `${new Intl.NumberFormat('vi-VN').format(Math.round(cents / 100))} ₫`;

function provider(): PayProvider {
  return {
    id: ID,
    label: 'Chuyển khoản VietQR',
    methods: () => ['Quét mã QR ngân hàng'],
    ready: (app, loc) => !!optsOf(app, loc),
    async create(app, s) {
      if (s.currency !== 'VND') throw bad('VietQR chỉ nhận thanh toán bằng VND');
      if (!optsOf(app, s.location_id)) throw bad('VietQR chưa được thiết lập (Cài đặt → Thanh toán)');
      // the code goes into the transfer content; pay_refs maps it back to this session
      const code = typeof s.meta.vietqr_code === 'string' ? s.meta.vietqr_code : paymentCode();
      app.db.run(`UPDATE pay_sessions SET meta = json_set(meta, '$.vietqr_code', ?) WHERE id = ?`, code, s.id);
      return { provider_ref: code, url: `/pay/vietqr/${s.id}` };
    },
    // The money only becomes known through SePay or the team – the session itself is the state.
    async fetch(_app, s) {
      return { status: s.status === 'paid' ? 'paid' : 'open' };
    },
    async refund() {
      throw bad('Hoàn tiền VietQR: vui lòng chuyển khoản lại cho khách từ ngân hàng của bạn');
    },
  };
}

function qrPage(app: App, s: PaySession): RawResult {
  const loc = app.location(s.location_id);
  const o = optsOf(app, s.location_id);
  const code = String(s.meta.vietqr_code ?? '');
  const color = loc?.settings?.branding?.color || undefined;
  if (!o || !code) return html(publicPage({ title: 'Thanh toán', body: '<div class="wrap"><div class="card"><h1>Không tìm thấy</h1><p>Liên kết thanh toán này không còn hiệu lực.</p></div></div>' }), 404);
  const amount = Math.round(s.amount_cents / 100);
  const payload = vietQrPayload({ bin: o.bin, account: o.account, amount, content: code });
  const row = (label: string, value: string, copy = value) =>
    `<div class="vq-row"><span class="muted">${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><button type="button" class="btn secondary vq-copy" data-copy="${escapeHtml(copy)}">Sao chép</button></div>`;
  const body = `
<div class="wrap"><div class="card">
  <p class="muted" style="margin:0 0 4px">${escapeHtml(loc?.name ?? '')}</p>
  <h1>Chuyển khoản bằng mã QR</h1>
  <p class="muted">${escapeHtml(s.description)}</p>
  <div id="vq-open">
    <div class="vq-qr">${qrSvg(payload, 240).replace('GiroCode zum Bezahlen per Banking-App', 'Mã VietQR để chuyển khoản')}</div>
    <p style="text-align:center">Mở ứng dụng ngân hàng → <strong>Quét QR</strong>. Số tiền và nội dung đã được điền sẵn.</p>
    ${row('Ngân hàng', bankName(o.bin))}
    ${row('Số tài khoản', o.account)}
    ${o.holder ? row('Chủ tài khoản', o.holder) : ''}
    ${row('Số tiền', vnd(s.amount_cents), String(amount))}
    ${row('Nội dung', code)}
    <p class="muted" style="font-size:13px">Vui lòng giữ đúng nội dung <strong>${escapeHtml(code)}</strong> để hệ thống tự xác nhận. Trang này tự cập nhật khi tiền về.</p>
  </div>
  <div id="vq-paid" hidden><p class="ok">Đã nhận thanh toán – cảm ơn bạn!</p></div>
</div></div>
<style>.vq-qr{display:flex;justify-content:center;margin:12px 0}.vq-row{display:grid;grid-template-columns:120px 1fr auto;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)}.vq-copy{padding:4px 10px;font-size:13px}</style>
<script>
(function () {
  document.querySelectorAll('.vq-copy').forEach(function (b) {
    b.addEventListener('click', function () { navigator.clipboard && navigator.clipboard.writeText(b.getAttribute('data-copy')); b.textContent = 'Đã chép'; setTimeout(function () { b.textContent = 'Sao chép'; }, 1500); });
  });
  var id = ${JSON.stringify(s.id)};
  function poll() {
    fetch('/pay/vietqr/' + id + '/status', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (j.status === 'paid') { document.getElementById('vq-open').hidden = true; document.getElementById('vq-paid').hidden = false; setTimeout(function () { location.href = '/pay/' + id + '/return'; }, 1500); }
      else setTimeout(poll, 5000);
    }).catch(function () { setTimeout(poll, 10000); });
  }
  setTimeout(poll, 5000);
})();
</script>`;
  const r = html(publicPage({ title: 'Thanh toán VietQR', body, color }));
  r.headers['cache-control'] = 'no-store';
  return r;
}

const sameKey = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export const vietQrModule: Module = {
  name: 'vn-vietqr',
  register(app) {
    registerPayProvider(app, provider());
    const { router } = app;

    // --- settings ---------------------------------------------------------------------------------------------------
    const view = (loc: string) => {
      const acc = accountOf(app, loc, ID);
      const o = optsOf(app, loc);
      return {
        ready: !!o,
        bin: o?.bin ?? '',
        account: o?.account ?? '',
        holder: o?.holder ?? '',
        sepay_set: !!acc?.secrets.sepay_key,
        webhook_url: `${app.baseUrl()}/hooks/sepay/${loc}`,
        banks: VN_BANKS.map(([bin, name]) => ({ bin, name })),
      };
    };
    router.get('/api/pay/vietqr', 'location', (ctx) => view(ctx.locationId));
    router.put('/api/pay/vietqr', 'location', (ctx) => {
      const b = ctx.body ?? {};
      const bin = String(b.bin ?? '').trim();
      const account = String(b.account ?? '').replace(/\s+/g, '');
      const holder = String(b.holder ?? '').trim().slice(0, 80);
      // checks BIN and account the same way the QR does
      try {
        vietQrPayload({ bin, account });
      } catch (e) {
        throw bad((e as Error).message);
      }
      const prev = accountOf(app, ctx.locationId, ID);
      const key = typeof b.sepay_key === 'string' ? b.sepay_key.trim() : undefined;
      const secrets = { ...(prev?.secrets ?? {}) };
      if (key === '') delete secrets.sepay_key;
      else if (key && !/^•+$/.test(key)) {
        if (key.length < 8 || key.length > 200) throw bad('Khóa API SePay không hợp lệ');
        secrets.sepay_key = key;
      }
      saveAccount(app, ctx.locationId, ID, { secrets, options: { bin, account, holder }, hint: `${bankName(bin)} · ${account.slice(-4)}`, checked_at: now() });
      return view(ctx.locationId);
    });
    router.delete('/api/pay/vietqr', 'location', (ctx) => {
      app.db.run('DELETE FROM pay_accounts WHERE location_id = ? AND provider = ?', ctx.locationId, ID);
      return { ok: true };
    });
    /** The team saw the money on the bank statement (no SePay): settle the session by hand. */
    router.post('/api/pay/vietqr/sessions/:id/confirm', 'location', async (ctx) => {
      const s = getSession(app, ctx.params.id);
      if (!s || s.location_id !== ctx.locationId || s.provider !== ID) throw notFound('Không tìm thấy phiên thanh toán');
      await applyState(app, s, { status: 'paid', amount_cents: s.amount_cents, currency: 'VND', capture_ref: 'manual' }, ID);
      return { ok: true };
    });

    // --- the buyer's page ------------------------------------------------------------------------------------------
    router.get('/pay/vietqr/:id', 'public', (ctx) => {
      const s = getSession(app, ctx.params.id);
      if (!s || s.provider !== ID) return html(publicPage({ title: 'Thanh toán', body: '<div class="wrap"><div class="card"><h1>Không tìm thấy</h1></div></div>' }), 404);
      if (s.status === 'paid') return redirect(`/pay/${s.id}/return`, 303);
      return qrPage(app, s);
    });
    router.get('/pay/vietqr/:id/status', 'public', (ctx) => {
      const s = getSession(app, ctx.params.id);
      return { status: s && s.provider === ID ? (s.status === 'paid' ? 'paid' : 'open') : 'unknown' };
    });

    // --- SePay webhook ---------------------------------------------------------------------------------------------
    router.post('/hooks/sepay/:locationId', 'public', async (ctx) => {
      const loc = ctx.params.locationId;
      const acc = accountOf(app, loc, ID);
      const key = acc?.secrets.sepay_key;
      const auth = String(ctx.req.headers.authorization ?? '').replace(/^Apikey\s+/i, '').trim();
      if (!key || !auth || !sameKey(auth, key)) throw new HttpError(401, 'Sai khóa API SePay');
      const b = ctx.body ?? {};
      if (String(b.transferType ?? 'in') !== 'in') return { success: true };
      const amount = Math.round(Number(b.transferAmount) || 0);
      for (const code of codesIn(`${b.code ?? ''} ${b.content ?? ''} ${b.description ?? ''}`)) {
        const s = sessionByRef(app, loc, ID, code);
        if (!s || s.status === 'paid') continue;
        // underpaid: noted for the team, not settled
        if (amount * 100 < s.amount_cents) {
          app.db.run(`UPDATE pay_sessions SET meta = json_set(meta, '$.vietqr_underpaid', ?) WHERE id = ?`, amount, s.id);
          continue;
        }
        await applyState(app, s, { status: 'paid', amount_cents: amount * 100, currency: 'VND', capture_ref: String(b.referenceCode ?? b.id ?? '') }, ID);
      }
      return { success: true };
    });
  },
};
