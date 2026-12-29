import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../api';
import { ownWords } from '../single-business';
import { Icon } from '../icons';
import { fmtMoney } from '../i18n';
import { ActionMenu, Field, Input, Modal, act, confirmDialog, navigate, pressable, useLoad } from '../ui';
import { A, dayMonth } from './parts';
import { Delta, RangeChooser, TrendChart } from './ReportParts';
import { change, changeText, type Range } from './reports-model';
import {
  PLATFORM_FULL,
  PLATFORM_NAME,
  everyDay,
  isDraft,
  parseVnd,
  pickQuery,
  pickRows,
  previousDays,
  rangeDays,
  refOf,
  sortRows,
  statusOf,
  sumRows,
  type CampaignRow,
  type Totals,
} from './ads-model';
import './reports.css';
import './ads.css';

/**
 * Quảng cáo of shell v2: a picker (all / Meta / Google / one campaign) and the range on top, then three blocks – the key
 * numbers with the change against the period before, spend per day, and the campaigns in five columns (cards on the
 * phone). A row opens the campaign in a side panel with its numbers and every action of the classic list (pause, switch
 * on with the spend warning, budget, duplicate, continue/delete a draft). Pending approvals sit in the head line.
 * Audiences, lead forms, rules and connections stay classic under ads/<tab>, one click away in "⋯"; the wizard under
 * ads/new. Data: GET /api/ads/campaigns, /api/ads/report (with platform/campaign), /api/ads/approvals.
 * The classic page stays under ads?view=full.
 */

type Span = { from: string; to: string };
interface Listing {
  from: string;
  to: string;
  campaigns: CampaignRow[];
  totals: Totals | null;
  attribution: boolean;
  connected: { meta: boolean; google: boolean };
  errors: Record<string, string>;
}
interface Report {
  totals: Totals;
  days: { date: string; spend_cents: number; clicks: number; platform_leads: number }[];
}
interface Approval {
  id: string;
  platform: string;
  summary: string;
  requested_via: string;
  requested_by_name: string;
  created_at: string;
  expires_at: string;
}

const RANGE_KEY = 'pghl.ad2.range';
function savedRange(): Range {
  try {
    const v = JSON.parse(sessionStorage.getItem(RANGE_KEY) ?? 'null');
    if (typeof v === 'string' || (v && typeof v.from === 'string')) return v;
  } catch {
    /* storage blocked */
  }
  return 'last_30_days';
}

const vnd = (cents: number | null | undefined, cur = 'VND') => (cents == null ? '—' : fmtMoney(cents, cur, cur === 'VND' ? { maximumFractionDigits: 0 } : {}));
const num = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('vi-VN'));
const pct = (n: number | null | undefined) => (n == null ? '—' : `${n.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`);
const VIA: Record<string, string> = { mcp: 'ứng dụng MCP', agent: 'trợ lý AI', api_key: 'khoá API', agency_key: 'khoá agency' };
const budgetText = (r: CampaignRow) => (r.budget_cents ? `${vnd(r.budget_cents, r.currency)}${r.budget_type === 'lifetime' ? ' tổng' : ' / ngày'}` : '—');

export function AdsHome() {
  const [range, setRange] = useState<Range>(savedRange);
  const [pick, setPick] = useState('');
  const [open, setOpen] = useState<CampaignRow | null>(null);
  const [dialog, setDialog] = useState<null | { kind: 'activate' | 'budget'; row: CampaignRow } | { kind: 'approvals' }>(null);
  const [busy, setBusy] = useState(false);
  const span = rangeDays(range);
  const prev = previousDays(span);
  const qs = `from=${span.from}&to=${span.to}&model=last`;
  const list = useLoad<Listing>(() => api.get(`/api/ads/campaigns?${qs}`), [qs]);
  const approvals = useLoad<Approval[]>(() => api.get<Approval[]>('/api/ads/approvals').catch(() => []), []);
  const rows = list.data?.campaigns ?? [];
  const pq = pickQuery(rows, pick);
  const cur = useLoad<Report>(() => api.get(`/api/ads/report?${qs}${pq}`), [qs, pq]);
  const before = useLoad<Report>(() => api.get(`/api/ads/report?from=${prev.from}&to=${prev.to}&model=last${pq}`), [prev.from, prev.to, pq]);

  const choose = (r: Range) => {
    setRange(r);
    try {
      sessionStorage.setItem(RANGE_KEY, JSON.stringify(r));
    } catch {
      /* storage blocked */
    }
  };
  const reload = () => (list.reload(), cur.reload(), before.reload(), approvals.reload());
  const run = async <T,>(fn: () => Promise<T>, ok: string) => {
    const r = await act(fn, ok);
    reload();
    return r;
  };
  // Keep the open panel on the fresh row after a change.
  useEffect(() => {
    if (open && list.data) setOpen(list.data.campaigns.find((r) => r.key === open.key) ?? null);
  }, [list.data]);

  if (!list.data) return <div className="s2-today ad2" aria-busy="true" />;
  const d = list.data;
  const anyConnected = d.connected.meta || d.connected.google;
  const shown = sortRows(pickRows(rows, pick));
  const tot = pick && !pick.startsWith('p:') ? sumRows(shown) : (cur.data?.totals ?? d.totals ?? sumRows(rows));
  const pend = approvals.data ?? [];
  const errors = Object.entries(d.errors ?? {});
  const refresh = async () => {
    setBusy(true);
    await act(async () => {
      await api.get(`/api/ads/campaigns?${qs}&refresh=1`);
      await api.post('/api/ads/sync', {}).catch(() => null);
    }, 'Đã cập nhật');
    setBusy(false);
    reload();
  };

  const head = (
    <header className="t2-head">
      <div>
        <h1>Quảng cáo</h1>
        <p>
          {pend.length ? (
            <button type="button" className="ad2-link" data-tour="ads-approvals" onClick={() => setDialog({ kind: 'approvals' })}>
              <b>{pend.length} yêu cầu chờ bạn duyệt</b>
            </button>
          ) : anyConnected ? (
            'Mọi chiến dịch được tạo ở trạng thái tạm dừng, chỉ chạy khi bạn bật.'
          ) : (
            'Tạo và theo dõi chiến dịch Meta, Google ngay tại đây.'
          )}
        </p>
      </div>
      <div className="t2-acts">
        <ActionMenu label="Thêm thao tác">
          <A className="btn" to="ads/audiences">Đối tượng</A>
          <A className="btn" to="ads/leads">Biểu mẫu khách tiềm năng</A>
          <A className="btn" to="ads/rules">Quy tắc tự động</A>
          <A className="btn" to="ads/connections">Kết nối tài khoản</A>
          <A className="btn" to="attribution/settings">Gửi chuyển đổi về Meta, Google</A>
          {anyConnected && (
            <button type="button" className="btn" disabled={busy} onClick={refresh}>
              {busy ? 'Đang cập nhật…' : 'Cập nhật số liệu'}
            </button>
          )}
          {pend.length > 0 && (
            <button type="button" className="btn" onClick={() => setDialog({ kind: 'approvals' })}>
              Yêu cầu chờ duyệt ({pend.length})
            </button>
          )}
          <A className="btn" to="ads?view=full">Màn quảng cáo cổ điển</A>
        </ActionMenu>
        {anyConnected && (
          <button className="btn" data-tour="ads-new" onClick={() => navigate('ads/new')}>
            <Icon name="plus" size={15} /> Chiến dịch
          </button>
        )}
      </div>
    </header>
  );

  if (!anyConnected) {
    return (
      <div className="s2-today ad2">
        {head}
        <div className="ad2-empty" data-tour="ads-empty">
          <span className="ad2-empty-ic" aria-hidden="true">
            <Icon name="ads" size={22} />
          </span>
          <h2>Chưa kết nối tài khoản quảng cáo</h2>
          <p>Kết nối Meta hoặc Google Ads để tạo và theo dõi chiến dịch ở đây.</p>
          <button className="btn" onClick={() => navigate('ads/connections')}>
            Kết nối tài khoản
          </button>
        </div>
      </div>
    );
  }

  const prevT = before.data?.totals;
  const keys = everyDay(span);
  const byDay = new Map((cur.data?.days ?? []).map((x) => [x.date, x.spend_cents / 100]));
  const kpis: { label: string; value: string; c: number | null; p: number | null; down?: boolean; neutral?: boolean; sub?: string }[] = [
    { label: 'Chi phí', value: vnd(tot.spend_cents), c: tot.spend_cents, p: prevT?.spend_cents ?? null, neutral: true },
    { label: 'Khách tiềm năng', value: num(tot.crm_leads), c: tot.crm_leads, p: prevT?.crm_leads ?? null, sub: tot.platform_leads !== tot.crm_leads ? `nền tảng báo ${num(tot.platform_leads)}` : undefined },
    { label: 'Chi phí mỗi khách', value: vnd(tot.cpl_cents), c: tot.cpl_cents, p: prevT?.cpl_cents ?? null, down: true },
    { label: 'Lượt nhấp', value: num(tot.clicks), c: tot.clicks, p: prevT?.clicks ?? null, sub: tot.impressions ? `CTR ${pct(Math.round((tot.clicks / tot.impressions) * 10000) / 100)}` : undefined },
  ];
  if (tot.revenue_cents > 0 || (prevT?.revenue_cents ?? 0) > 0) kpis.push({ label: 'ROAS', value: tot.roas == null ? '—' : `${tot.roas.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×`, c: tot.roas, p: prevT?.roas ?? null });

  return (
    <div className="s2-today ad2">
      {head}

      <div className="ad2-tools">
        <label className="ad2-pick">
          <span className="sr-only">Tài khoản hoặc chiến dịch</span>
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Mọi tài khoản</option>
            {(['meta', 'google'] as const)
              .filter((p) => d.connected[p] || rows.some((r) => r.platform === p))
              .map((p) => (
                <optgroup key={p} label={PLATFORM_FULL[p]}>
                  <option value={`p:${p}`}>Cả {PLATFORM_FULL[p]}</option>
                  {rows
                    .filter((r) => r.platform === p && r.metrics)
                    .map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.name}
                      </option>
                    ))}
                </optgroup>
              ))}
          </select>
        </label>
        <RangeChooser value={range} onChange={choose} />
      </div>

      {errors.map(([p, e]) => (
        <p key={p} className="ad2-err" role="alert">
          {PLATFORM_NAME[p as 'meta'] ?? p}: {e}
        </p>
      ))}

      <dl className="ad2-kpis" aria-busy={!cur.data || undefined}>
        {kpis.map((k) => (
          <div key={k.label}>
            <dt>{k.label}</dt>
            <dd className="num">{k.value}</dd>
            <span className="t2-sub" title={`So với ${dayMonth(prev.from)} – ${dayMonth(prev.to)}`}>
              {k.neutral ? <span className="r2-delta">{change(k.c, k.p) === null ? '—' : changeText(change(k.c, k.p)!)}</span> : <Delta cur={k.c} prev={k.p} down={k.down} />} <span className="ad2-vs">so với kỳ trước</span>
            </span>
            {k.sub && <span className="t2-sub ad2-ksub">{k.sub}</span>}
          </div>
        ))}
      </dl>

      <section className="t2-sec ad2-chart">
        <div className="t2-sech">
          <h2>Chi phí mỗi ngày</h2>
          <span className="t2-sub">
            {dayMonth(span.from)} – {dayMonth(span.to)}
          </span>
        </div>
        {cur.data ? keys.length > 1 && <TrendChart keys={keys} values={keys.map((k) => byDay.get(k) ?? 0)} fmt="money" label="Chi phí mỗi ngày" /> : <div className="ad2-wait" aria-busy="true" />}
      </section>

      <section className="t2-sec ad2-list">
        <div className="t2-sech">
          <h2>Chiến dịch</h2>
          <span className="t2-sub">{num(shown.length)}</span>
        </div>
        {shown.length ? (
          <table className="t2-table ad2-table" data-tour="ads-table">
            <thead>
              <tr>
                <th>Tên</th>
                <th className="ad2-sth">Trạng thái</th>
                <th className="r">Chi phí</th>
                <th className="r">Khách</th>
                <th className="r">CPL</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const m = r.metrics;
                const st = statusOf(r.status);
                return (
                  <tr key={r.key} {...pressable(() => setOpen(r))} aria-label={`Mở ${r.name}`} className={[r.status === 'ended' ? 't2-past' : '', m ? '' : 'ad2-nom'].filter(Boolean).join(' ') || undefined}>
                    <td className="ad2-name">
                      <b>{r.name}</b>
                      <small>
                        {PLATFORM_NAME[r.platform]}
                        {!r.managed && r.status !== 'ended' ? ' · từ tài khoản quảng cáo' : ''}
                        {r.budget_cents ? ` · ${budgetText(r)}` : ''}
                      </small>
                      {r.last_error && <small className="ad2-bad">{r.last_error}</small>}
                    </td>
                    <td className="ad2-stc">
                      <span className={`t2-st ${st[1]}`}>{st[0]}</span>
                    </td>
                    <td className="r num ad2-spend">{m ? vnd(m.spend_cents, m.currency) : '—'}</td>
                    <td className="r num ad2-leads">
                      {m ? num(m.crm_leads) : '—'}
                      <span className="ad2-cl"> khách</span>
                    </td>
                    <td className="r num ad2-cpl">
                      <span className="ad2-cl">CPL </span>
                      {m ? vnd(m.cpl_cents, m.currency) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="t2-empty">
            Chưa có chiến dịch nào.{' '}
            <button className="btn small secondary" onClick={() => navigate('ads/new')}>
              Tạo chiến dịch đầu tiên
            </button>
          </p>
        )}
        {shown.length > 0 && !d.attribution && <p className="t2-sub ad2-note">Khách tiềm năng được gắn với chiến dịch qua utm_campaign.</p>}
      </section>

      {open && <CampaignPanel row={open} span={span} onClose={() => setOpen(null)} onActivate={() => setDialog({ kind: 'activate', row: open })} onBudget={() => setDialog({ kind: 'budget', row: open })} run={run} />}
      {dialog?.kind === 'activate' && (
        <ActivateDialog
          row={dialog.row}
          onClose={() => setDialog(null)}
          onDone={async () => {
            const r = dialog.row;
            setDialog(null);
            await run(() => api.post(`/api/ads/campaigns/${encodeURIComponent(refOf(r))}/status`, { status: 'active', confirm: true }), 'Đã bật chiến dịch');
          }}
        />
      )}
      {dialog?.kind === 'budget' && (
        <BudgetDialog
          row={dialog.row}
          onClose={() => setDialog(null)}
          onDone={async (cents) => {
            const r = dialog.row;
            setDialog(null);
            await run(() => api.post(`/api/ads/campaigns/${encodeURIComponent(refOf(r))}/budget`, { amount_cents: cents, type: r.budget_type ?? undefined, confirm: true }), 'Đã đổi ngân sách');
          }}
        />
      )}
      {dialog?.kind === 'approvals' && <ApprovalsDialog list={pend} onClose={() => setDialog(null)} run={run} />}
    </div>
  );
}

/** One campaign: numbers of the range, spend per day, budget and the actions of its status. */
function CampaignPanel({ row: r, span, onClose, onActivate, onBudget, run }: { row: CampaignRow; span: Span; onClose: () => void; onActivate: () => void; onBudget: () => void; run: <T>(fn: () => Promise<T>, ok: string) => Promise<T | undefined> }) {
  const box = useRef<HTMLElement>(null);
  const m = r.metrics;
  const st = statusOf(r.status);
  const days = useLoad<Report | null>(() => (r.remote_id && m ? api.get<Report>(`/api/ads/report?from=${span.from}&to=${span.to}&model=last&platform=${r.platform}&campaign=${encodeURIComponent(r.remote_id)}`) : Promise.resolve(null)), [r.key, span.from, span.to]);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal') && onClose();
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      back?.focus?.();
    };
  }, [onClose]);
  const keys = everyDay(span);
  const byDay = new Map((days.data?.days ?? []).map((x) => [x.date, x.spend_cents / 100]));
  const draft = isDraft(r.status);
  const facts: [string, string][] = m
    ? [
        ['Chi phí', vnd(m.spend_cents, m.currency)],
        ['Khách tiềm năng', num(m.crm_leads)],
        ['Chi phí mỗi khách', vnd(m.cpl_cents, m.currency)],
        ['Theo nền tảng', `${num(m.platform_leads)} khách`],
        ['Lượt hiển thị', num(m.impressions)],
        ['Lượt nhấp', `${num(m.clicks)} · CTR ${pct(m.ctr)}`],
        ...(m.revenue_cents ? ([['Doanh thu', vnd(m.revenue_cents, m.currency)], ['ROAS', m.roas == null ? '—' : `${m.roas.toLocaleString('vi-VN', { minimumFractionDigits: 2 })}×`]] as [string, string][]) : []),
      ]
    : [];

  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel ad2-panel" role="dialog" aria-modal="true" aria-label={r.name} tabIndex={-1} ref={box}>
        <header className="c2-ph">
          <div className="ad2-ph">
            <small>
              {PLATFORM_FULL[r.platform]}
              {!r.managed && r.status !== 'ended' ? ' · từ tài khoản quảng cáo' : ''}
            </small>
            <h2>{r.name}</h2>
            <span className={`t2-st ${st[1]}`}>{st[0]}</span>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>

        {r.last_error && (
          <p className="ad2-err" role="alert">
            {r.last_error}
          </p>
        )}

        {m ? (
          <>
            <dl className="ad2-facts">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd className="num">{v}</dd>
                </div>
              ))}
            </dl>
            {days.data && days.data.days.length > 1 && (
              <div className="ad2-pchart">
                <h3>Chi phí mỗi ngày</h3>
                <TrendChart keys={keys} values={keys.map((k) => byDay.get(k) ?? 0)} fmt="money" label={`Chi phí mỗi ngày của ${r.name}`} />
              </div>
            )}
          </>
        ) : (
          <p className="t2-empty">{draft ? 'Chưa chạy nên chưa có số liệu.' : 'Chưa có số liệu trong khoảng này.'}</p>
        )}

        {r.status !== 'ended' && (
          <div className="ad2-budget">
            <span>
              Ngân sách <b className="num">{budgetText(r)}</b>
            </span>
            {!draft && (
              <button className="btn small secondary" onClick={onBudget}>
                Đổi
              </button>
            )}
          </div>
        )}

        {r.status !== 'ended' && (
          <footer className="ad2-pfoot">
            {draft ? (
              <>
                <button className="btn" onClick={() => navigate(`ads/edit/${r.id}`)}>
                  {r.status === 'error' ? 'Sửa lỗi' : 'Tiếp tục soạn'}
                </button>
                <button
                  className="btn ghost"
                  onClick={async () => {
                    if (!(await confirmDialog(`Xoá bản nháp “${r.name}”?`, { confirm: 'Xoá', danger: true }))) return;
                    onClose();
                    await run(() => api.del(`/api/ads/campaigns/${r.id}`), 'Đã xoá');
                  }}
                >
                  Xoá
                </button>
              </>
            ) : (
              <>
                {r.status === 'active' ? (
                  <button className="btn secondary" onClick={() => run(() => api.post(`/api/ads/campaigns/${encodeURIComponent(refOf(r))}/status`, { status: 'paused' }), 'Đã tạm dừng')}>
                    Tạm dừng
                  </button>
                ) : (
                  <button className="btn" data-tour="ads-activate" onClick={onActivate}>
                    Bật chiến dịch
                  </button>
                )}
                {r.managed && r.id && (
                  <button
                    className="btn ghost"
                    title="Sao chép thành bản nháp mới"
                    onClick={async () => {
                      const c = await run(() => api.post<{ id?: string }>(`/api/ads/campaigns/${r.id}/duplicate`, {}), 'Đã tạo bản sao nháp');
                      if (c?.id) navigate(`ads/edit/${c.id}`);
                    }}
                  >
                    Nhân bản
                  </button>
                )}
              </>
            )}
          </footer>
        )}
      </aside>
    </>
  );
}

function ActivateDialog({ row, onClose, onDone }: { row: CampaignRow; onClose: () => void; onDone: () => void }) {
  return (
    <Modal
      title="Bật chiến dịch?"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" data-tour="ads-confirm" onClick={onDone}>
            Bật ngay
          </button>
        </>
      }
    >
      <p>
        <b>“{row.name}”</b> trên {PLATFORM_FULL[row.platform]} sẽ chạy.
      </p>
      <p>
        Từ lúc này bắt đầu <b>tiêu tiền</b>, tối đa {row.budget_cents ? budgetText(row) : 'theo ngân sách đã đặt'}. Bạn có thể tạm dừng bất cứ lúc nào.
      </p>
    </Modal>
  );
}

function BudgetDialog({ row, onClose, onDone }: { row: CampaignRow; onClose: () => void; onDone: (cents: number) => void }) {
  const [v, setV] = useState(row.budget_cents ? String(Math.round(row.budget_cents / 100)) : '');
  const cents = parseVnd(v);
  const unit = row.budget_type === 'lifetime' ? 'tổng' : 'mỗi ngày';
  const more = row.budget_cents && cents > row.budget_cents;
  return (
    <Modal
      title="Đổi ngân sách"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" disabled={!cents || cents === row.budget_cents} onClick={() => onDone(cents)}>
            Đổi ngân sách
          </button>
        </>
      }
    >
      <Field label={`Ngân sách mới (${unit}, ₫)`} hint={row.budget_cents ? `Hiện tại: ${budgetText(row)}` : 'Chưa biết ngân sách hiện tại – hãy “Cập nhật số liệu” trước.'}>
        <Input inputMode="numeric" value={v} onChange={setV} autoFocus />
      </Field>
      {cents > 0 && row.budget_cents && cents !== row.budget_cents ? (
        <p className="ad2-change">
          <span className={more ? 'ad2-more' : 'ad2-less'}>{more ? 'Chi nhiều hơn' : 'Chi ít hơn'}</span> {vnd(row.budget_cents, row.currency)} → <b>{vnd(cents, row.currency)}</b> {unit}
        </p>
      ) : null}
      <p className="t2-sub">Giới hạn chi mỗi ngày của tài khoản vẫn áp dụng. Thay đổi có hiệu lực ngay trên nền tảng và được ghi vào nhật ký.</p>
    </Modal>
  );
}

/** Requests from API keys, MCP clients and the AI agent: they never spend money themselves. */
function ApprovalsDialog({ list, onClose, run }: { list: Approval[]; onClose: () => void; run: <T>(fn: () => Promise<T>, ok: string) => Promise<T | undefined> }) {
  return (
    <Modal title="Yêu cầu chờ duyệt" onClose={onClose} wide>
      {list.length ? (
        <ul className="ad2-appr">
          {list.map((a) => (
            <li key={a.id}>
              <div>
                <b>{a.summary}</b>
                <small>
                  Từ {ownWords(VIA[a.requested_via] ?? a.requested_via ?? 'API')}
                  {a.requested_by_name && a.requested_by_name !== VIA[a.requested_via] ? ` (${a.requested_by_name})` : ''} · {dayMonth(a.created_at)} · hết hạn {dayMonth(a.expires_at)}
                </small>
              </div>
              <div className="ad2-appr-acts">
                <button
                  className="btn small"
                  data-tour="ads-approve"
                  onClick={async () => {
                    if (!(await confirmDialog(`Duyệt và thực hiện ngay trên ${a.platform === 'meta' ? 'Meta' : 'Google'}?\n${a.summary}`, { confirm: 'Duyệt' }))) return;
                    await run(() => api.post(`/api/ads/approvals/${a.id}/approve`, {}), 'Đã duyệt và thực hiện');
                    if (list.length === 1) onClose();
                  }}
                >
                  Duyệt
                </button>
                <button
                  className="btn small ghost"
                  onClick={async () => {
                    if (!(await confirmDialog('Từ chối yêu cầu? Không có gì thay đổi.', { confirm: 'Từ chối' }))) return;
                    await run(() => api.post(`/api/ads/approvals/${a.id}/reject`, {}), 'Đã từ chối');
                    if (list.length === 1) onClose();
                  }}
                >
                  Từ chối
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="t2-empty">Không còn yêu cầu nào.</p>
      )}
    </Modal>
  );
}
