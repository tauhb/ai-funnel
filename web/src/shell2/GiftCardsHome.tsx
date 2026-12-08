import { useMemo, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { Slot } from '../slots';
import { act, ActionMenu, Check, confirmAsk, Copy, Modal, navigate, pressable, useLoad } from '../ui';
import { A } from './parts';
import { money, num, Pill, Search, SidePanel } from './shop-parts';
import { dayText, holder, KIND, matches, parseAmount, refText, SOURCE, STATE, TABS, type GcFull, type GcList, type GcTab, type GiftCard } from './giftcards-model';
import { GiftCardIssue } from './GiftCardIssue';
import './shop2.css';
import './giftcards2.css';

/**
 * Thẻ quà tặng of shell v2 (route gift-cards; gift-cards/new is the issue flow of GiftCardIssue.tsx). Three blocks: the figures
 * (đang lưu hành, số dư chưa dùng, đã dùng tháng này), the tabs with search, and the cards in five columns (Mã, Khách, Số dư /
 * mệnh giá, Hạn, Trạng thái) that turn into cards on the phone. A row opens the card in a side panel: balance, the history of
 * uses, the counter correction; resend, edit and lock sit in its "⋯". The header's "⋯" has the code look-up at the counter, the
 * loyalty points (slot giftcards.panel), selling cards in the store and the classic page (gift-cards?view=full).
 * Data: /api/gift-cards (list, one card, PATCH, adjust, send, check, redeem).
 */

export function GiftCardsHome({ id }: { id?: string }) {
  if (id === 'new') return <GiftCardIssue />;
  return <GiftCardsList />;
}

function GiftCardsList() {
  const list = useLoad<GcList>(() => api.get('/api/gift-cards?limit=1000'), []);
  const [tab, setTab] = useState<GcTab | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [counter, setCounter] = useState(false);
  const [loyalty, setLoyalty] = useState(false);
  const cards = list.data?.cards ?? [];
  const counts = useMemo(() => {
    const n: Record<GcTab, number> = { active: 0, used: 0, expired: 0, disabled: 0, all: cards.length };
    for (const c of cards) n[c.state]++;
    return n;
  }, [cards]);
  if (!list.data) return <div className="s2-today" aria-busy="true" />;
  const d = list.data;
  const cur: GcTab = tab ?? (counts.active || !cards.length ? 'active' : 'all');
  const searching = !!q.trim();
  const shown = cards.filter((c) => (searching || cur === 'all' || c.state === cur) && matches(c, q));
  const soon = cards.filter((c) => c.state === 'active' && c.expires_at && new Date(c.expires_at).getTime() - Date.now() < 30 * 864e5);
  const cur$ = d.currency;

  return (
    <div className="s2-today sp-page gc-page">
      <header className="t2-head">
        <div>
          <h1>Thẻ quà tặng</h1>
          <p>
            {!cards.length ? 'Phát hành thẻ có mã và số dư – khách dùng ở cửa hàng online, hóa đơn và khi đặt lịch.' : soon.length ? <b>{num(soon.length)} thẻ hết hạn trong 30 ngày.</b> : 'Khách dùng thẻ ở cửa hàng online, hóa đơn và khi đặt lịch.'}
          </p>
        </div>
        <div className="t2-acts">
          <button className="btn" onClick={() => navigate('gift-cards/new')}>
            + Phát hành thẻ
          </button>
          <ActionMenu label="Thêm thao tác">
            <button type="button" onClick={() => setCounter(true)}>
              Tra mã & dùng tại quầy
            </button>
            <button type="button" onClick={() => setLoyalty(true)}>
              Điểm thưởng khách hàng
            </button>
            <A to="products">Bán thẻ trên cửa hàng online</A>
            <A to="gift-cards?view=full">Màn thẻ quà tặng cổ điển</A>
          </ActionMenu>
        </div>
      </header>

      <dl className="t2-kpis gc-kpis">
        <div>
          <dt>Đang lưu hành</dt>
          <dd className="num">{num(d.live_count)}</dd>
          <small className="gc-sub">trên {num(d.count)} thẻ đã phát hành</small>
        </div>
        <div>
          <dt>Số dư chưa dùng</dt>
          <dd className="num">{money(d.outstanding_cents, cur$)}</dd>
          <small className="gc-sub">khoản nợ với khách</small>
        </div>
        <div>
          <dt>Đã dùng tháng này</dt>
          <dd className="num">{money(d.used_month_cents, cur$)}</dd>
          <small className="gc-sub">tính từ 01/{String(new Date().getMonth() + 1).padStart(2, '0')}</small>
        </div>
      </dl>

      <div className="c2-bar sp-bar">
        <div className="c2-tabs" role="tablist" aria-label="Trạng thái thẻ">
          {TABS.filter(([k]) => k !== 'expired' || counts.expired).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={!searching && cur === k} onClick={() => (setTab(k), setQ(''))}>
              {l} <span className="num">{num(counts[k])}</span>
            </button>
          ))}
        </div>
        <div className="sp-tools">
          <Search value={q} onChange={setQ} placeholder="Tìm mã, tên, email" />
        </div>
      </div>
      {searching && (
        <p className="sp-sub">
          {num(shown.length)} thẻ khớp ·{' '}
          <button className="sp-link" onClick={() => setQ('')}>
            Bỏ tìm
          </button>
        </p>
      )}

      {shown.length ? (
        <table className="t2-table sp-table gc-table">
          <thead>
            <tr>
              <th>Mã</th>
              <th>Khách</th>
              <th className="r">Số dư / mệnh giá</th>
              <th className="r sp-hm">Hạn</th>
              <th className="sp-sth">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, 300).map((c) => (
              <tr key={c.id} {...pressable(() => setOpen(c.id))} aria-label={`Mở thẻ ${c.code}`}>
                <td className="sp-code gc-code">
                  <span className="gc-codew">
                    <span className="gc-mono">{c.code}</span>
                    {c.source === 'store' && <small>{SOURCE.store}</small>}
                  </span>
                </td>
                <td>
                  <span className="sp-who">
                    <b>{holder(c) || <span className="c2-muted">Chưa ghi người nhận</span>}</b>
                    <small>{c.contact_name ? c.contact_email || c.recipient_email : c.recipient_name ? c.recipient_email : ''}</small>
                  </span>
                </td>
                <td className="sp-money">
                  {money(c.balance_cents, c.currency)}
                  <small> / {money(c.initial_cents, c.currency)}</small>
                </td>
                <td className="r num c2-muted sp-hm">{c.expires_at ? dayText(c.expires_at) : 'Không hạn'}</td>
                <td className="sp-stc">
                  <Pill s={STATE[c.state]} />
                  <small className="gc-exp num">{c.expires_at ? `hạn ${dayText(c.expires_at)}` : ''}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">
          {searching ? (
            'Không có thẻ nào khớp.'
          ) : cards.length ? (
            'Không có thẻ nào ở mục này.'
          ) : (
            <>
              Chưa có thẻ nào. Phát hành tay, hoặc <A to="products">bán thẻ trên cửa hàng online</A> (loại sản phẩm “Thẻ quà tặng”).
            </>
          )}
        </p>
      )}

      {open && <CardPanel id={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
      {counter && <CounterModal onClose={() => setCounter(false)} onChanged={list.reload} onOpen={(cid) => (setCounter(false), setOpen(cid))} />}
      {loyalty && (
        <SidePanel label="Điểm thưởng khách hàng" wide onClose={() => setLoyalty(false)} head={<h2 className="gc-ph">Điểm thưởng khách hàng</h2>}>
          <div className="gc-slot">
            <Slot name="giftcards.panel" />
          </div>
        </SidePanel>
      )}
    </div>
  );
}

// --- one card in the side panel ------------------------------------------------------------------------------------------

function CardPanel({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const c = useLoad<GcFull>(() => api.get(`/api/gift-cards/${id}`), [id]);
  const [sign, setSign] = useState<'-' | '+'>('-');
  const [amount, setAmount] = useState('');
  const [why, setWhy] = useState('');
  const [edit, setEdit] = useState(false);
  const d = c.data;
  const done = () => (c.reload(), onChanged());
  if (!d)
    return (
      <SidePanel label="Thẻ quà tặng" onClose={onClose} head={<div className="c2-who" />}>
        <div aria-busy="true" />
      </SidePanel>
    );
  const name = holder(d);
  const held = d.balance_cents - d.available_cents;
  const cents = parseAmount(amount);
  const adjust = async () => {
    if (!cents || !why.trim()) return;
    if (await act(() => api.post(`/api/gift-cards/${id}/adjust`, { amount_cents: sign === '-' ? -cents : cents, note: why.trim() }), sign === '-' ? 'Đã trừ số dư' : 'Đã nạp thêm')) {
      setAmount('');
      setWhy('');
      done();
    }
  };
  const lock = async () => {
    if (!confirmAsk('Khóa thẻ này? Khách sẽ không dùng được nữa (mở khóa lại được).')) return;
    if (await act(() => api.patch(`/api/gift-cards/${id}`, { status: 'disabled' }), 'Đã khóa thẻ')) done();
  };
  const unlock = async () => {
    if (await act(() => api.patch(`/api/gift-cards/${id}`, { status: 'active' }), 'Đã mở khóa thẻ')) done();
  };
  const resend = () => void act(() => api.post(`/api/gift-cards/${id}/send`, {}), 'Đã gửi lại mã qua email');
  const canMail = !!(d.recipient_email || d.contact_email);

  return (
    <SidePanel
      label={`Thẻ ${d.code}`}
      onClose={onClose}
      head={
        <>
          <span className="gc-chip" aria-hidden="true">
            <Icon name="gift" size={20} />
          </span>
          <div className="c2-who">
            <h2 className="gc-mono">{d.code}</h2>
            <small>
              {d.contact_id ? <A to={`contacts/${d.contact_id}`}>{name}</A> : name || 'Chưa ghi người nhận'} · {SOURCE[d.source] ?? d.source}
            </small>
          </div>
          <ActionMenu label="Thao tác với thẻ">
            <button type="button" onClick={resend} disabled={!canMail}>
              Gửi lại mã qua email
            </button>
            <button type="button" onClick={() => setEdit(true)}>
              Sửa hạn & người nhận
            </button>
            {d.status === 'active' ? (
              <button type="button" className="gc-danger" onClick={() => void lock()}>
                Khóa thẻ
              </button>
            ) : (
              <button type="button" onClick={() => void unlock()}>
                Mở khóa thẻ
              </button>
            )}
          </ActionMenu>
        </>
      }
    >
      <section className="sp-sum">
        <div className="sp-big num">
          {money(d.balance_cents, d.currency)} <small>/ {money(d.initial_cents, d.currency)}</small>
        </div>
        <div className="sp-facts">
          <Pill s={STATE[d.state]} />
          <span>{d.expires_at ? `hạn ${dayText(d.expires_at)}` : 'không hạn'}</span>
          <span>phát hành {dayText(d.created_at)}</span>
          {held > 0 && <span>{money(held, d.currency)} đang giữ cho thanh toán dở dang</span>}
        </div>
        <div className="sp-acts">
          <Copy text={d.code} label="Sao chép mã" />
        </div>
      </section>

      <section className="sp-block">
        <h3>Lịch sử dùng</h3>
        <ul className="sp-lines gc-lines">
          {[...d.ledger].reverse().map((l) => (
            <li key={l.id}>
              <span>
                <span>{KIND[l.kind] ?? l.kind}</span>
                <small>{[dayText(l.created_at), refText(l)].filter(Boolean).join(' · ')}</small>
              </span>
              <span className={`num${l.amount_cents < 0 ? ' gc-minus' : ''}`}>
                {l.amount_cents > 0 ? '+' : ''}
                {money(l.amount_cents, d.currency)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {d.status === 'active' && (
        <details className="sp-more" open={d.state === 'active' || undefined}>
          <summary>Dùng tại quầy / điều chỉnh số dư</summary>
          <div className="sp-more-in">
            <div className="gc-seg" role="radiogroup" aria-label="Hướng">
              <button type="button" role="radio" aria-checked={sign === '-'} onClick={() => setSign('-')}>
                Trừ bớt
              </button>
              <button type="button" role="radio" aria-checked={sign === '+'} onClick={() => setSign('+')}>
                Nạp thêm
              </button>
            </div>
            <div className="sp-fields">
              <label>
                <span>Số tiền</span>
                <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="200.000" className={amount && !cents ? 'bad' : undefined} />
              </label>
              <label>
                <span>Lý do</span>
                <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="vd: dùng tại quầy" />
              </label>
            </div>
            <div className="sp-row">
              <button className="btn small" disabled={!cents || !why.trim() || (sign === '-' && cents > d.balance_cents)} onClick={() => void adjust()}>
                {sign === '-' ? 'Trừ' : 'Nạp'} {cents ? money(cents, d.currency) : ''}
              </button>
              {sign === '-' && cents > d.balance_cents && <small className="t2-bad">Tối đa {money(d.balance_cents, d.currency)}</small>}
            </div>
          </div>
        </details>
      )}

      {(d.message || d.note || d.recipient_email) && (
        <section className="sp-block gc-info">
          <h3>Thông tin</h3>
          {d.recipient_email && (
            <p>
              Người nhận: {d.recipient_name || d.recipient_email}
              {d.recipient_name && <small className="c2-muted"> · {d.recipient_email}</small>}
            </p>
          )}
          {d.message && <p className="gc-msg">“{d.message}”</p>}
          {d.note && <p className="c2-muted">Ghi chú: {d.note}</p>}
        </section>
      )}

      {edit && <EditModal card={d} onClose={() => setEdit(false)} onSaved={() => (setEdit(false), done())} />}
    </SidePanel>
  );
}

function EditModal({ card, onClose, onSaved }: { card: GiftCard; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ expires_at: card.expires_at ? card.expires_at.slice(0, 10) : '', recipient_name: card.recipient_name, recipient_email: card.recipient_email, note: card.note });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    if (await act(() => api.patch(`/api/gift-cards/${card.id}`, { ...f, expires_at: f.expires_at || null }), 'Đã lưu')) onSaved();
  };
  return (
    <Modal
      title={`Sửa thẻ ${card.code_masked}`}
      onClose={onClose}
      footer={
        <button className="btn" onClick={() => void save()}>
          Lưu
        </button>
      }
    >
      <div className="sp-fields">
        <label>
          <span>Hạn dùng</span>
          <input type="date" value={f.expires_at} onChange={set('expires_at')} />
        </label>
        <label>
          <span>Tên người nhận</span>
          <input value={f.recipient_name} onChange={set('recipient_name')} />
        </label>
        <label>
          <span>Email người nhận</span>
          <input type="email" value={f.recipient_email} onChange={set('recipient_email')} />
        </label>
        <label>
          <span>Ghi chú nội bộ</span>
          <input value={f.note} onChange={set('note')} />
        </label>
      </div>
    </Modal>
  );
}

// --- look up a code at the counter and take an amount off ----------------------------------------------------------------

function CounterModal({ onClose, onChanged, onOpen }: { onClose: () => void; onChanged: () => void; onOpen: (id: string) => void }) {
  const [code, setCode] = useState('');
  const [card, setCard] = useState<GiftCard | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [all, setAll] = useState(false);
  const cents = card ? (all ? card.available_cents : parseAmount(amount)) : 0;
  const look = async () => {
    const r = await act(() => api.post<GiftCard>('/api/gift-cards/check', { code }));
    if (r) setCard(r);
  };
  const redeem = async () => {
    if (!card || !cents) return;
    const r = await act(() => api.post<{ amount_cents: number; card: GiftCard }>('/api/gift-cards/redeem', { code: card.code, amount_cents: cents, note: note.trim() || 'Dùng tại quầy' }), 'Đã trừ vào thẻ');
    if (r) (setCard(r.card), setAmount(''), setNote(''), setAll(false), onChanged());
  };
  return (
    <Modal title="Tra mã & dùng tại quầy" onClose={onClose}>
      <div className="gc-look">
        <label className="gc-lookf">
          <span className="sr-only">Mã thẻ</span>
          <input value={code} onChange={(e) => (setCode(e.target.value), setCard(null))} onKeyDown={(e) => e.key === 'Enter' && code.trim() && void look()} placeholder="XXXX-XXXX-XXXX-XXXX" spellCheck={false} autoFocus className="gc-mono" />
        </label>
        <button className="btn secondary" disabled={!code.trim()} onClick={() => void look()}>
          Tra mã
        </button>
      </div>
      {card && (
        <div className="gc-found">
          <div className="sp-facts">
            <Pill s={STATE[card.state]} />
            <b className="num">{money(card.available_cents, card.currency)}</b>
            <span>còn dùng được · {card.expires_at ? `hạn ${dayText(card.expires_at)}` : 'không hạn'}</span>
            <button className="sp-link" onClick={() => onOpen(card.id)}>
              Mở thẻ
            </button>
          </div>
          {card.state === 'active' && card.available_cents > 0 && (
            <>
              <div className="sp-fields">
                <label>
                  <span>Số tiền trừ</span>
                  <input value={all ? '' : amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="200.000" disabled={all} />
                </label>
                <label>
                  <span>Ghi chú</span>
                  <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Dùng tại quầy" />
                </label>
              </div>
              <Check checked={all} onChange={setAll} label="Dùng hết số dư" />
              <button className="btn" disabled={!cents || cents > card.available_cents} onClick={() => void redeem()}>
                Trừ {cents ? money(cents, card.currency) : ''}
              </button>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
