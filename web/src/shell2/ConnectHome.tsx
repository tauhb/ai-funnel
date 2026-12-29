import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { RefreshCw, Search, X } from 'lucide-react';
import { api } from '../api';
import { ownWords } from '../single-business';
import { DeLaw } from '../german-law';
import { ICONS, Icon, type IconName } from '../icons';
import { PageSuspense, lazyPages } from '../lazy';
import { SignupLink } from '../referrals';
import { useSession } from '../session';
import { SortableGrid } from '../sortable/Sortable';
import { ActionMenu, BASE, CodeBox, Input, Textarea, act, confirmAsk, navigate, pressable, toast, toastError, useLoad } from '../ui';
import { dayMonth } from './parts';
import './connect.css';

/**
 * Kết nối ứng dụng of shell v2 (route apps/<tab>): the integrations catalogue plus everything Composio. One search, the connected
 * apps as a calm row of chips, then the catalogue as an icon grid (built-in integrations and Composio apps together, the ones
 * common in Vietnam first) with small category chips. An app opens a side panel: connect / disconnect, its app events, and
 * whether the AI & MCP may use it. Small tabs for app events, the AI/MCP allow-list and the direct connectors; accounting,
 * Nango and external MCP servers sit in the ⋯ menu. Same API as the classic page (pages/Composio.tsx, still under ?view=full);
 * its rarely used dialogs (subscribe an event, log, field mapping) and the sections of the ⋯ menu load from there on demand.
 */

const { NewTrigger, TriggerLog, TriggerMapping } = lazyPages(() => import('../pages/Composio'), 'NewTrigger', 'TriggerLog', 'TriggerMapping');
const { DirectConnectors } = lazyPages(() => import('../pages/Connectors'), 'DirectConnectors');
const { NangoApps, NangoSuggestions } = lazyPages(() => import('../pages/Nango'), 'NangoApps', 'NangoSuggestions');
const { McpServers } = lazyPages(() => import('../pages/McpServers'), 'McpServers');
const { BooksSync } = lazyPages(() => import('../pages/BooksSync'), 'BooksSync');

type Json = Record<string, any>;
type NStatus = 'ok' | 'partial' | 'missing' | 'info' | 'unavailable';
interface Native {
  key: string;
  name: string;
  category: string;
  icon: string;
  description: string;
  scope: 'location' | 'agency' | 'both';
  setup?: { location?: string; agency?: string };
  credentials: string;
  guide?: string[];
  docs?: string;
  status: NStatus;
  detail: string;
}
interface Toolkit {
  slug: string;
  name: string;
  logo: string;
  description: string;
  categories: string[];
  tools_count: number;
  triggers_count: number;
  no_auth: boolean;
  managed_auth: boolean;
  connection: string | null;
}
interface Conn {
  id: string;
  toolkit: string;
  toolkit_name: string;
  logo: string;
  status: string;
  status_reason: string;
  scope: string;
  created_at: string;
}
interface Sub {
  id: string;
  toolkit: string;
  toolkit_name: string;
  trigger_slug: string;
  name: string;
  status: string;
  tags: string[];
  events: number;
  last_event_at: string | null;
  last_error: string | null;
  mapping?: { from: string; to: string }[];
}

type Tab = 'catalog' | 'events' | 'ai' | 'direct' | 'books' | 'nango' | 'mcp';
const MAIN_TABS: [Tab, string][] = [
  ['catalog', 'Ứng dụng'],
  ['events', 'Sự kiện'],
  ['ai', 'AI & MCP'],
  ['direct', 'Kết nối trực tiếp'],
];
const MORE_TABS: [Tab, string][] = [
  ['books', 'Kế toán'],
  ['nango', 'Nango'],
  ['mcp', 'Máy chủ MCP'],
];

/* --- categories: the catalogue's own groups and Composio's, folded into a few Vietnamese ones ---------------------------- */
const GROUPS: [string, string][] = [
  ['', 'Tất cả'],
  ['sales', 'Bán hàng'],
  ['mkt', 'Marketing'],
  ['acct', 'Kế toán'],
  ['talk', 'Liên lạc'],
  ['work', 'Năng suất'],
  ['ai', 'AI & dữ liệu'],
  ['auto', 'Tự động hóa'],
];
const NATIVE_GROUP: Record<string, string> = { Zahlungen: 'sales', Kommunikation: 'talk', 'Kalender & Google': 'work', KI: 'ai', Marketing: 'mkt', Produktivität: 'work', Daten: 'ai', Automatisierung: 'auto', Umzug: 'auto' };
const NATIVE_KEY_GROUP: Record<string, string> = { norman: 'acct', ads: 'mkt', google_business: 'mkt' };
function composioGroup(cats: string[]): string {
  const s = cats.join(' ').toLowerCase();
  if (/account|financ|invoice|bookkeep|tax/.test(s)) return 'acct';
  if (/crm|sales|commerce|payment|shop|store/.test(s)) return 'sales';
  if (/marketing|social|ads|advert|seo|newsletter/.test(s)) return 'mkt';
  if (/mail|communicat|chat|messag|phone|sms|support|video conf/.test(s)) return 'talk';
  if (/\bai\b|artificial|data|analytic|developer|database|machine/.test(s)) return 'ai';
  if (/automat|workflow|webhook/.test(s)) return 'auto';
  return 'work';
}
/** Apps common in Vietnam first, where the data has them. */
const FIRST = ['zalo', 'gmail', 'googlesheets', 'connector_google_sheets', 'facebook', 'meta', 'google_microsoft', 'googledrive', 'googlecalendar', 'email', 'tiktok', 'youtube', 'telegram', 'shopify', 'stripe', 'google_business', 'ads'];
const rank = (id: string) => {
  const i = FIRST.indexOf(id);
  return i < 0 ? FIRST.length : i;
};

/* --- statuses -------------------------------------------------------------------------------------------------------- */
type Tone = 'ok' | 'wait' | 'bad' | 'info' | '';
const NATIVE_ST: Record<NStatus, [string, Tone]> = { ok: ['Đã thiết lập', 'ok'], partial: ['Chưa đủ', 'wait'], missing: ['Chưa thiết lập', ''], info: ['Dùng ngay', 'info'], unavailable: ['Không khả dụng', ''] };
const CONN_ST: Record<string, [string, Tone]> = {
  active: ['Đã kết nối', 'ok'],
  pending: ['Đang kết nối', 'wait'],
  expired: ['Hết hạn – cần kết nối lại', 'wait'],
  failed: ['Kết nối lỗi', 'bad'],
  error: ['Lỗi', 'bad'],
  inactive: ['Không hoạt động', ''],
  revoked: ['Đã bị thu hồi', ''],
};
const connSt = (s: string | null | undefined, noAuth = false): [string, Tone] => (s ? (CONN_ST[s] ?? [s, '']) : noAuth ? ['Không cần đăng nhập', 'info'] : ['Chưa kết nối', '']);
const SOURCE: Record<string, string> = { agency: 'khóa của agency', location: 'khóa riêng của doanh nghiệp này', env: 'khóa trong môi trường máy chủ' };
const CALL_SOURCE: Record<string, string> = { workflow: 'Workflow', ui: 'Giao diện', api: 'API', mcp: 'MCP', ai: 'AI' };
const clip = (s: unknown, n: number) => {
  const t = String(s ?? '');
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const when = (iso?: string | null) => (iso ? `${hhmm(iso)} ${dayMonth(iso)}` : '—');
const prefix = (toolkit: string) => `${toolkit.replace(/-/g, '_')}_`;
const iconOf = (name: string): IconName => (name in ICONS ? (name as IconName) : 'channels');

/** What a tile or a chip opens: a built-in integration or a Composio app (with its connection, if any). */
type Pick = { kind: 'native'; item: Native } | { kind: 'composio'; slug: string; name: string; logo: string; t?: Toolkit };

function Logo({ src, name, icon, size = 'm' }: { src?: string; name: string; icon?: string; size?: 's' | 'm' | 'l' }) {
  const [broken, setBroken] = useState(false);
  if (icon)
    return (
      <span className={`cn-logo ${size} ico`} aria-hidden="true">
        <Icon name={iconOf(icon)} size={size === 's' ? 14 : size === 'l' ? 22 : 18} />
      </span>
    );
  if (!src || broken)
    return (
      <span className={`cn-logo ${size} chr`} aria-hidden="true">
        {name.slice(0, 1).toUpperCase()}
      </span>
    );
  return (
    <span className={`cn-logo ${size}`} aria-hidden="true">
      <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
    </span>
  );
}

const Dot = ({ st }: { st: [string, Tone] }) => <span className={`cn-st ${st[1]}`}>{st[0]}</span>;

export function ConnectHome({ tab = 'catalog' }: { tab?: string }) {
  const value: Tab = tab === 'composio' || !tab ? 'catalog' : ([...MAIN_TABS, ...MORE_TABS].some(([k]) => k === tab) ? (tab as Tab) : 'catalog');
  const st = useLoad<Json>(() => api.get('/api/composio'), []);
  const [setup, setSetup] = useState(tab === 'composio');
  const [pick, setPick] = useState<Pick | null>(null);
  const subs = useLoad<{ webhook_url: string | null; items: Sub[] }>(() => (st.data?.configured ? api.get('/api/composio/triggers') : Promise.resolve({ webhook_url: null, items: [] })), [st.data?.configured]);

  // Back from Composio's sign-in (?composio=ok|pending|error&app=…): say so once, clean the address.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const s = q.get('composio');
    if (!s) return;
    const app = q.get('app') ?? 'Ứng dụng';
    if (s === 'ok') toast(`${app} đã kết nối`);
    else if (s === 'pending') toast(`${app}: kết nối đang được kiểm tra – bấm “Làm mới” sau ít phút`);
    else toastError(q.get('msg') || 'Kết nối không thành công');
    history.replaceState(null, '', location.pathname);
  }, []);
  useEffect(() => {
    if (tab === 'composio') setSetup(true);
  }, [tab]);

  const go = (t: Tab) => navigate(t === 'catalog' ? 'apps/catalog' : `apps/${t}`);
  const extra = MORE_TABS.find(([k]) => k === value);
  const conns: Conn[] = st.data?.connections ?? [];
  const active = conns.filter((c) => c.status === 'active');
  const reload = () => (st.reload(), subs.reload());

  return (
    <div className="s2-today cn">
      <header className="t2-head">
        <div>
          <h1>Kết nối ứng dụng</h1>
          <p>
            {!st.data ? ' ' : st.data.configured ? (
              <>
                <b>{active.length} ứng dụng</b> đã kết nối · hơn 250 ứng dụng sẵn sàng
              </>
            ) : (
              'Tích hợp sẵn có và kết nối trực tiếp. Thiết lập Composio để mở thêm hơn 250 ứng dụng.'
            )}
          </p>
        </div>
        <div className="t2-acts">
          <ActionMenu tour="cn-more" label="Thêm thao tác">
            {MORE_TABS.map(([k, l]) => (
              <button key={k} className="btn secondary" onClick={() => go(k)}>
                {l}
              </button>
            ))}
            <button className="btn secondary" onClick={() => setSetup(true)}>
              Thiết lập Composio
            </button>
            <button className="btn secondary" onClick={() => navigate('apps')}>
              Bật/tắt tính năng
            </button>
            <a className="btn secondary" href={`${BASE}/apps/${value === 'catalog' ? 'catalog' : value}?view=full`}>
              Trang đầy đủ
            </a>
          </ActionMenu>
        </div>
      </header>

      {value === 'catalog' ? (
        <Catalog st={st.data} onPick={setPick} onSetup={() => setSetup(true)} onReload={st.reload} />
      ) : (
        <>
          <Tabs value={value} extra={extra} go={go} />
          {value === 'events' && <Events st={st.data} subs={subs} onSetup={() => setSetup(true)} />}
          {value === 'ai' && <AiTab st={st.data} onSaved={(allow) => st.setData({ ...st.data!, allow })} onPick={setPick} onSetup={() => setSetup(true)} />}
          {value === 'direct' && (
            <div className="cn-classic">
              <DirectConnectors />
            </div>
          )}
          {value === 'books' && (
            <div className="cn-classic">
              <PageSuspense>
                <DeLaw else={<p className="t2-empty">Đồng bộ kế toán chưa có cho thị trường này.</p>}>
                  <BooksSync />
                </DeLaw>
              </PageSuspense>
            </div>
          )}
          {value === 'nango' && (
            <div className="cn-classic">
              <NangoApps />
            </div>
          )}
          {value === 'mcp' && (
            <div className="cn-classic">
              <McpServers />
            </div>
          )}
        </>
      )}

      {pick && <AppPanel pick={pick} st={st.data} subs={subs.data?.items ?? []} onClose={() => setPick(null)} onChange={reload} onAllow={(allow) => st.setData({ ...st.data!, allow })} onSetup={() => (setPick(null), setSetup(true))} />}
      {setup && st.data && <SetupPanel v={st.data} onClose={() => (setSetup(false), tab === 'composio' && navigate('apps/catalog'))} onChange={reload} />}
    </div>
  );
}

function Tabs({ value, extra, go, children }: { value: Tab; extra?: [Tab, string]; go: (t: Tab) => void; children?: ReactNode }) {
  return (
    <div className="c2-bar cn-bar">
      <div className="c2-tabs" role="tablist" aria-label="Kết nối ứng dụng">
        {[...MAIN_TABS, ...(extra ? [extra] : [])].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={value === k} onClick={() => go(k)}>
            {l}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

/* ====================================================================================================================== */
/* Ứng dụng: search, connected chips, the grid                                                                            */
/* ====================================================================================================================== */

type Tile = { id: string; name: string; group: string; rank: number; st: [string, Tone]; pick: Pick; logo?: string; icon?: string; via?: string };

function Catalog({ st, onPick, onSetup, onReload }: { st: Json | null | undefined; onPick: (p: Pick) => void; onSetup: () => void; onReload: () => void }) {
  const session = useSession();
  const native = useLoad<{ items: Native[]; categories: string[] }>(() => api.get('/api/integrations/catalog'), [session.locationId]);
  const configured = !!st?.configured;
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [ccat, setCcat] = useState('');
  const [items, setItems] = useState<Toolkit[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const cats = useLoad<{ id: string; name: string }[]>(() => (configured ? api.get<{ id: string; name: string }[]>('/api/composio/categories').catch(() => []) : Promise.resolve([])), [configured]);

  const load = async (more = false) => {
    try {
      const p = new URLSearchParams();
      if (q.trim()) p.set('search', q.trim());
      if (ccat) p.set('category', ccat);
      if (more && cursor) p.set('cursor', cursor);
      const r = await api.get<{ items: Toolkit[]; next_cursor: string | null }>(`/api/composio/toolkits?${p}`);
      setItems(more ? [...(items ?? []), ...r.items] : r.items);
      setCursor(r.next_cursor);
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  useEffect(() => {
    if (!configured) return;
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, ccat, configured, st?.connections?.length]);

  const conns: Conn[] = configured ? (st?.connections ?? []) : [];
  const nat = native.data?.items ?? [];
  const term = q.trim().toLowerCase();
  const tiles = useMemo(() => {
    const out: Tile[] = [];
    for (const i of nat) {
      if (term && !`${i.name} ${i.description} ${i.category} ${i.detail}`.toLowerCase().includes(term)) continue;
      out.push({ id: `n:${i.key}`, name: i.name, group: NATIVE_KEY_GROUP[i.key] ?? NATIVE_GROUP[i.category] ?? 'work', rank: rank(i.key), st: NATIVE_ST[i.status], pick: { kind: 'native', item: i }, icon: i.icon });
    }
    for (const t of items ?? []) {
      out.push({ id: `c:${t.slug}`, name: t.name, group: composioGroup(t.categories), rank: rank(t.slug), st: connSt(t.connection, t.no_auth), pick: { kind: 'composio', slug: t.slug, name: t.name, logo: t.logo, t }, logo: t.logo, via: 'Composio' });
    }
    // stable: Vietnam's common apps first, then the built-in ones, then Composio in its own (most used) order
    return out.map((x, n) => ({ x, n })).sort((a, b) => a.x.rank - b.x.rank || a.n - b.n).map(({ x }) => x);
  }, [nat, items, term]);
  const shown = group ? tiles.filter((t) => t.group === group) : tiles;
  // a Composio app with the same name as a built-in one says where it comes from
  const twins = new Set(nat.map((i) => i.name.toLowerCase()));
  const groups = GROUPS.filter(([k]) => !k || tiles.some((t) => t.group === k));
  const count = (s: NStatus) => nat.filter((i) => i.status === s).length;
  const linked = [
    ...conns.map((c) => ({ id: `c:${c.id}`, name: c.toolkit_name, st: connSt(c.status), logo: c.logo, pick: { kind: 'composio', slug: c.toolkit, name: c.toolkit_name, logo: c.logo, t: items?.find((t) => t.slug === c.toolkit) } as Pick, icon: undefined as string | undefined })),
    ...nat.filter((i) => i.status === 'ok' || i.status === 'partial').map((i) => ({ id: `n:${i.key}`, name: i.name, st: NATIVE_ST[i.status], logo: undefined as string | undefined, icon: i.icon, pick: { kind: 'native', item: i } as Pick })),
  ];

  return (
    <>
      <div className="c2-bar cn-bar">
        <TabsInline />
        <label className="c2-search cn-search" data-tour="integ-toolbar">
          <Search size={15} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm: Zalo, Gmail, Google Sheets …" aria-label="Tìm ứng dụng" />
        </label>
      </div>

      {/* 1 – connected */}
      <section className="cn-linked" aria-label="Đang kết nối" data-tour="apps-composio-status">
        <div className="cn-sech">
          <h2>{configured || linked.length ? 'Đang kết nối' : 'Mở thêm ứng dụng'}</h2>
          {configured && (
            <button
              className="icon-btn"
              aria-label="Làm mới trạng thái kết nối"
              title="Làm mới trạng thái"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                if (await act(() => api.get('/api/composio/connections?refresh=1'), 'Đã cập nhật trạng thái')) onReload();
                setBusy(false);
              }}
            >
              <RefreshCw size={15} />
            </button>
          )}
        </div>
        {!st || !native.data ? (
          <div className="cn-chips" aria-busy="true" />
        ) : linked.length ? (
          <div className="cn-chips" data-tour={configured ? 'apps-composio-connected' : undefined}>
            {linked.map((l) => (
              <button key={l.id} className="cn-chip" onClick={() => onPick(l.pick)}>
                <Logo src={l.logo} icon={l.icon} name={l.name} size="s" />
                <span>{l.name}</span>
                <i className={`cn-dot ${l.st[1]}`} title={l.st[0]} aria-label={l.st[0]} />
              </button>
            ))}
          </div>
        ) : configured ? (
          <p className="t2-empty">Chưa kết nối ứng dụng nào – chọn một ứng dụng bên dưới.</p>
        ) : null}
        {st && !configured && (
          <div className="cn-note">
            <Logo name="Composio" icon="apps" />
            <div>
              <b>Hơn 250 ứng dụng nữa qua Composio</b>
              <small>Slack, Notion, HubSpot, Shopify, Google Sheets … {st.is_admin ? 'Nhập khóa Composio một lần là dùng được.' : ownWords('Agency cần thiết lập Composio một lần.')}</small>
            </div>
            <button className="btn secondary" onClick={onSetup}>
              Thiết lập Composio
            </button>
          </div>
        )}
      </section>

      {/* 2 – the catalogue */}
      <section className="cn-cat">
        <div className="cn-groups" role="tablist" aria-label="Nhóm ứng dụng" data-tour={configured ? 'apps-composio-catalog' : undefined}>
          {groups.map(([k, l]) => (
            <button key={k || 'all'} role="tab" aria-selected={group === k} onClick={() => setGroup(k)}>
              {l}
            </button>
          ))}
          {native.data && (
            <span className="cn-sum" data-tour="integ-summary">
              {count('ok')} đã thiết lập · {count('partial')} chưa đủ · {count('missing')} chưa thiết lập · {count('info')} dùng ngay
            </span>
          )}
        </div>
        {native.error ? (
          <p className="t2-empty">{native.error}</p>
        ) : !native.data ? (
          <div className="cn-grid" aria-busy="true" />
        ) : shown.length ? (
          <SortableGrid id="apps.connect" className="cn-grid">
            {shown.map((t, i) => (
              <button key={t.id} className="cn-tile" data-tour={i === 0 ? 'integ-grid' : undefined} onClick={() => onPick(t.pick)}>
                <Logo src={t.logo} icon={t.icon} name={t.name} size="l" />
                <b>{t.name}</b>
                <small className={`cn-tst ${t.st[1]}`}>
                  {t.st[0]}
                  {t.via && twins.has(t.name.toLowerCase()) ? ` · ${t.via}` : ''}
                </small>
              </button>
            ))}
          </SortableGrid>
        ) : (
          <p className="t2-empty">Không có ứng dụng nào khớp.</p>
        )}

        {/* 3 – more apps: Composio (or the hint to set it up), Nango */}
        {configured ? (
          <div className="cn-foot">
            {err && <span className="t2-bad">{err}</span>}
            {!items && !err && <span className="t2-sub">Đang tải ứng dụng Composio …</span>}
            {(cats.data ?? []).length > 0 && (
              <label className="cn-ccat">
                <span>Nhóm Composio</span>
                <select value={ccat} onChange={(e) => setCcat(e.target.value)}>
                  <option value="">Tất cả</option>
                  {(cats.data ?? []).slice(0, 14).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {cursor && (
              <button className="btn secondary" onClick={() => void load(true)}>
                Tải thêm ứng dụng
              </button>
            )}
          </div>
        ) : null}
        <div className="cn-classic cn-nango">
          <NangoSuggestions q={q} />
        </div>
      </section>
    </>
  );
}

/** The tab row on the catalogue (its search sits on the same line). */
function TabsInline() {
  return (
    <div className="c2-tabs" role="tablist" aria-label="Kết nối ứng dụng">
      {MAIN_TABS.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={k === 'catalog'} onClick={() => navigate(k === 'catalog' ? 'apps/catalog' : `apps/${k}`)}>
          {l}
        </button>
      ))}
    </div>
  );
}

/* ====================================================================================================================== */
/* App panel                                                                                                              */
/* ====================================================================================================================== */

function Panel({ label, head, onClose, children }: { label: string; head: ReactNode; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal') && onClose();
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('keydown', key), back?.focus?.());
  }, [onClose]);
  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel cn-panel" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
        <header className="c2-ph">
          {head}
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>
        {children}
      </aside>
    </>
  );
}

function AppPanel({ pick, st, subs, onClose, onChange, onAllow, onSetup }: { pick: Pick; st: Json | null | undefined; subs: Sub[]; onClose: () => void; onChange: () => void; onAllow: (a: string[]) => void; onSetup: () => void }) {
  if (pick.kind === 'native') return <NativePanel item={pick.item} onClose={onClose} onSetup={onSetup} />;
  return <ComposioPanel pick={pick} st={st} subs={subs} onClose={onClose} onChange={onChange} onAllow={onAllow} onSetup={onSetup} />;
}

function setupTarget(item: Native): string | undefined {
  return item.setup?.location ?? item.setup?.agency;
}

function NativePanel({ item, onClose, onSetup }: { item: Native; onClose: () => void; onSetup: () => void }) {
  const session = useSession();
  const target = setupTarget(item);
  const canSetup = !!target && (session.user.role === 'admin' || item.scope !== 'agency');
  const isApi = ['zapier', 'make', 'n8n', 'rest_hooks', 'mcp', 'norman', 'inbound_webhooks'].includes(item.key);
  const open = () => {
    if (!target) return;
    onClose();
    if (target === 'apps/composio') return onSetup();
    navigate(target === 'agency/integrations' ? 'agency/integrations/setup' : target);
  };
  return (
    <Panel
      label={item.name}
      onClose={onClose}
      head={
        <>
          <Logo icon={item.icon} name={item.name} size="l" />
          <div className="c2-who">
            <h2>{item.name}</h2>
            <small>{item.category}</small>
          </div>
        </>
      }
    >
      <div className="cn-pstat">
        <Dot st={NATIVE_ST[item.status]} />
        <small>{item.detail}</small>
      </div>
      <p className="cn-desc">{item.description}</p>
      <div className="c2-quick">
        {canSetup && (
          <button className="btn" onClick={open}>
            {item.status === 'ok' ? 'Quản lý' : 'Thiết lập'}
          </button>
        )}
        <SignupLink id={item.key} />
      </div>
      <section className="cn-psec">
        <h3>Thông tin truy cập</h3>
        <p>{item.credentials}</p>
      </section>
      {item.guide?.length ? (
        <section className="cn-psec">
          <h3>Cách làm</h3>
          <ol className="cn-steps">
            {item.guide.map((g, i) => (
              <li key={i}>{g.replace(/<deine-domain>/g, location.host)}</li>
            ))}
          </ol>
        </section>
      ) : null}
      {isApi && (
        <section className="cn-psec">
          <h3>Địa chỉ</h3>
          <CodeBox text={location.origin} />
          <CodeBox text={item.key === 'mcp' || item.key === 'norman' ? `${location.origin}/mcp` : `${location.origin}/api/openapi.json`} />
          <a className="cn-link" href="/api/docs.html" target="_blank" rel="noopener">
            Mở tài liệu API <Icon name="external" size={13} />
          </a>
        </section>
      )}
      {item.docs && (
        <p className="cn-muted">
          Tài liệu chi tiết trong repo: <code>{item.docs}</code>
        </p>
      )}
    </Panel>
  );
}

async function connectApp(toolkit: string) {
  const r = await act(() => api.post<{ url: string }>('/api/composio/connections', { toolkit }));
  if (r?.url) location.href = r.url;
}

function ComposioPanel({ pick, st, subs, onClose, onChange, onAllow, onSetup }: { pick: Extract<Pick, { kind: 'composio' }>; st: Json | null | undefined; subs: Sub[]; onClose: () => void; onChange: () => void; onAllow: (a: string[]) => void; onSetup: () => void }) {
  const conns: Conn[] = st?.connections ?? [];
  const conn = conns.find((c) => c.toolkit === pick.slug && c.status === 'active') ?? conns.find((c) => c.toolkit === pick.slug);
  const t = pick.t;
  const on = conn?.status === 'active';
  const mine = subs.filter((s) => s.toolkit === pick.slug);
  const [adding, setAdding] = useState(false);
  const [log, setLog] = useState<Sub | null>(null);
  const [mapping, setMapping] = useState<Sub | null>(null);
  const state = connSt(conn?.status ?? t?.connection ?? null, t?.no_auth);
  return (
    <Panel
      label={pick.name}
      onClose={onClose}
      head={
        <>
          <Logo src={pick.logo} name={pick.name} size="l" />
          <div className="c2-who">
            <h2>{pick.name}</h2>
            <small>{t ? `${t.tools_count} thao tác${t.triggers_count ? ` · ${t.triggers_count} sự kiện` : ''} · qua Composio` : 'qua Composio'}</small>
          </div>
        </>
      }
    >
      <div className="cn-pstat">
        <Dot st={state} />
        {conn && (
          <small>
            từ {dayMonth(conn.created_at)}
            {conn.status_reason ? ` · ${clip(conn.status_reason, 80)}` : ''}
          </small>
        )}
      </div>
      {t?.description && <p className="cn-desc">{clip(t.description, 220)}</p>}
      {!st?.configured ? (
        <div className="c2-quick">
          <button className="btn" onClick={onSetup}>
            Thiết lập Composio
          </button>
        </div>
      ) : t?.no_auth ? null : (
        <div className="c2-quick">
          {!on && conn?.status !== 'pending' && (
            <button className="btn" onClick={() => void connectApp(pick.slug)}>
              {conn ? 'Kết nối lại' : 'Kết nối'}
            </button>
          )}
          {conn && (
            <button
              className="btn secondary"
              onClick={async () => confirmAsk(`Ngắt kết nối ${conn.toolkit_name}? Kết nối cũng bị xóa ở Composio; workflow dùng ứng dụng này sẽ lỗi.`) && (await act(() => api.del(`/api/composio/connections/${conn.id}`), 'Đã ngắt kết nối')) && (onChange(), onClose())}
            >
              Ngắt kết nối
            </button>
          )}
        </div>
      )}

      {st?.configured && (
        <section className="cn-psec">
          <div className="cn-psech">
            <h3>Sự kiện kích hoạt workflow</h3>
            {on && (t?.triggers_count ?? 1) > 0 && (
              <button className="btn secondary small" onClick={() => setAdding(true)}>
                + Đăng ký
              </button>
            )}
          </div>
          {mine.length ? (
            <ul className="cn-rows">
              {mine.map((s) => (
                <SubRow key={s.id} s={s} onLog={setLog} onMap={setMapping} onChange={onChange} />
              ))}
            </ul>
          ) : (
            <p className="cn-muted">{on ? 'Chưa đăng ký sự kiện nào của ứng dụng này.' : 'Kết nối ứng dụng trước để nhận sự kiện.'}</p>
          )}
        </section>
      )}

      {st?.configured && on && conn && <AllowApp conn={conn} allow={st.allow ?? []} onSaved={onAllow} />}

      {adding && conn && <NewTrigger conns={[conn]} onClose={() => setAdding(false)} onDone={() => (setAdding(false), onChange())} />}
      {log && <TriggerLog row={log} onClose={() => setLog(null)} />}
      {mapping && <TriggerMapping row={mapping} onClose={() => setMapping(null)} onDone={() => (setMapping(null), onChange())} />}
    </Panel>
  );
}

const subSt = (s: Sub): [string, Tone] => (s.status === 'active' ? ['Đang chạy', 'ok'] : s.status === 'paused' ? ['Tạm dừng', ''] : ['Lỗi', 'bad']);

function SubMenu({ s, onLog, onMap, onChange }: { s: Sub; onLog: (s: Sub) => void; onMap: (s: Sub) => void; onChange: () => void }) {
  return (
    <ActionMenu tour="cn-sub-more" label={`Thao tác với ${s.name}`}>
      <button className="btn secondary" onClick={() => onLog(s)}>
        Nhật ký
      </button>
      <button className="btn secondary" onClick={() => onMap(s)}>
        Gán trường
      </button>
      <button className="btn secondary" onClick={async () => (await act(() => api.patch(`/api/composio/triggers/${s.id}`, { status: s.status === 'active' ? 'paused' : 'active' }), s.status === 'active' ? 'Đã tạm dừng' : 'Đã kích hoạt')) && onChange()}>
        {s.status === 'active' ? 'Tạm dừng' : 'Kích hoạt'}
      </button>
      <button className="btn secondary danger-text" onClick={async () => confirmAsk(`Xóa “${s.name}”? Trình kích hoạt ở Composio cũng bị xóa.`) && (await act(() => api.del(`/api/composio/triggers/${s.id}`), 'Đã xóa')) && onChange()}>
        Xóa
      </button>
    </ActionMenu>
  );
}

function SubRow({ s, onLog, onMap, onChange }: { s: Sub; onLog: (s: Sub) => void; onMap: (s: Sub) => void; onChange: () => void }) {
  return (
    <li className="cn-row">
      <span className="t2-t">
        <b>{s.name}</b>
        <small>
          {s.events} lần · {s.last_event_at ? `gần nhất ${when(s.last_event_at)}` : 'chưa nhận'}
        </small>
        {s.last_error && <small className="t2-bad">{s.last_error}</small>}
      </span>
      <Dot st={subSt(s)} />
      <SubMenu s={s} onLog={onLog} onMap={onMap} onChange={onChange} />
    </li>
  );
}

/** May the AI & MCP use this app? All its actions, or single ones. Saved at once. */
function AllowApp({ conn, allow, onSaved, compact }: { conn: Conn; allow: string[]; onSaved: (a: string[]) => void; compact?: boolean }) {
  const all = `${conn.toolkit}:*`;
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Json[] | null>(null);
  const mine = allow.filter((a) => !a.endsWith(':*') && a.toLowerCase().startsWith(prefix(conn.toolkit)));
  const save = async (next: string[]) => {
    const r = await act(() => api.put<{ allow: string[] }>('/api/composio/allow', { allow: next }), 'Đã lưu quyền');
    if (r) onSaved(r.allow);
  };
  const search = async () => {
    const r = await act(() => api.get<{ items: Json[] }>(`/api/composio/tools?toolkit=${encodeURIComponent(conn.toolkit)}&search=${encodeURIComponent(q)}`));
    if (r) setFound(r.items.slice(0, 15));
  };
  const isAll = allow.includes(all);
  return (
    <section className={compact ? 'cn-allow' : 'cn-psec cn-allow'}>
      <div className="cn-psech">
        <h3>{compact ? conn.toolkit_name : 'AI & MCP được dùng'}</h3>
        <span className="cn-sw">
          <small>Mọi thao tác</small>
          <button className="a2-switch" role="switch" aria-checked={isAll} aria-label={`AI & MCP được dùng mọi thao tác của ${conn.toolkit_name}`} onClick={() => void save(isAll ? allow.filter((a) => a !== all) : [...allow, all])} />
        </span>
      </div>
      {!isAll && (
        <>
          {mine.length > 0 && (
            <div className="cn-tags">
              {mine.map((a) => (
                <span key={a} className="cn-tag">
                  <code>{a}</code>
                  <button className="icon-btn" aria-label={`Bỏ quyền ${a}`} onClick={() => void save(allow.filter((x) => x !== a))}>
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="cn-find">
            <Input value={q} onChange={setQ} placeholder="Cho phép từng thao tác, ví dụ “gửi tin nhắn”" onKeyDown={(e) => e.key === 'Enter' && void search()} />
            <button className="btn secondary" onClick={() => void search()}>
              Tìm
            </button>
          </div>
          {found && (
            <ul className="cn-rows">
              {found.length ? (
                found.map((t) => (
                  <li key={t.slug} className="cn-row">
                    <span className="t2-t">
                      <code>{t.slug}</code>
                      <small>{clip(t.description, 100)}</small>
                    </span>
                    {allow.includes(t.slug) ? (
                      <Dot st={['Đã cho phép', 'ok']} />
                    ) : (
                      <button className="btn secondary small" onClick={() => void save([...allow, t.slug])}>
                        Cho phép
                      </button>
                    )}
                  </li>
                ))
              ) : (
                <li className="cn-muted">Không tìm thấy thao tác nào.</li>
              )}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/* ====================================================================================================================== */
/* Composio set-up ("not configured" and the own key)                                                                     */
/* ====================================================================================================================== */

function SetupPanel({ v, onClose, onChange }: { v: Json; onClose: () => void; onChange: () => void }) {
  const [key, setKey] = useState('');
  const [open, setOpen] = useState(false);
  const [test, setTest] = useState<Json | null>(null);
  return (
    <Panel
      label="Thiết lập Composio"
      onClose={onClose}
      head={
        <>
          <Logo name="Composio" icon="apps" size="l" />
          <div className="c2-who">
            <h2>Composio</h2>
            <small>Hơn 250 ứng dụng, đăng nhập được quản lý (OAuth, khóa API)</small>
          </div>
        </>
      }
    >
      <div className="cn-pstat">
        <Dot st={v.configured ? ['Đã thiết lập', 'ok'] : ['Chưa thiết lập', '']} />
        {v.configured && (
          <small>
            Đang dùng {ownWords(SOURCE[v.source] ?? v.source)} {v.key_hint && <code>{v.key_hint}</code>}
          </small>
        )}
      </div>
      {!v.configured && <p className="cn-desc">{v.is_admin ? ownWords('Nhập khóa một lần cho cả agency (Agency → Tích hợp → Thiết lập) hoặc chỉ cho doanh nghiệp này ở dưới.') : ownWords('Agency chưa thiết lập Composio. Anh/chị có thể nhập khóa riêng cho doanh nghiệp này.')}</p>}
      <div className="c2-quick">
        {v.configured && (
          <button className="btn secondary" onClick={async () => setTest((await act(() => api.post<Json>('/api/composio/test'))) ?? null)}>
            Kiểm tra kết nối
          </button>
        )}
        <button className="btn secondary" onClick={() => setOpen(!open)}>
          {v.override ? 'Đổi khóa riêng' : 'Khóa riêng cho doanh nghiệp này'}
        </button>
        {v.override && (
          <button className="btn secondary danger-text" onClick={async () => confirmAsk('Xóa khóa Composio riêng? Ứng dụng đã kết nối bằng khóa này sẽ ngừng hoạt động.') && (await act(() => api.put('/api/composio/settings', { api_key: null }), 'Đã xóa')) && onChange()}>
            Xóa khóa riêng
          </button>
        )}
      </div>
      {test && (
        <p className="cn-muted">
          <Dot st={['OK', 'ok']} /> {test.auth_configs} cấu hình đăng nhập trong dự án Composio
          {test.webhook ? (test.webhook.exists ? (test.webhook.ours ? ' · webhook trỏ về AI Funnel' : ' · webhook trỏ nơi khác (sự kiện vẫn đến)') : ' · webhook sẽ được tạo ở sự kiện đầu tiên') : ''}
        </p>
      )}
      {open && (
        <section className="cn-psec">
          <b className="cn-lbl">Khóa API Composio</b>
          <Input type="password" value={key} onChange={setKey} autoComplete="off" placeholder={v.override ? `đã lưu ${v.override_hint}` : 'ak_…'} />
          <small className="cn-muted">
            Composio → Settings → API Keys. Được mã hóa và không hiển thị lại. <SignupLink id="composio" />
          </small>
          <div className="c2-quick">
            <button className="btn" disabled={!key} onClick={async () => (await act(() => api.put('/api/composio/settings', { api_key: key }), 'Đã lưu')) && (setKey(''), setOpen(false), onChange())}>
              Lưu khóa
            </button>
          </div>
        </section>
      )}
      <section className="cn-psec">
        <h3>Người dùng Composio</h3>
        <p className="cn-muted">
          Doanh nghiệp này là người dùng <code>{v.user_id}</code> trên Composio – kết nối của nó tách biệt với các doanh nghiệp khác.
        </p>
      </section>
    </Panel>
  );
}

function NotSet({ onSetup, admin }: { onSetup: () => void; admin?: boolean }) {
  return (
    <div className="cn-note cn-empty">
      <Logo name="Composio" icon="apps" />
      <div>
        <b>Composio chưa được thiết lập</b>
        <small>{admin ? 'Nhập khóa Composio để kết nối ứng dụng, nhận sự kiện và cho AI dùng ứng dụng.' : ownWords('Agency cần thiết lập Composio một lần.')}</small>
      </div>
      <button className="btn secondary" onClick={onSetup}>
        Thiết lập Composio
      </button>
    </div>
  );
}

/* ====================================================================================================================== */
/* Sự kiện                                                                                                                */
/* ====================================================================================================================== */

function Events({ st, subs, onSetup }: { st: Json | null | undefined; subs: { data?: { webhook_url: string | null; items: Sub[] } | null; reload: () => void }; onSetup: () => void }) {
  const [adding, setAdding] = useState(false);
  const [log, setLog] = useState<Sub | null>(null);
  const [mapping, setMapping] = useState<Sub | null>(null);
  if (!st) return <div className="cn-grid" aria-busy="true" />;
  if (!st.configured) return <NotSet onSetup={onSetup} admin={st.is_admin} />;
  const active = (st.connections as Conn[]).filter((c) => c.status === 'active');
  const items = subs.data?.items ?? [];
  return (
    <section className="cn-sec" data-tour="apps-events">
      <div className="cn-sech">
        <h2>Sự kiện ứng dụng</h2>
        <button className="btn" disabled={!active.length} onClick={() => setAdding(true)}>
          + Sự kiện
        </button>
      </div>
      <p className="cn-lead">
        Đơn Shopify mới, câu trả lời Typeform, khách để lại thông tin trên Facebook … tạo khách (theo email/điện thoại) và chạy workflow có trình kích hoạt “Sự kiện ứng dụng”. Mọi trường có sẵn dạng <code>{'{{event.<trường>}}'}</code>.
      </p>
      {!active.length && <p className="t2-empty">Kết nối một ứng dụng trước (tab Ứng dụng).</p>}
      {!subs.data ? (
        <div aria-busy="true" />
      ) : items.length ? (
        <table className="t2-table cn-table">
          <thead>
            <tr>
              <th>Sự kiện</th>
              <th>Ứng dụng</th>
              <th>Trạng thái</th>
              <th>Đã nhận</th>
              <th aria-label="Thao tác" />
            </tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id}>
                <td>
                  <span className="t2-t">
                    <b>{s.name}</b>
                    <small>{s.tags.length ? `Nhãn: ${s.tags.join(', ')}` : s.trigger_slug}</small>
                    {s.last_error && <small className="t2-bad">{s.last_error}</small>}
                  </span>
                </td>
                <td>{s.toolkit_name}</td>
                <td>
                  <Dot st={subSt(s)} />
                </td>
                <td className="c2-muted">
                  {s.events} lần{s.last_event_at ? ` · ${when(s.last_event_at)}` : ''}
                </td>
                <td className="cn-act">
                  <SubMenu s={s} onLog={setLog} onMap={setMapping} onChange={subs.reload} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">Chưa đăng ký sự kiện nào.</p>
      )}
      {subs.data?.webhook_url && (
        <p className="cn-muted cn-hook">
          Composio gửi đến <code>{subs.data.webhook_url}</code> (có chữ ký, gửi lặp được nhận ra).
        </p>
      )}
      {adding && <NewTrigger conns={active} onClose={() => setAdding(false)} onDone={() => (setAdding(false), subs.reload())} />}
      {log && <TriggerLog row={log} onClose={() => setLog(null)} />}
      {mapping && <TriggerMapping row={mapping} onClose={() => setMapping(null)} onDone={() => (setMapping(null), subs.reload())} />}
    </section>
  );
}

/* ====================================================================================================================== */
/* AI & MCP                                                                                                               */
/* ====================================================================================================================== */

function AiTab({ st, onSaved, onPick, onSetup }: { st: Json | null | undefined; onSaved: (a: string[]) => void; onPick: (p: Pick) => void; onSetup: () => void }) {
  const session = useSession();
  const calls = useLoad<Json[]>(() => (st?.configured ? api.get('/api/composio/calls') : Promise.resolve([])), [st?.configured]);
  if (!st) return <div className="cn-grid" aria-busy="true" />;
  if (!st.configured) return <NotSet onSetup={onSetup} admin={st.is_admin} />;
  const allow: string[] = st.allow ?? [];
  const active = (st.connections as Conn[]).filter((c) => c.status === 'active');
  const orphan = allow.filter((a) => !a.endsWith(':*') && !active.some((c) => a.toLowerCase().startsWith(prefix(c.toolkit))));
  const save = async (next: string[]) => {
    const r = await act(() => api.put<{ allow: string[] }>('/api/composio/allow', { allow: next }), 'Đã lưu quyền');
    if (r) onSaved(r.allow);
  };
  return (
    <>
      <section className="cn-sec" data-tour="apps-ai-allow">
        <div className="cn-sech">
          <h2>Ứng dụng AI & MCP được dùng</h2>
        </div>
        <p className="cn-lead">Trợ lý AI (bước “Agent AI với ứng dụng”) và MCP như Claude, Codex chỉ được chạy những thao tác cho phép ở đây. Workflow “Chạy thao tác ứng dụng” không cần cấp quyền.</p>
        {active.length ? (
          <ul className="cn-rows">
            {active.map((c) => {
              const isAll = allow.includes(`${c.toolkit}:*`);
              const n = allow.filter((a) => !a.endsWith(':*') && a.toLowerCase().startsWith(prefix(c.toolkit))).length;
              return (
                <li key={c.id} className="cn-row">
                  <Logo src={c.logo} name={c.toolkit_name} size="s" />
                  <span className="t2-t cn-open" {...pressable(() => onPick({ kind: 'composio', slug: c.toolkit, name: c.toolkit_name, logo: c.logo }))}>
                    <b>{c.toolkit_name}</b>
                    <small>{isAll ? 'Mọi thao tác' : n ? `${n} thao tác được phép` : 'Chưa cho phép thao tác nào'}</small>
                  </span>
                  <button className="a2-switch" role="switch" aria-checked={isAll} aria-label={`AI & MCP được dùng mọi thao tác của ${c.toolkit_name}`} onClick={() => void save(isAll ? allow.filter((a) => a !== `${c.toolkit}:*`) : [...allow, `${c.toolkit}:*`])} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="t2-empty">Kết nối một ứng dụng trước.</p>
        )}
        {orphan.length > 0 && (
          <div className="cn-tags">
            <small className="cn-muted">Quyền khác:</small>
            {orphan.map((a) => (
              <span key={a} className="cn-tag">
                <code>{a}</code>
                <button className="icon-btn" aria-label={`Bỏ quyền ${a}`} onClick={() => void save(allow.filter((x) => x !== a))}>
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
      </section>

      <AiTry />

      <details className="cn-fold">
        <summary>MCP & lần gọi gần đây</summary>
        <p className="cn-lead">
          Máy chủ MCP của AI Funnel (<code>{location.origin}/mcp</code>, khóa ở Cài đặt → API & Webhook hoặc {ownWords('Agency → API & MCP')}) có công cụ <code>ghl_app_action</code>: <code>mode: "search"</code> tìm thao tác được phép kèm tham số, <code>mode: "execute"</code> chạy một thao tác – luôn trong doanh nghiệp của khóa hoặc <code>location_id</code> truyền vào.
        </p>
        <CodeBox text={`{"location_id": "${session.locationId}", "mode": "execute", "tool": "SLACK_SEND_MESSAGE", "arguments": {"channel": "#ban-hang", "text": "Có khách mới!"}}`} />
        {calls.data?.length ? (
          <table className="t2-table cn-table">
            <thead>
              <tr>
                <th>Lúc</th>
                <th>Thao tác</th>
                <th>Nguồn</th>
                <th>Kết quả</th>
                <th>Thời gian</th>
              </tr>
            </thead>
            <tbody>
              {calls.data.slice(0, 25).map((c) => (
                <tr key={c.id}>
                  <td className="c2-muted">{when(c.created_at)}</td>
                  <td>
                    <code>{c.tool}</code>
                    {c.error && <small className="t2-bad cn-err">{clip(c.error, 160)}</small>}
                  </td>
                  <td>{CALL_SOURCE[c.source] ?? c.source}</td>
                  <td>
                    <Dot st={c.ok ? ['OK', 'ok'] : ['Lỗi', 'bad']} />
                  </td>
                  <td className="c2-muted">{c.ms} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="t2-empty">Chưa chạy thao tác ứng dụng nào.</p>
        )}
      </details>
    </>
  );
}

function AiTry() {
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Json | null>(null);
  return (
    <section className="cn-sec" data-tour="apps-ai-test">
      <div className="cn-sech">
        <h2>Thử AI với ứng dụng</h2>
      </div>
      <p className="cn-lead">AI lập kế hoạch từng bước, tìm thao tác được phép rồi chạy thật trong ứng dụng. Mỗi bước tính vào hạn mức AI tháng.</p>
      <Textarea value={prompt} onChange={setPrompt} rows={3} placeholder="Ví dụ: Gửi vào Slack #ban-hang tóm tắt khách mới hôm nay." />
      <div className="c2-quick cn-run">
        <button
          className="btn"
          disabled={!prompt.trim() || busy}
          onClick={async () => {
            setBusy(true);
            setRes((await act(() => api.post<Json>('/api/composio/ai', { prompt }))) ?? null);
            setBusy(false);
          }}
        >
          {busy ? 'Đang chạy …' : 'Chạy'}
        </button>
      </div>
      {res && (
        <div className="cn-agent">
          <ol>
            {(res.steps ?? []).map((s: Json, i: number) => (
              <li key={i}>
                <b>{s.action === 'search' ? 'Tìm' : s.action === 'execute' ? `Thao tác ${s.tool}` : 'Trả lời'}</b> {s.ok === false && <span className="t2-bad">lỗi</span>} <small>{clip(s.detail, 240)}</small>
              </li>
            ))}
          </ol>
          <p>{res.answer}</p>
        </div>
      )}
    </section>
  );
}
