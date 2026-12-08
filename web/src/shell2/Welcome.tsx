import { useEffect, useState } from 'react';
import { INDUSTRIES, industryOf, type IndustryKey } from '../../../server/services/industry-model';
import { api } from '../api';
import { Icon } from '../icons';
import { can, type Session } from '../session';
import { getPrefs, update } from '../theme/store';
import { act, Field, Input, navigate, Select, useLoad } from '../ui';
import { WELCOME_EVENT, withApps } from './welcome-store';

/**
 * Chào mừng theo ngành of shell v2 (research/revamp/aifunnel-prototype.html vOnboard): three steps, each can be left for later.
 *   1. Bạn kinh doanh gì?   six industries; what the chosen one sets up is listed underneath
 *   2. Nhận tiền            the bank account for VietQR (people with payments)
 *   3. Xong                 three things to do first
 * Step 1 loads the industry's pack (server/modules/industry.ts). Shown once in an empty sub-account, and again on request.
 */

interface Data {
  industry: IndustryKey | null;
  ask: boolean;
  packs: { key: IndustryKey; lines: string[] }[];
}
export interface IndustryState {
  data: Data | undefined;
  open: boolean;
  reload: () => void;
  close: () => void;
}

export function useIndustry(locationId: string): IndustryState {
  const l = useLoad<Data>(() => api.get('/api/industry'), [locationId]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(WELCOME_EVENT, on);
    return () => window.removeEventListener(WELCOME_EVENT, on);
  }, []);
  return { data: l.data ?? undefined, open, reload: l.reload, close: () => setOpen(false) };
}

export function Welcome({ session, industry, permitted }: { session: Session; industry: IndustryState; permitted: (route: string) => boolean }) {
  const data = industry.data!;
  const pays = can(session, 'payments');
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<IndustryKey | null>(data.industry);
  const [bank, setBank] = useState<{ bin: string; account: string; holder: string }>();
  const vietqr = useLoad<any>(() => (pays ? api.get('/api/pay/vietqr') : Promise.resolve(null)), []);
  useEffect(() => {
    if (vietqr.data) setBank({ bin: vietqr.data.bin || '970436', account: vietqr.data.account, holder: vietqr.data.holder });
  }, [vietqr.data]);
  const steps = pays ? [1, 2, 3] : [1, 3];
  const chosen = industryOf(key);
  const business = session.locations.find((l: any) => l.id === session.locationId)?.name ?? '';

  const done = () => (industry.close(), industry.reload());
  const later = async () => {
    // Step 1 without an answer: do not ask again; afterwards the choice is already saved.
    if (step === 1 && data.ask) await act(() => api.put('/api/settings/industry', { later: true }));
    done();
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && void later();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  });

  const next = async () => {
    if (busy) return;
    if (step === 1) {
      setBusy(true);
      const r = await act(() => api.put('/api/settings/industry', { industry: key }));
      setBusy(false);
      if (!r) return;
      void update({ apps: withApps(getPrefs().apps, chosen!.apps) });
      setStep(steps[1]);
    } else if (step === 2) {
      if (bank?.account) {
        setBusy(true);
        const r = await act(() => api.put('/api/pay/vietqr', bank), 'Đã lưu tài khoản nhận tiền');
        setBusy(false);
        if (!r) return;
      }
      setStep(3);
    } else {
      done();
      navigate('dashboard');
    }
  };
  const go = (to: string) => (done(), navigate(to));

  return (
    <div className="modal-bg w2-bg">
      <div className="modal w2" role="dialog" aria-modal="true" aria-label="Thiết lập ban đầu">
        <div className="w2-dots" role="img" aria-label={`Bước ${steps.indexOf(step) + 1} trên ${steps.length}`}>
          {steps.map((s) => (
            <i key={s} className={s <= step ? 'on' : ''} />
          ))}
        </div>
        {step === 1 && (
          <>
            <h1>Bạn kinh doanh gì?</h1>
            <p>AI Funnel dựng sẵn menu, quy trình bán hàng và mẫu tin theo ngành.</p>
            <div className="w2-inds" role="radiogroup" aria-label="Ngành kinh doanh">
              {INDUSTRIES.map((i) => (
                <button key={i.key} type="button" role="radio" aria-checked={key === i.key} onClick={() => setKey(i.key)}>
                  {i.label}
                </button>
              ))}
            </div>
            {key && (
              <ul className="w2-lines" aria-live="polite">
                {data.packs.find((p) => p.key === key)?.lines.map((x) => (
                  <li key={x}>
                    <Icon name="check" size={16} /> {x}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {step === 2 && (
          <>
            <h1>Nhận tiền vào đâu?</h1>
            <p>Khách quét mã VietQR, tiền về thẳng tài khoản của bạn.</p>
            {bank && (
              <div className="w2-form">
                <Field label="Ngân hàng">
                  <Select value={bank.bin} onChange={(bin) => setBank({ ...bank, bin })} options={vietqr.data.banks.map((b: any) => [b.bin, b.name])} />
                </Field>
                <div className="grid2">
                  <Field label="Số tài khoản">
                    <Input value={bank.account} onChange={(account) => setBank({ ...bank, account })} autoComplete="off" />
                  </Field>
                  <Field label="Chủ tài khoản">
                    <Input value={bank.holder} onChange={(holder) => setBank({ ...bank, holder })} placeholder="NGUYEN VAN A" />
                  </Field>
                </div>
              </div>
            )}
          </>
        )}
        {step === 3 && (
          <>
            <h1>{business} đã sẵn sàng</h1>
            <p>Việc nên làm đầu tiên:</p>
            <ul className="t2-rows w2-tasks">
              {chosen?.tasks
                .filter((x) => permitted(x.to.split(/[/?]/)[0]))
                .map((x) => (
                  <li key={x.to}>
                    <button type="button" className="t2-row" onClick={() => go(x.to)}>
                      <span className="t2-t">
                        <b>{x.label}</b>
                      </span>
                      <Icon name="move" size={16} />
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
        <div className="w2-foot">
          {step < 3 ? (
            <button type="button" className="btn ghost" onClick={() => (step === 2 ? setStep(3) : void later())}>
              Để sau
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn" disabled={busy || (step === 1 && !key)} onClick={() => void next()}>
            {busy ? 'Đang dựng…' : step === 3 ? 'Vào Hôm nay' : step === 2 && bank?.account ? 'Lưu và tiếp tục' : 'Tiếp tục'}
          </button>
        </div>
      </div>
    </div>
  );
}
