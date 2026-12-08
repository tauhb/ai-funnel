import { useMemo, useState } from 'react';
import { api } from '../api';
import { germanLaw } from '../german-law';
import { act, Link, navigate, Select, useLoad } from '../ui';
import { ComposerBody, ComposerHead, StepCard, TotalsCard } from './DocParts';
import { METHOD, money, num, periodText, type Affiliate, type Payout, type Program } from './affiliates-model';
import { ExportLinks, PayoutRows } from './AffiliatesHome';
import './campaign-composer.css';
import './doc-composer.css';
import './affiliates.css';

/**
 * Chi trả hoa hồng (affiliates/payout) in three steps like the invoice composer: chọn CTV & kỳ → kiểm tra số tiền → xác nhận.
 * It only uses the existing payout back end: POST /api/affiliates/payouts bundles each chosen affiliate's approved, unpaid
 * commissions into an open payout (from the program's threshold). No money moves anywhere: the owner transfers it by hand
 * (CSV, SEPA file under German law) and marks the payout as paid.
 */

type PStep = 'pick' | 'check' | 'confirm';
const STEPS: readonly (readonly [PStep, string])[] = [
  ['pick', 'Chọn CTV & kỳ'],
  ['check', 'Kiểm tra số tiền'],
  ['confirm', 'Xác nhận'],
];

const missingInfo = (a: Affiliate) => (a.payout_method === 'paypal' ? !a.paypal_email : !a.iban);

export function AffiliatePayout() {
  const programs = useLoad<Program[]>(() => api.get('/api/affiliates/programs'), []);
  const list = useLoad<Affiliate[]>(() => api.get('/api/affiliates'), []);
  const [step, setStep] = useState<PStep>('pick');
  const [pid, setPid] = useState('');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [made, setMade] = useState<Payout[] | null>(null);
  const [busy, setBusy] = useState(false);
  const de = germanLaw();
  const period = periodText();

  const affs = useMemo(() => (list.data ?? []).filter((a) => a.status !== 'blocked' && (!pid || a.program_id === pid)), [list.data, pid]);
  const ready = affs.filter((a) => a.payable_cents > 0 && a.payable_cents >= a.payout_threshold_cents);
  const below = affs.filter((a) => a.payable_cents > 0 && a.payable_cents < a.payout_threshold_cents);
  const waiting = affs.reduce((n, a) => n + a.pending_cents, 0);
  const chosenIds = picked ?? ready.map((a) => a.id);
  const chosen = ready.filter((a) => chosenIds.includes(a.id));
  const total = chosen.reduce((n, a) => n + a.payable_cents, 0);
  const missing = chosen.filter(missingInfo);

  // The right column: what is chosen, or – once made – the payouts themselves (the balances are then 0).
  const sumRows = made ? made.map((o) => ({ id: o.id, name: o.affiliate_display, cents: o.amount_cents })) : chosen.map((a) => ({ id: a.id, name: a.display_name, cents: a.payable_cents }));
  const sumTotal = sumRows.reduce((n, r) => n + r.cents, 0);

  if (!programs.data || !list.data) return <div className="cc dc" aria-busy="true" />;

  const toggle = (id: string, on: boolean) => setPicked(on ? [...chosenIds, id] : chosenIds.filter((x) => x !== id));
  const create = async () => {
    setBusy(true);
    const r = await act(() => api.post<{ created: Payout[]; skipped: unknown[] }>('/api/affiliates/payouts', { affiliate_ids: chosen.map((a) => a.id), ...(pid ? { program_id: pid } : {}) }));
    setBusy(false);
    if (!r) return;
    const all = await api.get<Payout[]>('/api/affiliates/payouts');
    const ids = new Set(r.created.map((o) => o.id));
    setMade(all.filter((o) => ids.has(o.id)));
    list.reload();
  };
  const reloadMade = async () => {
    const all = await api.get<Payout[]>('/api/affiliates/payouts');
    setMade((m) => (m ? all.filter((o) => m.some((x) => x.id === o.id)) : m));
  };
  const next = (s: PStep, label: string, disabled = false) => (
    <button type="button" className="btn" disabled={disabled} onClick={() => setStep(s)}>
      {label}
    </button>
  );
  const back = (s: PStep) => (
    <button type="button" className="btn secondary" onClick={() => setStep(s)}>
      Quay lại
    </button>
  );

  const head = (
    <ComposerHead<PStep>
      back="affiliates/payouts"
      backLabel="Về Chi trả"
      title={`Chi trả hoa hồng · kỳ ${period}`}
      titleLabel="Chi trả hoa hồng"
      state={made ? ['Đã tạo lệnh chi', 'ok'] : ['Chưa tạo', '']}
      step={step}
      onStep={setStep}
      steps={STEPS}
      actions={null}
    />
  );

  const main = (
    <>
      <StepCard<PStep> k="pick" step={step} steps={STEPS} foot={next('check', 'Tiếp: kiểm tra số tiền', !chosen.length)}>
        <div className="af-pickbar">
          {programs.data.length > 1 && (
            <label className="af-inline">
              <span>Chương trình</span>
              <Select value={pid} onChange={(v) => (setPid(v), setPicked(null))} options={[['', 'Tất cả chương trình'], ...programs.data.map((p) => [p.id, p.name] as [string, string])]} aria="Chương trình" />
            </label>
          )}
          <span className="af-sub">Kỳ {period}: mọi hoa hồng đã duyệt, chưa chi đến hôm nay.</span>
        </div>
        {waiting > 0 && (
          <p className="dc-info">
            Còn <b>{money(waiting)}</b> hoa hồng chờ duyệt chưa tính vào lần chi này. <Link to="affiliates/commissions">Duyệt hoa hồng</Link>
          </p>
        )}
        {ready.length ? (
          <ul className="af-picklist" aria-label="Cộng tác viên được chi">
            {ready.map((a) => (
              <li key={a.id}>
                <label>
                  <input type="checkbox" checked={chosenIds.includes(a.id)} onChange={(e) => toggle(a.id, e.target.checked)} />
                  <span className="dl-who">
                    <b>{a.display_name}</b>
                    <small>
                      {a.program_name} · {METHOD(a.payout_method, de)}
                    </small>
                  </span>
                  <span className="num af-amt">{money(a.payable_cents)}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="t2-empty">Chưa ai đủ ngưỡng chi trả.</p>
        )}
        {below.length > 0 && (
          <details className="cc-fold">
            <summary>Chưa đủ ngưỡng ({num(below.length)})</summary>
            <div className="cc-fold-body">
              <ul className="af-picklist af-below">
                {below.map((a) => (
                  <li key={a.id}>
                    <span className="dl-who">
                      <b>{a.display_name}</b>
                      <small>chi từ {money(a.payout_threshold_cents)}</small>
                    </span>
                    <span className="num af-amt">{money(a.payable_cents)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </details>
        )}
      </StepCard>

      <StepCard<PStep>
        k="check"
        step={step}
        steps={STEPS}
        foot={
          <>
            {back('pick')}
            {next('confirm', 'Tiếp: xác nhận', !chosen.length)}
          </>
        }
      >
        {missing.length > 0 && (
          <p className="dc-note">
            {num(missing.length)} người chưa có thông tin nhận tiền ({missing.map((a) => a.display_name).join(', ')}). Lệnh chi vẫn được tạo; bổ sung số tài khoản trước khi chuyển.
          </p>
        )}
        {chosen.length ? (
          <table className="t2-table af-table af-check">
            <thead>
              <tr>
                <th>Cộng tác viên</th>
                <th className="dl-hm">Nhận qua</th>
                <th className="r">Số tiền</th>
              </tr>
            </thead>
            <tbody>
              {chosen.map((a) => (
                <tr key={a.id}>
                  <td>
                    <div className="dl-who">
                      <b>{a.display_name}</b>
                      <small>{a.code}</small>
                    </div>
                  </td>
                  <td className="dl-hm">
                    <div className="dl-who">
                      <span>{METHOD(a.payout_method, de)}</span>
                      <small className={missingInfo(a) ? 'af-miss' : undefined}>{missingInfo(a) ? 'thiếu thông tin' : a.payout_method === 'paypal' ? a.paypal_email : a.iban}</small>
                    </div>
                  </td>
                  <td className="dl-money">
                    <b>{money(a.payable_cents)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="t2-empty">Chưa chọn ai ở bước 1.</p>
        )}
      </StepCard>

      <StepCard<PStep> k="confirm" step={step} steps={STEPS} foot={made ? undefined : back('check')}>
        {!made ? (
          <div className="dc-big-act">
            <div>
              <b>
                Tạo {num(chosen.length)} lệnh chi · {money(total)}
              </b>
              <p>Hệ thống không tự chuyển tiền. Bạn chuyển khoản theo nội dung từng lệnh rồi bấm „Đã chi“.</p>
            </div>
            <button type="button" className="btn" disabled={busy || !chosen.length} onClick={() => void create()}>
              Tạo lệnh chi
            </button>
          </div>
        ) : made.length ? (
          <>
            <div className="af-done-h">
              <p className="dc-info">
                Đã tạo <b>{num(made.length)} lệnh chi</b>. Chuyển khoản xong thì đánh dấu „Đã chi“.
              </p>
              <div className="dc-acts-row">
                <ExportLinks ids={made.map((o) => o.id)} />
              </div>
            </div>
            <PayoutRows compact rows={made} onChanged={() => void reloadMade()} />
            <button type="button" className="btn secondary" onClick={() => navigate('affiliates/payouts')}>
              Xem mọi lệnh chi
            </button>
          </>
        ) : (
          <p className="t2-empty">Không tạo được lệnh nào – có thể số dư đã đổi. Quay lại bước 1.</p>
        )}
      </StepCard>
    </>
  );

  return (
    <div className="cc dc af-pay-flow">
      {head}
      <ComposerBody
        main={main}
        totals={<TotalsCard rows={[['Số người', num(sumRows.length)], ['Kỳ', period]]} total={money(sumTotal)} totalLabel={made ? 'Đã tạo lệnh chi' : 'Tổng chi'} />}
        paper={
          <section className="cc-card af-sum" aria-label="Danh sách chi">
            <h3>Danh sách chi</h3>
            {sumRows.length ? (
              <ul>
                {sumRows.map((r) => (
                  <li key={r.id}>
                    <span>{r.name}</span>
                    <span className="num">{money(r.cents)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="t2-empty">Chưa chọn ai.</p>
            )}
          </section>
        }
        total={money(sumTotal)}
      />
    </div>
  );
}
