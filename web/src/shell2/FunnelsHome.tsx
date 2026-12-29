import { Suspense, useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { api } from '../api';
import { Icon } from '../icons';
import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { act, BASE, confirmDialog, Field, Input, Modal, navigate, pressable, Select, Spinner, toast, useLoad } from '../ui';
import { DOMAIN_STATE, hostOf, huesOf, kindCounts, KINDS, rateText, shownFunnels, SORTS, STARTS, type FunnelRow, type FunnelStats, type Kind, type Sort } from './funnels-model';
import './funnels.css';

// The template gallery and "Tạo bằng AI" are the classic site parts (web/src/pages/site), loaded as their own chunks.
const { TemplateGallery } = lazyPages(() => import('../pages/site/Templates'), 'TemplateGallery');
const { SiteAiCreate } = lazyPages(() => import('../pages/site/AiCreate'), 'SiteAiCreate');

/**
 * Phễu & website in the new frame: one sentence, Tất cả / Phễu / Website with search and order, then a card per site with a
 * preview of its start page, published or draft, visitors and conversion of the last 30 days. "+ Phễu" starts from a template,
 * blank (name, kind, start pages) or with the AI. Rare actions of a site sit in its ⋯ (open, statistics, domain, duplicate, copy
 * to another sub-account, CSV, delete). A card opens the editor (pages/Funnels.tsx FunnelEditor); the classic list stays under
 * funnels?view=full. Data: GET /api/funnels (with `cover`), /api/funnel-analytics?days=30, /api/site-ai/drafts.
 */

const num = (n: number) => n.toLocaleString('vi-VN');

/** Closes a pop-up on a click outside and on Esc. */
function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', off);
    window.addEventListener('keydown', esc);
    return () => (document.removeEventListener('mousedown', off), window.removeEventListener('keydown', esc));
  }, [open, close]);
  return ref;
}

type Start = 'template' | 'blank' | 'ai';

/** "+ Phễu": from a template, blank or made by the AI. */
function NewMenu({ onPick }: { onPick: (w: Start) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const pick = (w: Start) => (setOpen(false), onPick(w));
  return (
    <div className="fh-new" ref={ref}>
      <button className="btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} data-tour="funnels-new" data-tour-holds={open ? undefined : 'funnels-templates funnels-ai funnel-name funnel-template'}>
        <Icon name="plus" size={15} /> Phễu
      </button>
      {open && (
        <div className="fh-pop fh-newpop" role="menu">
          <button role="menuitem" onClick={() => pick('template')} data-tour="funnels-templates">
            <Icon name="website" size={18} />
            <span>
              <b>Từ mẫu</b>
              <small>Chọn trong thư viện mẫu theo ngành</small>
            </span>
          </button>
          <button role="menuitem" data-tour-holds="funnel-name funnel-template" onClick={() => pick('blank')}>
            <Icon name="plus" size={18} />
            <span>
              <b>Trống</b>
              <small>Đặt tên, chọn phễu hay website</small>
            </span>
          </button>
          <button role="menuitem" className="fh-ai" onClick={() => pick('ai')} data-tour="funnels-ai">
            <Icon name="ai" size={18} />
            <span>
              <b>Tạo bằng AI</b>
              <small>Kể về việc kinh doanh, AI dựng trang và chữ</small>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

/** The ⋯ of a card: the rare actions. */
function CardMenu({ row, others, onCopyTo, onChanged }: { row: FunnelRow; others: number; onCopyTo: () => void; onChanged: () => void }) {
  const session = useSession();
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const go = (fn: () => void) => () => (setOpen(false), fn());
  const csv = `/api/funnels/${row.id}/analytics.csv?locationId=${encodeURIComponent(session.locationId ?? '')}`;
  return (
    <div className="fh-more" ref={ref} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button className="icon-btn" aria-label={`Thao tác với ${row.name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreHorizontal size={18} />
      </button>
      {open && (
        <div className="fh-pop fh-menu" role="menu">
          <a role="menuitem" href={row.url} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
            Mở trang
          </a>
          <button role="menuitem" onClick={go(() => navigate(`funnels/${row.id}?tab=stats`))}>
            Thống kê
          </button>
          <button role="menuitem" onClick={go(() => navigate(`funnels/${row.id}?tab=settings`))}>
            {row.domain ? 'Tên miền & cài đặt' : 'Gắn tên miền'}
          </button>
          <button
            role="menuitem"
            onClick={go(async () => {
              const r = await act(() => api.post<{ funnels: { id: string }[] }>(`/api/funnels/${row.id}/copy`, {}));
              const copy = r?.funnels?.[0];
              if (!copy) return;
              await api.patch(`/api/funnels/${copy.id}`, { name: `${row.name} (bản sao)` }).catch(() => undefined);
              toast(`Đã nhân bản “${row.name}”`);
              onChanged();
            })}
          >
            Nhân bản
          </button>
          {others > 0 && (
            <button role="menuitem" onClick={go(onCopyTo)}>
              Sao chép sang khách khác…
            </button>
          )}
          <a role="menuitem" href={csv} download onClick={() => setOpen(false)}>
            Xuất số liệu CSV
          </a>
          <button
            role="menuitem"
            className="fh-del"
            onClick={go(async () => {
              if (!(await confirmDialog(`Xóa “${row.name}” cùng ${num(row.pages)} trang? Không khôi phục được.`, { confirm: 'Xóa', danger: true }))) return;
              if (await act(() => api.del(`/api/funnels/${row.id}`), 'Đã xóa')) onChanged();
            })}
          >
            Xóa
          </button>
        </div>
      )}
    </div>
  );
}

/** The start page in small: its picture, or its heading and button on a shade of the accent. */
function Preview({ row, hue }: { row: FunnelRow; hue: number }) {
  const c = row.cover ?? {};
  const [bad, setBad] = useState(false);
  return (
    <div className={`fh-prev fh-h${hue}`} aria-hidden="true">
      <span className="fh-chrome">
        <i />
        <i />
        <i />
        <em>{hostOf(row)}</em>
      </span>
      {c.image && !bad ? (
        <img src={c.image} alt="" loading="lazy" onError={() => setBad(true)} />
      ) : (
        <span className="fh-hero">
          <b>{c.title || row.name}</b>
          {c.sub && <small>{c.sub}</small>}
          {c.button && <span className="fh-cta">{c.button}</span>}
        </span>
      )}
    </div>
  );
}

function Card({ row, hue, stats, draft, others, onCopyTo, onChanged }: { row: FunnelRow; hue: number; stats?: FunnelStats; draft: boolean; others: number; onCopyTo: () => void; onChanged: () => void }) {
  const dom = row.domain && row.domain_status ? DOMAIN_STATE[row.domain_status.status] : undefined;
  return (
    <article
      className="fh-card"
      aria-label={row.name}
      {...pressable((e) => {
        if ((e.target as HTMLElement).closest('button, a, .fh-more')) return;
        if ('metaKey' in e && (e.metaKey || e.ctrlKey)) return void window.open(`${BASE}/funnels/${row.id}`, '_blank');
        navigate(`funnels/${row.id}`);
      })}
    >
      <Preview row={row} hue={hue} />
      <div className="fh-body">
        <div className="fh-top">
          <h2>{row.name}</h2>
          <CardMenu row={row} others={others} onCopyTo={onCopyTo} onChanged={onChanged} />
        </div>
        <p className="fh-meta">
          <span className={`fh-pill ${draft ? 'wait' : 'ok'}`}>{draft ? 'Nháp' : 'Đã xuất bản'}</span>
          <span>{row.kind === 'website' ? 'Website' : 'Phễu'}</span>
          <span className="num">{num(row.pages)} trang</span>
          {dom && (
            <span className={`fh-dom ${dom[1]}`} title={row.domain_status?.message ?? row.domain ?? ''}>
              {dom[0]}
            </span>
          )}
        </p>
        <p className="fh-stats">
          <span>
            <b className="num">{stats ? num(stats.visitors) : '—'}</b> khách
          </span>
          <span>
            <b className="num">{rateText(stats)}</b> chuyển đổi
          </span>
        </p>
      </div>
    </article>
  );
}

/** "Trống": name, funnel or website, start pages. */
function BlankModal({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ name: '', kind: 'funnel', template: 'leadmagnet' });
  const create = async () => {
    const r = await act(() => api.post<{ id: string }>('/api/funnels', { ...f, name: f.name.trim() || (f.kind === 'website' ? 'Website mới' : 'Phễu mới') }));
    if (r) (toast('Đã tạo'), navigate(`funnels/${r.id}`));
  };
  return (
    <Modal
      title="Phễu / website mới"
      onClose={onClose}
      footer={
        <button className="btn" onClick={() => void create()}>
          Tạo
        </button>
      }
    >
      <Field label="Tên" tour="funnel-name">
        <Input value={f.name} onChange={(v) => setF({ ...f, name: v })} placeholder="Ví dụ: Webinar tháng 3" autoFocus />
      </Field>
      <Field label="Loại" tour="funnel-kind">
        <Select
          value={f.kind}
          onChange={(v) => setF({ ...f, kind: v, template: v === 'website' ? 'website' : 'leadmagnet' })}
          options={[
            ['funnel', 'Phễu'],
            ['website', 'Website'],
          ]}
        />
      </Field>
      <Field label="Trang khởi đầu" tour="funnel-template">
        <Select value={f.template} onChange={(v) => setF({ ...f, template: v })} options={STARTS} />
      </Field>
    </Modal>
  );
}

/** Copy a site (with its forms and calendars) into another sub-account. */
function CopyModal({ row, onClose }: { row: FunnelRow; onClose: () => void }) {
  const session = useSession();
  const others = session.locations.filter((l) => l.id !== session.locationId);
  const [to, setTo] = useState(others[0]?.id ?? '');
  const copy = async () => {
    const r = await act(() => api.post<{ forms: unknown[]; calendars: unknown[] }>(`/api/funnels/${row.id}/copy`, { location_id: to }));
    if (!r) return;
    toast(`Đã sao chép sang ${others.find((l) => l.id === to)?.name ?? ''} (kèm ${num(r.forms.length)} biểu mẫu, ${num(r.calendars.length)} lịch)`);
    onClose();
  };
  return (
    <Modal
      title={`Sao chép “${row.name}”`}
      onClose={onClose}
      footer={
        <button className="btn" disabled={!to} onClick={() => void copy()}>
          Sao chép
        </button>
      }
    >
      <Field label="Sang khách hàng">
        <Select value={to} onChange={setTo} options={others.map((l) => [l.id, l.name] as [string, string])} />
      </Field>
    </Modal>
  );
}

export function FunnelsHome() {
  const session = useSession();
  const list = useLoad<FunnelRow[]>(() => api.get('/api/funnels'), []);
  const stats = useLoad<{ funnels: (FunnelStats & { id: string })[] }>(() => api.get('/api/funnel-analytics?days=30'), []);
  const drafts = useLoad<{ funnel_id: string }[]>(() => api.get<{ funnel_id: string }[]>('/api/site-ai/drafts').catch(() => []), []);
  const [kind, setKind] = useState<Kind>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [start, setStart] = useState<Start | null>(null);
  const [copyOf, setCopyOf] = useState<FunnelRow | null>(null);
  if (!list.data) return <div className="s2-today" aria-busy="true" />;

  const rows = list.data;
  const byId = new Map((stats.data?.funnels ?? []).map((s) => [s.id, s]));
  const draftIds = new Set((drafts.data ?? []).map((d) => d.funnel_id));
  const counts = kindCounts(rows);
  const hues = huesOf(rows);
  const shown = shownFunnels(rows, { q, kind, sort, stats: byId });
  const visitors = [...byId.values()].reduce((a, s) => a + s.visitors, 0);
  const conv = [...byId.values()].reduce((a, s) => a + s.conversions, 0);
  const others = session.locations.filter((l) => l.id !== session.locationId).length;
  const reload = () => (list.reload(), stats.reload(), drafts.reload());

  return (
    <div className="s2-today fh">
      <header className="t2-head">
        <div>
          <h1>Phễu & website</h1>
          <p>
            {rows.length ? (
              <>
                <b className="num">{num(visitors)} khách</b> và <b className="num">{num(conv)} chuyển đổi</b> trong 30 ngày qua.
              </>
            ) : (
              'Landing page, phễu bán hàng và website có biểu mẫu, lịch hẹn.'
            )}
          </p>
        </div>
        <div className="t2-acts">
          <NewMenu onPick={setStart} />
        </div>
      </header>

      {rows.length > 0 && (
        <div className="c2-bar fh-bar">
          <div className="c2-tabs" role="tablist" aria-label="Lọc theo loại">
            {KINDS.map(([k, l]) => (
              <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>
                {l}
                <span className="num">{num(counts[k])}</span>
              </button>
            ))}
          </div>
          <div className="fh-tools">
            <label className="c2-search fh-search">
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm phễu…" aria-label="Tìm phễu, tên miền" />
            </label>
            <select className="fh-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sắp xếp">
              {SORTS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="fh-empty">
          <p>Chưa có phễu hay website nào.</p>
          <div>
            <button className="btn" data-tour="funnels-templates" onClick={() => setStart('template')}>
              Bắt đầu từ mẫu
            </button>
            <button className="btn secondary" onClick={() => setStart('blank')}>
              Bắt đầu trống
            </button>
            <button className="btn secondary" onClick={() => setStart('ai')}>
              <Icon name="ai" size={15} /> Tạo bằng AI
            </button>
          </div>
        </div>
      ) : shown.length === 0 ? (
        <p className="t2-empty">Không có phễu nào khớp.</p>
      ) : (
        <div className="fh-grid" data-tour="funnels-list">
          {shown.map((r) => (
            <Card key={r.id} row={r} hue={hues.get(r.id) ?? 0} stats={byId.get(r.id)} draft={draftIds.has(r.id)} others={others} onCopyTo={() => setCopyOf(r)} onChanged={reload} />
          ))}
        </div>
      )}

      {start === 'blank' && <BlankModal onClose={() => setStart(null)} />}
      {start === 'template' && (
        <Suspense fallback={<Spinner />}>
          <TemplateGallery onClose={() => setStart(null)} onApplied={(r) => (setStart(null), navigate(`funnels/${r.id}`))} />
        </Suspense>
      )}
      {start === 'ai' && (
        <Suspense fallback={<Spinner />}>
          <SiteAiCreate onClose={() => setStart(null)} onCreated={(r) => (setStart(null), navigate(`funnels/${r.funnel_id}`))} />
        </Suspense>
      )}
      {copyOf && <CopyModal row={copyOf} onClose={() => setCopyOf(null)} />}
    </div>
  );
}
