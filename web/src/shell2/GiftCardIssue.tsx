import { useEffect, useState } from 'react';
import { localYmd } from '../format';
import { api } from '../api';
import { germanLaw } from '../german-law';
import { Check, Copy, navigate, useLoad } from '../ui';
import { ComposerBody, ComposerHead, StepCard, TotalsCard } from './DocParts';
import { dayText, monthsAhead, parseAmount, type GcList, type GiftCard } from './giftcards-model';
import { money, num } from './shop-parts';
import './campaign-composer.css';
import './doc-composer.css';
import './shop2.css';
import './giftcards2.css';

/**
 * Phát hành thẻ quà tặng (gift-cards/new) in three steps like the approved composers: mệnh giá & số lượng → người nhận → xác nhận.
 * Only the existing back end: one POST /api/gift-cards per card (amount, expiry, contact or recipient, message, note, send). No
 * payment is taken – a card issued by hand is a gift or a card sold at the counter. The right column shows the card as the
 * recipient sees it and the total value.
 */

type Step = 'value' | 'who' | 'confirm';
const STEPS: readonly (readonly [Step, string])[] = [
  ['value', 'Mệnh giá & số lượng'],
  ['who', 'Người nhận'],
  ['confirm', 'Xác nhận'],
];
type Who = 'contact' | 'other' | 'none';
interface Contact {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
}

const PRESETS = [200_000, 500_000, 1_000_000, 2_000_000];
const VALID: [number, string][] = [
  [0, 'Không hạn'],
  [3, '3 tháng'],
  [6, '6 tháng'],
  [12, '12 tháng'],
];

export function GiftCardIssue() {
  const meta = useLoad<GcList>(() => api.get('/api/gift-cards?limit=1'), []);
  const cur = meta.data?.currency ?? 'VND';
  const [step, setStep] = useState<Step>('value');
  const [amount, setAmount] = useState(String(500_000).replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
  const [qty, setQty] = useState(1);
  const [months, setMonths] = useState<number | null>(12);
  const [until, setUntil] = useState(monthsAhead(12));
  const [who, setWho] = useState<Who>('contact');
  const [contact, setContact] = useState<Contact | null>(null);
  const [rName, setRName] = useState('');
  const [rEmail, setREmail] = useState('');
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');
  const [send, setSend] = useState(true);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<GiftCard[] | null>(null);
  const [failed, setFailed] = useState('');

  const cents = parseAmount(amount);
  const okValue = cents >= 100 && qty >= 1 && qty <= 50 && (!until || until > localYmd());
  const emailOk = !rEmail || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(rEmail.trim());
  const okWho = who === 'none' || (who === 'contact' ? !!contact : !!(rName.trim() || rEmail.trim()) && emailOk);
  const mailTo = who === 'contact' ? contact?.email || '' : who === 'other' ? rEmail.trim() : '';
  const willSend = send && !!mailTo;
  const shownName = who === 'contact' ? contactLabel(contact) : who === 'other' ? rName.trim() || rEmail.trim() : '';
  const total = cents * qty;

  const issue = async () => {
    setBusy(true);
    setFailed('');
    const out: GiftCard[] = [];
    for (let i = 0; i < qty; i++) {
      try {
        out.push(
          await api.post<GiftCard>('/api/gift-cards', {
            amount_cents: cents,
            currency: cur,
            expires_at: until || null,
            ...(who === 'contact' && contact ? { contact_id: contact.id } : {}),
            ...(who === 'other' ? { recipient_name: rName.trim(), recipient_email: rEmail.trim() } : {}),
            message: who === 'none' ? '' : message.trim(),
            note: note.trim(),
            send: willSend,
          }),
        );
      } catch (e) {
        setFailed((e as Error).message);
        break;
      }
    }
    setBusy(false);
    setMade(out);
  };
  const again = () => (setMade(null), setStep('value'), setFailed(''));

  const next = (s: Step, label: string, disabled = false) => (
    <button type="button" className="btn" disabled={disabled} onClick={() => setStep(s)}>
      {label}
    </button>
  );
  const back = (s: Step) => (
    <button type="button" className="btn secondary" onClick={() => setStep(s)}>
      Quay lại
    </button>
  );

  if (!meta.data) return <div className="cc dc" aria-busy="true" />;

  const main = (
    <>
      <StepCard<Step> k="value" step={step} steps={STEPS} foot={next('who', 'Tiếp: người nhận', !okValue)}>
        <div className="gc-presets" role="group" aria-label="Mệnh giá gợi ý">
          {PRESETS.map((v) => (
            <button key={v} type="button" className="sp-chip" aria-pressed={cents === v * 100} onClick={() => setAmount(v.toLocaleString('vi-VN'))}>
              {money(v * 100, cur)}
            </button>
          ))}
        </div>
        <div className="sp-fields gc-f3">
          <label>
            <span>Mệnh giá</span>
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={amount && !cents ? 'bad' : undefined} />
          </label>
          <label>
            <span>Số lượng</span>
            <input type="number" min={1} max={50} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1))))} />
          </label>
        </div>
        <fieldset className="sp-fsec gc-valid">
          <legend>Hạn dùng</legend>
          <div className="sp-chips">
            {VALID.map(([m, l]) => (
              <button key={m} type="button" className="sp-chip" aria-pressed={months === m} onClick={() => (setMonths(m), setUntil(m ? monthsAhead(m) : ''))}>
                {l}
              </button>
            ))}
            <input type="date" className="gc-date" value={until} aria-label="Đến ngày" onChange={(e) => (setUntil(e.target.value), setMonths(e.target.value ? null : 0))} />
          </div>
        </fieldset>
        {qty > 1 && <p className="dc-info">Phát hành {num(qty)} thẻ cùng mệnh giá, mỗi thẻ một mã riêng.</p>}
      </StepCard>

      <StepCard<Step>
        k="who"
        step={step}
        steps={STEPS}
        foot={
          <>
            {back('value')}
            {next('confirm', 'Tiếp: xác nhận', !okWho)}
          </>
        }
      >
        <div className="gc-seg" role="radiogroup" aria-label="Người nhận">
          {(
            [
              ['contact', 'Khách có sẵn'],
              ['other', 'Người khác'],
              ['none', 'Không ghi tên'],
            ] as [Who, string][]
          ).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={who === k} onClick={() => setWho(k)}>
              {l}
            </button>
          ))}
        </div>
        {who === 'contact' &&
          (contact ? (
            <div className="gc-picked">
              <span className="sp-who">
                <b>{contactLabel(contact)}</b>
                <small>{contact.email || contact.phone || 'chưa có email'}</small>
              </span>
              <button type="button" className="btn small ghost" onClick={() => setContact(null)}>
                Đổi khách
              </button>
            </div>
          ) : (
            <ContactSearch onPick={setContact} />
          ))}
        {who === 'other' && (
          <div className="sp-fields">
            <label>
              <span>Tên người nhận</span>
              <input value={rName} onChange={(e) => setRName(e.target.value)} placeholder="Nguyễn Thu Hà" />
            </label>
            <label>
              <span>Email người nhận</span>
              <input type="email" value={rEmail} onChange={(e) => setREmail(e.target.value)} className={emailOk ? undefined : 'bad'} />
            </label>
          </div>
        )}
        {who !== 'none' && (
          <div className="sp-fields">
            <label className="sp-wide">
              <span>Lời nhắn (in trong email)</span>
              <textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Chúc mừng sinh nhật!" />
            </label>
          </div>
        )}
        {who !== 'none' && <Check checked={willSend} onChange={setSend} label={mailTo ? `Gửi mã qua email tới ${mailTo}` : 'Gửi mã qua email (cần email người nhận)'} />}
        <details className="cc-fold">
          <summary>Ghi chú nội bộ</summary>
          <div className="cc-fold-body sp-fields">
            <label className="sp-wide">
              <span className="sr-only">Ghi chú nội bộ</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="vd: quà tri ân khách VIP" />
            </label>
          </div>
        </details>
      </StepCard>

      <StepCard<Step> k="confirm" step={step} steps={STEPS} foot={made ? undefined : back('who')}>
        {!made ? (
          <div className="dc-big-act">
            <div>
              <b>
                Phát hành {num(qty)} thẻ · {money(total, cur)}
              </b>
              <p>
                {[shownName ? `Cho ${shownName}` : 'Không ghi người nhận', until ? `hạn ${dayText(until)}` : 'không hạn', willSend ? 'gửi mã qua email' : 'không gửi email'].join(' · ')}. Không thu tiền qua hệ thống.
              </p>
              {germanLaw() && <p className="c2-muted">Voucher đa mục đích: thuế VAT phát sinh khi khách dùng thẻ (§ 3 Abs. 15 UStG).</p>}
            </div>
            <button type="button" className="btn" disabled={busy || !okValue || !okWho} onClick={() => void issue()}>
              {busy ? 'Đang phát hành…' : 'Phát hành'}
            </button>
          </div>
        ) : (
          <>
            {made.length > 0 && (
              <p className="dc-info">
                Đã phát hành <b>{num(made.length)} thẻ</b>
                {willSend ? ` và gửi mã tới ${mailTo}` : ''}.
              </p>
            )}
            {failed && <p className="dc-note">Dừng lại: {failed}</p>}
            <ul className="gc-made">
              {made.map((c) => (
                <li key={c.id}>
                  <span className="gc-mono">{c.code}</span>
                  <span className="num">{money(c.initial_cents, c.currency)}</span>
                  <Copy text={c.code} label="Sao chép" />
                </li>
              ))}
            </ul>
            <div className="sp-row">
              <button type="button" className="btn" onClick={() => navigate('gift-cards')}>
                Về danh sách thẻ
              </button>
              <button type="button" className="btn secondary" onClick={again}>
                Phát hành thêm
              </button>
            </div>
          </>
        )}
      </StepCard>
    </>
  );

  return (
    <div className="cc dc gc-flow">
      <ComposerHead<Step>
        back="gift-cards"
        backLabel="Về thẻ quà tặng"
        title="Phát hành thẻ quà tặng"
        titleLabel="Phát hành thẻ quà tặng"
        state={made?.length ? ['Đã phát hành', 'ok'] : ['Chưa phát hành', '']}
        step={step}
        onStep={setStep}
        steps={STEPS}
        actions={null}
      />
      <ComposerBody
        main={main}
        totals={
          <TotalsCard
            rows={[
              ['Mệnh giá', cents ? money(cents, cur) : '—'],
              ['Số lượng', num(qty)],
              ['Hạn', until ? dayText(until) : 'Không hạn'],
            ]}
            total={money(total, cur)}
            totalLabel="Tổng giá trị"
          />
        }
        paper={
          <section className="cc-card gc-card" aria-label="Thẻ người nhận thấy">
            <div className="gc-card-top">
              <span>Thẻ quà tặng</span>
              <b className="num">{cents ? money(cents, cur) : '—'}</b>
            </div>
            {shownName && <p className="gc-card-to">Tặng {shownName}</p>}
            {who !== 'none' && message.trim() && <p className="gc-card-msg">“{message.trim()}”</p>}
            <div className="gc-card-code gc-mono">{made?.[0]?.code ?? 'XXXX-XXXX-XXXX-XXXX'}</div>
            <small>{until ? `Dùng đến ${dayText(until)}` : 'Không giới hạn thời gian'} · cửa hàng online, hóa đơn, đặt lịch</small>
          </section>
        }
        total={money(total, cur)}
      />
    </div>
  );
}

/** The server's contactName (family name first in Vietnamese); never joined here. */
const contactLabel = (c: Contact | null) => (c ? c.name || c.email || c.phone || '' : '');

/** Find a contact by name, e-mail or phone (the /api/contacts search; names come back via contactName). */
function ContactSearch({ onPick }: { onPick: (c: Contact) => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Contact[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    const t = setTimeout(() => void api.get<{ contacts: Contact[] }>(`/api/contacts?q=${encodeURIComponent(q.trim())}&limit=6`).then((r) => setFound(r.contacts)).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="gc-search">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tên, email hoặc số điện thoại…" aria-label="Tìm khách" autoFocus />
      {found.length > 0 && (
        <ul>
          {found.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c)}>
                <b>{contactLabel(c)}</b> <small>{c.email || c.phone}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && !found.length && <p className="c2-muted">Không thấy khách nào. Chọn “Người khác” để nhập tên và email.</p>}
    </div>
  );
}
