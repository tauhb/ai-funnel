import { useEffect, useRef, useState } from 'react';
import { api, ago } from '../api';
import { Icon } from '../icons';
import { useSession } from '../session';
import { act, ActionMenu, navigate, pressable, Spinner, useLoad, useRoute } from '../ui';
import { useWerkstattMe, type Build, type WerkstattMe } from '../werkstatt/Build';
import { ImportModal, type Example, type PluginBrief } from '../werkstatt/Plugins';
import { CoreTab, FlagsTab, PolicyTab } from '../werkstatt/Admin';
import { ModelGateNotice } from '../werkstatt/badges';
import { ConsentModal } from '../werkstatt/scopes';
import { PluginIcon, refreshPlugins } from '../werkstatt/shared';
import { useWerkstattNotes, type Notice } from '../werkstatt/Nav';
import { WorkshopBuild, DecideModal } from './WorkshopBuild';
import { WorkshopPlugin } from './WorkshopPlugin';
import { A, St } from './parts';
import { ADMIN_TABS, HOME_FILTERS, SCOPE_VI, WHO_VI, buildKind, buildStatus, isBusy, pluginStatus, splitLink, usd, type HomeFilter } from './workshop-model';
import './workshop.css';

/**
 * Xưởng of the new frame: one calm box to describe a plugin, then the builds and plugins as one list with their state
 * (đang dựng / chờ duyệt / đã phát hành). A build opens as a chat with the AI (WorkshopBuild.tsx), a plugin as its page
 * (WorkshopPlugin.tsx). Admins get the classic admin areas behind small tabs: approvals, all plugins, policy, flags, core.
 * Routes: werkstatt[/<tab>], werkstatt/<build id>, werkstatt/plugins/<id>; ?view=full is the classic page.
 */

const TABS = ['builds', 'plugins', 'approvals', 'agency', 'policy', 'flags', 'core'];

/** Reloads every few seconds while something is being analysed or built. */
export function useAutoReload(reload: () => unknown, busy: boolean, ms = 2500) {
  const r = useRef(reload);
  r.current = reload;
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void r.current(), ms);
    return () => clearInterval(t);
  }, [busy, ms]);
}

/** Opens a link that may belong to another sub-account (an admin's rows, the notes): switches there first. */
export function useOpenLink() {
  const session = useSession();
  return (url: string) => {
    const { path, loc } = splitLink(url);
    if (loc) session.switchLocation(loc, path);
    else navigate(path);
  };
}

export function WorkshopHome() {
  const [, a, b] = useRoute();
  const me = useWerkstattMe();
  const m = me.data;
  if (a === 'plugins' && b) return <WorkshopPlugin id={b} me={m} />;
  if (a && !TABS.includes(a)) return <WorkshopBuild id={a} me={m} />;
  const admin = !!m?.admin;
  const tab = a && admin && ADMIN_TABS.some(([k]) => k === a) ? a : 'home';
  return (
    <div className="s2-today wk2">
      <header className="t2-head">
        <div>
          <h1>Xưởng</h1>
          <p>Mô tả điều bạn cần – AI lập kế hoạch, bạn xác nhận rồi mới dựng.</p>
        </div>
        <div className="t2-acts">
          <A to="marktplatz" className="btn secondary">
            <Icon name="store" size={15} /> Chợ ứng dụng
          </A>
          <HomeMenu />
        </div>
      </header>

      {admin && (
        <div className="c2-bar wk2-bar">
          <div className="c2-tabs" role="tablist" aria-label="Khu vực Xưởng">
            <button role="tab" aria-selected={tab === 'home'} onClick={() => navigate('werkstatt')}>
              Yêu cầu & plugin
            </button>
            {ADMIN_TABS.map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} data-tour={`tab-${k}`} data-tour-holds={k === 'policy' && tab !== k ? 'wk-model-policy' : undefined} onClick={() => navigate(`werkstatt/${k}`)}>
                {l}
                {k === 'approvals' && m?.pending_approvals ? <span className="num wk2-num">{m.pending_approvals}</span> : null}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'home' && <Home me={m} start={a === 'plugins' ? 'live' : 'all'} />}
      {tab === 'approvals' && <ApprovalsTab onChange={() => void me.reload()} />}
      {tab === 'agency' && <AgencyTab />}
      {tab !== 'home' && tab !== 'approvals' && tab !== 'agency' && (
        <div className="wk2-classic" data-tour={`wk2-${tab}`}>
          {tab === 'policy' && <PolicyTab />}
          {tab === 'flags' && <FlagsTab />}
          {tab === 'core' && <CoreTab />}
        </div>
      )}
    </div>
  );
}

function HomeMenu() {
  const [importing, setImporting] = useState(false);
  return (
    <>
      <ActionMenu label="Thêm thao tác Xưởng" holds="wk-import">
        <button type="button" data-tour="wk-import" onClick={() => setImporting(true)}>
          Nhập plugin (JSON)
        </button>
        <A to="wishes">Danh sách mong muốn</A>
        <A to="werkstatt?view=full">Trang đầy đủ</A>
      </ActionMenu>
      {importing && <ImportModal onClose={() => setImporting(false)} onDone={(id) => (setImporting(false), void refreshPlugins(), navigate(`werkstatt/plugins/${id}`))} />}
    </>
  );
}

// --- the home: ask, then the list -----------------------------------------------------------------------------------------

function Home({ me, start }: { me?: WerkstattMe; start: HomeFilter }) {
  const builds = useLoad(() => api.get<Build[]>('/api/werkstatt/builds'), []);
  const plugins = useLoad(() => api.get<{ plugins: PluginBrief[] }>('/api/plugins'), []);
  const [filter, setFilter] = useState<HomeFilter>(start);
  useEffect(() => setFilter(start), [start]);
  useAutoReload(builds.reload, !!builds.data?.some((x) => isBusy(x.status)));

  const bl = builds.data ?? [];
  const pl = plugins.data?.plugins ?? [];
  const open = bl.filter((x) => ['planning', 'planned', 'awaiting_approval', 'building', 'failed'].includes(x.status));
  const lists: Record<HomeFilter, Row[]> = {
    all: [...open.map((x) => ({ b: x })), ...pl.map((p) => ({ p }))],
    busy: bl.filter((x) => ['planning', 'planned', 'building'].includes(x.status)).map((x) => ({ b: x })),
    waiting: bl.filter((x) => x.status === 'awaiting_approval').map((x) => ({ b: x })),
    live: pl.map((p) => ({ p })),
    history: bl.map((x) => ({ b: x })),
  };
  const rows = lists[filter];
  const loading = !builds.data || !plugins.data;

  return (
    <>
      <Ask me={me} />
      <Notes />
      <section className="wk2-list-wrap" aria-label="Yêu cầu và plugin">
        <div className="wk2-chips" role="group" aria-label="Lọc">
          {HOME_FILTERS.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={filter === k} data-tour={k === 'live' ? 'tab-plugins' : undefined} onClick={() => setFilter(k)}>
              {l} {!loading && <span>{lists[k].length}</span>}
            </button>
          ))}
        </div>
        {loading ? (
          <Spinner />
        ) : rows.length ? (
          <ul className="wk2-list" data-tour={filter === 'live' ? 'wk-plugins' : 'wk-builds'}>
            {rows.map((r) => ('b' in r ? <BuildRow key={`b${r.b.id}`} b={r.b} admin={me?.admin} /> : <PluginRow key={`p${r.p.id}`} p={r.p} />))}
          </ul>
        ) : (
          <p className="wk2-none" data-tour="wk-empty">
            {filter === 'all' || filter === 'history' ? 'Chưa có yêu cầu hay plugin nào – mô tả điều bạn cần ở ô phía trên.' : 'Không có mục nào ở đây.'}
          </p>
        )}
      </section>
      <Examples me={me} onDone={() => (void plugins.reload(), void refreshPlugins())} />
    </>
  );
}

type Row = { b: Build } | { p: PluginBrief };

/** The calm box: describe a plugin, AI plans it. Budget and what blocks building in one line below. */
function Ask({ me }: { me?: WerkstattMe }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const blocked = !me || !me.can_build || !!me.ai_problem || !!me.budget_problem;
  const ok = !blocked && text.trim().length >= 8;
  const go = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    const r = await act(() => api.post<Build>('/api/werkstatt/builds', { text: text.trim() }));
    setBusy(false);
    if (r) navigate(`werkstatt/${r.id}`);
  };
  const pct = me && me.budget.limit_usd > 0 ? Math.min(100, Math.round((me.budget.used_usd / me.budget.limit_usd) * 100)) : 0;
  return (
    <section className="wk2-ask-wrap" data-tour="wk-new">
      <form className="wk2-ask" onSubmit={go}>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && void go()}
          placeholder="Mô tả plugin bạn cần… ví dụ: nhắc tôi trước sinh nhật khách 3 ngày"
          aria-label="Mô tả plugin bạn cần"
          rows={2}
          maxLength={4000}
        />
        <div className="wk2-ask-row">
          {me && (
            <span className="wk2-budget" data-tour="wk-budget" title={`Được xây dựng: ${WHO_VI[me.who] ?? me.who}${me.approval ? ' · cần admin duyệt' : ''}`}>
              <span className="wk2-meter" role="progressbar" aria-label="Ngân sách AI tháng này" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${pct}%` }} className={pct >= 90 ? 'hot' : ''} />
              </span>
              {usd(me.budget.used_usd)} / {usd(me.budget.limit_usd)} tháng này
            </span>
          )}
          <button className="btn" type="submit" disabled={!ok || busy}>
            {busy ? 'Đang gửi …' : 'Tạo plugin'} <Icon name="send" size={15} />
          </button>
        </div>
      </form>
      {me && !me.can_build && <p className="wk2-why">{me.reason}</p>}
      {me?.can_build && me.ai_problem && (
        <p className="wk2-why" data-tour="wk-ai-problem">
          <b>{me.ai_problem}</b> {me.ai_hint}
        </p>
      )}
      {me?.can_build && !me.ai_problem && me.budget_problem && <p className="wk2-why">{me.budget_problem}</p>}
      {me?.can_build && !me.ai_problem && (
        <p className="wk2-hint" data-tour={me.model_gate?.ok === false ? undefined : 'wk-model'}>
          AI: {me.ai.label} · {me.ai.model}
          {me.needs_approval ? ' · admin duyệt trước khi dựng' : ''}
          {me.server_logic !== 'script' ? ` · logic máy chủ: ${me.server_logic === 'declarative' ? 'chỉ bước khai báo' : 'đã tắt'}` : ''}
        </p>
      )}
      {me?.can_build && !me.ai_problem && me.model_gate && <ModelGateNotice gate={me.model_gate} compact />}
    </section>
  );
}

/** What happened to your requests since you last looked: plan ready, approved, done … */
function Notes() {
  const { notices, unread, reload } = useWerkstattNotes();
  const open = useOpenLink();
  if (!unread) return null;
  const fresh = notices.filter((n) => !n.read_at).slice(0, 3);
  const go = async (n: Notice) => {
    await api.post('/api/werkstatt/notices/read', { ids: [n.id] }).catch(() => {});
    reload();
    open(n.url);
  };
  return (
    <section className="wk2-notes" data-tour="wk-notices" aria-label="Mới cho bạn">
      <Icon name="notify" size={16} />
      <ul>
        {fresh.map((n) => (
          <li key={n.id}>
            <button type="button" className="wk2-link" onClick={() => void go(n)}>
              {n.title}
            </button>
            <small>{ago(n.created_at)}</small>
          </li>
        ))}
      </ul>
      <button type="button" className="btn ghost small" onClick={async () => (await api.post('/api/werkstatt/notices/read', {}).catch(() => {}), reload())}>
        Đã đọc hết
      </button>
    </section>
  );
}

/** One build on a list. An admin's row may belong to another sub-account: opening it switches there first. */
export function BuildRow({ b, admin, actions }: { b: Build; admin?: boolean; actions?: React.ReactNode }) {
  const open = useOpenLink();
  const url = b.location_id ? `/app/werkstatt/${b.id}?loc=${b.location_id}` : `/app/werkstatt/${b.id}`;
  return (
    <li className="wk2-row" {...pressable(() => open(url))} aria-label={`Mở yêu cầu ${b.title}`}>
      <span className={`wk2-ico${isBusy(b.status) ? ' busy' : ''}`} aria-hidden="true">
        <Icon name={b.kind === 'change' ? 'edit' : 'hammer'} size={18} />
      </span>
      <span className="wk2-t">
        <b>{b.title}</b>
        <small>
          {buildKind(b)} · {ago(b.created_at)}
          {admin && b.user ? ` · ${b.user}${b.location ? ` (${b.location})` : ''}` : ''}
        </small>
      </span>
      <St s={buildStatus(b.status)} />
      <span className="wk2-meta">{usd(b.cost_usd)}</span>
      <span className="wk2-end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        {actions ?? <span className="wk2-chev" aria-hidden="true" />}
      </span>
    </li>
  );
}

function PluginRow({ p }: { p: PluginBrief }) {
  const errors = p.health?.errors_7d ?? 0;
  return (
    <li className="wk2-row" data-tour="wk-plugin-card" {...pressable(() => navigate(`werkstatt/plugins/${p.id}`))} aria-label={`Mở plugin ${p.name}`}>
      <span className="wk2-ico plug" aria-hidden="true">
        <PluginIcon name={p.icon} size={18} />
      </span>
      <span className="wk2-t">
        <b>{p.name}</b>
        <small>
          {errors > 0 && <span className="wk2-warn">{errors} lỗi trong 7 ngày · </span>}
          {!p.can_manage && p.owner ? `của ${p.owner.user} · ` : ''}
          {p.description}
        </small>
      </span>
      <St s={pluginStatus(p)} />
      <span className="wk2-meta">
        v{p.version} · {SCOPE_VI[p.scope] ?? p.scope}
      </span>
      <span className="wk2-end">
        <span className="wk2-chev" aria-hidden="true" />
      </span>
    </li>
  );
}

/** Ready-made plugins to try (they run only for you at first): folded away, the third block of the page. */
function Examples({ me, onDone }: { me?: WerkstattMe; onDone: () => void }) {
  const ex = useLoad(() => api.get<Example[]>('/api/plugins/examples'), []);
  const [pick, setPick] = useState<Example>();
  const [busy, setBusy] = useState(false);
  const list = ex.data ?? [];
  if (!list.length) return null;
  const install = async (e: Example) => {
    setBusy(true);
    const r = await act(() => api.post(`/api/plugins/examples/${e.key}/install`, { consent: e.scopes.map((s) => s.key) }), `Đã cài "${e.name}"`);
    setBusy(false);
    if (r) (setPick(undefined), void ex.reload(), onDone());
  };
  return (
    <details className="wk2-examples" data-tour="wk-examples">
      <summary>
        Plugin mẫu để thử <span>{list.length}</span>
      </summary>
      <div className="wk2-ex-grid">
        {list.map((e) => (
          <div key={e.key} className="wk2-ex">
            <span className="wk2-ico plug" aria-hidden="true">
              <PluginIcon name={e.icon} size={18} />
            </span>
            <span className="wk2-t">
              <b>{e.name}</b>
              <small>{e.description}</small>
            </span>
            {e.installed ? (
              <A to={`werkstatt/plugins/${e.installed}`} className="btn secondary small">
                Đã cài – xem
              </A>
            ) : (
              <button className="btn secondary small" disabled={!me?.can_build} title={me && !me.can_build ? me.reason : undefined} onClick={() => setPick(e)}>
                Cài thử
              </button>
            )}
          </div>
        ))}
      </div>
      {pick && <ConsentModal title={`Cài "${pick.name}"`} intro={pick.wish} scopes={pick.scopes} confirm="Cài đặt" busy={busy} onConfirm={() => void install(pick)} onClose={() => setPick(undefined)} />}
    </details>
  );
}

// --- admins -----------------------------------------------------------------------------------------------------------------

interface AgencyData {
  builds: Build[];
  spent: { location_id: string; location: string; spent_usd: number; limit_usd: number }[];
}

/** Requests waiting for approval first (decide right on the row), then the agency's latest, then the AI budget per sub-account. */
function ApprovalsTab({ onChange }: { onChange: () => void }) {
  const l = useLoad(() => api.get<AgencyData>('/api/werkstatt/agency'), []);
  const [deciding, setDeciding] = useState<{ b: Build; what: 'approve' | 'reject' }>();
  useAutoReload(l.reload, !!l.data?.builds.some((b) => isBusy(b.status)));
  if (!l.data) return <Spinner />;
  const waiting = l.data.builds.filter((b) => b.status === 'awaiting_approval');
  const rest = l.data.builds.filter((b) => b.status !== 'awaiting_approval');
  return (
    <div className="wk2-admin" data-tour="wk-approve">
      <section className="t2-sec">
        <h2>Chờ duyệt</h2>
        {waiting.length ? (
          <ul className="wk2-list">
            {waiting.map((b) => (
              <BuildRow
                key={b.id}
                b={b}
                admin
                actions={
                  <>
                    <button className="btn secondary small" onClick={() => setDeciding({ b, what: 'reject' })}>
                      Từ chối
                    </button>
                    <button className="btn small" onClick={() => setDeciding({ b, what: 'approve' })}>
                      Duyệt
                    </button>
                  </>
                }
              />
            ))}
          </ul>
        ) : (
          <p className="wk2-none">Không có yêu cầu nào đang chờ.</p>
        )}
      </section>
      <section className="t2-sec">
        <h2>Yêu cầu gần đây của agency</h2>
        {rest.length ? (
          <ul className="wk2-list">
            {rest.map((b) => (
              <BuildRow key={b.id} b={b} admin />
            ))}
          </ul>
        ) : (
          <p className="wk2-none">Chưa có yêu cầu nào.</p>
        )}
      </section>
      <details className="wk2-examples">
        <summary>
          Ngân sách AI theo doanh nghiệp <span>{l.data.spent.length}</span>
        </summary>
        <table className="t2-table wk2-table">
          <thead>
            <tr>
              <th>Doanh nghiệp</th>
              <th>Đã dùng</th>
              <th>Hạn mức</th>
            </tr>
          </thead>
          <tbody>
            {l.data.spent.map((s) => (
              <tr key={s.location_id}>
                <td>{s.location}</td>
                <td>{usd(s.spent_usd)}</td>
                <td>
                  {usd(s.limit_usd)} {s.spent_usd >= s.limit_usd && <span className="wk2-warn">· đã hết</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      {deciding && <DecideModal b={deciding.b} what={deciding.what} onClose={() => setDeciding(undefined)} onDone={() => (setDeciding(undefined), void l.reload(), onChange(), window.dispatchEvent(new Event('pghl:notes')))} />}
    </div>
  );
}

interface AdminPlugin extends PluginBrief {
  health: NonNullable<PluginBrief['health']>;
  review?: { verdict: string } | null;
}
const VERDICT_VI: Record<string, readonly [string, 'ok' | 'wait' | 'bad']> = { pass: ['Đạt', 'ok'], warn: ['Có lưu ý', 'wait'], fail: ['Không đạt', 'bad'] };

/** Every plugin of the agency: five columns (usage and votes share one). */
function AgencyTab() {
  const l = useLoad(() => api.get<{ plugins: AdminPlugin[] }>('/api/marktplatz/admin/plugins'), []);
  if (!l.data) return <Spinner />;
  const list = l.data.plugins;
  if (!list.length) return <p className="wk2-none">Agency chưa có plugin nào.</p>;
  return (
    <section className="t2-sec wk2-admin" data-tour="wk-agency">
      <table className="t2-table wk2-table">
        <thead>
          <tr>
            <th>Plugin</th>
            <th>Khả dụng cho</th>
            <th>Lượt cài · dùng 30 ngày</th>
            <th>Lỗi 7 ngày</th>
            <th>Kiểm duyệt</th>
          </tr>
        </thead>
        <tbody>
          {list.map((p) => (
            <tr key={p.id} {...pressable(() => navigate(`werkstatt/plugins/${p.id}`))} className="wk2-tr">
              <td>
                <b>{p.name}</b> <small className="wk2-mut">v{p.version}</small>
                <small className="wk2-sub">
                  {p.owner?.user}
                  {p.owner?.location ? ` (${p.owner.location})` : ''}
                  {p.status !== 'active' ? ` · ${pluginStatus({ ...p, active_here: false })[0]}` : ''}
                </small>
              </td>
              <td>{SCOPE_VI[p.scope] ?? p.scope}</td>
              <td>
                {p.health.installs} · {p.health.usage_30d}
                <small className="wk2-sub">{p.health.votes} phiếu bầu</small>
              </td>
              <td>{p.health.errors_7d > 0 ? <span className="wk2-warn">{p.health.errors_7d}</span> : 0}</td>
              <td>{p.review ? <St s={VERDICT_VI[p.review.verdict] ?? [p.review.verdict, '']} /> : <span className="wk2-mut">–</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
