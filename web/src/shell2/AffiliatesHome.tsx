import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal, X } from 'lucide-react';
import { api, currentLocation } from '../api';
import { DeLaw, germanLaw } from '../german-law';
import { Icon } from '../icons';
import { act, Check, CodeBox, confirmAsk, Copy, Field, Input, Modal, navigate, pressable, Select, Textarea, toast, toastError, useLoad } from '../ui';
import { parsePrice, priceText } from './doc-model';
import { dayMonth } from './parts';
import { AFF_STATUS, COM_STATUS, COM_TABS, earned, initial, KIND, METHOD, money, num, owed, ruleText, tabOf, TABS, termsText, type Affiliate, type ComFilter, type Commission, type Overview, type Payout, type Program, type Tab } from './affiliates-model';
import './doc-composer.css';
import './affiliates.css';

/**
 * Cộng tác viên of the new frame (Marketing → Cộng tác viên, route affiliates/<tab>): three blocks – the key numbers (doanh thu
 * từ CTV, hoa hồng chờ trả, CTV hoạt động), the affiliates in five columns and, on a row, the side panel with the referral link
 * and the affiliate's history. Small tabs lead to the commissions (approve, cancel, credit by hand), the payouts and the programs
 * with their commission rules; settings and the portal sit in ⋯. Paying out is its own step flow (AffiliatePayout.tsx).
 * Data: /api/affiliates…, server/modules/affiliates.ts. The classic page stays under affiliates?view=full.
 */

const useMenu = () => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off);
    window.addEventListener('keydown', esc);
    return () => (document.removeEventListener('mousedown', off), window.removeEventListener('keydown', esc));
  }, [open]);
  return { open, setOpen, ref };
};

/** ⋯: a small menu of rare things. */
function More({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const m = useMenu();
  return (
    <div className="dl-new" ref={m.ref}>
      <button className="btn secondary af-ico" aria-label={label} aria-haspopup="menu" aria-expanded={m.open} onClick={() => m.setOpen(!m.open)}>
        <MoreHorizontal size={16} />
      </button>
      {m.open && (
        <div className="dl-pop" role="menu">
          {children(() => m.setOpen(false))}
        </div>
      )}
    </div>
  );
}

const St = ({ s }: { s?: readonly [string, string] }) => (s ? <span className={`t2-st ${s[1]}`}>{s[0]}</span> : null);

export function AffiliatesHome({ tab }: { tab?: string }) {
  const t = tabOf(tab);
  const programs = useLoad<Program[]>(() => api.get('/api/affiliates/programs'), []);
  const ov = useLoad<Overview>(() => api.get('/api/affiliates/overview'), []);
  const list = useLoad<Affiliate[]>(() => api.get('/api/affiliates'), []);
  const [open, setOpen] = useState<Affiliate | null>(null);
  const [form, setForm] = useState<Affiliate | 'new' | null>(null);
  const [prog, setProg] = useState<Program | 'new' | null>(null);
  const reload = () => (list.reload(), ov.reload());
  if (!programs.data || !list.data || !ov.data) return <div className="s2-today" aria-busy="true" />;
  const o = ov.data;
  const affs = list.data;
  const progs = programs.data;
  const go = (k: Tab) => navigate(k === 'affiliates' ? 'affiliates' : `affiliates/${k}`);
  const payable = affs.filter((a) => a.status !== 'blocked' && a.payable_cents > 0).length;

  return (
    <div className="s2-today af">
      <header className="t2-head">
        <div>
          <h1>Cộng tác viên</h1>
          <p>
            {o.pending_affiliates ? (
              <>
                <b>{num(o.pending_affiliates)} người chờ duyệt</b>, {num(o.affiliates)} đang giới thiệu khách.
              </>
            ) : o.affiliates ? (
              `${num(o.affiliates)} người đang giới thiệu khách cho bạn.`
            ) : (
              'Người giới thiệu khách bằng link riêng, bạn trả hoa hồng trên doanh thu.'
            )}
          </p>
        </div>
        <div className="t2-acts dl-acts">
          {progs.length > 0 && (
            <button className="btn secondary" onClick={() => navigate('affiliates/payout')} data-tour="affiliates-payouts">
              Chi trả hoa hồng{payable ? <span className="af-badge num">{payable}</span> : null}
            </button>
          )}
          {progs.length > 0 && (
            <button className="btn" onClick={() => setForm('new')} data-tour="affiliates-new">
              <Icon name="plus" size={15} /> CTV
            </button>
          )}
          <More label="Thêm thao tác cộng tác viên">
            {(close) => (
              <>
                <button role="menuitem" onClick={() => (close(), go('programs'))}>
                  <b>Chương trình & hoa hồng</b>
                  <small>Mức hoa hồng, cookie, ngưỡng chi trả</small>
                </button>
                <button role="menuitem" onClick={() => (close(), setProg('new'))}>
                  <b>Chương trình mới</b>
                </button>
                {progs.map((p) => (
                  <button role="menuitem" key={p.id} onClick={() => (close(), window.open(p.portal_url, '_blank', 'noopener'))}>
                    <b>Cổng CTV ↗</b>
                    <small>{p.name}</small>
                  </button>
                ))}
                <button role="menuitem" onClick={() => (close(), navigate('affiliates?view=full'))}>
                  <b>Bản đầy đủ</b>
                  <small>Trang cũ với mọi cột</small>
                </button>
              </>
            )}
          </More>
        </div>
      </header>

      {!progs.length ? (
        <div className="af-start">
          <p>Tạo chương trình trước: mức hoa hồng, thời hạn cookie và ngưỡng chi trả. Sau đó thêm CTV hoặc chia sẻ trang đăng ký.</p>
          <button className="btn" onClick={() => setProg('new')} data-tour="affiliates-new-program">
            Tạo chương trình đầu tiên
          </button>
        </div>
      ) : (
        <>
          <dl className="t2-kpis af-kpis">
            <div>
              <dt>Doanh thu từ CTV</dt>
              <dd className="num">{money(o.revenue_cents)}</dd>
              <small className="af-sub">
                {num(o.sales)} đơn · {num(o.leads)} khách · {num(o.clicks)} lượt nhấp
              </small>
            </div>
            <div>
              <dt>Hoa hồng chờ trả</dt>
              <dd className="num">{money(o.pending_cents + o.approved_cents)}</dd>
              <small className="af-sub">
                {o.pending_cents ? (
                  <button className="af-link" onClick={() => go('commissions')}>
                    {money(o.pending_cents)} chờ duyệt
                  </button>
                ) : (
                  'không có gì chờ duyệt'
                )}
                {o.paid_cents ? ` · đã trả ${money(o.paid_cents)}` : ''}
              </small>
            </div>
            <div>
              <dt>CTV hoạt động</dt>
              <dd className="num">{num(o.affiliates)}</dd>
              <small className="af-sub">{o.pending_affiliates ? `${num(o.pending_affiliates)} chờ duyệt` : 'đã duyệt hết'}</small>
            </div>
          </dl>

          <div className="c2-bar">
            <div className="c2-tabs" role="tablist" aria-label="Cộng tác viên">
              {TABS.map(([k, l]) => (
                <button key={k} role="tab" aria-selected={t === k} data-tour={`tab-${k}`} onClick={() => go(k)}>
                  {l}
                  {k === 'programs' ? <span className="num">{num(progs.length)}</span> : k === 'affiliates' ? <span className="num">{num(affs.length)}</span> : null}
                </button>
              ))}
            </div>
          </div>

          {t === 'affiliates' && <AffList affs={affs} onOpen={setOpen} onAdd={() => setForm('new')} />}
          {t === 'commissions' && <Commissions affs={affs} onChanged={reload} />}
          {t === 'payouts' && <Payouts onChanged={reload} />}
          {t === 'programs' && <Programs list={progs} onEdit={setProg} />}
        </>
      )}

      {open && (
        <AffPanel
          a={affs.find((x) => x.id === open.id) ?? open}
          onClose={() => setOpen(null)}
          onEdit={() => setForm(affs.find((x) => x.id === open.id) ?? open)}
          onChanged={reload}
          onDeleted={() => (setOpen(null), reload())}
        />
      )}
      {form && <AffForm a={form === 'new' ? null : form} programs={progs} onClose={() => setForm(null)} onSaved={() => (setForm(null), reload())} />}
      {prog && <ProgramForm p={prog === 'new' ? null : prog} onClose={() => setProg(null)} onSaved={() => (setProg(null), programs.reload(), reload())} />}
    </div>
  );
}

// --- the list ---------------------------------------------------------------------------------------------------------

function AffList({ affs, onOpen, onAdd }: { affs: Affiliate[]; onOpen: (a: Affiliate) => void; onAdd: () => void }) {
  const [st, setSt] = useState<'' | Affiliate['status']>('');
  const counts = { pending: affs.filter((a) => a.status === 'pending').length, blocked: affs.filter((a) => a.status === 'blocked').length };
  const shown = st ? affs.filter((a) => a.status === st) : affs;
  if (!affs.length)
    return (
      <div className="af-start">
        <p>Chưa có CTV nào. Thêm người giới thiệu bằng tay, hoặc chia sẻ trang đăng ký của chương trình (⋯ → Chương trình & hoa hồng).</p>
        <button className="btn" onClick={onAdd}>
          <Icon name="plus" size={15} /> CTV
        </button>
      </div>
    );
  return (
    <>
      {(counts.pending > 0 || counts.blocked > 0) && (
        <div className="af-chips" role="group" aria-label="Lọc theo trạng thái">
          <button aria-pressed={st === ''} onClick={() => setSt('')}>
            Tất cả <span className="num">{num(affs.length)}</span>
          </button>
          {counts.pending > 0 && (
            <button aria-pressed={st === 'pending'} onClick={() => setSt('pending')}>
              Chờ duyệt <span className="num">{num(counts.pending)}</span>
            </button>
          )}
          {counts.blocked > 0 && (
            <button aria-pressed={st === 'blocked'} onClick={() => setSt('blocked')}>
              Đã chặn <span className="num">{num(counts.blocked)}</span>
            </button>
          )}
        </div>
      )}
      <table className="t2-table dl-table af-table">
        <thead>
          <tr>
            <th>Tên</th>
            <th className="dl-hm">Chương trình</th>
            <th className="r">Khách / đơn</th>
            <th className="r">Hoa hồng</th>
            <th>Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((a) => (
            <tr key={a.id} {...pressable(() => onOpen(a))}>
              <td>
                <div className="dl-who">
                  <b>{a.display_name}</b>
                  <small>{a.email}</small>
                </div>
              </td>
              <td className="dl-hm">
                <div className="dl-who">
                  <span>{a.program_name}</span>
                  <small className="af-code">{a.code}</small>
                </div>
              </td>
              <td className="r num">
                {num(a.leads)} / {num(a.sales)}
              </td>
              <td className="dl-money">
                {money(earned(a))}
                {owed(a) > 0 && <small>chờ trả {money(owed(a))}</small>}
              </td>
              <td>
                <St s={AFF_STATUS[a.status]} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="af-cards" aria-label="Cộng tác viên">
        {shown.map((a) => (
          <li key={a.id} {...pressable(() => onOpen(a))}>
            <span className="c2-av af-av" aria-hidden="true">
              {initial(a.display_name)}
            </span>
            <div className="af-card-main">
              <b>{a.display_name}</b>
              <small>{a.program_name}</small>
              <small>
                {num(a.leads)} khách · {num(a.sales)} đơn
              </small>
            </div>
            <div className="af-card-side">
              <span className="num">{money(earned(a))}</span>
              <St s={AFF_STATUS[a.status]} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

// --- the side panel ----------------------------------------------------------------------------------------------------

function AffPanel({ a, onClose, onEdit, onChanged, onDeleted }: { a: Affiliate; onClose: () => void; onEdit: () => void; onChanged: () => void; onDeleted: () => void }) {
  const box = useRef<HTMLElement>(null);
  const hist = useLoad<Commission[]>(() => api.get(`/api/affiliates/commissions?affiliate_id=${encodeURIComponent(a.id)}`), [a.id]);
  const pays = useLoad<Payout[]>(() => api.get('/api/affiliates/payouts'), [a.id]);
  const [link, setLink] = useState<string | null>(null);
  const [credit, setCredit] = useState(false);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal') && onClose();
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('keydown', key), back?.focus?.());
  }, [onClose]);
  const setStatus = async (status: Affiliate['status'], msg: string) => (await act(() => api.patch(`/api/affiliates/${a.id}`, { status }), msg)) && onChanged();
  const sendLink = async () => {
    const r = await act(() => api.post<{ status: string; link?: string }>(`/api/affiliates/${a.id}/login-link`, {}));
    if (r?.link) setLink(r.link);
    else if (r) toast(r.status === 'sent' ? 'Đã gửi link đăng nhập qua email' : 'Chưa cài gửi email – link chỉ được ghi lại');
  };
  const remove = async () => {
    if (!confirmAsk(`Xoá CTV “${a.display_name}”? Lượt nhấp và hoa hồng của người này cũng bị xoá.`)) return;
    if (await act(() => api.del(`/api/affiliates/${a.id}`), 'Đã xoá CTV')) onDeleted();
  };
  const mine = (pays.data ?? []).filter((p) => p.affiliate_id === a.id);
  const events = [
    ...(hist.data ?? []).map((c) => ({ key: c.id, at: c.created_at, what: c.customer_name ? `${KIND[c.kind] ?? c.kind} · ${c.customer_name}` : c.note || KIND[c.kind] || c.kind, amount: money(c.amount_cents, c.currency), st: COM_STATUS[c.status] })),
    ...mine.map((p) => ({ key: p.id, at: p.paid_at || p.created_at, what: p.status === 'paid' ? 'Đã chi trả' : 'Lệnh chi đang mở', amount: `−${money(p.amount_cents, p.currency)}`, st: undefined })),
  ].sort((x, y) => (x.at < y.at ? 1 : -1));

  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel af-panel" role="dialog" aria-modal="true" aria-label={`CTV ${a.display_name}`} tabIndex={-1} ref={box}>
        <header className="c2-ph">
          <span className="c2-av" aria-hidden="true">
            {initial(a.display_name)}
          </span>
          <div className="c2-who">
            <h2>{a.display_name}</h2>
            <small>
              <span>{a.program_name}</span>
              <St s={AFF_STATUS[a.status]} />
            </small>
          </div>
          <More label="Thêm thao tác với CTV">
            {(close) => (
              <>
                <button role="menuitem" onClick={() => (close(), onEdit())}>
                  <b>Sửa thông tin</b>
                  <small>Tên, mã, cách nhận tiền, ghi chú</small>
                </button>
                <button role="menuitem" onClick={() => (close(), setCredit(true))}>
                  <b>Ghi có / điều chỉnh</b>
                </button>
                <button role="menuitem" onClick={() => (close(), void sendLink())}>
                  <b>Gửi link đăng nhập cổng CTV</b>
                </button>
                {a.status === 'blocked' ? (
                  <button role="menuitem" onClick={() => (close(), void setStatus('active', 'Đã bỏ chặn'))}>
                    <b>Bỏ chặn</b>
                  </button>
                ) : (
                  <button role="menuitem" onClick={() => (close(), void setStatus('blocked', 'Đã chặn CTV'))}>
                    <b>Chặn</b>
                    <small>Không ghi nhận lượt nhấp, không vào được cổng</small>
                  </button>
                )}
                <button role="menuitem" onClick={() => (close(), void remove())}>
                  <b>Xoá CTV</b>
                </button>
              </>
            )}
          </More>
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>

        {a.status === 'pending' && (
          <div className="af-approve">
            <span>Người này đăng ký và đang chờ bạn duyệt.</span>
            <button className="btn small" onClick={() => void setStatus('active', 'Đã duyệt CTV')}>
              Duyệt
            </button>
          </div>
        )}

        <section className="af-linkbox">
          <h3>Link giới thiệu</h3>
          <div className="af-linkrow">
            <code className="af-url">{a.link}</code>
            <Copy text={a.link} label="Sao chép" />
          </div>
          <small className="af-sub">
            Mã <b className="af-code">{a.code}</b> · thêm <code>?ref={a.code}</code> vào bất kỳ trang nào của bạn ·{' '}
            <a href={a.portal_url} target="_blank" rel="noreferrer">
              Cổng CTV ↗
            </a>
          </small>
        </section>

        <dl className="af-mini">
          <div>
            <dt>Lượt nhấp</dt>
            <dd className="num">{num(a.clicks)}</dd>
          </div>
          <div>
            <dt>Khách / đơn</dt>
            <dd className="num">
              {num(a.leads)} / {num(a.sales)}
            </dd>
          </div>
          <div>
            <dt>Doanh thu</dt>
            <dd className="num">{money(a.revenue_cents)}</dd>
          </div>
          <div>
            <dt>Chờ duyệt</dt>
            <dd className="num">{money(a.pending_cents)}</dd>
          </div>
          <div>
            <dt>Chờ trả</dt>
            <dd className="num">{money(a.approved_cents)}</dd>
          </div>
          <div>
            <dt>Đã trả</dt>
            <dd className="num">{money(a.paid_cents)}</dd>
          </div>
        </dl>

        <section className="c2-hist">
          <h3>Lịch sử</h3>
          {!hist.data ? null : events.length ? (
            <ul>
              {events.slice(0, 30).map((e) => (
                <li key={e.key}>
                  <span className="af-ev">
                    <span>{e.what}</span>
                    <small>
                      {dayMonth(e.at)}
                      {e.st ? ` · ${e.st[0]}` : ''}
                    </small>
                  </span>
                  <span className="num af-amt">{e.amount}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="t2-empty">Chưa có hoa hồng nào.</p>
          )}
        </section>
        {a.notes && <p className="af-note">{a.notes}</p>}
      </aside>
      {link && (
        <Modal title="Link đăng nhập để thử" onClose={() => setLink(null)}>
          <p style={{ marginTop: 0 }}>Chưa cài gửi email nên link không được gửi đi. Link dùng được một lần trong 30 phút:</p>
          <CodeBox text={link} />
        </Modal>
      )}
      {credit && <CreditForm affs={[a]} onClose={() => setCredit(false)} onSaved={() => (setCredit(false), hist.reload(), onChanged())} />}
    </>
  );
}

// --- add / edit an affiliate -------------------------------------------------------------------------------------------

function AffForm({ a, programs, onClose, onSaved }: { a: Affiliate | null; programs: Program[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState(() => (a ? { ...a } : { program_id: programs[0]?.id ?? '', name: '', email: '', code: '', status: 'active', payout_method: 'sepa', iban: '', bic: '', paypal_email: '', notes: '' }));
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v } as typeof f);
  const de = germanLaw();
  const save = async () => {
    const body = { name: f.name, code: f.code, status: f.status, payout_method: f.payout_method, iban: f.iban, bic: f.bic, paypal_email: f.paypal_email, notes: f.notes };
    const r = a ? await act(() => api.patch(`/api/affiliates/${a.id}`, body), 'Đã lưu') : await act(() => api.post('/api/affiliates', { ...body, program_id: f.program_id, email: f.email }), 'Đã thêm CTV');
    if (r) onSaved();
  };
  return (
    <Modal
      title={a ? `Sửa ${a.display_name}` : 'Thêm cộng tác viên'}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" onClick={save}>
            {a ? 'Lưu' : 'Thêm'}
          </button>
        </>
      }
    >
      {!a && (
        <>
          {programs.length > 1 && (
            <Field label="Chương trình">
              <Select value={f.program_id} onChange={(v) => set('program_id', v)} options={programs.map((p) => [p.id, p.name] as [string, string])} />
            </Field>
          )}
          <Field label="Email">
            <Input type="email" value={f.email} onChange={(v) => set('email', v)} autoFocus />
          </Field>
        </>
      )}
      <div className="grid2">
        <Field label="Họ và tên">
          <Input value={f.name} onChange={(v) => set('name', v)} placeholder="Nguyễn Thị Lan" />
        </Field>
        <Field label="Mã giới thiệu" hint={a ? undefined : 'Để trống: tạo từ tên'}>
          <Input value={f.code} onChange={(v) => set('code', v.toLowerCase())} />
        </Field>
        <Field label="Trạng thái">
          <Select value={f.status} onChange={(v) => set('status', v)} options={Object.entries(AFF_STATUS).map(([k, [l]]) => [k, l] as [string, string])} />
        </Field>
        <Field label="Nhận tiền qua">
          <Select
            value={f.payout_method}
            onChange={(v) => set('payout_method', v)}
            options={[
              ['sepa', de ? 'Chuyển khoản (SEPA)' : 'Chuyển khoản'],
              ['paypal', 'PayPal'],
            ]}
          />
        </Field>
        {f.payout_method === 'paypal' ? (
          <Field label="Email PayPal">
            <Input value={f.paypal_email} onChange={(v) => set('paypal_email', v)} />
          </Field>
        ) : (
          <>
            <Field label={de ? 'IBAN' : 'Số tài khoản'}>
              <Input value={f.iban} onChange={(v) => set('iban', v)} />
            </Field>
            <DeLaw>
              <Field label="BIC (không bắt buộc)">
                <Input value={f.bic} onChange={(v) => set('bic', v)} />
              </Field>
            </DeLaw>
          </>
        )}
      </div>
      <Field label="Ghi chú">
        <Textarea value={f.notes} onChange={(v) => set('notes', v)} />
      </Field>
    </Modal>
  );
}

/** Ghi có / điều chỉnh: an amount booked by hand (negative to charge back), approved at once. */
export function CreditForm({ affs, onClose, onSaved }: { affs: Affiliate[]; onClose: () => void; onSaved: () => void }) {
  const cur = 'VND';
  const [f, setF] = useState({ affiliate_id: affs[0]?.id ?? '', amount: '', note: '' });
  const cents = parsePrice(f.amount, cur);
  return (
    <Modal
      title="Ghi có hoặc điều chỉnh"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" disabled={!cents} onClick={async () => (await act(() => api.post('/api/affiliates/commissions', { affiliate_id: f.affiliate_id, amount_cents: cents, note: f.note }), 'Đã ghi sổ')) && onSaved()}>
            Ghi sổ
          </button>
        </>
      }
    >
      {affs.length > 1 && (
        <Field label="Cộng tác viên">
          <Select value={f.affiliate_id} onChange={(v) => setF({ ...f, affiliate_id: v })} options={affs.map((a) => [a.id, `${a.display_name} (${a.code})`] as [string, string])} />
        </Field>
      )}
      <Field label="Số tiền (₫)" hint="Số âm để trừ, ví dụ -200.000">
        <Input value={f.amount} onChange={(v) => setF({ ...f, amount: v })} inputMode="numeric" autoFocus />
      </Field>
      <Field label="Lý do">
        <Input value={f.note} onChange={(v) => setF({ ...f, note: v })} placeholder="Thưởng tháng 12" />
      </Field>
    </Modal>
  );
}

// --- commissions -------------------------------------------------------------------------------------------------------

function Commissions({ affs, onChanged }: { affs: Affiliate[]; onChanged: () => void }) {
  const [st, setSt] = useState<ComFilter>('pending');
  const [sel, setSel] = useState<string[]>([]);
  const [credit, setCredit] = useState(false);
  const list = useLoad<Commission[]>(() => api.get(`/api/affiliates/commissions${st ? `?status=${st}` : ''}`), [st]);
  const rows = list.data ?? [];
  const reload = () => (setSel([]), list.reload(), onChanged());
  const approve = async () => (await act(() => api.post('/api/affiliates/commissions/approve', { ids: sel }), `Đã duyệt ${sel.length} hoa hồng`)) && reload();
  const reverse = async (c: Commission) => confirmAsk('Huỷ hoa hồng này?') && (await act(() => api.post(`/api/affiliates/commissions/${c.id}/reverse`, {}), 'Đã huỷ')) && reload();
  const picking = st === 'pending' && rows.length > 0;
  return (
    <div data-tour="affiliates-commissions">
      <div className="af-tools">
        <div className="af-chips" role="group" aria-label="Lọc hoa hồng">
          {COM_TABS.map(([k, l]) => (
            <button key={k || 'all'} aria-pressed={st === k} onClick={() => (setSt(k), setSel([]))}>
              {l}
            </button>
          ))}
        </div>
        <div className="af-tools-r">
          {sel.length > 0 && (
            <button className="btn" onClick={approve}>
              Duyệt {num(sel.length)}
            </button>
          )}
          <button className="btn secondary" onClick={() => setCredit(true)}>
            Ghi có / điều chỉnh
          </button>
        </div>
      </div>
      {!list.data ? null : rows.length ? (
        <table className="t2-table af-table af-com">
          <thead>
            <tr>
              {picking && (
                <th className="af-pick">
                  <input type="checkbox" aria-label="Chọn tất cả" checked={sel.length === rows.length} onChange={(e) => setSel(e.target.checked ? rows.map((r) => r.id) : [])} />
                </th>
              )}
              <th>Cộng tác viên</th>
              <th className="dl-hm">Khách / loại</th>
              <th className="r">Hoa hồng</th>
              <th>Trạng thái</th>
              <th className="dl-hm">Ngày</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                {picking && (
                  <td className="af-pick">
                    <input type="checkbox" aria-label={`Chọn hoa hồng của ${c.affiliate_display}`} checked={sel.includes(c.id)} onChange={(e) => setSel(e.target.checked ? [...sel, c.id] : sel.filter((x) => x !== c.id))} />
                  </td>
                )}
                <td>
                  <div className="dl-who">
                    <b>{c.affiliate_display}</b>
                    <small className="af-code">{c.code}</small>
                  </div>
                </td>
                <td className="dl-hm">
                  <div className="dl-who">
                    <span>{c.customer_name || c.customer_email || '—'}</span>
                    <small>
                      {KIND[c.kind] ?? c.kind}
                      {c.invoice_number ? ` · ${c.invoice_number}` : ''}
                      {c.note ? ` · ${c.note}` : ''}
                    </small>
                  </div>
                </td>
                <td className="dl-money">
                  <b>{money(c.amount_cents, c.currency)}</b>
                  {c.base_cents ? <small>trên {money(c.base_cents, c.currency)}</small> : null}
                </td>
                <td>
                  <St s={COM_STATUS[c.status]} />
                  {c.payout_id && c.status === 'approved' ? <small className="af-sub"> trong lệnh chi</small> : null}
                  {['pending', 'approved'].includes(c.status) && !c.payout_id && (
                    <button className="btn ghost small af-rev" onClick={() => void reverse(c)}>
                      Huỷ
                    </button>
                  )}
                </td>
                <td className="dl-hm c2-muted num">{dayMonth(c.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">Không có hoa hồng nào ở mục này.</p>
      )}
      <p className="af-foot">Hoa hồng tự sinh khi khách được giới thiệu thanh toán hoá đơn; hoàn tiền hoặc huỷ hoá đơn sẽ tự trừ lại.</p>
      {credit && <CreditForm affs={affs} onClose={() => setCredit(false)} onSaved={() => (setCredit(false), reload())} />}
    </div>
  );
}

// --- payouts (history) -------------------------------------------------------------------------------------------------

/** The payouts; `compact` (inside the payout flow) puts the transfer reference under the name. */
export function PayoutRows({ rows, onChanged, compact }: { rows: Payout[]; onChanged: () => void; compact?: boolean }) {
  const de = germanLaw();
  const paid = async (o: Payout) => (await act(() => api.post(`/api/affiliates/payouts/${o.id}/paid`, {}), 'Đã đánh dấu đã chi')) && onChanged();
  const drop = async (o: Payout) => confirmAsk('Xoá lệnh chi này? Các hoa hồng trở lại “chờ trả”.') && (await act(() => api.del(`/api/affiliates/payouts/${o.id}`), 'Đã xoá lệnh chi')) && onChanged();
  return (
    <table className={`t2-table af-table af-pay${compact ? ' af-compact' : ''}`}>
      <thead>
        <tr>
          <th>Cộng tác viên</th>
          {!compact && <th className="dl-hm">Nội dung chuyển khoản</th>}
          <th className="r">Số tiền</th>
          <th>Trạng thái</th>
          <th className="r">
            <span className="af-sr">Thao tác</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((o) => {
          const missing = o.method === 'paypal' ? !o.has_paypal : !o.has_iban;
          return (
            <tr key={o.id}>
              <td>
                <div className="dl-who">
                  <b>{o.affiliate_display}</b>
                  <small>
                    {METHOD(o.method, de)} · {num(o.commissions)} hoa hồng
                    {missing && <span className="af-miss"> · thiếu thông tin nhận tiền</span>}
                  </small>
                  {/* in the flow always; on a phone also in the list, where the reference column is hidden */}
                  <span className={compact ? 'af-ref' : 'af-ref af-ph-only'}>
                    <span>{o.reference}</span> <Copy text={o.reference} label="Sao chép" />
                  </span>
                </div>
              </td>
              {!compact && (
                <td className="dl-hm">
                  <span className="af-ref">
                    <span>{o.reference}</span> <Copy text={o.reference} label="Sao chép" />
                  </span>
                </td>
              )}
              <td className="dl-money">
                <b>{money(o.amount_cents, o.currency)}</b>
                <small>{dayMonth(o.created_at)}</small>
              </td>
              <td>{o.status === 'paid' ? <span className="t2-st">Đã chi {dayMonth(o.paid_at)}</span> : <span className="t2-st wait">Chờ chuyển</span>}</td>
              <td className="r">
                {o.status === 'open' && (
                  <span className="af-row-acts">
                    <button className="btn small" onClick={() => void paid(o)}>
                      Đã chi
                    </button>
                    <button className="btn small ghost" onClick={() => void drop(o)}>
                      Xoá
                    </button>
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** CSV (and, under German law, the SEPA file) of the open payouts, or of `ids`. */
export function ExportLinks({ ids }: { ids?: string[] }) {
  const loc = encodeURIComponent(currentLocation());
  const q = ids?.length ? `&ids=${ids.map(encodeURIComponent).join(',')}` : '';
  return (
    <>
      <a className="btn secondary small" href={`/api/affiliates/payouts/export.csv?locationId=${loc}${q}`}>
        <Icon name="download" size={14} /> CSV
      </a>
      <DeLaw>
        <a className="btn secondary small" href={`/api/affiliates/payouts/sepa.xml?locationId=${loc}${q}`}>
          <Icon name="download" size={14} /> Tệp SEPA
        </a>
      </DeLaw>
    </>
  );
}

function Payouts({ onChanged }: { onChanged: () => void }) {
  const list = useLoad<Payout[]>(() => api.get('/api/affiliates/payouts'), []);
  const rows = list.data ?? [];
  const open = rows.filter((o) => o.status === 'open');
  return (
    <div>
      <div className="af-tools">
        <p className="af-sub af-tools-l">{open.length ? `${num(open.length)} lệnh chờ chuyển · ${money(open.reduce((n, o) => n + o.amount_cents, 0))}` : 'Không có lệnh nào chờ chuyển.'}</p>
        <div className="af-tools-r">
          {open.length > 0 && <ExportLinks />}
          <button className="btn" onClick={() => navigate('affiliates/payout')}>
            Chi trả hoa hồng
          </button>
        </div>
      </div>
      {!list.data ? null : rows.length ? <PayoutRows rows={rows} onChanged={() => (list.reload(), onChanged())} /> : <p className="t2-empty">Chưa có lệnh chi nào.</p>}
      <p className="af-foot">Hệ thống không tự chuyển tiền: bạn chuyển khoản theo nội dung trên rồi bấm “Đã chi”.</p>
    </div>
  );
}

// --- programs ----------------------------------------------------------------------------------------------------------

function Programs({ list, onEdit }: { list: Program[]; onEdit: (p: Program | 'new') => void }) {
  return (
    <div>
      <div className="af-tools">
        <span />
        <div className="af-tools-r">
          <button className="btn secondary" onClick={() => onEdit('new')} data-tour="affiliates-new-program">
            <Icon name="plus" size={15} /> Chương trình
          </button>
        </div>
      </div>
      <ul className="af-progs">
        {list.map((p) => (
          <li key={p.id}>
            <div className="af-prog-h">
              <div className="dl-who">
                <b>
                  {p.name} {!p.active && <span className="t2-st">Tạm dừng</span>}
                </b>
                <small>
                  {termsText(p)} · {num(p.affiliates)} CTV
                </small>
              </div>
              <button className="btn secondary small" onClick={() => onEdit(p)}>
                Sửa
              </button>
            </div>
            <div className="af-prog-links">
              <Field label="Cổng CTV (đăng nhập bằng link email)">
                <CodeBox text={p.portal_url} />
              </Field>
              {p.public_signup ? (
                <Field label="Trang đăng ký công khai">
                  <CodeBox text={p.signup_url} />
                </Field>
              ) : (
                <p className="af-sub">Chỉ bạn thêm CTV (đã tắt đăng ký công khai).</p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProgramForm({ p, onClose, onSaved }: { p: Program | null; onClose: () => void; onSaved: () => void }) {
  const cur = 'VND';
  const [f, setF] = useState({
    name: p?.name ?? '',
    commission_type: p?.commission_type ?? 'percent',
    value: p ? (p.commission_type === 'fixed' ? priceText(p.commission_value, cur) : String(p.commission_value).replace('.', ',')) : '20',
    attribution: p?.attribution ?? 'last',
    cookie_days: String(p?.cookie_days ?? 30),
    recurring: !!p?.recurring,
    threshold: priceText(p?.payout_threshold_cents ?? 50000000, cur),
    hold_days: String(p?.hold_days ?? 0),
    landing_url: p?.landing_url ?? '',
    public_signup: p ? !!p.public_signup : true,
    auto_approve: !!p?.auto_approve,
    active: p ? !!p.active : true,
    terms: p?.terms ?? '',
  });
  const set = (k: keyof typeof f, v: unknown) => setF({ ...f, [k]: v });
  const save = async () => {
    const fixed = f.commission_type === 'fixed';
    const value = fixed ? parsePrice(f.value, cur) : Number(String(f.value).replace(',', '.'));
    const threshold = parsePrice(f.threshold, cur);
    if (value == null || Number.isNaN(value) || threshold == null) return void toastError(new Error('Kiểm tra lại số tiền'));
    const body = { name: f.name, commission_type: f.commission_type, commission_value: value, attribution: f.attribution, cookie_days: Number(f.cookie_days), recurring: f.recurring, payout_threshold_cents: threshold, hold_days: Number(f.hold_days), landing_url: f.landing_url, public_signup: f.public_signup, auto_approve: f.auto_approve, active: f.active, terms: f.terms };
    const r = p ? await act(() => api.patch(`/api/affiliates/programs/${p.id}`, body), 'Đã lưu') : await act(() => api.post('/api/affiliates/programs', body), 'Đã tạo chương trình');
    if (r) onSaved();
  };
  const remove = async () => p && confirmAsk('Xoá chương trình cùng mọi CTV và hoa hồng của nó?') && (await act(() => api.del(`/api/affiliates/programs/${p.id}`), 'Đã xoá')) && onSaved();
  return (
    <Modal
      wide
      title={p ? 'Sửa chương trình' : 'Chương trình mới'}
      onClose={onClose}
      footer={
        <>
          {p && (
            <button className="btn ghost" onClick={() => void remove()}>
              Xoá
            </button>
          )}
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" onClick={save}>
            Lưu
          </button>
        </>
      }
    >
      <Field label="Tên chương trình">
        <Input value={f.name} onChange={(v) => set('name', v)} placeholder="CTV Khoá học 2026" autoFocus={!p} />
      </Field>
      <div className="grid3">
        <Field label="Tính hoa hồng">
          <Select
            value={f.commission_type}
            onChange={(v) => set('commission_type', v)}
            options={[
              ['percent', '% doanh thu (chưa thuế)'],
              ['fixed', 'Số tiền cố định mỗi đơn'],
            ]}
          />
        </Field>
        <Field label={f.commission_type === 'fixed' ? 'Số tiền (₫)' : 'Phần trăm'}>
          <Input value={f.value} onChange={(v) => set('value', v)} inputMode="decimal" />
        </Field>
        <Field label="Ghi nhận cho">
          <Select
            value={f.attribution}
            onChange={(v) => set('attribution', v)}
            options={[
              ['last', 'Lượt nhấp cuối'],
              ['first', 'Lượt nhấp đầu'],
            ]}
          />
        </Field>
        <Field label="Thời hạn cookie (ngày)" hint="Lượt nhấp còn tính trong bao lâu">
          <Input type="number" min={1} max={365} value={f.cookie_days} onChange={(v) => set('cookie_days', v)} />
        </Field>
        <Field label="Chi trả từ (₫)">
          <Input value={f.threshold} onChange={(v) => set('threshold', v)} inputMode="numeric" />
        </Field>
        <Field label="Thời gian giữ (ngày)" hint="0 = bạn tự duyệt từng hoa hồng">
          <Input type="number" min={0} max={365} value={f.hold_days} onChange={(v) => set('hold_days', v)} />
        </Field>
      </div>
      <Field label="Link đích của link giới thiệu" hint="Để trống: phễu đầu tiên của bạn; ?ref=<mã> được thêm vào">
        <Input value={f.landing_url} onChange={(v) => set('landing_url', v)} placeholder="https://…" />
      </Field>
      <Check checked={f.recurring} onChange={(v) => set('recurring', v)} label="Hoa hồng cả kỳ gia hạn gói (định kỳ)" />
      <Check checked={f.public_signup} onChange={(v) => set('public_signup', v)} label="Cho đăng ký công khai" />
      <Check checked={f.auto_approve} onChange={(v) => set('auto_approve', v)} label="Tự duyệt người đăng ký mới" />
      <Check checked={f.active} onChange={(v) => set('active', v)} label="Chương trình đang chạy" />
      <Field label="Điều kiện (hiện trên trang đăng ký)">
        <Textarea value={f.terms} onChange={(v) => set('terms', v)} />
      </Field>
      <p className="af-sub">Hiện tại: {ruleText({ commission_type: f.commission_type, commission_value: f.commission_type === 'fixed' ? parsePrice(f.value, cur) ?? 0 : Number(String(f.value).replace(',', '.')) || 0 })}</p>
    </Modal>
  );
}
