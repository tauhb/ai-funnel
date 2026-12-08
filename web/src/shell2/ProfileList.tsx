import { ChevronLeft, ListFilter, Plus, Search } from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { BASE, Check, navigate, Select, useLoad } from '../ui';
import { useTags } from '../tags';
import { AttributionFilter, attrQs, pickAttr, type AttrFilter } from '../pages/Attribution';
import { CompanyFilter, companyQs, pickCompany, type CompanyFilterValue } from '../pages/ObjectKit';
import { LeadScoreFilter, pickScore, scoreQs, type ScoreFilterValue } from '../pages/LeadScoring';
import { HealthFilter } from '../pages/HealthScore';
import { FollowUpFilter, followUpQs, type FollowUpView } from '../pages/ContactFollowUp';
import { SmartListBar, type ContactView, type SmartList } from '../pages/SmartLists';
import { lazyPages } from '../lazy';
import { A } from './parts';
import { initials, LIST_DEFAULT, LIST_FIELDS, subLine } from './profile-model';

/**
 * The contact list beside an open profile (shell v2): search, and every filter of the full list behind one "Lọc" button
 * (smart lists, tag, company, put-aside, health, origin, lead score, and what shows under the name). Choosing many, export,
 * sorting and every column stay in the full table (`contacts?view=full`), one click away.
 */

const { AddCustomer } = lazyPages(() => import('./Customers'), 'AddCustomer');

const PAGE = 50;
const SUB_KEY = 'aif.profile.sub';

const readSub = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(SUB_KEY) ?? 'null');
    return Array.isArray(v) ? v : LIST_DEFAULT;
  } catch {
    return LIST_DEFAULT;
  }
};

export function ProfileList({ openId, onHide }: { openId: string; onHide: () => void }) {
  const tags = useTags();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [attr, setAttr] = useState<AttrFilter>({});
  const [company, setCompany] = useState<CompanyFilterValue>({});
  const [score, setScore] = useState<ScoreFilterValue>({});
  const [health, setHealth] = useState('');
  const [followUp, setFollowUp] = useState<FollowUpView>('hide');
  const [active, setActive] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [sub, setSub] = useState<string[]>(readSub);
  const [filter, setFilter] = useState(false);
  const [adding, setAdding] = useState(false);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => (setQuery(q.trim()), setLimit(PAGE)), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (!filter) return;
    const out = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      // the smart-list dialogs open in a modal outside the popover: those clicks keep it open
      if (!pop.current?.contains(el) && !el.closest('.modal, .modal-backdrop, [role="dialog"]')) setFilter(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setFilter(false);
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('mousedown', out), document.removeEventListener('keydown', key));
  }, [filter]);

  const qs = `q=${encodeURIComponent(query)}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}${attrQs(attr)}${companyQs(company)}${scoreQs(score)}${health ? `&health=${health}` : ''}${followUpQs(followUp, !!query)}`;
  const { data, reload } = useLoad(() => api.get<{ contacts: any[]; total: number }>(`/api/contacts?${qs}&limit=${limit}&offset=0`), [qs, limit]);
  const due = useLoad(() => api.get<{ total: number }>('/api/contacts?follow_up=due&limit=1').catch(() => ({ total: 0 })), []);
  const set = <T,>(fn: (v: T) => void) => (v: T) => (fn(v), setLimit(PAGE));
  const count = [tag, attrQs(attr), companyQs(company), scoreQs(score), health, followUp === 'hide' ? '' : followUp, active].filter(Boolean).length;
  const reset = () => (setTag(''), setAttr({}), setCompany({}), setScore({}), setHealth(''), setFollowUp('hide'), setActive(''), setLimit(PAGE));
  const view: ContactView = { filter: { q, tags: tag ? [tag] : [], ...attr, ...company, ...score, ...(health ? { health } : {}) }, columns: [], sort: '', sort_dir: '' };
  const apply = (l: SmartList | null) => {
    const f = l?.filter ?? {};
    setActive(l?.id ?? '');
    setQ(f.q ?? '');
    setTag(f.tags?.[0] ?? '');
    setAttr(pickAttr(f));
    setCompany(pickCompany(f));
    setScore(pickScore(f));
    setHealth(f.health ?? '');
    setLimit(PAGE);
  };
  const pickSub = (k: string, on: boolean) => {
    const next = LIST_FIELDS.map(([x]) => x).filter((x) => (x === k ? on : sub.includes(x)));
    setSub(next);
    try {
      localStorage.setItem(SUB_KEY, JSON.stringify(next));
    } catch {
      /* this visit only */
    }
  };
  const rows = data?.contacts ?? [];

  return (
    <aside className="hs-list" aria-label="Danh sách liên hệ">
      <div className="hs-lhead">
        <b>Liên hệ</b>
        <span className="hs-muted num">{data ? data.total.toLocaleString('vi-VN') : ''}</span>
        <button className="btn ghost hs-ico" aria-label="Thêm liên hệ" title="Thêm liên hệ" onClick={() => setAdding(true)}>
          <Plus size={16} aria-hidden="true" />
        </button>
        <button className="btn ghost hs-ico" aria-label="Thu gọn danh sách" title="Thu gọn danh sách" onClick={onHide}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="hs-lbar" ref={pop}>
        <label className="hs-lsearch">
          <Search size={15} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tên, email, điện thoại…" aria-label="Tìm liên hệ" />
        </label>
        <button className={`btn secondary${count ? ' hs-lon' : ''}`} aria-expanded={filter} aria-haspopup="dialog" onClick={() => setFilter(!filter)}>
          <ListFilter size={15} aria-hidden="true" /> Lọc{count ? <span className="num"> · {count}</span> : null}
        </button>
        {filter && (
          <div className="hs-filter" role="dialog" aria-label="Lọc danh sách">
            <Suspense fallback={<div aria-busy="true" className="hs-wait-s" />}>
            <div className="hs-fsec hs-smart">
              <span>Danh sách</span>
              <SmartListBar active={active} base={{ filter: { q: '', tags: [] }, columns: [], sort: '', sort_dir: '' }} current={view} onApply={apply} />
            </div>
            <label className="hs-fsec">
              <span>Thẻ</span>
              <Select value={tag} onChange={set(setTag)} placeholder="Tất cả thẻ" aria="Lọc theo thẻ" options={tags} />
            </label>
            <div className="hs-fsec">
              <span>Công ty</span>
              <CompanyFilter value={company} onChange={set(setCompany)} />
            </div>
            <div className="hs-fsec">
              <span>Đã hoãn</span>
              <FollowUpFilter value={followUp} onChange={set(setFollowUp)} />
            </div>
            <div className="hs-fsec">
              <span>Sức khỏe</span>
              <HealthFilter value={health} onChange={set(setHealth)} />
            </div>
            <div className="hs-fsec">
              <span>Nguồn khách</span>
              <AttributionFilter value={attr} onChange={set(setAttr)} />
            </div>
            <div className="hs-fsec">
              <span>Điểm tiềm năng</span>
              <LeadScoreFilter value={score} onChange={set(setScore)} />
            </div>
            <fieldset className="hs-fsec hs-cols">
              <legend>Hiện dưới tên</legend>
              {LIST_FIELDS.map(([k, label]) => (
                <Check key={k} checked={sub.includes(k)} onChange={(v) => pickSub(k, v)} label={label} />
              ))}
            </fieldset>
            <div className="hs-fend">
              <button className="btn ghost small" disabled={!count} onClick={reset}>
                Bỏ lọc
              </button>
              <button className="btn small" onClick={() => setFilter(false)}>
                Xong
              </button>
            </div>
            </Suspense>
          </div>
        )}
      </div>
      <div className="hs-chips">
        <button className="hs-chip" aria-pressed={followUp === 'hide' && !count} onClick={reset}>
          Tất cả
        </button>
        {(due.data?.total ?? 0) > 0 && (
          <button className="hs-chip" aria-pressed={followUp === 'due'} onClick={() => (setFollowUp(followUp === 'due' ? 'hide' : 'due'), setLimit(PAGE))}>
            Đến hạn theo dõi · <span className="num">{due.data!.total}</span>
          </button>
        )}
      </div>
      <div className="hs-rows">
        {!data ? (
          <div aria-busy="true" className="hs-wait" />
        ) : rows.length ? (
          rows.map((c) => (
            <a
              key={c.id}
              href={`${BASE}/contacts/${c.id}`}
              className="hs-li"
              aria-current={c.id === openId ? 'page' : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.button !== 0) return;
                e.preventDefault();
                navigate(`contacts/${c.id}`);
              }}
            >
              <span className="hs-lav" aria-hidden="true" translate="no">
                {initials(c.name ?? '')}
              </span>
              <span className="hs-lt">
                <span className="hs-ln" translate="no">
                  {c.name}
                  {c.dnd ? <small className="hs-dnd"> · DND</small> : null}
                </span>
                <small translate="no">{subLine(c, sub)}</small>
              </span>
            </a>
          ))
        ) : (
          <p className="hs-empty">{query || count ? 'Không tìm thấy liên hệ nào.' : 'Chưa có liên hệ.'}</p>
        )}
        {data && data.total > rows.length && (
          <button className="btn ghost small hs-moreb" onClick={() => setLimit(limit + PAGE)}>
            Xem thêm
          </button>
        )}
      </div>
      <div className="hs-lfoot">
        <A to="contacts?view=full&import=1" className="btn ghost small">
          Nhập danh sách
        </A>
        <A to="contacts?view=full" className="btn ghost small">
          Bảng đầy đủ
        </A>
      </div>
      {adding && (
        <Suspense fallback={null}>
        <AddCustomer
          onClose={() => setAdding(false)}
          onDone={(cid) => {
            setAdding(false);
            reload();
            navigate(`contacts/${cid}`);
          }}
        />
        </Suspense>
      )}
    </aside>
  );
}
