import { useEffect, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { api } from '../api';
import { ownWords, singleBusiness } from '../single-business';
import { Icon } from '../icons';
import { legacyText } from '../i18n/legacy';
import { useSession } from '../session';
import { Slot } from '../slots';
import { act, Check, Field, pressable, Select, useLoad } from '../ui';
import { Chips, RouteTabs, SidePanel, useSettled, when, dayTime } from './agency-parts';
import { LicenseCard } from './LicenseCard';
import { dayMonth, Head } from './parts';
import './system-log.css';

/**
 * Hệ thống & nhật ký of shell v2 (wave 10): how the server is doing (four calm numbers, data volume, the rare tables folded
 * away), the audit log as a five-column table with chips and a detail panel, and the feedback inbox (open reports, wishes,
 * automatic errors) with the support settings folded. Routes agency/system, agency/audit, agency/feedback; the classic tabs
 * under ?view=full. Server: GET /api/admin/metrics, /api/admin/audit, /api/feedback/settings, /api/feedback/admin/items.
 */

type Tab = 'system' | 'audit' | 'feedback';
type Json = Record<string, any>;
const TABS = [
  ['agency/system', 'Hệ thống'],
  ['agency/audit', 'Nhật ký'],
  ['agency/feedback', 'Góp ý'],
] as const;

export function SystemLog({ tab }: { tab: Tab }) {
  return (
    <div className="s2-today ag3 sy3">
      <Head title="Hệ thống & nhật ký">Máy chủ chạy ra sao, ai đã làm gì, mọi người góp ý gì.</Head>
      <RouteTabs label="Hệ thống & nhật ký" tabs={TABS} value={`agency/${tab}`} />
      {tab === 'system' ? <System /> : tab === 'audit' ? <Audit /> : <Feedback />}
    </div>
  );
}

/** A section that stays closed until someone needs it. */
function Fold({ title, line, children, open: start }: { title: string; line?: ReactNode; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(!!start);
  return (
    <section className="sy3-fold">
      <button className="br3-more-h" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>
          <b>{title}</b>
          {line && <small>{line}</small>}
        </span>
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="sy3-fold-body">{children}</div>}
    </section>
  );
}

const num = (v: number) => (v ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 1 });

/* ====================================================================================================================== */
/* Hệ thống                                                                                                               */
/* ====================================================================================================================== */

const ROWS: Record<string, string> = {
  locations: 'Doanh nghiệp',
  contacts: 'Khách',
  opportunities: 'Cơ hội',
  messages: 'Tin nhắn',
  tasks: 'Công việc',
  invoices: 'Hóa đơn',
  workflow_runs: 'Lượt tự động hóa',
};

const uptime = (s: number) => (s >= 86400 ? `${Math.floor(s / 86400)} ngày ${Math.floor((s % 86400) / 3600)} giờ` : s >= 3600 ? `${Math.floor(s / 3600)} giờ ${Math.floor((s % 3600) / 60)} phút` : `${Math.max(1, Math.floor(s / 60))} phút`);
const level = (ms: number, warn: number, bad: number): [string, string] => (ms >= bad ? ['Nguy cấp', 'bad'] : ms >= warn ? ['Cao', 'wait'] : ['Tốt', 'ok']);

function System() {
  const m = useLoad<Json>(() => api.get('/api/admin/metrics'), []);
  useEffect(() => {
    const t = setInterval(() => void m.reload(), 15_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (m.error && !m.data) return <p className="t2-empty">{legacyText(m.error)}</p>;
  if (!m.data) return <div className="ag3-wait" aria-busy="true" />;
  const d = m.data;
  const loop = d.event_loop.last_minute ?? d.event_loop.current;
  const lv = level(loop.p99_ms, 50, 200);
  const p = d.database.pragmas ?? {};
  return (
    <>
      <section className="ag3-sec">
        <div className="sy3-stats">
          <div>
            <small>Độ trễ xử lý (p99)</small>
            <b>{num(loop.p99_ms)} ms</b>
            <span className={`t2-st ${lv[1]}`}>{lv[0]}</span>
          </div>
          <div>
            <small>Bộ nhớ</small>
            <b>{num(d.memory_mb.rss)} MB</b>
            <span className="c2-muted">
              Heap {num(d.memory_mb.heap_used)}/{num(d.memory_mb.heap_total)} MB
            </span>
          </div>
          <div>
            <small>Cơ sở dữ liệu</small>
            <b>{num(d.database.file_mb)} MB</b>
            <span className="c2-muted">WAL {num(d.database.wal_mb)} MB</span>
          </div>
          <div>
            <small>Yêu cầu từ lúc chạy</small>
            <b>{num(d.requests.total)}</b>
            <span className="c2-muted">
              {uptime(d.uptime_s)} · Node {d.node}
            </span>
          </div>
        </div>
        <p className="sy3-rows">
          {Object.entries(d.database.rows as Record<string, number>).map(([k, v]) => (
            <span key={k}>
              {ROWS[k] ?? k} <b>{num(v)}</b>
            </span>
          ))}
        </p>
        <p className="pd3-how">
          Tối đa {num(loop.max_ms)} ms · tải {Math.round(loop.utilization * 100)} %. Yêu cầu trên {d.requests.slow_ms} ms được đếm là chậm – chỉ ghi đường dẫn, không ghi nội dung. Tự làm mới mỗi 15 giây.
        </p>
      </section>
      <section className="ag3-sec sy3-folds">
        <Fold title="Đường dẫn chậm nhất" line={d.requests.top_routes.length ? `${d.requests.top_routes.length} đường dẫn` : 'Chưa có yêu cầu'}>
          {!d.requests.top_routes.length ? (
            <p className="t2-empty">Chưa có yêu cầu.</p>
          ) : (
            <table className="t2-table sy3-t">
              <thead>
                <tr>
                  <th>Đường dẫn</th>
                  <th className="sy3-n">Lượt</th>
                  <th className="sy3-n">TB ms</th>
                  <th className="sy3-n t2-hm">Tối đa ms</th>
                  <th className="sy3-n t2-hm">Chậm</th>
                </tr>
              </thead>
              <tbody>
                {d.requests.top_routes.map((r: Json) => (
                  <tr key={r.route}>
                    <td>
                      <code>{r.route}</code>
                    </td>
                    <td className="sy3-n">{num(r.count)}</td>
                    <td className="sy3-n">
                      <span className={`t2-st ${level(r.avg_ms, 100, 300)[1]}`}>{num(r.avg_ms)}</span>
                    </td>
                    <td className="sy3-n t2-hm">{num(r.max_ms)}</td>
                    <td className="sy3-n t2-hm">{r.slow || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Fold>
        {!!d.requests.slow.length && (
          <Fold title="Yêu cầu chậm gần đây" line={`${Math.min(15, d.requests.slow.length)} lần gần nhất`}>
            <table className="t2-table sy3-t">
              <thead>
                <tr>
                  <th>Lúc</th>
                  <th>Yêu cầu</th>
                  <th className="sy3-n t2-hm">Mã</th>
                  <th className="sy3-n">ms</th>
                </tr>
              </thead>
              <tbody>
                {d.requests.slow.slice(0, 15).map((r: Json, i: number) => (
                  <tr key={i}>
                    <td className="c2-muted">{dayTime(r.at)}</td>
                    <td>
                      <code>
                        {r.method} {r.route}
                      </code>
                    </td>
                    <td className="sy3-n t2-hm">{r.status}</td>
                    <td className="sy3-n">
                      <span className="t2-st bad">{num(r.ms)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Fold>
        )}
        <Fold title="Tác vụ nền" line={d.jobs.length ? `${d.jobs.length} mô-đun` : 'Bộ lập lịch chưa chạy'}>
          {!d.jobs.length ? (
            <p className="t2-empty">Bộ lập lịch chưa chạy lần nào.</p>
          ) : (
            <table className="t2-table sy3-t">
              <thead>
                <tr>
                  <th>Mô-đun</th>
                  <th className="sy3-n">Lượt</th>
                  <th className="sy3-n">TB ms</th>
                  <th className="sy3-n">Tối đa ms</th>
                  <th className="sy3-n t2-hm">Lần cuối ms</th>
                </tr>
              </thead>
              <tbody>
                {d.jobs.map((j: Json) => (
                  <tr key={j.name}>
                    <td>
                      <code>{j.name}</code>
                    </td>
                    <td className="sy3-n">{num(j.runs)}</td>
                    <td className="sy3-n">{num(j.avg_ms)}</td>
                    <td className="sy3-n">
                      <span className={`t2-st ${level(j.max_ms, 500, 2000)[1]}`}>{num(j.max_ms)}</span>
                    </td>
                    <td className="sy3-n t2-hm">{num(j.last_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Fold>
        <Fold title="Truy vấn cơ sở dữ liệu" line={!d.queries.enabled ? 'Đang tắt đo' : d.queries.top.length ? `${d.queries.top.length} mẫu chậm` : 'Không có truy vấn chậm'}>
          {!d.queries.enabled ? (
            <p className="pd3-how">
              Đo truy vấn đang tắt. Đặt <code>PGHL_SLOW_QUERY_MS=50</code> trong môi trường để ghi các truy vấn trên 50 ms (chỉ mẫu, không có giá trị).
            </p>
          ) : !d.queries.top.length ? (
            <p className="t2-empty">Không có truy vấn nào chậm hơn {d.queries.slow_ms} ms.</p>
          ) : (
            <table className="t2-table sy3-t">
              <thead>
                <tr>
                  <th>Truy vấn</th>
                  <th className="sy3-n">Lượt</th>
                  <th className="sy3-n">TB ms</th>
                  <th className="sy3-n t2-hm">Tối đa ms</th>
                </tr>
              </thead>
              <tbody>
                {d.queries.top.map((q: Json) => (
                  <tr key={q.sql}>
                    <td>
                      <code className="sy3-sql">{q.sql}</code>
                    </td>
                    <td className="sy3-n">{num(q.count)}</td>
                    <td className="sy3-n">{num(q.avg_ms)}</td>
                    <td className="sy3-n t2-hm">{num(q.max_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Fold>
        <Fold title="SQLite" line="Cấu hình cơ sở dữ liệu">
          <dl className="ag3-kv">
            {['journal_mode', 'synchronous', 'cache_size', 'temp_store', 'mmap_size']
              .filter((k) => k in p)
              .map((k) => (
                <KV key={k} k={k} v={<code>{String(p[k])}</code>} />
              ))}
          </dl>
        </Fold>
      </section>
      <Slot name="agency.system" />
    </>
  );
}

function KV({ k, v }: { k: string; v: ReactNode }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}

/* ====================================================================================================================== */
/* Nhật ký                                                                                                                */
/* ====================================================================================================================== */

const VIA: [string, string][] = [
  ['', 'Tất cả'],
  ['session', 'Đăng nhập'],
  ['api_key', 'Khóa API'],
  ['agency_key', 'Khóa agency'],
  ['mcp', 'MCP / AI'],
  ['app', 'Ứng dụng'],
  ['public', 'Công khai'],
  ['system', 'Hệ thống'],
];
const viaLabel = (v: string) => ownWords(VIA.find(([k]) => k === v)?.[1] ?? v);

const VERB: Record<string, string> = {
  create: 'Tạo',
  update: 'Sửa',
  delete: 'Xóa',
  remove: 'Gỡ',
  login: 'Đăng nhập',
  logout: 'Đăng xuất',
  send: 'Gửi',
  import: 'Nhập',
  export: 'Xuất',
  test: 'Kiểm tra',
  revoke: 'Thu hồi',
  restore: 'Khôi phục',
  publish: 'Đăng',
  run: 'Chạy',
  invite: 'Mời',
  setup: 'Thiết lập',
};
const THING: Record<string, string> = {
  contacts: 'khách',
  opportunities: 'cơ hội',
  tasks: 'công việc',
  'agency.clients': 'doanh nghiệp',
  locations: 'doanh nghiệp',
  'agency.locations': 'doanh nghiệp',
  'agency.api-keys': 'khóa API agency',
  'api-keys': 'khóa API',
  'ai-connections': 'khóa AI',
  'agency.docs': 'tài liệu',
  'agency.branding': 'thương hiệu',
  'agency.locations.branding': 'thương hiệu doanh nghiệp',
  appearance: 'giao diện',
  'nav.usage': 'lượt mở trang',
  invoices: 'hóa đơn',
  users: 'người dùng',
  workflows: 'tự động hóa',
  messages: 'tin nhắn',
  conversations: 'hội thoại',
  pipelines: 'pipeline',
  calendars: 'lịch',
  appointments: 'lịch hẹn',
  products: 'sản phẩm',
  forms: 'biểu mẫu',
  funnels: 'phễu',
  tickets: 'phiếu hỗ trợ',
  settings: 'cài đặt',
  'feedback.reports': 'báo lỗi',
  'feedback.wishes': 'đề xuất',
  'mcp-servers': 'máy chủ MCP',
  'admin/offsite-backup': 'bản sao lưu',
};
/** "contacts.create" → "Tạo khách"; "export:admin/offsite-backup" → "Xuất bản sao lưu"; unknown ones stay as their code. */
export function actionLabel(a: string): string {
  if (!a) return '—';
  const colon = a.indexOf(':');
  if (colon > 0) {
    const verb = VERB[a.slice(0, colon)];
    const what = a.slice(colon + 1);
    return verb ? `${verb} ${ownWords(THING[what] ?? what)}` : a;
  }
  if (VERB[a]) return VERB[a];
  const dot = a.lastIndexOf('.');
  if (dot < 0) return a;
  const verb = VERB[a.slice(dot + 1)];
  const what = a.slice(0, dot);
  return verb ? `${verb} ${ownWords(THING[what] ?? what.replace(/^agency\./, ''))}` : a;
}

function Audit() {
  const session = useSession();
  const [q, setQ] = useState('');
  const [via, setVia] = useState('');
  const [loc, setLoc] = useState('');
  const [pick, setPick] = useState<Json | null>(null);
  const [more, setMore] = useState<Json[]>([]);
  const [end, setEnd] = useState(false);
  const term = useSettled(q);
  const query = `limit=50&q=${encodeURIComponent(term)}&via=${via}${loc ? `&location_id=${loc}` : ''}`;
  const log = useLoad<Json[]>(() => api.get(`/api/admin/audit?${query}`), [query]);
  const locs = useLoad<Json[]>(() => api.get('/api/locations'), []);
  useEffect(() => {
    setMore([]);
    setEnd(false);
  }, [query]);
  const rows = [...(log.data ?? []), ...more];
  const loadMore = async () => {
    const last = rows[rows.length - 1];
    if (!last) return;
    const next = await act(() => api.get<Json[]>(`/api/admin/audit?${query}&before=${encodeURIComponent(last.at)}`));
    if (!next) return;
    setMore([...more, ...next]);
    if (next.length < 50) setEnd(true);
  };
  return (
    <>
      <section className="ag3-sec">
        <div className="ag3-bar" data-tour="audit-filter">
          <label className="c2-search">
            <Search size={16} aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm trong nhật ký" aria-label="Tìm trong nhật ký" />
          </label>
          <div className="sy3-loc">
            {!singleBusiness() && <Select value={loc} onChange={setLoc} placeholder="Mọi doanh nghiệp" options={(locs.data ?? []).map((l) => [l.id, l.name] as [string, string])} aria="Doanh nghiệp" />}
          </div>
          <span className="ag3-count">{log.data ? `${rows.length}${end || rows.length < 50 ? '' : '+'} mục` : ''}</span>
        </div>
        <Chips label="Đi qua" value={via} onChange={setVia} options={VIA.map(([k, v]): [string, string] => [k, ownWords(v)])} />
        {!log.data ? (
          <div className="ag3-wait" aria-busy="true" />
        ) : !rows.length ? (
          <p className="t2-empty">Không có mục nào khớp.</p>
        ) : (
          <>
            <table className="t2-table sy3-t sy3-audit">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th className="t2-hm">Ai</th>
                  <th>Hành động</th>
                  <th className="t2-hm">Đối tượng</th>
                  <th className="t2-hm">Doanh nghiệp</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e, i) => (
                  <tr key={e.id} className="ag3-row" data-tour={i === 0 ? 'audit-list' : undefined} {...pressable(() => setPick(e))} aria-label={`Chi tiết: ${actionLabel(e.action)}`}>
                    <td className="c2-muted sy3-time">{dayTime(e.at)}</td>
                    <td className="t2-hm sy3-who">{e.actor || viaLabel(e.via)}</td>
                    <td>
                      <span className="ag3-two">
                        <b>{actionLabel(e.action)}</b>
                        <small className="sy3-only-phone">{e.summary || e.actor || ''}</small>
                      </span>
                    </td>
                    <td className="t2-hm sy3-what">{e.summary || '—'}</td>
                    <td className="t2-hm">{e.location ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!end && rows.length >= 50 && (
              <button className="btn secondary sy3-more" onClick={() => void loadMore()}>
                Xem cũ hơn
              </button>
            )}
          </>
        )}
      </section>
      {pick && (
        <SidePanel
          label="Chi tiết nhật ký"
          onClose={() => setPick(null)}
          head={
            <>
              <h2>{actionLabel(pick.action)}</h2>
              <small className="c2-muted">{dayTime(pick.at)}</small>
            </>
          }
        >
          <dl className="ag3-kv">
            <KV k="Lúc" v={`${dayMonth(pick.at)}/${new Date(pick.at).getFullYear()} ${new Date(pick.at).toLocaleTimeString('vi-VN')}`} />
            <KV k="Ai" v={pick.actor || '—'} />
            <KV k="Đi qua" v={viaLabel(pick.via)} />
            <KV k="IP" v={pick.ip || '—'} />
            <KV k="Hành động" v={<code>{pick.action}</code>} />
            <KV k="Đối tượng" v={pick.summary || '—'} />
            {pick.entity_id && <KV k="Mã đối tượng" v={<code>{pick.entity_id}</code>} />}
            {pick.route && <KV k="Yêu cầu" v={<code>{pick.route}</code>} />}
            <KV k="Doanh nghiệp" v={pick.location ?? '—'} />
          </dl>
          {pick.location_id && (
            <div className="ag3-acts">
              <button className="btn secondary" onClick={() => session.switchLocation(pick.location_id, 'dashboard')}>
                Mở doanh nghiệp
              </button>
              <button className="btn secondary" onClick={() => (setLoc(pick.location_id), setPick(null))}>
                Chỉ xem doanh nghiệp này
              </button>
            </div>
          )}
        </SidePanel>
      )}
    </>
  );
}

/* ====================================================================================================================== */
/* Góp ý                                                                                                                  */
/* ====================================================================================================================== */

type FKind = 'reports' | 'auto' | 'wishes';
const FQUERY: Record<FKind, [string, string]> = {
  reports: ['kind=bug,question&state=open&sort=priority', 'Không có báo cáo đang mở.'],
  auto: ['kind=auto&state=open&sort=occurrences', 'Không có lỗi tự động nào đang mở.'],
  wishes: ['kind=wish&state=open&sort=votes', 'Chưa có đề xuất nào.'],
};
const KIND_ICON: Record<string, 'bug' | 'faq' | 'idea' | 'activity'> = { bug: 'bug', question: 'faq', wish: 'idea', auto: 'activity' };
const SEVERITY: Record<string, string> = { gering: 'Nhỏ', mittel: 'Vướng việc', hoch: 'Chặn việc', kritisch: 'Nguy cấp' };
const STATUS_VI: Record<string, string> = { neu: 'Mới', bestaetigt: 'Đã xác nhận', in_arbeit: 'Đang làm', behoben: 'Đã sửa', ausgeliefert: 'Đã phát hành', abgelehnt: 'Từ chối', duplikat: 'Trùng' };
const WISH_VI: Record<string, string> = { idea: 'Ý tưởng', planned: 'Đã lên kế hoạch', in_progress: 'Đang làm', done: 'Xong', declined: 'Từ chối', duplicate: 'Trùng' };
const statusLabel = (r: Json) => (r.kind === 'wish' && WISH_VI[r.status?.board] ? WISH_VI[r.status.board] : STATUS_VI[r.status?.key] ?? legacyText(r.status?.label ?? ''));
const TONE: Record<string, string> = { green: 'ok', yellow: 'wait', blue: 'wait', purple: 'wait', red: 'bad' };

function Feedback() {
  const session = useSession();
  const set = useLoad<Json>(() => api.get('/api/feedback/settings'), []);
  const [kind, setKind] = useState<FKind>('reports');
  const list = useLoad<Json[]>(() => api.get(`/api/feedback/admin/items?${FQUERY[kind][0]}`), [kind]);
  const s = set.data;
  const save = async (p: Json) => {
    const r = await act(() => api.put<Json>('/api/feedback/settings', p), 'Đã lưu');
    if (r) set.setData(r);
  };
  const home = s?.locations?.find((l: Json) => l.id === s.support_location_id);
  return (
    <>
      <section className="ag3-sec">
        <Chips
          label="Loại góp ý"
          value={kind}
          onChange={setKind}
          options={[
            ['reports', 'Báo cáo đang mở', s?.open.bugs],
            ['auto', 'Lỗi tự động', s?.open.auto],
            ['wishes', 'Đề xuất', s?.open.wishes],
          ]}
        />
        {!list.data ? (
          <div className="ag3-wait" aria-busy="true" />
        ) : !list.data.length ? (
          <p className="t2-empty">{FQUERY[kind][1]}</p>
        ) : (
          <table className="t2-table sy3-t">
            <thead>
              <tr>
                <th>Phiếu hỗ trợ</th>
                <th>Trạng thái</th>
                <th className="t2-hm">{kind === 'wishes' ? 'Phiếu bầu' : kind === 'auto' ? 'Số lần' : 'Mức độ'}</th>
                <th className="t2-hm">Người gửi</th>
                <th className="t2-hm">Lần cuối</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((r) => (
                <tr key={r.id} className="ag3-row" {...pressable(() => session.switchLocation(r.location_id, `tickets/${r.ticket_id}`))} aria-label={`Mở phiếu hỗ trợ #${r.number}`}>
                  <td>
                    <span className="sy3-ticket">
                      <Icon name={KIND_ICON[r.kind] ?? 'bug'} size={15} />
                      <span className="ag3-two">
                        <b>{r.title}</b>
                        <small>
                          #{r.number}
                          {r.platform === 'android' ? ' · Android' : ''}
                        </small>
                      </span>
                    </span>
                  </td>
                  <td>
                    <span className={`t2-st ${TONE[r.status?.tone] ?? ''}`}>{statusLabel(r)}</span>
                  </td>
                  <td className="t2-hm">{r.kind === 'wish' ? num(r.votes) : r.kind === 'auto' ? `${num(r.occurrences)} lần` : SEVERITY[r.severity] || '—'}</td>
                  <td className="t2-hm">
                    {r.reporter || (r.kind === 'auto' ? 'Tự động' : '—')}
                    {r.origin ? <small className="c2-muted"> · {r.origin}</small> : null}
                  </td>
                  <td className="t2-hm c2-muted">{when(r.last_seen_at || r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {s && (
        <section className="ag3-sec sy3-folds" data-tour="agency-feedback-settings">
          <Fold title="Nơi nhận phiếu hỗ trợ" line={home ? `${home.name} · pipeline “Lỗi & Đề xuất”` : `Tự tạo “${session.branding.name} Support” khi có báo cáo đầu tiên`}>
            <p className="pd3-how">Mọi báo lỗi, câu hỏi, đề xuất và lỗi tự ghi nhận vào doanh nghiệp này thành phiếu hỗ trợ. Người báo thành liên hệ ở đó nhưng không có quyền truy cập.</p>
            <div className="sy3-home">
              <Field label="Doanh nghiệp">
                <Select value={s.support_location_id ?? ''} onChange={(v) => void save({ support_location_id: v })} placeholder={`Tự động: tạo “${session.branding.name} Support”`} options={s.locations.map((l: Json) => [l.id, l.name] as [string, string])} />
              </Field>
              {s.support_location_id ? (
                <button className="btn secondary" onClick={() => session.switchLocation(s.support_location_id, 'tickets')}>
                  Mở phiếu hỗ trợ
                </button>
              ) : (
                <button className="btn" onClick={async () => (await act(() => api.post('/api/feedback/settings/setup'), 'Đã thiết lập')) && void set.reload()}>
                  Thiết lập ngay
                </button>
              )}
            </div>
            <Check checked={!!s.capture_server} onChange={(v) => void save({ capture_server: v })} label="Tự ghi lỗi máy chủ bất ngờ (5xx) thành phiếu hỗ trợ – kèm stack, đường dẫn, mã yêu cầu; không kèm nội dung" />
            <Check checked={!!s.capture_client} onChange={(v) => void save({ capture_client: v })} label="Nhận lỗi từ trình duyệt và ứng dụng (mỗi người tự chọn; admin mặc định bật)" />
          </Fold>
          <p className="pd3-foot">
            Claude/Codex phân loại qua MCP: <code>ghl_list_bug_reports</code>, <code>ghl_get_bug_report</code>, <code>ghl_update_bug_report</code>, <code>ghl_list_wishes</code>, <code>ghl_update_wish</code>.
          </p>
        </section>
      )}
      <section className="ag3-sec">
        <LicenseCard />
      </section>
    </>
  );
}
