import { useEffect, useMemo, useState } from 'react';
import { Copy, ExternalLink, Inbox, Pin, Search } from 'lucide-react';
import { api } from '../api';
import { Icon, type IconName } from '../icons';
import { useOpenProject } from '../nav';
import { PARTNER_HINT, refreshReferrals } from '../referrals';
import { useSession } from '../session';
import { act, confirmAsk, Field, Input, pressable, Select, toast, useLoad } from '../ui';
import { Mark } from './AgencyHome';
import { Chips, RouteTabs, SidePanel, when } from './agency-parts';
import { dayMonth, Head } from './parts';
import './partner-docs.css';

/**
 * Đối tác & tài liệu of shell v2 (wave 10): the partner links ("Tạo tài khoản ↗" links of every provider, their source and
 * clicks) as a calm list with copy buttons and a panel per provider; the agency's documents (Claude artifacts, reports, links)
 * as a slim list beside a reading column, the inbox of unfiled ones first. Routes agency/partner-links and agency/docs;
 * the classic tabs under ?view=full. Server: server/modules/referrals.ts, server/modules/docs.ts.
 */

type Tab = 'partner-links' | 'docs';
const TABS = [
  ['agency/partner-links', 'Link đối tác'],
  ['agency/docs', 'Tài liệu'],
] as const;

export function PartnerDocs({ tab }: { tab: Tab }) {
  return (
    <div className="s2-today ag3 pd3">
      <Head title="Đối tác & tài liệu">Link giới thiệu của các dịch vụ và tài liệu dùng chung.</Head>
      <RouteTabs label="Đối tác & tài liệu" tabs={TABS} value={`agency/${tab}`} />
      {tab === 'partner-links' ? <Partners /> : <Docs />}
    </div>
  );
}

/* ====================================================================================================================== */
/* Link đối tác                                                                                                           */
/* ====================================================================================================================== */

interface Row {
  id: string;
  name: string;
  category: string;
  signup: string | null;
  default_url: string | null;
  env_url: string | null;
  override: string | null;
  url: string | null;
  is_referral: boolean;
  source: 'agency' | 'env' | 'default' | 'signup' | null;
  go: string | null;
  clicks: number;
  partner_clicks: number;
  last_click_on: string | null;
}
interface Overview {
  enabled: boolean;
  disabled_by_env: boolean;
  env_set: boolean;
  env_invalid: boolean;
  categories: string[];
  total_clicks: number;
  providers: Row[];
}

const SOURCE: Record<string, string> = { agency: 'Link riêng', env: 'Máy chủ (PGHL_REFERRALS)', default: 'Link đối tác AI Funnel', signup: 'Trang đăng ký' };
const host = (u: string) => {
  try {
    const x = new URL(u);
    return `${x.host}${x.pathname === '/' ? '' : x.pathname}`;
  } catch {
    return u;
  }
};
/** What applies when there is no own link: env first, then the maintainer default, then the sign-up page. */
const fallback = (r: Row): [string, string | null] =>
  r.env_url !== null ? (r.env_url ? ['PGHL_REFERRALS', r.env_url] : ['Trang đăng ký (PGHL_REFERRALS)', null]) : r.default_url ? ['Link đối tác AI Funnel', r.default_url] : r.signup ? ['Trang đăng ký, không có link đối tác', r.signup] : ['Chưa biết link', null];

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Đã sao chép');
  } catch {
    toast('Không sao chép được');
  }
}

function Partners() {
  const s = useLoad<Overview>(() => api.get('/api/agency/referrals'), []);
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Row | null>(null);
  const [limit, setLimit] = useState(30);
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (s.data?.providers ?? []).filter((p) => (!cat || p.category === cat) && (!term || `${p.name} ${p.id} ${p.category}`.toLowerCase().includes(term)));
  }, [s.data, cat, q]);
  if (s.error) return <p className="t2-empty">{s.error}</p>;
  if (!s.data) return <div className="ag3-wait" aria-busy="true" />;
  const v = s.data;
  const active = v.enabled && !v.disabled_by_env;
  const partners = v.providers.filter((p) => p.is_referral).length;
  const put = async (body: Record<string, unknown>, ok: string) => {
    const r = await act(() => api.put<Overview>('/api/agency/referrals', body), ok);
    if (r) {
      s.setData(r);
      void refreshReferrals();
    }
    return r;
  };
  const saved = Object.fromEntries(v.providers.filter((p) => p.override !== null).map((p) => [p.id, p.override!]));
  const resetClicks = async () => {
    if (!confirmAsk('Đặt mọi bộ đếm lượt bấm về 0?')) return;
    const r = await act(() => api.del<Overview>('/api/agency/referrals/clicks'), 'Đã đặt lại bộ đếm');
    if (r) s.setData(r);
  };
  return (
    <section className="ag3-sec">
      <div className="pd3-sum">
        <label className="pd3-switch" data-tour="partner-links-toggle">
          <input type="checkbox" role="switch" checked={v.enabled} onChange={(e) => void put({ enabled: e.target.checked }, e.target.checked ? 'Đã bật link đối tác' : 'Chỉ dùng link đăng ký thường')} />
          <span>
            <b>Dùng link đối tác</b>
            <small>{active ? `${partners}/${v.providers.length} nhà cung cấp có link đối tác` : 'Đang tắt – mọi nơi dùng trang đăng ký thường'}</small>
          </span>
        </label>
        <span className="pd3-total">
          <b>{v.total_clicks}</b>
          <small>lượt bấm</small>
        </span>
        <button className="btn ghost small" disabled={!v.total_clicks} onClick={() => void resetClicks()}>
          Đặt lại bộ đếm
        </button>
      </div>
      {v.disabled_by_env && (
        <p className="pd3-warn">
          Máy chủ đặt <code>PGHL_REFERRALS_DISABLED=1</code> – chỉ hiện link đăng ký thường, dù ở đây chọn gì.
        </p>
      )}
      {v.env_invalid && (
        <p className="pd3-warn">
          <code>PGHL_REFERRALS</code> không phải JSON hợp lệ nên bị bỏ qua.
        </p>
      )}
      <details className="pd3-how" data-tour="partner-links">
        <summary>Link đối tác hoạt động thế nào?</summary>
        <p>
          Chỗ nào hỏi khóa hay tài khoản của một nhà cung cấp đều có link “Tạo tài khoản ↗”. Có link đối tác thì link đi qua chương trình đối tác và có nhãn “Link đối tác”; với bạn và khách không có gì thay đổi. Nhãn giải thích: “{PARTNER_HINT}”
        </p>
        <p>
          Chỉ đếm lượt bấm theo nhà cung cấp qua <code>/go/…</code>, không lưu người, IP hay trình duyệt. Tắt cho cả máy chủ: <code>PGHL_REFERRALS_DISABLED=1</code>; link riêng qua môi trường: <code>PGHL_REFERRALS</code> (JSON). Hướng dẫn: <code>docs/referrals.md</code>.
        </p>
      </details>
      <div className="ag3-bar" data-tour="partner-links-filter">
        <label className="c2-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => (setQ(e.target.value), setLimit(30))} placeholder="Tìm nhà cung cấp" aria-label="Tìm nhà cung cấp" />
        </label>
      </div>
      <Chips label="Nhóm" value={cat} onChange={(c) => (setCat(c), setLimit(30))} options={[['', 'Tất cả'], ...v.categories.map((c) => [c, c] as [string, string])]} />
      {shown.length ? (
        <table className="t2-table ag3-table pd3-table">
          <thead>
            <tr>
              <th>Nhà cung cấp</th>
              <th className="t2-hm">Đích hiện tại</th>
              <th className="num">Lượt bấm</th>
              <th className="t2-hm">Lần cuối</th>
              <th>
                <span className="sr-only">Sao chép</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, limit).map((r, i) => {
              const link = r.go ? `${location.origin}${r.go}` : r.url;
              return (
                <tr key={r.id} className="ag3-row" data-tour={i === 0 ? 'partner-links-table' : undefined} data-tour-holds={i === 0 && !pick ? 'partner-links-save' : undefined} {...pressable(() => setPick(r))} aria-label={`Chi tiết ${r.name}`}>
                  <td>
                    <span className="ag3-two">
                      <b>{r.name}</b>
                      <small>{r.category}</small>
                    </span>
                  </td>
                  <td className="t2-hm">
                    {r.url ? (
                      <span className="ag3-two">
                        {r.is_referral ? <span className="pd3-chip">Link đối tác</span> : <span className="c2-muted">{SOURCE[r.source ?? 'signup']}</span>}
                        <small>{host(r.url)}</small>
                      </span>
                    ) : (
                      <span className="c2-muted">Không có link</span>
                    )}
                  </td>
                  <td className="num">
                    <span className="ag3-two">
                      <b>{r.clicks}</b>
                      {r.partner_clicks > 0 && <small>{r.partner_clicks} qua đối tác</small>}
                    </span>
                  </td>
                  <td className="t2-hm c2-muted">{r.last_click_on ? dayMonth(r.last_click_on) : '—'}</td>
                  <td className="pd3-copy">
                    {link && (
                      <button
                        className="icon-btn"
                        aria-label={`Sao chép link ${r.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void copy(link);
                        }}
                      >
                        <Copy size={15} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">Không có nhà cung cấp nào khớp.</p>
      )}
      {shown.length > limit && (
        <p className="c2-more">
          <button className="btn ghost small" onClick={() => setLimit(limit + 30)}>
            Xem thêm – còn {shown.length - limit} nhà cung cấp
          </button>
        </p>
      )}
      {pick && (
        <PartnerPanel
          r={v.providers.find((p) => p.id === pick.id) ?? pick}
          onClose={() => setPick(null)}
          onSave={async (value) => {
            const links = { ...saved };
            if (value === null) delete links[pick.id];
            else links[pick.id] = value;
            if (await put({ links }, 'Đã lưu link đối tác')) setPick(null);
          }}
        />
      )}
    </section>
  );
}

function PartnerPanel({ r, onClose, onSave }: { r: Row; onClose: () => void; onSave: (v: string | null) => void }) {
  const [own, setOwn] = useState(r.override ?? '');
  const [plain, setPlain] = useState(r.override === '');
  const [label, def] = fallback(r);
  const value = plain ? '' : own.trim() ? own.trim() : null;
  const link = r.go ? `${location.origin}${r.go}` : r.url;
  return (
    <SidePanel
      label={r.name}
      onClose={onClose}
      head={
        <>
          <h2>{r.name}</h2>
          <small>{r.category}</small>
        </>
      }
    >
      <dl className="ag3-kv">
        <dt>Đích hiện tại</dt>
        <dd>{r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer">{host(r.url)}</a> : 'Không có link'}</dd>
        <dt>Nguồn</dt>
        <dd>{r.is_referral ? <span className="pd3-chip">Link đối tác</span> : SOURCE[r.source ?? 'signup']}</dd>
        <dt>Mặc định</dt>
        <dd>
          {def ? <a href={def} target="_blank" rel="noopener noreferrer">{host(def)}</a> : null} <span className="c2-muted">{label}</span>
        </dd>
        <dt>Lượt bấm</dt>
        <dd>
          {r.clicks}
          {r.partner_clicks > 0 ? `, ${r.partner_clicks} qua đối tác` : ''}
          {r.last_click_on ? ` · lần cuối ${dayMonth(r.last_click_on)}` : ''}
        </dd>
      </dl>
      {link && (
        <div className="pd3-link">
          <code>{link}</code>
          <button className="btn secondary small" onClick={() => void copy(link)}>
            <Copy size={14} aria-hidden="true" /> Sao chép
          </button>
        </div>
      )}
      <div>
        <Field label="Link riêng của bạn" hint="Để trống thì dùng mặc định.">
          <Input value={own} onChange={setOwn} placeholder="https://…" disabled={plain} />
        </Field>
        <label className="pd3-check">
          <input type="checkbox" checked={plain} onChange={(e) => setPlain(e.target.checked)} />
          Không dùng link đối tác cho nhà cung cấp này
        </label>
      </div>
      <div className="ag3-acts">
        <button className="btn" data-tour="partner-links-save" onClick={() => onSave(value)}>
          Lưu
        </button>
        <button className="btn ghost" onClick={onClose}>
          Hủy
        </button>
      </div>
    </SidePanel>
  );
}

/* ====================================================================================================================== */
/* Tài liệu                                                                                                               */
/* ====================================================================================================================== */

interface Doc {
  id: string;
  title: string;
  url: string;
  kind: string;
  source: string;
  session_url?: string | null;
  summary: string;
  pinned: number;
  location_id: string | null;
  project?: string | null;
  updated_at: string;
}

const KIND: Record<string, [IconName, string]> = {
  artifact: ['artifact', 'Artifact'],
  report: ['doc', 'Báo cáo'],
  doc: ['doc', 'Tài liệu'],
  session: ['claude', 'Phiên Claude'],
  link: ['link', 'Link'],
};
const kindOf = (d: Doc): [IconName, string] => {
  const codex = d.source === 'Codex' || /chatgpt\.com\/codex/.test(d.url);
  const [icon, label] = KIND[d.kind] ?? KIND.link;
  return codex ? ['codex', d.kind === 'session' ? 'Việc Codex' : label] : [icon, label];
};
/** Kind of a link pasted by hand: Claude artifacts, ChatGPT canvases and Codex tasks are recognised. */
const kindOfUrl = (url: string) => (/claude\.ai\/artifact/.test(url) || /chatgpt\.com\/canvas/.test(url) ? 'artifact' : /chatgpt\.com\/codex/.test(url) ? 'session' : 'link');

function useNarrow() {
  const [n, setN] = useState(() => matchMedia('(max-width: 899.98px)').matches);
  useEffect(() => {
    const m = matchMedia('(max-width: 899.98px)');
    const on = () => setN(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return n;
}

function Docs() {
  const session = useSession();
  const narrow = useNarrow();
  const docs = useLoad<Doc[]>(() => api.get('/api/agency/docs'), []);
  const [q, setQ] = useState('');
  const [loc, setLoc] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [add, setAdd] = useState(false);
  if (!docs.data) return <div className="ag3-wait" aria-busy="true" />;
  const all = docs.data;
  const term = q.trim().toLowerCase();
  const match = (d: Doc) => !term || `${d.title} ${d.summary} ${d.project ?? ''}`.toLowerCase().includes(term);
  const inbox = all.filter((d) => !d.location_id && match(d));
  const counts = new Map<string, number>();
  for (const d of all) if (d.location_id) counts.set(d.location_id, (counts.get(d.location_id) ?? 0) + 1);
  const chips: [string, string, number?][] = [['', 'Tất cả', all.length], ...(all.some((d) => !d.location_id) ? [['inbox', 'Chưa xếp', all.filter((d) => !d.location_id).length] as [string, string, number]] : []), ...session.locations.filter((l) => counts.has(l.id)).map((l) => [l.id, l.name, counts.get(l.id)] as [string, string, number])];
  const filed = all.filter((d) => d.location_id && match(d) && (!loc || loc === d.location_id));
  const groups = new Map<string, Doc[]>();
  for (const d of filed) groups.set(d.location_id!, [...(groups.get(d.location_id!) ?? []), d]);
  const pick = all.find((d) => d.id === sel) ?? null;
  const order = new Map(session.locations.map((l, i) => [l.id, i]));
  const changed = (d?: Doc | null) => {
    if (d) docs.setData(all.map((x) => (x.id === d.id ? { ...x, ...d } : x)));
    else void docs.reload();
  };
  const row = (d: Doc) => {
    const [icon, label] = kindOf(d);
    return (
      <li key={d.id}>
        <button className={`pd3-doc${sel === d.id ? ' on' : ''}`} onClick={() => setSel(d.id)} aria-current={sel === d.id ? 'true' : undefined}>
          <Icon name={icon} size={16} />
          <span className="ag3-two">
            <b>
              {d.pinned ? <Pin size={12} aria-label="Đã ghim" /> : null} {d.title}
            </b>
            <small>
              {label}
              {d.source ? ` · ${d.source}` : ''} · {when(d.updated_at)}
            </small>
          </span>
        </button>
      </li>
    );
  };
  return (
    <section className="ag3-sec">
      <div className="ag3-bar pd3-dbar">
        <label className="c2-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tên, doanh nghiệp" aria-label="Tìm tài liệu" />
        </label>
        <button className="btn" onClick={() => setAdd(true)}>
          Thêm tài liệu
        </button>
      </div>
      {chips.length > 2 && <Chips label="Doanh nghiệp" value={loc} onChange={setLoc} options={chips} />}
      <div className="pd3-split">
        <nav className="pd3-list" aria-label="Tài liệu">
          {inbox.length > 0 && (!loc || loc === 'inbox') && (
            <div className="pd3-group">
              <h3>
                <Inbox size={14} aria-hidden="true" /> Chưa xếp <span>{inbox.length}</span>
              </h3>
              <ul>{inbox.map(row)}</ul>
            </div>
          )}
          {loc !== 'inbox' &&
            [...groups.entries()].map(([id, list]) => (
              <div key={id} className="pd3-group">
                <h3>
                  <Mark name={list[0].project ?? ''} i={order.get(id) ?? 0} /> {list[0].project} <span>{list.length}</span>
                </h3>
                <ul>{list.map(row)}</ul>
              </div>
            ))}
          {!inbox.length && !groups.size && <p className="t2-empty">Không có tài liệu nào.</p>}
        </nav>
        {!narrow && (
          <div className="pd3-read">
            {pick ? (
              <DocView d={pick} onChanged={changed} onGone={() => (setSel(null), changed())} />
            ) : (
              <p className="pd3-hint">Chọn một tài liệu để xem. Artifact của Claude, canvas ChatGPT và việc Codex tự vào “Chưa xếp”.</p>
            )}
          </div>
        )}
      </div>
      {narrow && pick && (
        <SidePanel label={pick.title} onClose={() => setSel(null)} head={<h2>{pick.title}</h2>}>
          <DocView d={pick} bare onChanged={changed} onGone={() => (setSel(null), changed())} />
        </SidePanel>
      )}
      {add && <AddDoc onClose={() => setAdd(false)} onDone={() => (setAdd(false), changed())} />}
    </section>
  );
}

function DocView({ d, bare, onChanged, onGone }: { d: Doc; bare?: boolean; onChanged: (d?: Doc | null) => void; onGone: () => void }) {
  const session = useSession();
  const open = useOpenProject();
  const [icon, label] = kindOf(d);
  const patch = async (body: Record<string, unknown>, ok: string) => {
    const r = await act(() => api.patch<Doc>(`/api/agency/docs/${d.id}`, body), ok);
    if (r) onChanged({ ...d, ...r });
  };
  const remove = async () => {
    if (!confirmAsk(`Xóa “${d.title}” khỏi danh sách? Bản gốc ở ${host(d.url)} không bị ảnh hưởng.`)) return;
    if (await act(() => api.del(`/api/agency/docs/${d.id}`), 'Đã xóa')) onGone();
  };
  return (
    <article className="pd3-view">
      {!bare && (
        <header>
          <span className="pd3-kind">
            <Icon name={icon} size={14} /> {label}
          </span>
          <h2>{d.title}</h2>
        </header>
      )}
      <dl className="ag3-kv">
        {bare && (
          <>
            <dt>Loại</dt>
            <dd>{label}</dd>
          </>
        )}
        <dt>Nguồn</dt>
        <dd>{d.source || '—'}</dd>
        <dt>Cập nhật</dt>
        <dd>{when(d.updated_at)}</dd>
        <dt>Địa chỉ</dt>
        <dd>
          <a href={d.url} target="_blank" rel="noreferrer">
            {host(d.url)}
          </a>
        </dd>
      </dl>
      {d.summary && <p className="pd3-summary">{d.summary}</p>}
      <div className="ag3-acts">
        <a className="btn" href={d.url} target="_blank" rel="noreferrer">
          <ExternalLink size={14} aria-hidden="true" /> Mở
        </a>
        {d.session_url && (
          <a className="btn secondary" href={d.session_url} target="_blank" rel="noreferrer">
            Mở phiên
          </a>
        )}
        <button className="btn secondary" onClick={() => void patch({ pinned: !d.pinned }, d.pinned ? 'Đã bỏ ghim' : 'Đã ghim')}>
          {d.pinned ? 'Bỏ ghim' : 'Ghim'}
        </button>
      </div>
      <Field label="Thuộc doanh nghiệp">
        <Select value={d.location_id ?? ''} onChange={(v) => void patch({ location_id: v }, v ? 'Đã xếp vào doanh nghiệp' : 'Đã chuyển về Chưa xếp')} options={[['', 'Chưa xếp'], ...session.locations.map((l) => [l.id, l.name] as [string, string])]} />
      </Field>
      <div className="ag3-acts pd3-foot">
        {d.location_id && (
          <button className="btn ghost" onClick={() => open(d.location_id!, 'project')}>
            Vào doanh nghiệp
          </button>
        )}
        <button className="btn ghost" onClick={() => void remove()}>
          Xóa khỏi danh sách
        </button>
      </div>
    </article>
  );
}

function AddDoc({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const session = useSession();
  const [f, setF] = useState({ title: '', url: '', location_id: '' });
  const ok = /^https?:\/\/\S+$/.test(f.url.trim());
  const save = async () => {
    const url = f.url.trim();
    if (await act(() => api.post('/api/agency/docs', { docs: [{ title: f.title.trim() || host(url), url, kind: kindOfUrl(url), location_id: f.location_id || null }], force: true }), 'Đã thêm tài liệu')) onDone();
  };
  return (
    <SidePanel
      label="Thêm tài liệu"
      onClose={onClose}
      head={
        <>
          <h2>Thêm tài liệu</h2>
          <small>Link Claude, ChatGPT, Google Docs …</small>
        </>
      }
    >
      <div>
        <Field label="Link">
          <Input value={f.url} onChange={(url) => setF({ ...f, url })} placeholder="https://claude.ai/…" autoFocus />
        </Field>
        <Field label="Tên">
          <Input value={f.title} onChange={(title) => setF({ ...f, title })} placeholder="Để trống thì dùng địa chỉ" />
        </Field>
        <Field label="Doanh nghiệp">
          <Select value={f.location_id} onChange={(location_id) => setF({ ...f, location_id })} options={[['', 'Chưa xếp'], ...session.locations.map((l) => [l.id, l.name] as [string, string])]} />
        </Field>
      </div>
      <div className="ag3-acts">
        <button className="btn" disabled={!ok} onClick={() => void save()}>
          Thêm
        </button>
        <button className="btn ghost" onClick={onClose}>
          Hủy
        </button>
      </div>
    </SidePanel>
  );
}
