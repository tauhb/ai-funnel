import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Copy, KeyRound, Search } from 'lucide-react';
import { api } from '../api';
import { ownWords, singleBusiness } from '../single-business';
import { Icon, ICONS, type IconName } from '../icons';
import { legacyText } from '../i18n/legacy';
import { PageSuspense, lazyPages } from '../lazy';
import { act, CodeBox, confirmAsk, Field, Input, navigate, pressable, Select, toast, useLoad, useRoute } from '../ui';
import { Chips, dayTime, RouteTabs, SidePanel } from './agency-parts';
import { Head } from './parts';
import './ai-hub.css';

/**
 * AI & tích hợp of shell v2 (wave 10), the look of the approved integrations hub (ConnectHome.tsx): rows and cards with their
 * state, a side panel per item. Five routes, one screen: agency/integrations (the agency-wide set-ups, then the catalogue),
 * agency/ai-providers (own keys, masked; "Thêm khóa" in a panel), agency/ai-tools, agency/api (agency keys and the MCP
 * address), agency/mcp-servers. The set-up forms themselves are the classic ones, loaded inside the panels (each its own chunk).
 * The classic tabs: ?view=full. Keys are never shown again after they are made (the server keeps only a hash or a sealed copy).
 */

const { Integrations: PostizSetup } = lazyPages(() => import('../pages/Agency'), 'Integrations');
const { OAuthApps } = lazyPages(() => import('../pages/OAuthConnect'), 'OAuthApps');
const { MailAccounts } = lazyPages(() => import('../pages/AgencyPlatform'), 'MailAccounts');
const { MailboxAgencyCard } = lazyPages(() => import('../pages/Mailboxes'), 'MailboxAgencyCard');
const { SupabaseMirror } = lazyPages(() => import('../pages/SupabaseMirror'), 'SupabaseMirror');
const { TodoistSync } = lazyPages(() => import('../pages/TodoistSync'), 'TodoistSync');
const { OpenShortsSetup } = lazyPages(() => import('../pages/VideoStudio'), 'OpenShortsSetup');
const { ComposioAgencySetup } = lazyPages(() => import('../pages/Composio'), 'ComposioAgencySetup');
const { NangoAgencySetup } = lazyPages(() => import('../pages/Nango'), 'NangoAgencySetup');
const { CogneeAgencySetup } = lazyPages(() => import('../pages/CogneeAgency'), 'CogneeAgencySetup');
const { ConnectionForm, Routing } = lazyPages(() => import('../pages/AiConnections'), 'ConnectionForm', 'Routing');
const { Gallery, ModelsModal } = lazyPages(() => import('../pages/AiGallery'), 'Gallery', 'ModelsModal');
const { AiEffort } = lazyPages(() => import('../pages/AiEffort'), 'AiEffort');
const { AiTools } = lazyPages(() => import('../pages/AiTools'), 'AiTools');
const { ServerDetail, ServerForm } = lazyPages(() => import('../pages/McpServers'), 'ServerDetail', 'ServerForm');

const CAP_VI: Record<string, string> = { text: 'Văn bản', vision: 'Hiểu hình ảnh', image: 'Tạo hình ảnh', video: 'Video', audio_tts: 'Đọc thành tiếng', audio_music: 'Nhạc', stt: 'Chép lời', embeddings: 'Nhúng (embeddings)' };
type Tab = 'integrations' | 'ai-providers' | 'ai-tools' | 'api' | 'mcp-servers';
const TABS = [
  ['agency/integrations', 'Tích hợp'],
  ['agency/ai-providers', 'Nhà cung cấp AI'],
  ['agency/ai-tools', 'Công cụ AI'],
  ['agency/api', 'API & MCP'],
  ['agency/mcp-servers', 'Máy chủ MCP'],
] as const;
type Json = Record<string, any>;

const lineOf = (s: { key: string; line: string }) => (singleBusiness() && s.key === 'postiz' ? 'Đăng bài lên các kênh mạng xã hội theo lịch' : ownWords(s.line));

export function AiHub({ tab }: { tab: Tab }) {
  return (
    <div className="s2-today ag3 ai3">
      <Head title="AI & tích hợp">Dịch vụ nối một lần, mọi doanh nghiệp cùng dùng.</Head>
      <RouteTabs label="AI & tích hợp" tabs={TABS} value={`agency/${tab}`} />
      {tab === 'integrations' && <Hub />}
      {tab === 'ai-providers' && <Providers />}
      {tab === 'ai-tools' && (
        <section className="ag3-sec ai3-classic">
          <PageSuspense>
            <AiTools agency />
          </PageSuspense>
        </section>
      )}
      {tab === 'api' && <ApiKeys />}
      {tab === 'mcp-servers' && <McpList />}
    </div>
  );
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Đã sao chép');
  } catch {
    toast('Không sao chép được');
  }
}

/** A classic set-up form inside a panel, its cards flattened to the panel's look. */
function Classic({ children }: { children: ReactNode }) {
  return (
    <div className="ai3-classic">
      <PageSuspense>{children}</PageSuspense>
    </div>
  );
}

/* ====================================================================================================================== */
/* Tích hợp                                                                                                               */
/* ====================================================================================================================== */

type Status = 'ok' | 'partial' | 'missing' | 'info' | 'unavailable';
interface Item {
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
  status: Status;
  detail: string;
}
const STATUS: Record<Status, [string, string]> = {
  ok: ['Đã thiết lập', 'ok'],
  partial: ['Còn thiếu', 'wait'],
  missing: ['Chưa thiết lập', ''],
  info: ['Sẵn sàng', 'ok'],
  unavailable: ['Không khả dụng', ''],
};
const iconOf = (name: string): IconName => (name in ICONS ? (name as IconName) : 'channels');

/** The set-ups the agency does once for every business (the classic "Thiết lập" tab), in the order people need them. */
const SETUPS: { key: string; name: string; line: string; icon: IconName; form: () => ReactNode }[] = [
  { key: 'google_microsoft', name: 'Google & Microsoft (OAuth)', line: 'Lịch, hồ sơ doanh nghiệp Google, hộp thư Gmail/Outlook', icon: 'calendars', form: () => <OAuthApps /> },
  { key: 'email', name: 'Hộp thư email (IMAP)', line: 'Đọc thư đến, đã gửi và nháp, xếp vào doanh nghiệp theo quy tắc', icon: 'mail' as IconName, form: () => <MailAccounts /> },
  { key: 'mailbox_sync', name: 'Đồng bộ hộp thư tức thì', line: 'Gmail Pub/Sub và Microsoft Graph thay cho kiểm tra 3 phút', icon: 'mail' as IconName, form: () => <MailboxAgencyCard /> },
  { key: 'postiz', name: 'Postiz (lịch đăng mạng xã hội)', line: 'Đăng bài cho khách mà khách không phải thấy Postiz', icon: 'social' as IconName, form: () => <PostizSetup /> },
  { key: 'composio', name: 'Composio (250+ ứng dụng)', line: 'Kết nối ứng dụng có sẵn cho mọi doanh nghiệp', icon: 'channels', form: () => <ComposioAgencySetup /> },
  { key: 'nango', name: 'Nango (ứng dụng OAuth riêng)', line: 'Ứng dụng OAuth mang thương hiệu của bạn', icon: 'channels', form: () => <NangoAgencySetup /> },
  { key: 'supabase', name: 'Bản sao Supabase', line: 'Sao dữ liệu sang Supabase của bạn mỗi 10 phút', icon: 'database' as IconName, form: () => <SupabaseMirror /> },
  { key: 'todoist', name: 'Todoist', line: 'Đồng bộ công việc hai chiều', icon: 'tasks' as IconName, form: () => <TodoistSync /> },
  { key: 'openshorts', name: 'OpenShorts (Video Studio)', line: 'Máy cắt video ngắn tự chạy', icon: 'video' as IconName, form: () => <OpenShortsSetup /> },
  { key: 'cognee', name: 'Cognee (bộ nhớ AI)', line: 'Kho kiến thức chung cho nhân viên AI', icon: 'brain' as IconName, form: () => <CogneeAgencySetup /> },
];

function Hub() {
  const route = useRoute();
  const data = useLoad<{ items: Item[]; categories: string[] }>(() => api.get('/api/agency/integrations/catalog'), []);
  const [open, setOpen] = useState<string | null>(null);
  const [item, setItem] = useState<Item | null>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (route[2] === 'setup') document.getElementById('ai3-setups')?.scrollIntoView();
  }, [route[2]]);
  const items = data.data?.items ?? [];
  const byKey = new Map(items.map((i) => [i.key, i]));
  const own = new Set(SETUPS.map((s) => s.key));
  const rest = useMemo(() => {
    const term = q.trim().toLowerCase();
    return items.filter((i) => !own.has(i.key) && (!cat || i.category === cat) && (!term || `${legacyText(i.name)} ${i.name} ${legacyText(i.category)}`.toLowerCase().includes(term)));
  }, [items, q, cat]);
  const setup = SETUPS.find((s) => s.key === open);
  const done = SETUPS.filter((s) => byKey.get(s.key)?.status === 'ok').length;
  const reload = () => void data.reload();
  return (
    <>
      <section className="ag3-sec" id="ai3-setups">
        <div className="ai3-h">
          <h2>{ownWords('Thiết lập cho cả agency')}</h2>
          <span className="ag3-count">{data.data ? `${done}/${SETUPS.length} đã thiết lập` : ''}</span>
        </div>
        <ul className="ai3-rows">
          {SETUPS.map((s) => {
            const it = byKey.get(s.key);
            const st = it ? STATUS[it.status] : null;
            return (
              <li key={s.key}>
                <button className="ai3-row" onClick={() => setOpen(s.key)}>
                  <span className="ai3-ico">
                    <Icon name={s.icon in ICONS ? s.icon : 'channels'} size={17} />
                  </span>
                  <span className="ag3-two">
                    <b>{s.name}</b>
                    <small>{lineOf(s)}</small>
                  </span>
                  {st ? <span className={`t2-st ${st[1]}`}>{st[0]}</span> : <span className="c2-muted">—</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="ag3-sec ai3-cat">
        <div className="ai3-h">
          <h2>Danh mục</h2>
          <span className="ag3-count">Dịch vụ mỗi doanh nghiệp tự nối</span>
        </div>
        <div className="ag3-bar">
          <label className="c2-search">
            <Search size={16} aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm dịch vụ" aria-label="Tìm dịch vụ" />
          </label>
        </div>
        {data.data && <Chips label="Nhóm" value={cat} onChange={setCat} options={[['', 'Tất cả'], ...data.data.categories.map((c) => [c, legacyText(c)] as [string, string])]} />}
        {!data.data ? (
          <div className="ag3-wait" aria-busy="true" />
        ) : rest.length ? (
          <div className="ai3-grid">
            {(all || q || cat ? rest : rest.slice(0, 15)).map((i) => {
              const st = STATUS[i.status];
              return (
                <button key={i.key} className="ai3-card" onClick={() => setItem(i)}>
                  <span className="ai3-card-top">
                    <span className="ai3-ico">
                      <Icon name={iconOf(i.icon)} size={16} />
                    </span>
                    <b>{legacyText(i.name)}</b>
                  </span>
                  <small>{legacyText(i.category)}</small>
                  <span className={`t2-st ${st[1]}`}>{st[0]}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="t2-empty">Không có dịch vụ nào khớp.</p>
        )}
        {!all && !q && !cat && rest.length > 15 && (
          <button className="btn secondary ai3-all" onClick={() => setAll(true)}>
            Xem tất cả {rest.length} dịch vụ
          </button>
        )}
      </section>
      {setup && (
        <SidePanel
          label={setup.name}
          wide
          onClose={() => (setOpen(null), reload())}
          head={
            <>
              <h2>{setup.name}</h2>
              <small>{byKey.get(setup.key) ? `${STATUS[byKey.get(setup.key)!.status][0]}${byKey.get(setup.key)!.detail ? ` · ${legacyText(byKey.get(setup.key)!.detail)}` : ''}` : lineOf(setup)}</small>
            </>
          }
        >
          <Classic>{setup.form()}</Classic>
        </SidePanel>
      )}
      {item && <ItemPanel item={item} onClose={() => setItem(null)} onSetup={(k) => (setItem(null), setOpen(k))} />}
    </>
  );
}

function ItemPanel({ item, onClose, onSetup }: { item: Item; onClose: () => void; onSetup: (key: string) => void }) {
  const st = STATUS[item.status];
  const target = item.setup?.agency ?? item.setup?.location;
  const go = () => {
    if (!target) return;
    onClose();
    if (target === 'agency/integrations') return onSetup(item.key);
    navigate(target);
  };
  return (
    <SidePanel
      label={legacyText(item.name)}
      onClose={onClose}
      head={
        <>
          <h2>{legacyText(item.name)}</h2>
          <small>{legacyText(item.category)}</small>
        </>
      }
    >
      <p className="ai3-p">{legacyText(item.description)}</p>
      <dl className="ag3-kv">
        <dt>Trạng thái</dt>
        <dd>
          <span className={`t2-st ${st[1]}`}>{st[0]}</span>
          {item.detail && <div className="c2-muted ai3-small">{legacyText(item.detail)}</div>}
        </dd>
        <dt>Cần có</dt>
        <dd>{legacyText(item.credentials)}</dd>
        <dt>Nối ở đâu</dt>
        <dd>{singleBusiness() ? 'Một lần cho cả doanh nghiệp' : item.scope === 'agency' ? 'Agency, một lần' : item.scope === 'both' ? 'Agency hoặc từng doanh nghiệp' : 'Từng doanh nghiệp'}</dd>
      </dl>
      {item.guide?.length ? (
        <ol className="ai3-guide">
          {item.guide.map((g, i) => (
            <li key={i}>{legacyText(g)}</li>
          ))}
        </ol>
      ) : null}
      <div className="ag3-acts">
        {target && (
          <button className="btn" onClick={go}>
            Thiết lập
          </button>
        )}
        {item.docs && (
          <a className="btn secondary" href={item.docs} target="_blank" rel="noopener noreferrer">
            Hướng dẫn ↗
          </a>
        )}
      </div>
    </SidePanel>
  );
}

/* ====================================================================================================================== */
/* Nhà cung cấp AI                                                                                                        */
/* ====================================================================================================================== */

const CONN_STATE = (c: Json): [string, string] => (!c.enabled ? ['Tắt', ''] : c.status === 'ok' ? ['Đã kiểm tra', 'ok'] : c.status === 'error' ? ['Lỗi', 'bad'] : c.status === 'warning' ? ['Cần xem', 'wait'] : ['Chưa kiểm tra', '']);

function Providers() {
  const meta = useLoad<Json>(() => api.get('/api/ai-connections/presets'), []);
  const data = useLoad<Json>(() => api.get('/api/ai-connections'), []);
  const [pick, setPick] = useState<string | null>(null);
  const [add, setAdd] = useState(false);
  const [form, setForm] = useState<{ preset: Json; conn?: Json } | null>(null);
  const [models, setModels] = useState<Json | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const on = () => void data.reload();
    window.addEventListener('pghl:ai-connections', on);
    return () => window.removeEventListener('pghl:ai-connections', on);
  }, []);
  if (!meta.data || !data.data) return <div className="ag3-wait" aria-busy="true" />;
  const capLabels: Record<string, string> = Object.fromEntries(meta.data.capabilities.map((c: Json) => [c.id, CAP_VI[c.id] ?? legacyText(c.label)]));
  const presetOf = (id: string) => meta.data!.presets.find((p: Json) => p.id === id);
  const conns: Json[] = data.data.connections.filter((c: Json) => c.scope === 'agency');
  const usage = data.data.usage ?? {};
  const cur = conns.find((c) => c.id === pick);
  const reload = () => void data.reload();
  const usd = (v: number) => `${(v ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 4 })} $`;
  return (
    <>
      <section className="ag3-sec">
        <div className="ag3-bar ai3-bar">
          <span className="ag3-count">{conns.length ? ownWords(`${conns.length} khóa dùng chung cho mọi doanh nghiệp`) : 'Chưa có khóa nào'}</span>
          <button className="btn" onClick={() => setAdd(true)}>
            <KeyRound size={15} aria-hidden="true" /> Thêm khóa
          </button>
        </div>
        {conns.length ? (
          <table className="t2-table ag3-table">
            <thead>
              <tr>
                <th>Kết nối</th>
                <th className="t2-hm">Khóa</th>
                <th className="t2-hm">Dùng cho</th>
                <th className="t2-hm">Tháng này</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {conns.map((c) => {
                const st = CONN_STATE(c);
                const u = usage[c.id];
                return (
                  <tr key={c.id} className="ag3-row" {...pressable(() => setPick(c.id))} aria-label={`Chi tiết ${c.label}`}>
                    <td>
                      <span className="ag3-two">
                        <b>{c.label}</b>
                        <small>{c.provider_label}</small>
                      </span>
                    </td>
                    <td className="t2-hm">
                      <code className="ai3-key">{c.key_set ? `•••• ${String(c.key_hint ?? '').replace(/^[•.…\s]+/, '')}` : 'không cần khóa'}</code>
                    </td>
                    <td className="t2-hm ai3-caps">{(c.capabilities ?? []).map((k: string) => capLabels[k] ?? k).join(', ')}</td>
                    <td className="t2-hm c2-muted">{u ? `${u.calls} lượt · ${usd(u.cost_usd)}` : '—'}</td>
                    <td>
                      <span className={`t2-st ${st[1]}`}>{st[0]}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="ai3-empty">
            <p>{ownWords('Thêm khóa của OpenAI, Claude, Gemini, OpenRouter… để nhân viên AI và trợ lý AI của mọi doanh nghiệp dùng chung. Chi phí tính vào tài khoản của bạn ở nhà cung cấp.')}</p>
            <button className="btn secondary" onClick={() => setAdd(true)}>
              Thêm khóa đầu tiên
            </button>
          </div>
        )}
      </section>
      <section className="ag3-sec">
        <button className="br3-more-h ai3-more" aria-expanded={more} onClick={() => setMore(!more)}>
          <span>
            <b>Khóa nào cho việc gì</b>
            <small>Chọn kết nối và model cho trò chuyện, viết nhanh, tóm tắt, hình ảnh, giọng nói…; mức suy nghĩ.</small>
          </span>
          <span aria-hidden="true">{more ? '−' : '+'}</span>
        </button>
        {more && (
          <Classic>
            <Routing data={data.data} meta={meta.data} agency onChange={reload} />
            <div className="ai3-gap" />
            <AiEffort agency />
          </Classic>
        )}
      </section>
      {cur && (
        <SidePanel
          label={cur.label}
          onClose={() => setPick(null)}
          head={
            <>
              <h2>{cur.label}</h2>
              <small>{cur.provider_label}</small>
            </>
          }
        >
          <ConnDetail
            c={cur}
            capLabels={capLabels}
            usage={usage[cur.id]}
            canModels={!!presetOf(cur.provider)?.list_models}
            onModels={() => setModels(cur)}
            onEdit={() => setForm({ preset: presetOf(cur.provider), conn: cur })}
            onChanged={reload}
            onGone={() => (setPick(null), reload())}
          />
        </SidePanel>
      )}
      {add && (
        <SidePanel
          label="Thêm khóa"
          wide
          onClose={() => setAdd(false)}
          head={
            <>
              <h2>Thêm khóa</h2>
              <small>Chọn nhà cung cấp. Khóa được mã hóa và không hiện lại.</small>
            </>
          }
        >
          <Classic>
            <Gallery presets={meta.data.presets} capLabels={capLabels} onPick={(p: Json) => setForm({ preset: p })} onSubscription={(k: string) => window.dispatchEvent(new CustomEvent('pghl:ai-subscription', { detail: k }))} />
          </Classic>
          <p className="c2-muted ai3-small">Amazon Bedrock, Vertex AI…: nối qua LiteLLM-Proxy (tương thích OpenAI). Địa chỉ tương thích OpenAI khác: chọn “Tùy chỉnh”.</p>
        </SidePanel>
      )}
      {form && (
        <PageSuspense>
          <ConnectionForm
            preset={form.preset}
            conn={form.conn}
            meta={meta.data}
            agency
            onClose={() => setForm(null)}
            onSaved={() => {
              setForm(null);
              setAdd(false);
              reload();
            }}
          />
        </PageSuspense>
      )}
      {models && (
        <PageSuspense>
          <ModelsModal conn={models} preset={presetOf(models.provider)} onClose={() => setModels(null)} onChanged={reload} />
        </PageSuspense>
      )}
    </>
  );
}

function ConnDetail({ c, capLabels, usage, canModels, onModels, onEdit, onChanged, onGone }: { c: Json; capLabels: Record<string, string>; usage?: Json; canModels: boolean; onModels: () => void; onEdit: () => void; onChanged: () => void; onGone: () => void }) {
  const [busy, setBusy] = useState(false);
  const st = CONN_STATE(c);
  const test = async () => {
    setBusy(true);
    const r = await act(() => api.post<Json>('/api/ai-connections/test', { id: c.id }));
    setBusy(false);
    if (r) toast(legacyText(r.message));
    onChanged();
  };
  const remove = async () => {
    if (!confirmAsk(`Gỡ “${c.label}”? Mọi doanh nghiệp đang dùng khóa này sẽ không gọi được nữa.`)) return;
    if (await act(() => api.del(`/api/ai-connections/${c.id}`), 'Đã gỡ')) onGone();
  };
  const models = Object.entries(c.models ?? {}).filter(([, m]) => m);
  return (
    <>
      <dl className="ag3-kv">
        <dt>Trạng thái</dt>
        <dd>
          <span className={`t2-st ${st[1]}`}>{st[0]}</span>
          {c.status_message && <div className="c2-muted ai3-small">{legacyText(c.status_message)}</div>}
        </dd>
        <dt>Khóa</dt>
        <dd>
          <code className="ai3-key">{c.key_set ? `•••• ${String(c.key_hint ?? '').replace(/^[•.…\s]+/, '')}` : 'không cần khóa'}</code>
        </dd>
        <dt>Dùng cho</dt>
        <dd>{(c.capabilities ?? []).map((k: string) => capLabels[k] ?? k).join(', ') || '—'}</dd>
        {models.map(([cap, m]) => (
          <FragmentKV key={cap} k={`Model ${capLabels[cap] ?? cap}`} v={String(m)} />
        ))}
        <dt>Tháng này</dt>
        <dd>{usage ? `${usage.calls} lượt gọi · ${(usage.cost_usd ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 4 })} $` : '—'}</dd>
      </dl>
      <div className="ag3-acts">
        <button className="btn" disabled={busy} onClick={() => void test()}>
          {busy ? 'Đang kiểm tra…' : 'Kiểm tra'}
        </button>
        {canModels && (
          <button className="btn secondary" onClick={onModels}>
            Model & giá
          </button>
        )}
        {c.editable && (
          <button className="btn secondary" onClick={onEdit}>
            Sửa
          </button>
        )}
      </div>
      {c.editable && (
        <div className="ag3-acts pd3-foot ai3-foot">
          <button className="btn ghost" onClick={() => void remove()}>
            Gỡ khóa
          </button>
        </div>
      )}
    </>
  );
}

function FragmentKV({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}

/* ====================================================================================================================== */
/* API & MCP                                                                                                              */
/* ====================================================================================================================== */

interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  scope: 'read' | 'write';
  created_at: string;
  last_used_at?: string | null;
}

function ApiKeys() {
  const keys = useLoad<ApiKey[]>(() => api.get('/api/agency/api-keys'), []);
  const [pick, setPick] = useState<ApiKey | null>(null);
  const [add, setAdd] = useState(false);
  const base = location.origin;
  const reload = () => void keys.reload();
  return (
    <>
      <section className="ag3-sec">
        <div className="ai3-h">
          <h2>{ownWords('Khóa agency')}</h2>
          <button className="btn" onClick={() => setAdd(true)}>
            <KeyRound size={15} aria-hidden="true" /> Tạo khóa
          </button>
        </div>
        <p className="ai3-sub">
          {singleBusiness() ? 'Dùng' : <>Dùng cho mọi doanh nghiệp (chọn doanh nghiệp bằng header <code>x-location-id</code>),</>} cho REST API và máy chủ MCP. Không quản lý được người dùng và khóa.
        </p>
        {!keys.data ? (
          <div className="ag3-wait" aria-busy="true" />
        ) : keys.data.length ? (
          <table className="t2-table ag3-table">
            <thead>
              <tr>
                <th>Tên</th>
                <th>Khóa</th>
                <th className="t2-hm">Quyền</th>
                <th className="t2-hm">Dùng lần cuối</th>
              </tr>
            </thead>
            <tbody>
              {keys.data.map((k) => (
                <tr key={k.id} className="ag3-row" {...pressable(() => setPick(k))} aria-label={`Chi tiết khóa ${k.name}`}>
                  <td>
                    <b className="ai3-strong">{k.name}</b>
                  </td>
                  <td>
                    <code className="ai3-key">{k.prefix}••••</code>
                  </td>
                  <td className="t2-hm">{k.scope === 'read' ? 'Chỉ đọc' : 'Đọc & ghi'}</td>
                  <td className="t2-hm c2-muted">{k.last_used_at ? dayTime(k.last_used_at) : 'Chưa dùng'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="t2-empty">Chưa có khóa nào.</p>
        )}
      </section>
      <section className="ag3-sec">
        <div className="ai3-h">
          <h2>Kết nối MCP</h2>
          <span className="ag3-count">Cho Claude và trợ lý AI khác</span>
        </div>
        <p className="ai3-sub">27 công cụ: doanh nghiệp, hồ sơ, khách, pipeline, cơ hội, công việc, hộp thư, nhập email, bài mạng xã hội, nhật ký. Mỗi thay đổi đều ghi vào nhật ký (“MCP / AI”).</p>
        <div className="ai3-mcp">
          <Field label="Địa chỉ">
            <CodeBox text={`${base}/mcp`} />
          </Field>
          <Field label="Claude Code (terminal)">
            <CodeBox text={`claude mcp add --transport http ghl ${base}/mcp --header "Authorization: Bearer pghla_…"`} />
          </Field>
          <details className="pd3-how">
            <summary>Claude Desktop (JSON) và REST API</summary>
            <Field label="Claude Desktop / khác (claude_desktop_config.json)">
              <CodeBox text={JSON.stringify({ mcpServers: { ghl: { command: 'npx', args: ['-y', 'mcp-remote', `${base}/mcp`, '--header', 'Authorization: Bearer pghla_…'] } } }, null, 2)} />
            </Field>
            <Field label="REST API">
              <CodeBox text={`curl -H "Authorization: Bearer pghla_…" -H "x-location-id: <id-doanh-nghiep>" ${base}/api/contacts`} />
            </Field>
          </details>
        </div>
      </section>
      {pick && (
        <SidePanel
          label={pick.name}
          onClose={() => setPick(null)}
          head={
            <>
              <h2>{pick.name}</h2>
              <small>{ownWords('Khóa agency')}</small>
            </>
          }
        >
          <dl className="ag3-kv">
            <dt>Khóa</dt>
            <dd>
              <code className="ai3-key">{pick.prefix}••••</code>
            </dd>
            <dt>Quyền</dt>
            <dd>{pick.scope === 'read' ? 'Chỉ đọc' : 'Đọc & ghi'}</dd>
            <dt>Tạo lúc</dt>
            <dd>{dayTime(pick.created_at)}</dd>
            <dt>Dùng lần cuối</dt>
            <dd>{pick.last_used_at ? dayTime(pick.last_used_at) : 'Chưa dùng'}</dd>
          </dl>
          <p className="c2-muted ai3-small">Khóa đầy đủ chỉ hiện một lần lúc tạo. Mất khóa thì thu hồi và tạo khóa mới.</p>
          <div className="ag3-acts">
            <button
              className="btn ghost"
              onClick={async () => {
                if (!confirmAsk(`Thu hồi khóa “${pick.name}”? Phần mềm đang dùng khóa này mất quyền ngay.`)) return;
                if (await act(() => api.del(`/api/agency/api-keys/${pick.id}`), 'Đã thu hồi')) {
                  setPick(null);
                  reload();
                }
              }}
            >
              Thu hồi khóa
            </button>
          </div>
        </SidePanel>
      )}
      {add && <NewKey onClose={() => setAdd(false)} onDone={reload} />}
    </>
  );
}

function NewKey({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('Claude');
  const [scope, setScope] = useState('write');
  const [made, setMade] = useState<Json | null>(null);
  const create = async () => {
    const r = await act(() => api.post<Json>('/api/agency/api-keys', { name, scope }));
    if (r) {
      setMade(r);
      onDone();
    }
  };
  return (
    <SidePanel
      label="Tạo khóa"
      onClose={onClose}
      head={
        <>
          <h2>{made ? 'Sao chép khóa ngay' : ownWords('Tạo khóa agency')}</h2>
          <small>{made ? 'Khóa chỉ hiện đúng lần này.' : 'Một khóa cho mỗi phần mềm, để thu hồi riêng.'}</small>
        </>
      }
    >
      {made ? (
        <>
          <Field label="Khóa">
            <CodeBox text={made.key} />
          </Field>
          <Field label="Claude Code">
            <CodeBox text={`claude mcp add --transport http ghl ${made.mcp_url} --header "Authorization: Bearer ${made.key}"`} />
          </Field>
          <div className="ag3-acts">
            <button className="btn secondary" onClick={() => void copy(made.key)}>
              <Copy size={14} aria-hidden="true" /> Sao chép khóa
            </button>
            <button className="btn ghost" onClick={onClose}>
              Xong
            </button>
          </div>
        </>
      ) : (
        <>
          <div>
            <Field label="Tên">
              <Input value={name} onChange={setName} autoFocus />
            </Field>
            <Field label="Quyền">
              <Select
                value={scope}
                onChange={setScope}
                options={[
                  ['write', 'Đọc & ghi'],
                  ['read', 'Chỉ đọc'],
                ]}
              />
            </Field>
          </div>
          <div className="ag3-acts">
            <button className="btn" disabled={!name.trim()} onClick={() => void create()}>
              Tạo khóa
            </button>
            <button className="btn ghost" onClick={onClose}>
              Hủy
            </button>
          </div>
        </>
      )}
    </SidePanel>
  );
}

/* ====================================================================================================================== */
/* Máy chủ MCP                                                                                                            */
/* ====================================================================================================================== */

const AUTH: Record<string, string> = { none: 'Không đăng nhập', bearer: 'Token', oauth: 'OAuth' };
const MCP_STATE = (s: Json): [string, string] =>
  s.connection?.needed && !s.connection?.connected ? ['Chưa kết nối', 'wait'] : s.status === 'error' ? ['Lỗi', 'bad'] : s.changed?.length ? ['Có thay đổi', 'wait'] : s.status === 'ok' ? ['Ổn', 'ok'] : ['Mới', ''];
const BASE = '/api/agency/mcp-servers';
const clip = (s: unknown, n: number) => {
  const t = String(s ?? '');
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

function McpList() {
  const list = useLoad<Json>(() => api.get(BASE), []);
  const presets = useLoad<{ presets: Json[]; callback_url: string }>(() => api.get('/api/mcp-presets'), []);
  const [form, setForm] = useState<Json | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [add, setAdd] = useState(false);
  const [q, setQ] = useState('');
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const st = p.get('mcp');
    if (!st) return;
    if (st === 'ok') toast('Đã kết nối máy chủ MCP');
    else toast(p.get('msg') || 'Kết nối không thành công');
    history.replaceState(null, '', location.pathname);
    const sid = p.get('server');
    if (sid) setOpenId(sid);
  }, []);
  if (list.error) return <p className="t2-empty">{list.error}</p>;
  if (!list.data || !presets.data) return <div className="ag3-wait" aria-busy="true" />;
  const servers: Json[] = list.data.servers;
  const blank = { name: '', url: '', auth: 'none', transport: 'auto', expose_agent: true, expose_mcp: false, token_scope: 'server', share: ['*'] };
  const term = q.trim().toLowerCase();
  const shown = presets.data.presets.filter((p) => !term || `${p.name} ${p.note}`.toLowerCase().includes(term));
  return (
    <>
      <section className="ag3-sec">
        <div className="ag3-bar ai3-bar">
          <span className="ag3-count">{servers.length ? `${servers.length} máy chủ, ${servers.reduce((n, s) => n + (s.enabled_count ?? 0), 0)} công cụ được phép` : 'Chưa có máy chủ MCP nào'}</span>
          <button className="btn" onClick={() => setAdd(true)}>
            Thêm máy chủ
          </button>
        </div>
        <p className="ai3-sub">Máy chủ MCP bên ngoài cho mọi hoặc một số doanh nghiệp: bạn cho phép từng công cụ, dùng trong quy trình tự động, nhân viên AI và (tùy chọn) qua /mcp cho Claude & Codex.</p>
        {servers.length ? (
          <table className="t2-table ag3-table">
            <thead>
              <tr>
                <th>Máy chủ</th>
                <th className="t2-hm">Đăng nhập</th>
                <th className="num">Công cụ</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {servers.map((s) => {
                const st = MCP_STATE(s);
                return (
                  <tr key={s.id} className="ag3-row" {...pressable(() => setOpenId(s.id))} aria-label={`Mở ${s.name}`}>
                    <td>
                      <span className="ag3-two">
                        <b>{s.name}</b>
                        <small>
                          {s.url_hint}
                          {s.expose_mcp ? ' · qua /mcp' : ''}
                        </small>
                      </span>
                    </td>
                    <td className="t2-hm">{AUTH[s.auth] ?? s.auth}</td>
                    <td className="num">
                      {s.enabled_count}/{s.tools_count}
                    </td>
                    <td>
                      <span className={`t2-st ${st[1]}`}>{st[0]}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="ai3-empty">
            <p>Chọn một mẫu có sẵn (GitHub, Notion, Linear…) hoặc thêm máy chủ của riêng bạn.</p>
          </div>
        )}
      </section>
      {add && (
        <SidePanel
          label="Thêm máy chủ MCP"
          wide
          onClose={() => setAdd(false)}
          head={
            <>
              <h2>Thêm máy chủ MCP</h2>
              <small>OAuth = đăng nhập ở nhà cung cấp, Token = dán khóa của nhà cung cấp.</small>
            </>
          }
        >
          <div className="ag3-acts">
            <button className="btn secondary" onClick={() => setForm(blank)}>
              Máy chủ riêng
            </button>
            <label className="c2-search ai3-psearch">
              <Search size={16} aria-hidden="true" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mẫu" aria-label="Tìm mẫu máy chủ" />
            </label>
          </div>
          <ul className="ai3-presets">
            {shown.map((p) => (
              <li key={p.id}>
                <span className="ag3-two">
                  <b>{p.name}</b>
                  <small>{clip(legacyText(p.note), 140)}</small>
                  <span className="ai3-tags">
                    <span className="pd3-chip">{AUTH[p.auth] ?? p.auth}</span>
                    {p.alt_auth && <span className="c2-muted">hoặc {AUTH[p.alt_auth]}</span>}
                    {p.license && <span className="c2-muted">{p.license}</span>}
                    <a href={p.docs} target="_blank" rel="noopener noreferrer">
                      Hướng dẫn ↗
                    </a>
                  </span>
                </span>
                <button
                  className="btn small"
                  onClick={() => setForm({ name: p.name.replace(/ \(.*\)$/, ''), url: p.url, auth: p.auth, transport: p.transport, header_name: p.header_name ?? 'Authorization', preset: p.id, token_hint: p.token_hint, expose_agent: true, expose_mcp: false, token_scope: 'server', share: ['*'], allow_private: false, self_hosted: p.self_hosted })}
                >
                  Thêm
                </button>
              </li>
            ))}
          </ul>
        </SidePanel>
      )}
      {form && (
        <PageSuspense>
          <ServerForm
            agency
            base={BASE}
            initial={form}
            canInternal
            locations={list.data.locations ?? []}
            callbackUrl={presets.data.callback_url}
            onClose={() => setForm(null)}
            onSaved={(s: Json) => {
              setForm(null);
              setAdd(false);
              void list.reload();
              setOpenId(s.id);
            }}
          />
        </PageSuspense>
      )}
      {openId && (
        <PageSuspense>
          <ServerDetail
            agency
            base={BASE}
            id={openId}
            onClose={() => {
              setOpenId(null);
              void list.reload();
            }}
            onEdit={(s: Json) => {
              setOpenId(null);
              setForm({ ...s, secret: '', oauth_client_id: s.oauth.client?.manual ? s.oauth.client.client_id : '', oauth_scope: s.oauth.scope });
            }}
          />
        </PageSuspense>
      )}
    </>
  );
}

