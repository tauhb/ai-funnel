import type { Module } from '../core/app.js';
import { bad } from '../core/http.js';
import { semicolonCsv } from '../services/bo-common.js';
import { chartMap, requireEnabled, todayYmd } from '../services/acc-ledger.js';
import { cleanRange } from '../services/acc-reports.js';
import { incomeStatement, monthly, trialBalance, vatList, vatReport } from '../services/acc-vn.js';

/**
 * Kế toán Việt Nam (hệ tài khoản Thông tư 133) – reports and spreadsheets.
 *
 *   GET /api/accounting/vn/income?from&to     kết quả kinh doanh
 *   GET /api/accounting/vn/monthly?year       doanh thu và lợi nhuận từng tháng
 *   GET /api/accounting/vn/trial?from&to      bảng cân đối phát sinh
 *   GET /api/accounting/vn/vat?period         thuế GTGT của tháng (2026-03) hoặc quý (2026-Q1)
 *   GET /api/accounting/vn/export/:what       nhat-ky | can-doi | ban-ra | mua-vao | ket-qua (CSV, opens in Excel)
 */
const dong = (cents: number) => Math.round(cents / 100);

export const accountingVnModule: Module = {
  name: 'accounting-vn',
  register(app) {
    const { db, router } = app;
    const need = (loc: string) => {
      const s = requireEnabled(app, loc);
      if (s.standard !== 'tt133') throw bad('Báo cáo này chỉ có với hệ tài khoản Việt Nam');
      return s;
    };
    const range = (q: URLSearchParams, loc: string) => cleanRange(q.get('from'), q.get('to'), Number(todayYmd(app, loc).slice(0, 4)));

    router.get('/api/accounting/vn/income', 'location', (ctx) => {
      need(ctx.locationId);
      const r = range(ctx.query, ctx.locationId);
      return incomeStatement(app, ctx.locationId, r.from, r.to);
    });
    router.get('/api/accounting/vn/monthly', 'location', (ctx) => {
      need(ctx.locationId);
      const y = Number(ctx.query.get('year') ?? todayYmd(app, ctx.locationId).slice(0, 4));
      if (!Number.isInteger(y) || y < 2000 || y > 2100) throw bad('Năm không hợp lệ');
      return { year: y, months: monthly(app, ctx.locationId, y) };
    });
    router.get('/api/accounting/vn/trial', 'location', (ctx) => {
      need(ctx.locationId);
      const r = range(ctx.query, ctx.locationId);
      return trialBalance(app, ctx.locationId, r.from, r.to);
    });
    router.get('/api/accounting/vn/vat', 'location', (ctx) => {
      need(ctx.locationId);
      return vatReport(app, ctx.locationId, String(ctx.query.get('period') ?? ''));
    });

    router.get('/api/accounting/vn/export/:what', 'location', (ctx) => {
      need(ctx.locationId);
      const loc = ctx.locationId;
      const r = range(ctx.query, loc);
      const what = ctx.params.what;
      let rows: (string | number)[][];
      if (what === 'nhat-ky') {
        const chart = chartMap(app, loc);
        rows = [
          ['Số bút toán', 'Ngày ghi sổ', 'Ngày chứng từ', 'Số chứng từ', 'Diễn giải', 'Đối tượng', 'Tài khoản', 'Tên tài khoản', 'Nợ', 'Có'],
          ...db
            .all<any>(
              `SELECT e.number, e.date, e.doc_date, e.doc_ref, e.text, e.party_name, l.account, l.side, l.cents
               FROM acc_entries e JOIN acc_lines l ON l.entry_id = e.id WHERE e.location_id = ? AND e.date >= ? AND e.date <= ? ORDER BY e.seq, l.line_no`,
              loc, r.from, r.to,
            )
            .map((x) => [x.number, x.date, x.doc_date, x.doc_ref, x.text, x.party_name, x.account, chart.get(x.account)?.name ?? '', x.side === 'S' ? dong(x.cents) : '', x.side === 'H' ? dong(x.cents) : '']),
        ];
      } else if (what === 'can-doi') {
        const t = trialBalance(app, loc, r.from, r.to);
        rows = [
          ['Tài khoản', 'Tên tài khoản', 'Nợ đầu kỳ', 'Có đầu kỳ', 'Phát sinh Nợ', 'Phát sinh Có', 'Nợ cuối kỳ', 'Có cuối kỳ'],
          ...t.rows.map((x) => [x.account, x.name, dong(x.open_debit), dong(x.open_credit), dong(x.debit_cents), dong(x.credit_cents), dong(x.close_debit), dong(x.close_credit)]),
          ['', 'Cộng', dong(t.totals.open_debit), dong(t.totals.open_credit), dong(t.totals.debit), dong(t.totals.credit), dong(t.totals.close_debit), dong(t.totals.close_credit)],
        ];
      } else if (what === 'ban-ra' || what === 'mua-vao') {
        rows = [
          ['Ngày hóa đơn', 'Số hóa đơn', what === 'ban-ra' ? 'Người mua' : 'Người bán', 'Mã số thuế', 'Nội dung', 'Thuế suất', 'Tiền chưa thuế', 'Thuế GTGT', 'Bút toán'],
          ...vatList(app, loc, what === 'ban-ra' ? 'out' : 'in', r.from, r.to).map((x) => [x.doc_date, x.doc_ref, x.party, x.tax_id, x.text, x.rate, dong(x.net_cents), dong(x.tax_cents), x.number]),
        ];
      } else if (what === 'ket-qua') {
        rows = [['Mã số', 'Chỉ tiêu', 'Số tiền'], ...incomeStatement(app, loc, r.from, r.to).lines.map((l) => [l.code, l.label, dong(l.cents)])];
      } else throw bad('Bảng này không có');
      app.services.audit?.({ ctx, action: `export:accounting/${what}`, route: `GET /api/accounting/vn/export/${what}`, summary: `${r.from} – ${r.to}` });
      return { __raw: true as const, status: 200, headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${what}_${r.from}_${r.to}.csv"`, 'cache-control': 'no-store' }, body: semicolonCsv(rows) };
    });
  },
};
