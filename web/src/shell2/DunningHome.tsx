import { useEffect, useState } from 'react';
import { api } from '../api';
import { germanLaw } from '../german-law';
import { defaultCurrency } from '../i18n/regional';
import { act, confirmAsk, Copy, Modal, navigate, pressable, useLoad } from '../ui';
import { parsePrice, priceText } from './doc-model';
import { Fold } from './Fold';
import { A, dayMonth } from './parts';
import { More, PayPair, SidePanel, St } from './PayPair';
import { initial, money, num } from './payment-plans-model';
import {
  caseRow,
  EVENT,
  FILTERS,
  flip,
  invoiceRow,
  invSteps,
  matches,
  NOTICE_STATE,
  numList,
  subSteps,
  type Case,
  type CaseDetail,
  type Filter,
  type InvSettings,
  type Level,
  type Notice,
  type Overview,
  type OverdueInvoice,
  type PlainStep,
  type Row,
  type Settings,
  type SubSettings,
  type SwitchKey,
} from './dunning-model';
import './doc-composer.css';
import './payment-plans.css';
import './dunning.css';

/**
 * Nhắc nợ of the new frame (Bán hàng → also route dunning[/<tab>]): three blocks – the key numbers, one list of what is overdue
 * (failed subscription/instalment payments and overdue invoices, five columns, a side panel per row with its actions and
 * history) and the reminder sequence as plain steps with switches, like the approved automation list. The full settings, the
 * page where customers manage their subscription, the letters sent, the dry run, SEPA and the classic page sit behind ⋯.
 * Never sends by itself: every send is a button press. Data: /api/dunning…, server/modules/dunning.ts, dunning-invoices.ts.
 */

type Sheet = null | 'settings' | 'billing' | 'sent' | 'link' | 'dry';

export function DunningHome({ path }: { path: string[] }) {
  const sheet0: Sheet = path[0] === 'settings' ? 'settings' : path[0] === 'billing' ? 'billing' : null;
  const ov = useLoad<Overview>(() => api.get('/api/dunning/overview'), []);
  const cases = useLoad<Case[]>(() => api.get('/api/dunning/cases?limit=200'), []);
  const invoices = useLoad<OverdueInvoice[]>(() => api.get('/api/dunning/invoices'), []);
  const settings = useLoad<{ settings: Settings; defaults: Settings }>(() => api.get('/api/dunning/settings'), []);
  const [open, setOpen] = useState<Row | null>(null);
  const [sheet, setSheet] = useState<Sheet>(sheet0);
  const [dry, setDry] = useState<{ due: any[] } | null>(null);
  const reload = () => (ov.reload(), cases.reload(), invoices.reload());
  if (!ov.data || !cases.data || !invoices.data || !settings.data) return <div className="s2-today" aria-busy="true" />;
  const o = ov.data;
  const rows = [...cases.data.map((c) => caseRow(c)), ...invoices.data.map(invoiceRow)].sort((a, b) => Number(a.done) - Number(b.done) || b.days - a.days);
  const live = rows.filter((r) => !r.done);
  const liveCents = live.reduce((a, r) => a + r.amount, 0);
  const pending = live.filter((r) => r.pending).length;
  const runDry = async () => {
    const r = await act(() => api.post<{ due: any[] }>('/api/dunning/run', { dry_run: true }));
    if (r) setDry(r);
  };
  const closeSheet = () => {
    setSheet(null);
    if (path[0] === 'settings' || path[0] === 'billing') navigate('dunning');
  };

  return (
    <div className="s2-today pp dn">
      <PayPair on="dunning" />
      <header className="t2-head">
        <div>
          <h1>Nhắc nợ</h1>
          <p>
            {live.length ? (
              <>
                <b>{num(live.length)} khoản quá hạn</b>, {money(liveCents)} đang chờ thu{pending ? ` · ${num(pending)} thư chờ bạn duyệt` : ''}.
              </>
            ) : (
              'Không có khoản nào quá hạn.'
            )}
          </p>
        </div>
        <div className="t2-acts dl-acts">
          <button className="btn secondary" data-tour="dunning-link" onClick={() => setSheet('link')}>
            Link quản lý gói
          </button>
          <More label="Thêm thao tác nhắc nợ" holds="dunning-check tab-billing">
            {(close) => (
              <>
                <button role="menuitem" onClick={() => (close(), setSheet('settings'))}>
                  <b>Cài đặt nhắc nợ</b>
                  <small>Ngày nhắc, phí, lãi, nội dung email và SMS</small>
                </button>
                <button role="menuitem" data-tour="tab-billing" onClick={() => (close(), setSheet('billing'))}>
                  <b>Trang khách tự quản lý gói</b>
                  <small>Cho hủy, tạm dừng, đổi gói</small>
                </button>
                <button role="menuitem" onClick={() => (close(), setSheet('sent'))}>
                  <b>Thư nhắc đã gửi</b>
                </button>
                <button role="menuitem" data-tour="dunning-check" onClick={() => (close(), void runDry())}>
                  <b>Chạy thử</b>
                  <small>Xem thư nào sẽ đi – không gửi gì</small>
                </button>
                {germanLaw() && (
                  <button role="menuitem" onClick={() => (close(), navigate('sepa'))}>
                    <b>SEPA</b>
                    <small>Ghi nợ trực tiếp (châu Âu)</small>
                  </button>
                )}
                <button role="menuitem" onClick={() => (close(), navigate('dunning?view=full'))}>
                  <b>Bản đầy đủ</b>
                  <small>Trang cũ</small>
                </button>
              </>
            )}
          </More>
        </div>
      </header>

      {!o.stripe.connected && (
        <p className="pp-warn">
          Chưa kết nối Stripe nên chưa thấy được thanh toán gói / trả góp bị lỗi. <A to="settings/stripe">Kết nối Stripe</A>
        </p>
      )}

      <dl className="t2-kpis pp-kpis" data-tour="dunning-stats">
        <div>
          <dt>Quá hạn</dt>
          <dd className={`num${live.length ? ' pp-bad' : ''}`}>{num(live.length)}</dd>
          <small className="pp-sub">
            {num(o.cases.open + o.cases.failed)} gói & trả góp · {num(invoices.data.length)} hóa đơn
          </small>
        </div>
        <div>
          <dt>Đang chờ thu</dt>
          <dd className="num">{money(liveCents)}</dd>
          <small className="pp-sub">{o.cases.failed ? `${num(o.cases.failed)} khoản thu thất bại hẳn` : 'chưa khoản nào thất bại hẳn'}</small>
        </div>
        <div>
          <dt>Thu lại được · 30 ngày</dt>
          <dd className="num">{money(o.cases.recovered_cents)}</dd>
          <small className="pp-sub">{num(o.cases.recovered_30d)} khoản · {num(o.notices.sent_30d)} thư nhắc đã gửi</small>
        </div>
      </dl>

      <OverdueList rows={rows} onOpen={setOpen} />

      <Sequence s={settings.data.settings} onSaved={(s) => (settings.reload(), ov.reload(), s)} onEdit={() => setSheet('settings')} />

      {open?.kind === 'case' && <CasePanel id={open.id} onClose={() => setOpen(null)} onChanged={reload} onLink={() => setSheet('link')} />}
      {open?.kind === 'invoice' && (
        <InvoicePanel inv={invoices.data.find((i) => i.id === open.id) ?? null} onClose={() => setOpen(null)} onChanged={reload} />
      )}
      {sheet === 'settings' && <SettingsSheet data={settings.data} onClose={closeSheet} onSaved={() => (settings.reload(), ov.reload())} />}
      {sheet === 'billing' && <BillingSheet onClose={closeSheet} onLink={() => setSheet('link')} />}
      {sheet === 'sent' && <SentSheet onClose={() => setSheet(null)} onChanged={reload} />}
      {sheet === 'link' && <BillingLink onClose={() => setSheet(null)} />}
      {dry && (
        <Modal title="Chạy thử" onClose={() => setDry(null)}>
          <p className="pp-sub dn-p">Nếu chạy bây giờ, những thư này sẽ được tạo. Chưa có gì được gửi hay lưu.</p>
          {dry.due.length ? (
            <ul className="dn-plain">
              {dry.due.map((n: any) => (
                <li key={n.invoice_id}>
                  <b>
                    {n.label} · Hóa đơn {n.number}
                  </b>
                  <small>
                    Quá hạn {num(n.days_overdue)} ngày · {money(n.total_cents ?? 0)}
                    {n.held ? ' · đang dừng nhắc – sẽ bỏ qua' : ''}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="t2-empty">Hiện chưa có thư nhắc nào đến hạn.</p>
          )}
        </Modal>
      )}
    </div>
  );
}

// --- the overdue list ------------------------------------------------------------------------------------------------------

function OverdueList({ rows, onOpen }: { rows: Row[]; onOpen: (r: Row) => void }) {
  const [f, setF] = useState<Filter>('');
  const shown = rows.filter((r) => matches(r, f));
  const count = (k: Filter) => rows.filter((r) => matches(r, k)).length;
  return (
    <section className="dn-block" data-tour="dunning-cases" aria-label="Khoản quá hạn">
      <div className="pp-chips" role="group" aria-label="Lọc khoản quá hạn">
        {FILTERS.filter(([k]) => !k || count(k)).map(([k, l]) => (
          <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>
            {l} <span className="num">{num(count(k))}</span>
          </button>
        ))}
      </div>
      {shown.length ? (
        <>
          <table className="t2-table dl-table pp-table dn-table" data-tour="dunning-invoices">
            <thead>
              <tr>
                <th>Khách</th>
                <th className="dl-hm">Khoản</th>
                <th className="r">Số tiền</th>
                <th>Quá hạn</th>
                <th>Bước</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.key} {...pressable(() => onOpen(r))}>
                  <td>
                    <div className="dl-who">
                      <b>{r.name}</b>
                      <small>
                        <span className="dn-hide-ph">{r.kind === 'case' ? r.sub : 'Hóa đơn'}</span>
                        <span className="dn-show-ph">{r.what}</span>
                      </small>
                    </div>
                  </td>
                  <td className="dl-hm">
                    <div className="dl-who">
                      <span>{r.what}</span>
                      {r.kind === 'invoice' && <small>{r.sub}</small>}
                    </div>
                  </td>
                  <td className="dl-money">{money(r.amount, r.currency)}</td>
                  <td className="pp-next">
                    {r.done ? <span className="pp-muted">—</span> : <span className={r.days >= 14 ? 'pp-bad' : undefined}>{num(r.days)} ngày</span>}
                    <small className="pp-acc">từ {dayMonth(r.since)}</small>
                  </td>
                  <td>
                    <St s={r.step} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="pp-cards" aria-label="Khoản quá hạn">
            {shown.map((r) => (
              <li key={r.key} {...pressable(() => onOpen(r))}>
                <div className="pp-card-top">
                  <div className="dl-who">
                    <b>{r.name}</b>
                    <small>{r.what}</small>
                  </div>
                  <span className="num dn-amt">{money(r.amount, r.currency)}</span>
                </div>
                <div className="pp-card-top">
                  <small className="pp-sub">{r.done ? `từ ${dayMonth(r.since)}` : `Quá hạn ${num(r.days)} ngày · từ ${dayMonth(r.since)}`}</small>
                  <St s={r.step} />
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="t2-empty" data-tour="dunning-invoices">{f ? 'Không có khoản nào trong mục này.' : 'Không có khoản nào quá hạn – tốt lắm.'}</p>
      )}
    </section>
  );
}

// --- the reminder sequence as plain steps -----------------------------------------------------------------------------------

function Sequence({ s, onSaved, onEdit }: { s: Settings; onSaved: (s: Settings) => void; onEdit: () => void }) {
  const [st, setSt] = useState<Settings>(s);
  const [known, setKnown] = useState<{ remind: number[]; retry: number[] }>({ remind: [], retry: [] });
  useEffect(() => setSt(s), [s]);
  const cur = defaultCurrency();
  const save = async (next: Settings, ok: string) => {
    const before = st;
    setSt(next);
    const r = await act(() => api.put<{ settings: Settings }>('/api/dunning/settings', next), ok);
    if (!r) setSt(before);
    else onSaved(r.settings);
  };
  const onSwitch = (step: PlainStep, sw: SwitchKey) => {
    if (sw.kind === 'remind') setKnown((k) => ({ ...k, remind: [...new Set([...k.remind, sw.day])] }));
    if (sw.kind === 'retry') setKnown((k) => ({ ...k, retry: [...new Set([...k.retry, sw.day])] }));
    void save(flip(st, sw), step.on ? `Đã tắt: ${step.text.toLowerCase()}` : `Đã bật: ${step.text.toLowerCase()}`);
  };
  const subOn = st.sub.enabled;
  const mode = st.inv.mode;
  return (
    <section className="dn-block dn-seq" aria-label="Các bước nhắc">
      <div className="dn-seq-h">
        <h2>Các bước nhắc</h2>
        <button className="btn small secondary" data-tour="tab-settings" onClick={onEdit}>
          Sửa chi tiết
        </button>
      </div>
      <div className="dn-cols">
        <div className="dn-flow" data-tour="dunning-settings-sub">
          <div className="dn-flow-h">
            <div>
              <b>Khi thanh toán gói hoặc trả góp bị lỗi</b>
              <small>{subOn ? 'Tự chạy cho mọi khoản lỗi' : 'Đang tắt – không nhắc gì'}</small>
            </div>
            <button className="a2-switch" role="switch" aria-checked={subOn} aria-label={`${subOn ? 'Tắt' : 'Bật'} nhắc nợ cho gói và trả góp`} onClick={() => void save({ ...st, sub: { ...st.sub, enabled: !subOn } }, subOn ? 'Đã tắt nhắc nợ gói & trả góp' : 'Đã bật nhắc nợ gói & trả góp')} />
          </div>
          <Steps steps={subSteps(st.sub, known)} off={!subOn} onSwitch={onSwitch} />
        </div>
        <div className="dn-flow" data-tour="dunning-mode">
          <div className="dn-flow-h">
            <div>
              <b>Khi hóa đơn quá hạn</b>
              <small>{mode === 'off' ? 'Đang tắt – không gửi gì' : mode === 'approval' ? 'Thư chờ bạn duyệt rồi mới gửi' : 'Tự gửi khi đến hạn'}</small>
            </div>
            <button className="a2-switch" role="switch" aria-checked={mode !== 'off'} aria-label={`${mode !== 'off' ? 'Tắt' : 'Bật'} nhắc hóa đơn quá hạn`} onClick={() => void save({ ...st, inv: { ...st.inv, mode: mode === 'off' ? 'approval' : 'off' } }, mode === 'off' ? 'Đã bật nhắc hóa đơn (cần duyệt)' : 'Đã tắt nhắc hóa đơn')} />
          </div>
          {mode !== 'off' && (
            <div className="dn-seg" role="radiogroup" aria-label="Cách gửi thư nhắc hóa đơn">
              <button role="radio" aria-checked={mode === 'approval'} onClick={() => mode !== 'approval' && void save({ ...st, inv: { ...st.inv, mode: 'approval' } }, 'Thư nhắc sẽ chờ bạn duyệt')}>
                Cần duyệt
              </button>
              <button role="radio" aria-checked={mode === 'auto'} onClick={() => mode !== 'auto' && void save({ ...st, inv: { ...st.inv, mode: 'auto' } }, 'Thư nhắc sẽ tự gửi')}>
                Tự gửi
              </button>
            </div>
          )}
          <Steps steps={invSteps(st.inv, cur)} off={mode === 'off'} onSwitch={onSwitch} onOpen={onEdit} />
        </div>
      </div>
    </section>
  );
}

function Steps({ steps, off, onSwitch, onOpen }: { steps: PlainStep[]; off: boolean; onSwitch: (s: PlainStep, sw: SwitchKey) => void; onOpen?: () => void }) {
  return (
    <ol className={`dn-steps${off ? ' off' : ''}`}>
      {steps.map((x) => (
        <li key={x.key} className={x.on ? 'on' : ''}>
          <span className="dn-when">{x.when}</span>
          {x.level !== undefined && onOpen ? (
            <span className="t2-t dn-what dn-open" {...pressable(onOpen)}>
              <b>{x.text}</b>
              {x.detail && <small>{x.detail}</small>}
            </span>
          ) : (
            <span className="t2-t dn-what">
              <b>{x.text}</b>
              {x.detail && <small>{x.detail}</small>}
            </span>
          )}
          {x.sw ? <button className="a2-switch" role="switch" aria-checked={x.on} disabled={off} aria-label={`${x.on ? 'Tắt' : 'Bật'}: ${x.when.toLowerCase()} – ${x.text.toLowerCase()}`} onClick={() => onSwitch(x, x.sw!)} /> : <span className="dn-fixed" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

// --- a failed subscription / instalment payment ------------------------------------------------------------------------------

function CasePanel({ id, onClose, onChanged, onLink }: { id: string; onClose: () => void; onChanged: () => void; onLink: () => void }) {
  const { data, reload } = useLoad<CaseDetail>(() => api.get(`/api/dunning/cases/${id}`), [id]);
  if (!data) return <SidePanel label="Khoản thanh toán lỗi" title="…" onClose={onClose}>{null}</SidePanel>;
  const c = data;
  const name = c.contact?.name || 'Chưa gắn khách';
  const live = c.status === 'open' || c.status === 'failed';
  const run = async (path: string, ok: string, body: unknown = {}) => {
    if (await act(() => api.post(`/api/dunning/cases/${id}/${path}`, body), ok)) (reload(), onChanged());
  };
  const close = () => {
    const reason = window.prompt('Vì sao đóng khoản này? (ví dụ: khách đã chuyển khoản)', '');
    if (reason !== null) void run('close', 'Đã đóng', { reason });
  };
  return (
    <SidePanel
      label={`Thanh toán lỗi của ${name}`}
      badge={
        <span className="c2-av" aria-hidden="true">
          {initial(name)}
        </span>
      }
      title={name}
      sub={
        <span className="pp-who-sub">
          <span>{c.product_name || 'Gói đăng ký'}</span>
          <St s={c.status === 'open' ? (['Đang thu lại', 'wait'] as const) : c.status === 'failed' ? (['Thu thất bại', 'bad'] as const) : c.status === 'recovered' ? (['Đã thu được', 'ok'] as const) : (['Đã đóng', ''] as const)} />
        </span>
      }
      onClose={onClose}
      menu={
        <More label="Thêm thao tác">
          {(cl) => (
            <>
              {c.contact?.id && (
                <button role="menuitem" onClick={() => (cl(), navigate(`contacts/${c.contact.id}`))}>
                  <b>Mở hồ sơ khách</b>
                </button>
              )}
              {c.plan_subscription_id && (
                <button role="menuitem" onClick={() => (cl(), navigate('payment-plans'))}>
                  <b>Xem bên Trả góp</b>
                </button>
              )}
              <button role="menuitem" onClick={() => (cl(), onLink())}>
                <b>Link quản lý gói</b>
                <small>Khách tự cập nhật thẻ</small>
              </button>
              {live && c.contact?.id && c.product_id && (
                <button role="menuitem" onClick={() => (cl(), void run('access', c.access_paused ? 'Đã mở lại quyền truy cập' : 'Đã tạm dừng quyền truy cập', { on: !!c.access_paused }))}>
                  <b>{c.access_paused ? 'Mở lại quyền truy cập' : 'Tạm dừng quyền truy cập'}</b>
                </button>
              )}
              {live && (
                <button role="menuitem" onClick={() => (cl(), close())}>
                  <b>Đóng khoản này</b>
                  <small>Ví dụ khách đã trả cách khác</small>
                </button>
              )}
            </>
          )}
        </More>
      }
    >
      <dl className="pp-mini">
        <div>
          <dt>Số tiền</dt>
          <dd className="num">{money(c.amount_cents, c.currency)}</dd>
        </div>
        <div>
          <dt>Lần thử</dt>
          <dd className="num">{num(c.attempts)}</dd>
        </div>
        <div>
          <dt>Lần tới</dt>
          <dd className="num">{c.next_attempt_at ? dayMonth(c.next_attempt_at) : '—'}</dd>
        </div>
      </dl>
      {live && (
        <div className="dn-acts">
          <button className="btn" data-tour="case-remind" onClick={() => void run('remind', 'Đã gửi nhắc')}>
            Gửi nhắc ngay
          </button>
          {c.stripe_invoice && (
            <button className="btn secondary" onClick={() => void run('retry', 'Đã thử thu lại')}>
              Thu lại ngay
            </button>
          )}
        </div>
      )}
      <dl className="c2-kv pp-kv">
        <dt>Lỗi từ</dt>
        <dd>{dayMonth(c.first_failed_at)}</dd>
        {c.reason && (
          <>
            <dt>Lý do</dt>
            <dd>{c.reason}</dd>
          </>
        )}
        <dt>Quyền truy cập</dt>
        <dd>{c.access_paused ? 'Đang tạm dừng' : 'Vẫn mở'}</dd>
        {c.recovered_at && (
          <>
            <dt>Thu được</dt>
            <dd>{dayMonth(c.recovered_at)}</dd>
          </>
        )}
        {c.closed_reason && (
          <>
            <dt>Đóng vì</dt>
            <dd>{c.closed_reason}</dd>
          </>
        )}
      </dl>
      <section className="pp-time">
        <h3>Diễn biến</h3>
        {c.events.length ? (
          <ol>
            {[...c.events].reverse().map((e, i) => (
              <li key={i} className={`pp-k ${e.kind === 'recovered' ? 'paid' : e.kind === 'final' || e.kind === 'failed' ? 'late' : 'later'}`}>
                <span className="pp-dot" aria-hidden="true" />
                <div className="pp-k-main">
                  <b>{EVENT[e.kind] ?? e.kind}</b>
                  <small>
                    {dayMonth(e.at)}
                    {e.detail ? ` · ${e.detail === 'email' ? 'email' : e.detail}` : ''}
                  </small>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="pp-sub">Chưa có gì.</p>
        )}
      </section>
    </SidePanel>
  );
}

// --- an overdue invoice, with its letters ----------------------------------------------------------------------------------

function InvoicePanel({ inv, onClose, onChanged }: { inv: OverdueInvoice | null; onClose: () => void; onChanged: () => void }) {
  const notices = useLoad<Notice[]>(() => (inv ? api.get(`/api/dunning/notices?invoice_id=${encodeURIComponent(inv.id)}&limit=20`) : Promise.resolve([])), [inv?.id, inv?.level, inv?.last_status]);
  const [edit, setEdit] = useState<Notice | null>(null);
  if (!inv) return <SidePanel label="Hóa đơn quá hạn" title="Hóa đơn đã được xử lý" onClose={onClose}>{null}</SidePanel>;
  const name = inv.contact?.name || inv.contact?.company || 'Chưa gắn khách';
  const changed = () => (notices.reload(), onChanged());
  const prepare = async (now: boolean) => {
    if (now && !confirmAsk(`Gửi “${inv.next_label}” cho hóa đơn ${inv.number} tới ${name} ngay bây giờ?`)) return;
    if (await act(() => api.post(`/api/dunning/invoices/${inv.id}/notice`, { send: now }), now ? 'Đã gửi thư nhắc' : 'Đã soạn bản nháp – chờ bạn duyệt')) changed();
  };
  const hold = async (on: boolean) => {
    const reason = on ? window.prompt('Vì sao dừng nhắc? (ví dụ: đã thỏa thuận trả chậm)', '') : '';
    if (reason === null) return;
    if (await act(() => api.post(`/api/dunning/invoices/${inv.id}/hold`, { on, reason }), on ? 'Đã dừng nhắc hóa đơn này' : 'Đã bỏ dừng nhắc')) onChanged();
  };
  const pendingNotice = (notices.data ?? []).find((n) => n.status === 'pending' || n.status === 'failed');
  const canNext = !inv.held && !!inv.next_label && inv.last_status !== 'pending';
  return (
    <SidePanel
      label={`Hóa đơn ${inv.number}`}
      badge={
        <span className="c2-av" aria-hidden="true">
          {initial(name)}
        </span>
      }
      title={name}
      sub={
        <span className="pp-who-sub">
          <span>Hóa đơn {inv.number}</span>
          <St s={invoiceRow(inv).step} />
        </span>
      }
      onClose={onClose}
      menu={
        <More label="Thêm thao tác với hóa đơn">
          {(cl) => (
            <>
              <button role="menuitem" onClick={() => (cl(), navigate(`invoices/${inv.id}`))}>
                <b>Mở hóa đơn</b>
              </button>
              {inv.contact?.id && (
                <button role="menuitem" onClick={() => (cl(), navigate(`contacts/${inv.contact.id}`))}>
                  <b>Mở hồ sơ khách</b>
                </button>
              )}
              <button role="menuitem" onClick={() => (cl(), void hold(!inv.held))}>
                <b>{inv.held ? 'Bỏ dừng nhắc' : 'Dừng nhắc hóa đơn này'}</b>
                {!inv.held && <small>Ví dụ đã thỏa thuận trả chậm</small>}
              </button>
              {canNext && (
                <button role="menuitem" onClick={() => (cl(), void prepare(false))}>
                  <b>Soạn bản nháp “{inv.next_label}”</b>
                  <small>Để duyệt sau</small>
                </button>
              )}
            </>
          )}
        </More>
      }
    >
      <dl className="pp-mini">
        <div>
          <dt>Còn nợ</dt>
          <dd className="num">{money(inv.total_cents, inv.currency)}</dd>
        </div>
        <div>
          <dt>Quá hạn</dt>
          <dd className={`num${inv.days_overdue >= 14 ? ' pp-bad' : ''}`}>{num(inv.days_overdue)} ngày</dd>
        </div>
        <div>
          <dt>Hạn trả</dt>
          <dd className="num">{dayMonth(inv.due_at)}</dd>
        </div>
      </dl>
      {inv.held ? (
        <p className="pp-note">Đang dừng nhắc hóa đơn này.</p>
      ) : canNext ? (
        <div className="dn-acts">
          <button className="btn" onClick={() => void prepare(true)}>
            Gửi “{inv.next_label}” ngay
          </button>
          <span className="pp-sub">tổng {money(inv.next_total_cents, inv.currency)}</span>
        </div>
      ) : !inv.next_label ? (
        <p className="pp-note">Đã gửi đủ các bước nhắc.</p>
      ) : null}
      {pendingNotice && (
        <div className="dn-pend" data-tour="dunning-approval">
          <span>
            <b>{pendingNotice.label}</b> đang chờ bạn duyệt.
          </span>
          <button className="btn small" onClick={() => setEdit(pendingNotice)}>
            Xem & gửi
          </button>
        </div>
      )}
      <section className="pp-time">
        <h3>Thư nhắc</h3>
        {notices.data?.length ? (
          <ol>
            {notices.data.map((n) => (
              <li key={n.id} className={`pp-k ${n.status === 'sent' ? 'paid' : n.status === 'pending' ? 'next' : n.status === 'failed' ? 'late' : 'off'}`}>
                <span className="pp-dot" aria-hidden="true" />
                <div className="pp-k-main dn-open" {...pressable(() => setEdit(n))}>
                  <b>{n.label}</b>
                  <small>
                    {NOTICE_STATE[n.status]?.[0] ?? n.status}
                    {n.sent_at ? ` ${dayMonth(n.sent_at)}` : ''}
                  </small>
                </div>
                <span className="num pp-k-amt">{money(n.total_cents, n.currency)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="pp-sub">Chưa gửi thư nhắc nào. Bước tiếp: {inv.next_label ?? '—'}.</p>
        )}
      </section>
      {edit && <NoticeDialog notice={edit} onClose={() => setEdit(null)} onChanged={changed} />}
    </SidePanel>
  );
}

function NoticeDialog({ notice, onClose, onChanged }: { notice: Notice; onClose: () => void; onChanged: () => void }) {
  const [subject, setSubject] = useState(notice.subject);
  const [body, setBody] = useState(notice.body);
  const live = notice.status === 'pending' || notice.status === 'failed';
  const dirty = subject !== notice.subject || body !== notice.body;
  const done = () => (onChanged(), onClose());
  const send = async () => {
    if (dirty && !(await act(() => api.patch(`/api/dunning/notices/${notice.id}`, { subject, body })))) return;
    if (await act(() => api.post(`/api/dunning/notices/${notice.id}/send`), 'Đã gửi thư nhắc')) done();
  };
  const c = notice.currency;
  const rows: [string, string][] = [
    ['Hóa đơn', money(notice.principal_cents, c)],
    ['Phí các thư trước', notice.prior_fee_cents ? money(notice.prior_fee_cents, c) : ''],
    ['Phí nhắc', notice.fee_cents ? money(notice.fee_cents, c) : ''],
    ['Lãi chậm trả', notice.interest_cents ? `${money(notice.interest_cents, c)} (${String(notice.interest_rate).replace('.', ',')}%/năm)` : ''],
    ['Phí cố định', notice.flat_fee_cents ? money(notice.flat_fee_cents, c) : ''],
  ].filter(([, v]) => v) as [string, string][];
  return (
    <Modal
      title={`${notice.label} · Hóa đơn ${notice.invoice_number}`}
      wide
      onClose={onClose}
      footer={
        <>
          <a className="btn secondary" href={notice.pdf_url} target="_blank" rel="noreferrer">
            Xem PDF
          </a>
          {live && (
            <>
              <button className="btn secondary" onClick={async () => (await act(() => api.post(`/api/dunning/notices/${notice.id}/dismiss`), 'Đã bỏ thư')) && done()}>
                Bỏ thư này
              </button>
              <button className="btn" data-tour="notice-send" onClick={() => void send()}>
                {dirty ? 'Lưu và gửi' : 'Gửi ngay'}
              </button>
            </>
          )}
          {notice.status === 'sent' && (
            <button className="btn secondary" onClick={async () => confirmAsk('Gửi lại đúng thư này?') && (await act(() => api.post(`/api/dunning/notices/${notice.id}/resend`), 'Đã gửi lại')) && done()}>
              Gửi lại
            </button>
          )}
        </>
      }
    >
      <dl className="c2-kv pp-kv dn-kv">
        <dt>Khách</dt>
        <dd>{notice.contact?.name || '—'}</dd>
        <dt>Trạng thái</dt>
        <dd>
          <St s={NOTICE_STATE[notice.status] ?? [notice.status, '']} />
        </dd>
        {rows.map(([k, v]) => (
          <div key={k} className="dn-kv-row">
            <dt>{k}</dt>
            <dd className="num">{v}</dd>
          </div>
        ))}
        <dt>Tổng</dt>
        <dd className="num">
          <b>{money(notice.total_cents, c)}</b>
        </dd>
        {notice.deadline_at && (
          <>
            <dt>Hạn trả</dt>
            <dd>{dayMonth(notice.deadline_at)}</dd>
          </>
        )}
        {notice.sent_at && (
          <>
            <dt>Đã gửi</dt>
            <dd>{dayMonth(notice.sent_at)}</dd>
          </>
        )}
        {notice.error && (
          <>
            <dt>Lỗi</dt>
            <dd className="pp-bad">{notice.error}</dd>
          </>
        )}
      </dl>
      <label className="pp-f">
        <span>Tiêu đề</span>
        <input value={subject} disabled={!live} maxLength={300} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label className="pp-f">
        <span>Nội dung (số tiền và hạn trả nằm trong PDF)</span>
        <textarea value={body} disabled={!live} rows={10} onChange={(e) => setBody(e.target.value)} />
      </label>
    </Modal>
  );
}

// --- letters sent -----------------------------------------------------------------------------------------------------------

function SentSheet({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const sent = useLoad<Notice[]>(() => api.get('/api/dunning/notices?status=sent&limit=30'), []);
  const [open, setOpen] = useState<Notice | null>(null);
  return (
    <SidePanel label="Thư nhắc đã gửi" title="Thư nhắc đã gửi" sub="30 thư gần nhất" onClose={onClose}>
      {!sent.data ? null : sent.data.length ? (
        <ul className="dn-plain">
          {sent.data.map((n) => (
            <li key={n.id} {...pressable(() => setOpen(n))}>
              <b>
                {n.label} · Hóa đơn {n.invoice_number}
              </b>
              <small>
                {n.contact?.name} · {n.sent_at ? dayMonth(n.sent_at) : ''} · {money(n.total_cents, n.currency)}
              </small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="t2-empty">Chưa gửi thư nhắc nào.</p>
      )}
      {open && <NoticeDialog notice={open} onClose={() => setOpen(null)} onChanged={() => (sent.reload(), onChanged())} />}
    </SidePanel>
  );
}

// --- the link to the page where a customer manages the subscription -----------------------------------------------------------

function BillingLink({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<any[]>([]);
  const [pick, setPick] = useState<any>(null);
  const [link, setLink] = useState<{ url: string; expires_at: string; sent?: string } | null>(null);
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    const t = setTimeout(() => api.get<any>(`/api/contacts?q=${encodeURIComponent(q.trim())}&limit=6`).then((r) => setFound(r.contacts ?? r ?? [])).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q]);
  const make = async (send?: 'email' | 'sms') => {
    if (send && !confirmAsk(`Gửi link quản lý gói cho ${pick.name || pick.email} qua ${send === 'email' ? 'email' : 'SMS'}?`)) return;
    const r = await act(() => api.post<{ url: string; expires_at: string; sent?: string }>('/api/dunning/billing-link', { contact_id: pick.id, ...(send ? { send } : {}) }), send ? 'Đã gửi' : undefined);
    if (r) setLink(r);
  };
  return (
    <Modal title="Link quản lý gói" onClose={onClose}>
      <p className="pp-sub dn-p">Khách mở link để tự đổi thẻ, xem hóa đơn và quản lý gói – không cần đăng nhập. Link chỉ dành cho người này và có hạn dùng.</p>
      {!pick ? (
        <>
          <label className="pp-f">
            <span>Tìm khách</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tên hoặc email" autoFocus />
          </label>
          <ul className="dn-plain">
            {found.map((c) => (
              <li key={c.id} {...pressable(() => setPick(c))}>
                <b>{c.name || c.email}</b>
                <small>{c.email}</small>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <div className="dn-picked">
            <div className="dl-who">
              <b>{pick.name || pick.email}</b>
              <small>{pick.email}</small>
            </div>
            <button className="btn small secondary" onClick={() => (setPick(null), setLink(null))}>
              Đổi
            </button>
          </div>
          <div className="dn-acts">
            <button className="btn" onClick={() => void make()}>
              Tạo link
            </button>
            <button className="btn secondary" onClick={() => void make('email')} disabled={!pick.email}>
              Gửi qua email
            </button>
            <button className="btn secondary" onClick={() => void make('sms')} disabled={!pick.phone}>
              Gửi qua SMS
            </button>
          </div>
          {link && (
            <div className="dn-link">
              <div className="dn-linkrow">
                <code>{link.url}</code>
                <Copy text={link.url} label="Sao chép" />
              </div>
              <small className="pp-sub">
                Dùng được đến {dayMonth(link.expires_at)}.{link.sent ? ` Đã gửi qua ${link.sent === 'email' ? 'email' : 'SMS'}.` : ''}
              </small>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

// --- what customers may do on that page, per subscription product -------------------------------------------------------------

function BillingSheet({ onClose, onLink }: { onClose: () => void; onLink: () => void }) {
  const products = useLoad<any[]>(() => api.get('/api/dunning/products'), []);
  const save = async (p: any, patch: any) => (await act(() => api.put(`/api/dunning/products/${p.id}`, patch), 'Đã lưu')) && products.reload();
  return (
    <SidePanel label="Trang khách tự quản lý gói" title="Trang khách tự quản lý gói" sub="Khách đổi thẻ, xem hóa đơn và – nếu bạn cho phép – tạm dừng, hủy hay đổi gói." onClose={onClose} wide>
      <div className="dn-acts" data-tour="billing-intro">
        <button className="btn secondary" onClick={onLink}>
          Tạo link cho một khách
        </button>
      </div>
      {!products.data ? null : products.data.length ? (
        <ul className="dn-prods" data-tour="billing-products">
          {products.data.map((p) => (
            <li key={p.id}>
              <div className="dl-who">
                <b>{p.name}</b>
                <small>
                  {money(p.price_cents, p.currency)} / {p.recurring === 'year' ? 'năm' : 'tháng'}
                </small>
              </div>
              <label className="pp-row">
                <span>Cho khách hủy gói</span>
                <button type="button" className="a2-switch" role="switch" aria-checked={p.allow_cancel} aria-label={`Cho hủy ${p.name}`} onClick={() => void save(p, { allow_cancel: !p.allow_cancel })} />
              </label>
              <label className="pp-row">
                <span>Cho khách tạm dừng gói</span>
                <button type="button" className="a2-switch" role="switch" aria-checked={p.allow_pause} aria-label={`Cho tạm dừng ${p.name}`} onClick={() => void save(p, { allow_pause: !p.allow_pause })} />
              </label>
              <label className="pp-f">
                <span>Hủy có hiệu lực</span>
                <select value={p.cancel_mode} onChange={(e) => void save(p, { cancel_mode: e.target.value })}>
                  <option value="period_end">Hết kỳ đã trả</option>
                  <option value="now">Ngay lập tức</option>
                </select>
              </label>
              {products.data!.filter((x) => x.id !== p.id && x.currency === p.currency).length > 0 && (
                <div className="pp-f">
                  <span>Cho đổi sang gói</span>
                  <div className="pp-chips dn-chips">
                    {products.data!
                      .filter((x) => x.id !== p.id && x.currency === p.currency)
                      .map((x) => {
                        const on = p.switch_to.includes(x.id);
                        return (
                          <button key={x.id} type="button" aria-pressed={on} onClick={() => void save(p, { switch_to: on ? p.switch_to.filter((y: string) => y !== x.id) : [...p.switch_to, x.id] })}>
                            {x.name}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="t2-empty" data-tour="billing-products">
          Chưa có sản phẩm thu tiền định kỳ. <A to="products">Tạo sản phẩm hằng tháng hoặc hằng năm</A>
        </p>
      )}
    </SidePanel>
  );
}

// --- every setting ---------------------------------------------------------------------------------------------------------------

function SettingsSheet({ data, onClose, onSaved }: { data: { settings: Settings; defaults: Settings }; onClose: () => void; onSaved: () => void }) {
  const [s, setS] = useState<Settings>(() => JSON.parse(JSON.stringify(data.settings)));
  const [remind, setRemind] = useState(s.sub.reminder_days.join(', '));
  const [retry, setRetry] = useState(s.sub.retry_days.join(', '));
  const cur = defaultCurrency();
  const sub = s.sub;
  const inv = s.inv;
  const setSub = (p: Partial<SubSettings>) => setS({ ...s, sub: { ...sub, ...p } });
  const setInv = (p: Partial<InvSettings>) => setS({ ...s, inv: { ...inv, ...p } });
  const setLevel = (i: number, p: Partial<Level>) => setInv({ levels: inv.levels.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const setInt = (p: Partial<InvSettings['interest']>) => setInv({ interest: { ...inv.interest, ...p } });
  const pct = (v: number) => String(v).replace('.', ',');
  const toPct = (v: string) => Number(v.replace(',', '.')) || 0;
  const save = async () => {
    const body = { ...s, sub: { ...sub, reminder_days: numList(remind), retry_days: numList(retry) } };
    if (await act(() => api.put('/api/dunning/settings', body), 'Đã lưu cài đặt nhắc nợ')) (onSaved(), onClose());
  };
  const reset = (part: 'sub' | 'inv') => {
    if (!confirmAsk('Đưa phần này về mặc định?')) return;
    const d = JSON.parse(JSON.stringify(data.defaults[part]));
    setS({ ...s, [part]: d });
    if (part === 'sub') (setRemind(d.reminder_days.join(', ')), setRetry(d.retry_days.join(', ')));
  };
  const lvOpts = inv.levels.map((l, i) => [String(i + 1), `${i + 1}. ${l.label}`] as const);
  return (
    <SidePanel label="Cài đặt nhắc nợ" title="Cài đặt nhắc nợ" onClose={onClose} wide>
      <section className="dn-set" data-tour="dunning-settings-sub">
        <div className="dn-set-h">
          <h3>Gói đăng ký & trả góp</h3>
          <button className="btn small secondary" onClick={() => reset('sub')}>
            Mặc định
          </button>
        </div>
        <label className="pp-row">
          <span>Nhắc nợ khi thanh toán lỗi</span>
          <button type="button" className="a2-switch" role="switch" aria-checked={sub.enabled} aria-label="Nhắc nợ khi thanh toán lỗi" onClick={() => setSub({ enabled: !sub.enabled })} />
        </label>
        <label className="pp-f">
          <span>Thu lại</span>
          <select value={sub.retry_mode} onChange={(e) => setSub({ retry_mode: e.target.value as SubSettings['retry_mode'] })}>
            <option value="stripe">Stripe tự thu lại (Smart Retries – chỉnh trong Stripe)</option>
            <option value="own">AI Funnel tự thu lại theo ngày (tắt Smart Retries của Stripe)</option>
          </select>
        </label>
        {sub.retry_mode === 'own' && (
          <label className="pp-f">
            <span>Thu lại vào ngày … sau khi lỗi (ví dụ 1, 3, 5, 7)</span>
            <input value={retry} onChange={(e) => setRetry(e.target.value)} />
          </label>
        )}
        <label className="pp-f">
          <span>Gửi email nhắc vào ngày … (0 = ngay, ví dụ 0, 3, 7)</span>
          <input value={remind} onChange={(e) => setRemind(e.target.value)} />
        </label>
        <label className="pp-row">
          <span>Gửi thêm SMS</span>
          <button type="button" className="a2-switch" role="switch" aria-checked={sub.send_sms} aria-label="Gửi thêm SMS" onClick={() => setSub({ send_sms: !sub.send_sms })} />
        </label>
        <div className="dc-grid2">
          <label className="pp-f">
            <span>Tạm dừng quyền sau … ngày (0 = khi Stripe ngừng thu)</span>
            <input type="number" min={0} max={90} value={sub.final_after_days} onChange={(e) => setSub({ final_after_days: Math.max(0, Number(e.target.value) || 0) })} />
          </label>
          <label className="pp-f">
            <span>Khi thu thất bại hẳn</span>
            <select value={sub.access_on_final} onChange={(e) => setSub({ access_on_final: e.target.value as SubSettings['access_on_final'] })}>
              <option value="pause">Tạm dừng quyền truy cập</option>
              <option value="keep">Giữ quyền truy cập</option>
            </select>
          </label>
        </div>
        <label className="pp-row">
          <span>Đồng thời hủy gói trên Stripe</span>
          <button type="button" className="a2-switch" role="switch" aria-checked={sub.cancel_on_final} aria-label="Hủy gói trên Stripe" onClick={() => setSub({ cancel_on_final: !sub.cancel_on_final })} />
        </label>
        <div className="dc-grid2">
          <label className="pp-f">
            <span>Khách cập nhật thẻ qua</span>
            <select value={sub.billing_method} onChange={(e) => setSub({ billing_method: e.target.value as SubSettings['billing_method'] })}>
              <option value="setup">Trang AI Funnel + Stripe Checkout</option>
              <option value="portal">Cổng khách hàng của Stripe</option>
            </select>
          </label>
          <label className="pp-f">
            <span>Link dùng được (ngày)</span>
            <input type="number" min={1} max={90} value={sub.link_days} onChange={(e) => setSub({ link_days: Math.max(1, Number(e.target.value) || 30) })} />
          </label>
        </div>
        <Fold id="dn-texts" label="Nội dung email và SMS">
          <p className="pp-sub dn-p">Chỗ điền: {'{{dunning.url}}'}, {'{{dunning.amount}}'}, {'{{dunning.product}}'}, {'{{dunning.days_left}}'}, {'{{contact.first_name|}}'}, {'{{location.name}}'}</p>
          {(
            [
              ['email', 'Thư đầu tiên'],
              ['reminder', 'Thư nhắc lại'],
              ['final', 'Thư báo tạm dừng quyền'],
            ] as const
          ).map(([k, label]) => (
            <div key={k}>
              <label className="pp-f">
                <span>{label}: tiêu đề</span>
                <input value={String(sub[`${k}_subject`] ?? '')} maxLength={300} onChange={(e) => setSub({ [`${k}_subject`]: e.target.value })} />
              </label>
              <label className="pp-f">
                <span>{label}: nội dung</span>
                <textarea rows={6} value={String(sub[`${k}_body`] ?? '')} onChange={(e) => setSub({ [`${k}_body`]: e.target.value })} />
              </label>
            </div>
          ))}
          <label className="pp-f">
            <span>Nội dung SMS</span>
            <textarea rows={3} value={String(sub.sms_body ?? '')} onChange={(e) => setSub({ sms_body: e.target.value })} />
          </label>
        </Fold>
      </section>

      <section className="dn-set" data-tour="dunning-settings-inv">
        <div className="dn-set-h">
          <h3>Hóa đơn quá hạn</h3>
          <button className="btn small secondary" onClick={() => reset('inv')}>
            Mặc định
          </button>
        </div>
        <label className="pp-f">
          <span>Cách gửi</span>
          <select value={inv.mode} onChange={(e) => setInv({ mode: e.target.value as InvSettings['mode'] })}>
            <option value="off">Tắt</option>
            <option value="approval">Cần duyệt – không gửi gì khi bạn chưa xem</option>
            <option value="auto">Tự gửi</option>
          </select>
        </label>
        <div className="dc-grid2">
          <label className="pp-f">
            <span>Hai thư cách nhau ít nhất (ngày)</span>
            <input type="number" min={1} max={60} value={inv.min_gap_days} onChange={(e) => setInv({ min_gap_days: Math.max(1, Number(e.target.value) || 7) })} />
          </label>
          <label className="pp-f">
            <span>Chỉ nhắc khi còn nợ từ ({cur === 'VND' ? 'đ' : cur})</span>
            <input inputMode="decimal" value={priceText(inv.min_amount_cents, cur)} onChange={(e) => setInv({ min_amount_cents: parsePrice(e.target.value, cur) ?? 0 })} />
          </label>
        </div>
        <label className="pp-row">
          <span>Báo thêm qua SMS</span>
          <button type="button" className="a2-switch" role="switch" aria-checked={inv.sms} aria-label="Báo thêm qua SMS" onClick={() => setInv({ sms: !inv.sms })} />
        </label>
        <h4 className="dn-h4">Các bước</h4>
        {inv.levels.map((l, i) => (
          <Fold key={l.key} id={`dn-lv-${l.key}`} label={`${i + 1}. ${l.label} – quá hạn ${l.days} ngày${l.fee_cents ? `, phí ${priceText(l.fee_cents, cur)}` : ''}`}>
            <label className="pp-f">
              <span>Tên bước</span>
              <input value={l.label} maxLength={60} onChange={(e) => setLevel(i, { label: e.target.value })} />
            </label>
            <div className="dn-grid3">
              <label className="pp-f">
                <span>Quá hạn (ngày)</span>
                <input type="number" min={1} max={365} value={l.days} onChange={(e) => setLevel(i, { days: Math.max(1, Number(e.target.value) || 1) })} />
              </label>
              <label className="pp-f">
                <span>Phí nhắc</span>
                <input inputMode="decimal" value={priceText(l.fee_cents, cur)} onChange={(e) => setLevel(i, { fee_cents: parsePrice(e.target.value, cur) ?? 0 })} />
              </label>
              <label className="pp-f">
                <span>Hạn trả (ngày)</span>
                <input type="number" min={1} max={60} value={l.deadline_days} onChange={(e) => setLevel(i, { deadline_days: Math.max(1, Number(e.target.value) || 7) })} />
              </label>
            </div>
            <label className="pp-f">
              <span>Tiêu đề</span>
              <input value={l.subject} maxLength={300} onChange={(e) => setLevel(i, { subject: e.target.value })} />
            </label>
            <label className="pp-f">
              <span>Nội dung</span>
              <textarea rows={8} value={l.body} onChange={(e) => setLevel(i, { body: e.target.value })} />
              <small className="pp-sub">Chỗ điền: {'{{invoice.number}}, {{invoice.total}}, {{invoice.due}}, {{invoice.url}}, {{notice.total}}, {{notice.fee}}, {{notice.prior_fees}}, {{notice.fees}}, {{notice.deadline}}, {{notice.pdf_url}}'}</small>
            </label>
          </Fold>
        ))}
        <label className="pp-row">
          <span>Cộng dồn phí nhắc của các thư trước</span>
          <button type="button" className="a2-switch" role="switch" aria-checked={inv.carry_fees !== false} aria-label="Cộng dồn phí nhắc" onClick={() => setInv({ carry_fees: inv.carry_fees === false })} />
        </label>
        <h4 className="dn-h4">Lãi chậm trả</h4>
        <label className="pp-row">
          <span>Tính lãi chậm trả</span>
          <button type="button" className="a2-switch" role="switch" aria-checked={inv.interest.enabled} aria-label="Tính lãi chậm trả" onClick={() => setInt({ enabled: !inv.interest.enabled })} />
        </label>
        {inv.interest.enabled && (
          <>
            <div className="dn-grid3">
              <label className="pp-f">
                <span>Lãi cơ bản (%/năm)</span>
                <input inputMode="decimal" value={pct(inv.interest.base_rate)} onChange={(e) => setInt({ base_rate: toPct(e.target.value) })} />
              </label>
              <label className="pp-f">
                <span>Cộng thêm – khách lẻ (%)</span>
                <input inputMode="decimal" value={pct(inv.interest.b2c_margin)} onChange={(e) => setInt({ b2c_margin: toPct(e.target.value) })} />
              </label>
              <label className="pp-f">
                <span>Cộng thêm – doanh nghiệp (%)</span>
                <input inputMode="decimal" value={pct(inv.interest.b2b_margin)} onChange={(e) => setInt({ b2b_margin: toPct(e.target.value) })} />
              </label>
            </div>
            <div className="dc-grid2">
              <label className="pp-f">
                <span>Khách được coi là</span>
                <select value={inv.interest.customer_type} onChange={(e) => setInt({ customer_type: e.target.value as InvSettings['interest']['customer_type'] })}>
                  <option value="auto">Tự nhận (có tên công ty = doanh nghiệp)</option>
                  <option value="b2c">Luôn là khách lẻ</option>
                  <option value="b2b">Luôn là doanh nghiệp</option>
                </select>
              </label>
              <label className="pp-f">
                <span>Tính lãi từ bước</span>
                <select value={String(inv.interest.from_level)} onChange={(e) => setInt({ from_level: Number(e.target.value) })}>
                  {lvOpts.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {germanLaw() && (
              <div className="dc-grid2">
                <label className="pp-f">
                  <span>Phí cố định với doanh nghiệp</span>
                  <input inputMode="decimal" value={priceText(inv.b2b_flat_fee_cents, cur)} onChange={(e) => setInv({ b2b_flat_fee_cents: parsePrice(e.target.value, cur) ?? 0 })} />
                </label>
                <label className="pp-f">
                  <span>Phí cố định từ bước</span>
                  <select value={String(inv.flat_fee_from_level)} onChange={(e) => setInv({ flat_fee_from_level: Number(e.target.value) })}>
                    {lvOpts.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </>
        )}
        <p className="pp-note">Đây không phải tư vấn pháp lý. Phí và lãi phải khớp hợp đồng; với khách lẻ, phí nhắc chỉ nên bằng chi phí thực tế.</p>
      </section>
      <div className="dn-save">
        <button className="btn" data-tour="dunning-save" onClick={() => void save()}>
          Lưu cài đặt
        </button>
      </div>
    </SidePanel>
  );
}
