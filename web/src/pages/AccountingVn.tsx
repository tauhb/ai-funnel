import { useEffect, useState, type ReactNode } from 'react';
import { api, dt, money } from '../api';
import { Icon } from '../icons';
import { act, Badge, Check, confirmAsk, Empty, Field, Input, Modal, navigate, PageHead, pressable, Select, Spinner, Stat, Tabs, useLoad } from '../ui';
import { dlHref, signedMoney, vnDate, ymdLocal } from './boCommon';
import { Entries, EntryView, Receipts } from './Accounting';
import { BankTab } from './AccountingMore';

/**
 * Kế toán theo hệ tài khoản Thông tư 133 (server/services/acc-chart-vn.ts): hóa đơn mua, nhật ký, ngân hàng, báo cáo, thuế GTGT.
 * Sổ sách chuẩn bị cho kế toán – không thay phần mềm kế toán, không nộp tờ khai.
 */

const TABS: [string, string][] = [
  ['overview', 'Tổng quan'],
  ['receipts', 'Hóa đơn mua'],
  ['entries', 'Nhật ký'],
  ['bank', 'Ngân hàng'],
  ['reports', 'Báo cáo'],
  ['settings', 'Cài đặt'],
];

export function AccountingVn({ tab, st, reload }: { tab?: string; st: any; reload: () => void }) {
  const t = TABS.some(([k]) => k === tab) ? tab! : 'overview';
  const accounts = useLoad(() => api.get('/api/accounting/accounts?active=1'), []);
  const c = st.counts ?? {};
  const label = (k: string, l: string) => (k === 'receipts' && c.receipts_inbox ? `${l} (${c.receipts_inbox})` : k === 'bank' && c.bank_open ? `${l} (${c.bank_open})` : l);
  return (
    <div className="acc-vn">
      <PageHead title="Kế toán" sub="Sổ sách theo Thông tư 133, chuẩn bị cho kế toán của bạn" />
      <Tabs tabs={TABS.map(([k, l]) => [k, label(k, l)])} value={t} onChange={(v) => navigate(`accounting/${v}`)} />
      <datalist id="acc-accounts">
        {(accounts.data ?? []).map((a: any) => (
          <option key={a.number} value={a.number}>
            {a.name}
          </option>
        ))}
      </datalist>
      {t === 'overview' && <Overview st={st} />}
      {t === 'receipts' && <Receipts accounts={accounts.data ?? []} onChange={reload} vn />}
      {t === 'entries' && <Entries accounts={accounts.data ?? []} lockedThrough={st.locked_through} vn />}
      {t === 'bank' && <BankTab accounts={accounts.data ?? []} onChange={reload} vn />}
      {t === 'reports' && <Reports accounts={accounts.data ?? []} st={st} />}
      {t === 'settings' && <Settings st={st} onChange={() => (reload(), void accounts.reload())} />}
    </div>
  );
}

export function SetupVn({ st, onDone }: { st: any; onDone: () => void }) {
  const [vat, setVat] = useState(st.invoice_small_business ? 'small' : 'regular');
  const [business, setBusiness] = useState('service');
  return (
    <div className="acc-vn">
      <PageHead title="Kế toán" sub="Hóa đơn và tiền thu về tự vào sổ, có sẵn báo cáo lãi lỗ và thuế GTGT" />
      <div className="card" style={{ maxWidth: 560 }} data-tour="acc-setup">
        <h2>Bật sổ kế toán</h2>
        <div className="grid2">
          <Field label="Tính thuế GTGT">
            <Select value={vat} onChange={setVat} options={[['regular', 'Khấu trừ (10, 8, 5, 0%)'], ['small', 'Trực tiếp trên doanh thu']]} />
          </Field>
          <Field label="Chủ yếu bán">
            <Select value={business} onChange={setBusiness} options={[['service', 'Dịch vụ'], ['goods', 'Hàng hóa']]} />
          </Field>
        </div>
        <button className="btn" onClick={async () => (await act(() => api.post('/api/accounting/setup', { standard: 'tt133', vat_mode: vat, business }), 'Đã bật sổ kế toán')) && onDone()}>
          Bật
        </button>
        <p className="muted small" style={{ marginTop: 12 }} data-tour="acc-disclaimer">Dùng hệ tài khoản Thông tư 133 cho doanh nghiệp nhỏ và vừa. Sổ này chuẩn bị số liệu cho kế toán, không nộp tờ khai.</p>
      </div>
    </div>
  );
}

// --- kỳ ---------------------------------------------------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate();
/** 'Y' | 'Q1'…'Q4' | '01'…'12' of a year as dates, and the period key of the VAT report. */
function periodRange(year: string, part: string): { from: string; to: string; key: string } {
  const y = Number(year);
  if (part === 'Y') return { from: `${year}-01-01`, to: `${year}-12-31`, key: year };
  if (part.startsWith('Q')) {
    const q = Number(part[1]);
    return { from: `${year}-${pad(q * 3 - 2)}-01`, to: `${year}-${pad(q * 3)}-${lastDay(y, q * 3)}`, key: `${year}-${part}` };
  }
  return { from: `${year}-${part}-01`, to: `${year}-${part}-${lastDay(y, Number(part))}`, key: `${year}-${part}` };
}
const thisQuarter = () => `Q${Math.floor(new Date().getMonth() / 3) + 1}`;
function PeriodPick({ year, part, onYear, onPart, noYear, children }: { year: string; part: string; onYear: (v: string) => void; onPart: (v: string) => void; noYear?: boolean; children?: ReactNode }) {
  const now = new Date().getFullYear();
  return (
    <div className="acc-vn-period" data-tour="acc-range">
      <Select aria="Kỳ" value={part} onChange={onPart} options={[...(noYear ? [] : [['Y', 'Cả năm'] as [string, string]]), ...[1, 2, 3, 4].map((q) => [`Q${q}`, `Quý ${q}`] as [string, string]), ...Array.from({ length: 12 }, (_, i) => [pad(i + 1), `Tháng ${i + 1}`] as [string, string])]} />
      <Select aria="Năm" value={year} onChange={onYear} options={Array.from({ length: 5 }, (_, i) => String(now - i))} />
      <span style={{ flex: 1 }} />
      {children}
    </div>
  );
}
const Sheet = ({ what, from, to, label = 'Tải bảng tính' }: { what: string; from: string; to: string; label?: string }) => (
  <a className="btn secondary" href={dlHref(`/api/accounting/vn/export/${what}`, { from, to })}>
    <Icon name="download" /> {label}
  </a>
);

// --- tổng quan ----------------------------------------------------------------------------------------------------------------

/** "1,2 tỷ", "350 triệu": room for twelve months on a phone. */
const short = (cents: number) => {
  const v = cents / 100;
  const a = Math.abs(v);
  const f = (n: number, u: string) => `${n.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ${u}`;
  return a >= 1e9 ? f(v / 1e9, 'tỷ') : a >= 1e6 ? f(Math.round(v / 1e6), 'tr') : money(cents);
};

function Overview({ st }: { st: any }) {
  const year = new Date().getFullYear();
  const s = useLoad(() => api.get(`/api/accounting/summary?from=${year}-01-01&to=${year}-12-31`), []);
  const inc = useLoad(() => api.get(`/api/accounting/vn/income?from=${year}-01-01&to=${year}-12-31`), []);
  const vat = useLoad(() => api.get(`/api/accounting/vn/vat?period=${year}-${thisQuarter()}`), []);
  const months = useLoad(() => api.get(`/api/accounting/vn/monthly?year=${year}`), []);
  const v = vat.data;
  const c = st.counts;
  const todo: [string, string, string][] = [
    ['accounting/receipts', 'Hóa đơn mua chờ ghi sổ', String(c.receipts_inbox)],
    ['accounting/bank', 'Giao dịch ngân hàng chưa ghi sổ', String(c.bank_open)],
    ['accounting/reports?r=debt', 'Khách còn nợ', money(s.data?.open_receivables_cents ?? 0)],
    ['accounting/reports?r=debt-out', 'Còn phải trả người bán', money(s.data?.open_payables_cents ?? 0)],
  ];
  return (
    <>
      <div className="stats" data-tour="acc-stats">
        <Stat label={`Doanh thu ${year}`} value={money(inc.data?.revenue_cents ?? 0)} />
        <Stat label="Lợi nhuận" value={signedMoney(inc.data?.profit_cents ?? 0)} />
        <Stat
          label={v?.direct ? 'Thuế GTGT' : `Thuế GTGT quý ${thisQuarter()[1]}`}
          value={v?.direct ? 'Trực tiếp' : money(v ? (v.payable_cents || v.carry_next_cents) : 0)}
          sub={v?.direct ? 'Tính trên doanh thu' : v?.payable_cents ? 'Tạm tính phải nộp' : v?.carry_next_cents ? 'Còn được khấu trừ' : undefined}
        />
      </div>
      <div className="card" data-tour="acc-chart">
        <div className="acc-vn-head">
          <h2>Từng tháng</h2>
          <span className="muted small"><i className="acc-vn-key rev" /> Doanh thu <i className="acc-vn-key pro" /> Lợi nhuận</span>
        </div>
        {months.data ? <Bars months={months.data.months} /> : <Spinner />}
      </div>
      <div className="card" data-tour="acc-todo">
        <h2>Cần xem</h2>
        <ul className="acc-vn-todo">
          {todo.map(([to, l, n]) => (
            <li key={to}>
              <a href={`/${to}`} onClick={(e) => (e.preventDefault(), navigate(to))}>
                <span>{l}</span>
                <strong>{n}</strong>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export function Bars({ months }: { months: { month: string; revenue_cents: number; profit_cents: number }[] }) {
  const max = Math.max(1, ...months.map((m) => Math.max(m.revenue_cents, Math.abs(m.profit_cents))));
  return (
    <div className="acc-vn-bars" role="img" aria-label="Doanh thu và lợi nhuận từng tháng">
      {months.map((m) => {
        const h = (v: number) => `${Math.max(v ? 2 : 0, Math.round((Math.abs(v) / max) * 100))}%`;
        return (
          <div key={m.month} className="m" title={`Tháng ${Number(m.month.slice(5))}: doanh thu ${money(m.revenue_cents)}, lợi nhuận ${money(m.profit_cents)}`}>
            <div className="b">
              <i className="rev" style={{ height: h(m.revenue_cents) }} />
              <i className={m.profit_cents < 0 ? 'pro neg' : 'pro'} style={{ height: h(m.profit_cents) }} />
            </div>
            <small>{Number(m.month.slice(5))}</small>
          </div>
        );
      })}
      <span className="top">{short(max)}</span>
    </div>
  );
}

// --- báo cáo ------------------------------------------------------------------------------------------------------------------

const REPORTS: [string, string][] = [
  ['income', 'Kết quả kinh doanh'],
  ['vat', 'Thuế GTGT'],
  ['trial', 'Cân đối phát sinh'],
  ['debt', 'Công nợ'],
];

export function Reports({ accounts, st }: { accounts: any[]; st: any }) {
  const asked = new URLSearchParams(location.search).get('r') ?? '';
  const [rep, setRep] = useState(REPORTS.some(([k]) => k === asked) ? asked : asked === 'debt-out' ? 'debt' : 'income');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [part, setPart] = useState('Y');
  const [vatPart, setVatPart] = useState(thisQuarter());
  const p = periodRange(year, rep === 'vat' ? vatPart : part);
  return (
    <>
      <Tabs tabs={REPORTS} value={rep} onChange={setRep} holds={{ vat: 'acc-vat tab-ustva' }} />
      {rep !== 'debt' && (
        <PeriodPick year={year} part={rep === 'vat' ? vatPart : part} onYear={setYear} onPart={rep === 'vat' ? setVatPart : setPart} noYear={rep === 'vat'}>
          {rep === 'vat' ? (
            <>
              <Sheet what="ban-ra" {...p} label="Bảng kê bán ra" />
              <Sheet what="mua-vao" {...p} label="Bảng kê mua vào" />
            </>
          ) : (
            <Sheet what={rep === 'income' ? 'ket-qua' : 'can-doi'} {...p} />
          )}
        </PeriodPick>
      )}
      {rep === 'income' && <Income from={p.from} to={p.to} />}
      {rep === 'vat' && <Vat period={p.key} />}
      {rep === 'trial' && <Trial from={p.from} to={p.to} accounts={accounts} />}
      {rep === 'debt' && <Debt start={asked === 'debt-out' ? 'payable' : 'receivable'} />}
      <p className="muted small acc-vn-foot" data-tour="acc-disclaimer">{st.disclaimer}</p>
    </>
  );
}

const Wait = ({ error }: { error?: string | null }) => (error ? <p style={{ color: 'var(--red)' }}>{error}</p> : <Spinner />);

function Income({ from, to }: { from: string; to: string }) {
  const r = useLoad(() => api.get(`/api/accounting/vn/income?from=${from}&to=${to}`), [from, to]);
  if (!r.data) return <Wait error={r.error} />;
  const lines = (r.data.lines as any[]).filter((l) => l.kind === 'total' || l.cents || ['10', '24'].includes(l.code));
  return (
    <div className="card acc-vn-doc" data-tour="acc-income">
      <table className="t">
        <tbody>
          {lines.map((l) => (
            <IncomeRow key={l.code} line={l} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function IncomeRow({ line: l }: { line: any }) {
  const [open, setOpen] = useState(false);
  if (l.kind === 'total')
    return (
      <tr className="total">
        <td>{l.label}</td>
        <td className="num">{signedMoney(l.cents)}</td>
      </tr>
    );
  return (
    <>
      <tr className={l.accounts.length ? 'click' : undefined} {...(l.accounts.length ? pressable(() => setOpen(!open)) : {})}>
        <td>
          {l.label} {l.accounts.length > 0 && <span className="muted" aria-hidden>{open ? '▾' : '▸'}</span>}
        </td>
        <td className="num">{money(l.cents)}</td>
      </tr>
      {open &&
        l.accounts.map((a: any) => (
          <tr key={a.account} className="sub">
            <td>
              <span className="mono muted">{a.account}</span> {a.name}
            </td>
            <td className="num">{money(a.cents)}</td>
          </tr>
        ))}
    </>
  );
}

function Vat({ period }: { period: string }) {
  const r = useLoad(() => api.get(`/api/accounting/vn/vat?period=${period}`), [period]);
  const x = r.data;
  if (!x) return <Wait error={r.error} />;
  const rows = [...x.out, ...x.in];
  return (
    <div data-tour="acc-vat tab-ustva">
      {!x.direct && (
        <div className="stats">
          <Stat label="Thuế đầu ra" value={money(x.output_cents)} />
          <Stat label="Thuế đầu vào" value={money(x.input_cents)} sub={x.carried_cents ? `Kỳ trước chuyển sang ${money(x.carried_cents)}` : undefined} />
          {x.payable_cents ? <Stat label="Phải nộp" value={money(x.payable_cents)} /> : <Stat label="Còn được khấu trừ" value={money(x.carry_next_cents)} sub="Chuyển kỳ sau" />}
        </div>
      )}
      {x.warnings.map((w: string) => (
        <p key={w} className="bo-warn">{w}</p>
      ))}
      {rows.length ? (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>{x.label}</th>
                <th className="num">Tiền chưa thuế</th>
                <th className="num">Thuế GTGT</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l: any) => (
                <tr key={l.code}>
                  <td>{l.label}</td>
                  <td className="num">{money(l.net_cents)}</td>
                  <td className="num">{l.tax_cents ? money(l.tax_cents) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>Kỳ này chưa có hóa đơn.</Empty>
      )}
      {x.direct && <p className="muted small">Phương pháp trực tiếp: thuế tính theo tỷ lệ trên doanh thu của từng ngành nghề, hỏi kế toán tỷ lệ của bạn.</p>}
    </div>
  );
}

function Trial({ from, to, accounts }: { from: string; to: string; accounts: any[] }) {
  const r = useLoad(() => api.get(`/api/accounting/vn/trial?from=${from}&to=${to}`), [from, to]);
  const [open, setOpen] = useState<any>();
  const x = r.data;
  if (!x) return <Wait error={r.error} />;
  if (!x.rows.length) return <Empty>Kỳ này chưa có bút toán.</Empty>;
  const bal = (cents: number) => (cents ? `${money(Math.abs(cents))} ${cents > 0 ? 'Nợ' : 'Có'}` : '–');
  return (
    <div className="table-wrap" data-tour="acc-susa">
      <table className="t">
        <thead>
          <tr>
            <th>Tài khoản</th>
            <th className="num">Đầu kỳ</th>
            <th className="num">Phát sinh Nợ</th>
            <th className="num">Phát sinh Có</th>
            <th className="num">Cuối kỳ</th>
          </tr>
        </thead>
        <tbody>
          {x.rows.map((a: any) => (
            <tr key={a.account} className="click" {...pressable(() => setOpen(a))}>
              <td>
                <span className="mono muted">{a.account}</span> {a.name}
              </td>
              <td className="num">{bal(a.opening_cents)}</td>
              <td className="num">{a.debit_cents ? money(a.debit_cents) : '–'}</td>
              <td className="num">{a.credit_cents ? money(a.credit_cents) : '–'}</td>
              <td className="num">{bal(a.closing_cents)}</td>
            </tr>
          ))}
          <tr className="total">
            <td>Cộng</td>
            <td />
            <td className="num">{money(x.totals.debit)}</td>
            <td className="num">{money(x.totals.credit)}</td>
            <td />
          </tr>
        </tbody>
      </table>
      {open && <Ledger account={open} from={from} to={to} accounts={accounts} onClose={() => setOpen(undefined)} />}
    </div>
  );
}

/** Sổ cái của một tài khoản. */
function Ledger({ account, from, to, accounts, onClose }: { account: any; from: string; to: string; accounts: any[]; onClose: () => void }) {
  const r = useLoad(() => api.get(`/api/accounting/entries?account=${account.account}&from=${from}&to=${to}&limit=200`), [account.account]);
  const [view, setView] = useState<any>();
  const rows: any[] = r.data?.entries ?? [];
  if (view) return <EntryView entry={view} accounts={accounts} vn onClose={() => setView(undefined)} />;
  return (
    <Modal wide title={`Sổ cái ${account.account} · ${account.name}`} onClose={onClose}>
      {!r.data ? (
        <Wait error={r.error} />
      ) : (
        <>
          <table className="t">
            <thead>
              <tr>
                <th>Ngày</th>
                <th>Diễn giải</th>
                <th className="num">Nợ</th>
                <th className="num">Có</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const sum = (side: string) => e.lines.filter((l: any) => l.account === account.account && l.side === side).reduce((n: number, l: any) => n + l.cents, 0);
                return (
                  <tr key={e.id} className="click" {...pressable(() => setView(e))}>
                    <td>{vnDate(e.date)}</td>
                    <td>{e.text}</td>
                    <td className="num">{sum('S') ? money(sum('S')) : ''}</td>
                    <td className="num">{sum('H') ? money(sum('H')) : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {r.data.total > rows.length && <p className="muted small">Đang xem {rows.length} trên {r.data.total} bút toán, tải nhật ký để có đủ.</p>}
        </>
      )}
    </Modal>
  );
}

function Debt({ start }: { start: string }) {
  const [type, setType] = useState(start);
  const r = useLoad(() => api.get(`/api/accounting/reports/open-items?type=${type}&asof=${ymdLocal()}`), [type]);
  const x = r.data;
  return (
    <div data-tour="acc-open-items">
      <div className="acc-vn-period">
        <Select aria="Loại công nợ" value={type} onChange={setType} options={[['receivable', 'Khách hàng nợ mình'], ['payable', 'Mình nợ người bán']]} />
      </div>
      {!x ? (
        <Wait error={r.error} />
      ) : x.items.length ? (
        <>
          <div className="stats">
            <Stat label="Tổng còn nợ" value={money(x.total_cents)} />
            <Stat label="Chưa đến hạn" value={money(x.aging.current_cents)} />
            <Stat label="Quá hạn" value={money(x.aging.d1_30_cents + x.aging.d31_60_cents + x.aging.d61_plus_cents)} />
          </div>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>{type === 'receivable' ? 'Khách hàng' : 'Người bán'}</th>
                  <th>Hóa đơn</th>
                  <th>Hạn trả</th>
                  <th className="num">Còn nợ</th>
                </tr>
              </thead>
              <tbody>
                {x.items.map((i: any) => (
                  <tr key={`${i.account}-${i.doc_ref}`}>
                    <td>{i.party || '–'}</td>
                    <td>{i.doc_ref || '–'}</td>
                    <td>
                      {vnDate(i.due_date ?? i.date)} {i.overdue_days > 0 && <Badge tone="red">quá {i.overdue_days} ngày</Badge>}
                    </td>
                    <td className="num">{money(i.open_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <Empty>Không có công nợ.</Empty>
      )}
    </div>
  );
}

// --- cài đặt ------------------------------------------------------------------------------------------------------------------

const SETTINGS: [string, string][] = [
  ['main', 'Chung'],
  ['accounts', 'Hệ tài khoản'],
  ['lock', 'Khóa sổ'],
  ['log', 'Lịch sử'],
];

export function Settings({ st, onChange }: { st: any; onChange: () => void }) {
  const [sub, setSub] = useState('main');
  return (
    <>
      <Tabs tabs={SETTINGS} value={sub} onChange={setSub} holds={{ main: 'acc-autopost', lock: 'acc-lock' }} />
      {sub === 'main' && <MainSettings onChange={onChange} />}
      {sub === 'accounts' && <Accounts onChange={onChange} />}
      {sub === 'lock' && <Lock st={st} onChange={onChange} />}
      {sub === 'log' && <Log />}
    </>
  );
}

function MainSettings({ onChange }: { onChange: () => void }) {
  const s = useLoad(() => api.get('/api/accounting/settings'), []);
  const [f, setF] = useState<any>();
  useEffect(() => {
    if (s.data && !f) setF({ vat_mode: s.data.vat_mode, autopost: { ...s.data.autopost }, mapping: { ...s.data.mapping } });
  }, [s.data]);
  if (!f || !s.data) return <Wait error={s.error} />;
  const nest = (k: string, kk: string, v: any) => setF((x: any) => ({ ...x, [k]: { ...x[k], [kk]: v } }));
  const labels: Record<string, string> = s.data.mapping_labels ?? {};
  const save = async () => (await act(() => api.put('/api/accounting/settings', f), 'Đã lưu')) && (void s.reload(), onChange());
  return (
    <>
      <div className="card" data-tour="acc-autopost">
        <h2>Tự ghi sổ</h2>
        <Check checked={f.autopost.invoices} onChange={(v) => nest('autopost', 'invoices', v)} label="Hóa đơn bán ra khi gửi cho khách" />
        <Check checked={f.autopost.payments} onChange={(v) => nest('autopost', 'payments', v)} label="Tiền khách trả" />
        <Check checked={f.autopost.stripe} onChange={(v) => nest('autopost', 'stripe', v)} label="Tiền và phí của Stripe" />
      </div>
      <div className="card">
        <h2>Thuế GTGT</h2>
        <div style={{ maxWidth: 320 }}>
          <Field label="Cách tính">
            <Select value={f.vat_mode} onChange={(v) => setF({ ...f, vat_mode: v })} options={[['regular', 'Khấu trừ (10, 8, 5, 0%)'], ['small', 'Trực tiếp trên doanh thu']]} />
          </Field>
        </div>
      </div>
      <details className="card acc-vn-more" data-tour="acc-mapping">
        <summary>Tài khoản dùng khi tự ghi sổ</summary>
        <div className="grid2" style={{ marginTop: 14 }}>
          {Object.entries(labels).map(([k, label]) => (
            <Field key={k} label={label}>
              <Input list="acc-accounts" value={f.mapping[k] ?? ''} onChange={(v) => nest('mapping', k, v)} />
            </Field>
          ))}
        </div>
      </details>
      <button className="btn" onClick={save} data-tour="acc-save">
        Lưu
      </button>
    </>
  );
}

const A_TYPE: [string, string][] = [['asset', 'Tài sản'], ['liability', 'Nợ phải trả'], ['equity', 'Vốn chủ sở hữu'], ['income', 'Doanh thu, thu nhập'], ['expense', 'Chi phí']];

function Accounts({ onChange }: { onChange: () => void }) {
  const [q, setQ] = useState('');
  const [add, setAdd] = useState(false);
  const list = useLoad(() => api.get(`/api/accounting/accounts${q ? `?q=${encodeURIComponent(q)}` : ''}`), [q]);
  return (
    <>
      <div className="acc-vn-period">
        <Input value={q} onChange={setQ} placeholder="Tìm số hoặc tên" aria-label="Tìm tài khoản" />
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={() => setAdd(true)}>
          Thêm tài khoản
        </button>
      </div>
      {!list.data ? (
        <Wait error={list.error} />
      ) : (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Tài khoản</th>
                <th>Loại</th>
                <th className="num">Dòng sổ</th>
                <th>Dùng</th>
              </tr>
            </thead>
            <tbody>
              {(list.data as any[]).map((a) => (
                <tr key={a.id} style={a.active ? undefined : { opacity: 0.55 }}>
                  <td>
                    <span className="mono muted">{a.number}</span> {a.name}
                  </td>
                  <td className="muted">{A_TYPE.find(([k]) => k === a.type)?.[1] ?? a.type}</td>
                  <td className="num">{a.lines || '–'}</td>
                  <td>
                    <input type="checkbox" checked={!!a.active} aria-label={`Dùng tài khoản ${a.number}`} onChange={async (e) => (await act(() => api.patch(`/api/accounting/accounts/${a.id}`, { active: e.target.checked }))) && (void list.reload(), onChange())} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {add && <AddAccount onClose={() => setAdd(false)} onDone={() => (setAdd(false), void list.reload(), onChange())} />}
    </>
  );
}

function AddAccount({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ number: '', name: '', type: 'expense' });
  return (
    <Modal
      title="Thêm tài khoản"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>Hủy</button>
          <button className="btn" onClick={async () => (await act(() => api.post('/api/accounting/accounts', f), 'Đã thêm')) && onDone()}>Thêm</button>
        </>
      }
    >
      <div className="grid2">
        <Field label="Số tài khoản" hint="Ví dụ 64229 để mở chi tiết cho 6422">
          <Input value={f.number} onChange={(v) => setF({ ...f, number: v })} />
        </Field>
        <Field label="Loại">
          <Select value={f.type} onChange={(v) => setF({ ...f, type: v })} options={A_TYPE} />
        </Field>
      </div>
      <Field label="Tên">
        <Input value={f.name} onChange={(v) => setF({ ...f, name: v })} />
      </Field>
    </Modal>
  );
}

function Lock({ st, onChange }: { st: any; onChange: () => void }) {
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [through, setThrough] = useState('');
  const periods = useLoad(() => api.get(`/api/accounting/periods?year=${year}`), [year]);
  const nice = (p: string) => `tháng ${Number(p.slice(5))}/${p.slice(0, 4)}`;
  const now = new Date().getFullYear();
  return (
    <div className="card" data-tour="acc-lock">
      <div className="acc-vn-head">
        <h2>Khóa sổ</h2>
        <div style={{ width: 110 }}>
          <Select aria="Năm" value={year} onChange={(v) => (setYear(v), setThrough(''))} options={[0, 1, 2, 3].map((i) => String(now - i))} />
        </div>
      </div>
      <p className="muted">
        {st.locked_through ? `Đã khóa đến hết ${nice(st.locked_through)}. ` : ''}Tháng đã khóa không ghi hay đảo bút toán được nữa, và không mở lại được.
      </p>
      {!periods.data ? (
        <Wait error={periods.error} />
      ) : (
        <div className="bo-months">
          {periods.data.periods.map((m: any) => (
            <button key={m.period} type="button" className={`bo-month${m.locked ? ' locked' : ''}${through === m.period ? ' picked' : ''}`} disabled={m.locked} onClick={() => setThrough(through === m.period ? '' : m.period)} title={m.locked ? 'Đã khóa' : `${m.entries} bút toán`}>
              Th {Number(m.period.slice(5))}
              <small>{m.locked ? <Icon name="lock" size={12} /> : m.entries}</small>
            </button>
          ))}
        </div>
      )}
      <div style={{ marginTop: 14 }}>
        <button
          className="btn danger"
          disabled={!through}
          onClick={async () => {
            if (!confirmAsk(`Khóa sổ đến hết ${nice(through)}? Không mở lại được.`)) return;
            if (await act(() => api.post('/api/accounting/periods/lock', { through }), 'Đã khóa sổ')) (setThrough(''), void periods.reload(), onChange());
          }}
        >
          <Icon name="lock" /> {through ? `Khóa đến hết ${nice(through)}` : 'Chọn tháng để khóa'}
        </button>
      </div>
    </div>
  );
}

const ACTIONS: Record<string, string> = {
  setup: 'Bật sổ', settings: 'Đổi cài đặt', 'account.create': 'Thêm tài khoản', 'account.update': 'Sửa tài khoản', 'entry.post': 'Ghi sổ', 'entry.storno': 'Đảo bút toán', 'bank.confirm': 'Khớp sao kê', 'bank.ignore': 'Bỏ qua giao dịch', 'inbound.rotate': 'Đổi địa chỉ nhận hóa đơn',
  'period.lock': 'Khóa sổ', 'autopost.warning': 'Cần kiểm tra', 'autopost.error': 'Không tự ghi được', 'receipt.received': 'Nhận hóa đơn', 'receipt.booked': 'Ghi sổ hóa đơn', 'receipt.archive': 'Lưu kho hóa đơn', 'receipt.discard': 'Bỏ hóa đơn', 'bank.import': 'Nhập sao kê', 'bank.connect': 'Nối ngân hàng', 'bank.disconnect': 'Ngắt ngân hàng',
};

function Log() {
  const log = useLoad(() => api.get('/api/accounting/audit?limit=50'), []);
  const [verify, setVerify] = useState<any>();
  return (
    <div className="card" data-tour="acc-audit">
      <div className="acc-vn-head">
        <h2>Lịch sử ghi sổ</h2>
        <span>
          <button className="btn small secondary" onClick={async () => (await act(() => api.post('/api/accounting/autopost/run'), 'Đã ghi bù')) && void log.reload()}>
            Ghi bù hóa đơn thiếu
          </button>{' '}
          <button className="btn small secondary" onClick={async () => setVerify(await act(() => api.get('/api/accounting/verify')))}>
            Kiểm tra sổ
          </button>
        </span>
      </div>
      {verify && <p className={verify.ok ? 'bo-ok' : 'bo-bad'}>{verify.ok ? `Sổ nguyên vẹn: ${verify.checked} bút toán.` : `Sổ bị sửa ở ${verify.broken_at}.`}</p>}
      {!log.data ? (
        <Wait error={log.error} />
      ) : (
        <table className="t">
          <tbody>
            {(log.data as any[]).map((a) => (
              <tr key={a.id}>
                <td className="muted small" style={{ whiteSpace: 'nowrap' }}>{dt(a.at)}</td>
                <td>{ACTIONS[a.action] ?? a.action}</td>
                <td className="muted">{a.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
