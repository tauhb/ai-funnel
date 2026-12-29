import { useMemo, useState } from 'react';
import { api, currentLocation } from '../api';
import { lazyPages } from '../lazy';
import { act, ActionMenu, navigate, pressable, useLoad } from '../ui';
import { A, dayMonth } from './parts';
import { money, Pill, Search, SidePanel } from './shop-parts';
import './shop2.css';
import './ke-toan.css';

/**
 * Kế toán of shell v2 (route accounting[/<tab>], bản Thông tư 133). Three blocks: the figures of the year (thu, chi, lãi, công nợ),
 * the small tabs with the bank strip, and the tab itself. Nhật ký is a four-column table whose row opens the entry in a side panel
 * (lines Nợ/Có, đảo bút toán). Hóa đơn mua, Ngân hàng, Báo cáo and Cài đặt reuse the parts of the classic page (pages/AccountingVn.tsx,
 * Accounting.tsx, AccountingMore.tsx), loaded on demand. The header's "⋯" holds the rare actions and the classic page (?view=full).
 */

const { Receipts, NewEntry, StornoModal } = lazyPages(() => import('../pages/Accounting'), 'Receipts', 'NewEntry', 'StornoModal');
const { Reports, Settings, Bars } = lazyPages(() => import('../pages/AccountingVn'), 'Reports', 'Settings', 'Bars');
const { BankTab } = lazyPages(() => import('../pages/AccountingMore'), 'BankTab');

type Tab = 'entries' | 'receipts' | 'bank' | 'reports' | 'settings';
const TABS: [Tab, string][] = [
  ['entries', 'Nhật ký'],
  ['receipts', 'Hóa đơn mua'],
  ['bank', 'Ngân hàng'],
  ['reports', 'Báo cáo'],
  ['settings', 'Cài đặt'],
];
/** What a guided tour finds on each tab (tour/engine.tsx opens it). */
const HOLDS: Partial<Record<Tab, string>> = { reports: 'acc-disclaimer', settings: 'acc-lock' };
/** Old tab names of the classic page land on their new place. */
const tabOf = (t?: string): Tab => (t === 'overview' || !t ? 'entries' : (TABS.find(([k]) => k === t)?.[0] ?? 'entries'));

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate();
function range(year: number, part: string) {
  if (part === 'Y') return { from: `${year}-01-01`, to: `${year}-12-31` };
  if (part.startsWith('Q')) {
    const q = Number(part[1]);
    return { from: `${year}-${pad(q * 3 - 2)}-01`, to: `${year}-${pad(q * 3)}-${lastDay(year, q * 3)}` };
  }
  return { from: `${year}-${part}-01`, to: `${year}-${part}-${lastDay(year, Number(part))}` };
}
const PARTS: [string, string][] = [['Y', 'Cả năm'], ...[1, 2, 3, 4].map((q) => [`Q${q}`, `Quý ${q}`] as [string, string]), ...Array.from({ length: 12 }, (_, i) => [pad(i + 1), `Tháng ${i + 1}`] as [string, string])];
const dl = (path: string, params: Record<string, string>) => `${path}?${new URLSearchParams({ ...params, locationId: currentLocation() })}`;
const vnd = (cents: number) => money(cents, 'VND');
const thisQuarter = () => `Q${Math.floor(new Date().getMonth() / 3) + 1}`;
/** "07/12/2026" for a YYYY-MM-DD. */
const fullDay = (ymd?: string | null) => (ymd ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}` : '—');

const SOURCE: Record<string, string> = { manual: 'Ghi tay', invoice: 'Hóa đơn bán', payment: 'Tiền khách trả', receipt: 'Hóa đơn mua', bank: 'Ngân hàng', stripe: 'Stripe', opening: 'Số dư đầu kỳ', storno: 'Bút toán đảo' };

export function KeToanHome({ tab, st, reload }: { tab?: string; st: any; reload: () => void }) {
  const t = tabOf(tab);
  const year = new Date().getFullYear();
  const accounts = useLoad<any[]>(() => api.get('/api/accounting/accounts?active=1'), []);
  const sum = useLoad<any>(() => api.get(`/api/accounting/summary?from=${year}-01-01&to=${year}-12-31`), []);
  const vat = useLoad<any>(() => api.get(`/api/accounting/vn/vat?period=${year}-${thisQuarter()}`), []);
  const bank = useLoad<any>(() => api.get('/api/accounting/bank/txns?status='), [st.counts?.bank_open]);
  const [newEntry, setNewEntry] = useState(false);
  const [verify, setVerify] = useState<any>();
  const [stamp, setStamp] = useState(0);
  const c = st.counts ?? {};
  const s = sum.data;
  const v = vat.data;
  const lastImport = useMemo(() => ((bank.data?.txns ?? []) as any[]).reduce((m: string, x: any) => (x.created_at > m ? x.created_at : m), ''), [bank.data]);
  const refresh = () => (reload(), void sum.reload(), setStamp((n) => n + 1));
  const label = (k: Tab, l: string) => (k === 'receipts' && c.receipts_inbox ? `${l} ${c.receipts_inbox}` : k === 'bank' && c.bank_open ? `${l} ${c.bank_open}` : l);
  const go = (k: Tab, q = '') => navigate(`accounting/${k}${q}`);

  return (
    <div className="s2-today sp-page kt-page">
      <header className="t2-head">
        <div>
          <h1>Kế toán</h1>
          <p>Sổ sách theo Thông tư 133 · năm {year}</p>
        </div>
        <div className="t2-acts">
          <button className="btn" data-tour="acc-new-entry" onClick={() => setNewEntry(true)}>
            + Ghi bút toán
          </button>
          <ActionMenu label="Thêm thao tác" holds="acc-verify">
            <button type="button" onClick={() => go('receipts')}>
              Tải hóa đơn mua lên
            </button>
            <button type="button" onClick={() => go('bank')}>
              Nhập sao kê ngân hàng
            </button>
            <a href={dl('/api/accounting/vn/export/nhat-ky', { from: `${year}-01-01`, to: `${year}-12-31` })}>Tải nhật ký năm {year}</a>
            <button type="button" onClick={async () => (await act(() => api.post('/api/accounting/autopost/run'), 'Đã ghi bù')) && refresh()}>
              Ghi bù hóa đơn thiếu
            </button>
            <button type="button" data-tour="acc-verify" onClick={async () => setVerify(await act(() => api.get('/api/accounting/verify')))}>
              Kiểm tra sổ
            </button>
            <A to="accounting?view=full">Màn kế toán cổ điển</A>
          </ActionMenu>
        </div>
      </header>
      {verify && <p className={`kt-verify ${verify.ok ? 'ok' : 'bad'}`}>{verify.ok ? `Sổ nguyên vẹn: ${verify.checked} bút toán.` : `Sổ bị sửa ở ${verify.broken_at}.`}</p>}

      <dl className="t2-kpis kt-kpis" data-tour="acc-stats">
        <div>
          <dt>Thu</dt>
          <dd className="num">{s ? vnd(s.income_cents) : '—'}</dd>
          <small className="kt-sub">doanh thu từ 01/01</small>
        </div>
        <div>
          <dt>Chi</dt>
          <dd className="num">{s ? vnd(s.expenses_cents) : '—'}</dd>
          <small className="kt-sub">{s?.top_expenses?.[0] ? `nhiều nhất: ${s.top_expenses[0].name.toLowerCase()}` : 'chi phí từ 01/01'}</small>
        </div>
        <div>
          <dt>Lãi</dt>
          <dd className={`num${s && s.result_cents < 0 ? ' kt-neg' : ''}`}>{s ? vnd(s.result_cents) : '—'}</dd>
          <small className="kt-sub">{v ? (v.direct ? 'GTGT tính trực tiếp trên doanh thu' : v.payable_cents ? `GTGT quý ${thisQuarter()[1]} tạm nộp ${vnd(v.payable_cents)}` : `GTGT quý ${thisQuarter()[1]} còn khấu trừ ${vnd(v.carry_next_cents)}`) : ''}</small>
        </div>
        <div className="kt-click" {...pressable(() => go('reports', '?r=debt'))} aria-label="Xem công nợ">
          <dt>Công nợ</dt>
          <dd className="num">{s ? vnd(s.open_receivables_cents) : '—'}</dd>
          <small className="kt-sub">khách còn nợ · phải trả {s ? vnd(s.open_payables_cents) : '—'}</small>
        </div>
      </dl>

      <div className="c2-bar sp-bar kt-bar">
        <div className="c2-tabs" role="tablist" aria-label="Phần kế toán">
          {TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={t === k} data-tour-holds={t === k ? undefined : HOLDS[k]} onClick={() => go(k)}>
              {label(k, l)}
            </button>
          ))}
        </div>
        <button className={`kt-bank${c.bank_open ? ' todo' : ''}`} onClick={() => go('bank')} data-tour="acc-bank-status">
          <span className="kt-dot" aria-hidden="true" />
          {c.bank_open ? `${c.bank_open} giao dịch ngân hàng chưa ghi sổ` : 'Ngân hàng đã khớp hết'}
          {lastImport && <small> · sao kê {dayMonth(lastImport)}</small>}
        </button>
      </div>

      <datalist id="acc-accounts">
        {(accounts.data ?? []).map((a: any) => (
          <option key={a.number} value={a.number}>
            {a.name}
          </option>
        ))}
      </datalist>

      {t === 'entries' && <Journal key={stamp} accounts={accounts.data ?? []} lockedThrough={st.locked_through} onChange={refresh} />}
      {t !== 'entries' && (
        <div className="acc-vn kt-classic">
          {t === 'receipts' && <Receipts accounts={accounts.data ?? []} onChange={refresh} vn />}
          {t === 'bank' && <BankTab accounts={accounts.data ?? []} onChange={() => (refresh(), void bank.reload())} vn />}
          {t === 'reports' && <ReportsTab accounts={accounts.data ?? []} st={st} year={year} />}
          {t === 'settings' && <Settings st={st} onChange={() => (refresh(), void accounts.reload())} />}
        </div>
      )}

      {newEntry && <NewEntry vn accounts={accounts.data ?? []} lockedThrough={st.locked_through} onClose={() => setNewEntry(false)} onDone={() => (setNewEntry(false), refresh())} />}
    </div>
  );
}

function ReportsTab({ accounts, st, year }: { accounts: any[]; st: any; year: number }) {
  const months = useLoad<any>(() => api.get(`/api/accounting/vn/monthly?year=${year}`), []);
  return (
    <>
      <details className="kt-months" data-tour="acc-chart">
        <summary>
          Từng tháng {year}
          <span className="kt-key">
            <i className="acc-vn-key rev" /> Doanh thu <i className="acc-vn-key pro" /> Lợi nhuận
          </span>
        </summary>
        {months.data && <Bars months={months.data.months} />}
      </details>
      <Reports accounts={accounts} st={st} />
    </>
  );
}

// --- Nhật ký ------------------------------------------------------------------------------------------------------------------

function Journal({ accounts, lockedThrough, onChange }: { accounts: any[]; lockedThrough: string | null; onChange: () => void }) {
  const now = new Date().getFullYear();
  const [year, setYear] = useState(now);
  const [part, setPart] = useState('Y');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<any>();
  const [storno, setStorno] = useState<any>();
  const r = range(year, part);
  const qs = new URLSearchParams({ ...r, ...(q.trim() ? { q: q.trim() } : {}), limit: '200' }).toString();
  const list = useLoad<any>(() => api.get(`/api/accounting/entries?${qs}`), [qs]);
  const rows: any[] = [...(list.data?.entries ?? [])].sort((a, b) => (a.date === b.date ? String(b.number).localeCompare(String(a.number)) : a.date < b.date ? 1 : -1));
  const name = (n: string) => accounts.find((a) => a.number === n)?.name ?? '';
  const sideOf = (e: any, s: string) => [...new Set((e.lines as any[]).filter((l) => l.side === s).map((l) => l.account as string))];
  const total = (e: any) => (e.lines as any[]).filter((l) => l.side === 'S').reduce((n, l) => n + l.cents, 0);
  const done = () => (setStorno(undefined), setOpen(undefined), void list.reload(), onChange());

  return (
    <>
      <div className="sp-tools kt-tools">
        <Search value={q} onChange={setQ} placeholder="Tìm nội dung, chứng từ, số" />
        <select className="sp-sel" aria-label="Kỳ" value={part} onChange={(e) => setPart(e.target.value)} data-tour="acc-range">
          {PARTS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select className="sp-sel" aria-label="Năm" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {Array.from({ length: 5 }, (_, i) => now - i).map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <span className="sp-grow" />
        <a className="btn secondary" data-tour="acc-journal-csv acc-datev" href={dl('/api/accounting/vn/export/nhat-ky', r)}>
          Tải nhật ký
        </a>
      </div>
      {!list.data ? (
        <div aria-busy="true" className="kt-wait" />
      ) : rows.length ? (
        <table className="t2-table sp-table kt-table" data-tour="acc-entries">
          <thead>
            <tr>
              <th>Ngày</th>
              <th>Diễn giải</th>
              <th className="sp-hm">Nợ / Có</th>
              <th className="r">Số tiền</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} {...pressable(() => setOpen(e))} aria-label={`Mở bút toán ${e.number}`}>
                <td className="num kt-day">{dayMonth(e.date)}</td>
                <td>
                  <span className="sp-who">
                    <b>{e.text}</b>
                    <small>
                      {e.party_name || SOURCE[e.source] || ''}
                      {e.reverses_id && <Pill s={['Bút toán đảo', 'wait']} />}
                      {e.reversed_by && <Pill s={['Đã đảo', 'bad']} />}
                    </small>
                  </span>
                </td>
                <td className="sp-hm kt-pair">
                  {sideOf(e, 'S').join(', ')}
                  <span> / </span>
                  {sideOf(e, 'H').join(', ')}
                </td>
                <td className="sp-money">{vnd(total(e))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">{q.trim() ? 'Không có bút toán nào khớp.' : 'Kỳ này chưa có bút toán.'}</p>
      )}
      {list.data && list.data.total > rows.length && (
        <p className="sp-foot c2-muted">
          Đang xem {rows.length} trên {list.data.total} bút toán, thu hẹp kỳ hoặc tải nhật ký để có đủ.
        </p>
      )}
      {open && !storno && <EntryPanel entry={open} name={name} onClose={() => setOpen(undefined)} onStorno={() => setStorno(open)} />}
      {storno && <StornoModal vn entry={storno} onClose={() => setStorno(undefined)} onDone={done} />}
      {lockedThrough && <p className="sp-foot c2-muted">Đã khóa sổ đến hết {fullDay(lockedThrough + '-01').slice(3)}.</p>}
    </>
  );
}

function EntryPanel({ entry: e, name, onClose, onStorno }: { entry: any; name: (n: string) => string; onClose: () => void; onStorno: () => void }) {
  const lines: any[] = e.lines ?? [];
  const debit = lines.filter((l) => l.side === 'S').reduce((n, l) => n + l.cents, 0);
  const canStorno = !e.reversed_by && !e.reverses_id;
  return (
    <SidePanel
      label={`Bút toán ${e.number}`}
      onClose={onClose}
      head={
        <>
          <div className="c2-who">
            <h2>{e.text}</h2>
            <small>
              {fullDay(e.date)} · {SOURCE[e.source] ?? e.source}
            </small>
          </div>
          {canStorno && (
            <ActionMenu label="Thao tác với bút toán">
              <button type="button" className="gc-danger" onClick={onStorno}>
                Đảo bút toán
              </button>
            </ActionMenu>
          )}
        </>
      }
    >
      <div className="sp-sum">
        <div className="sp-big">{vnd(debit)}</div>
        <div className="sp-facts">
          <span>Số {e.number}</span>
          {e.doc_ref && <span>Chứng từ {e.doc_ref}</span>}
          {e.party_name && <span>{e.party_name}</span>}
          {e.reverses_id && <Pill s={['Bút toán đảo', 'wait']} />}
          {e.reversed_by && <Pill s={['Đã đảo', 'bad']} />}
        </div>
      </div>
      <div className="sp-block">
        <h3>Định khoản</h3>
        <ul className="sp-lines kt-lines">
          {lines.map((l, i) => (
            <li key={i}>
              <span>
                <b className="kt-acc">
                  {l.side === 'S' ? 'Nợ' : 'Có'} {l.account}
                </b>
                <small>{name(l.account)}</small>
              </span>
              <span className="num">{vnd(l.cents)}</span>
            </li>
          ))}
        </ul>
      </div>
      {e.document_id && (
        <p className="sp-note">
          <a href={dl(`/api/accounting/documents/${e.document_id}`, {})} target="_blank" rel="noreferrer">
            Xem chứng từ đã lưu
          </a>
        </p>
      )}
      <p className="sp-note">Ghi lúc {dayMonth(e.created_at)}. Bút toán đã ghi không sửa được, chỉ đảo.</p>
    </SidePanel>
  );
}
