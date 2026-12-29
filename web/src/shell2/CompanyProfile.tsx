import { ArrowLeft, ChevronRight } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { fmtMoney } from '../i18n';
import { defaultCurrency } from '../i18n/regional';
import { act, confirmAsk, Input, Modal, navigate, useLoad } from '../ui';
import { can, useSession } from '../session';
import { PinDialog } from '../canvas/pin';
import { AssociationsPanel, PropertyCard, useUsers, type FieldDef } from '../pages/ObjectKit';
import { activityVi, CO_FIELDS, DEAL_STATUS, siteHref, siteLabel, sourceVi, STAGE_VI, stageTone } from './companies-model';
import { when } from './profile-model';
import { initial } from './customers-model';
import { CoBadge, CoMenu } from './CompanyParts';
import { A } from './parts';
import './profile.css';
import './companies.css';

/**
 * A company in shell v2, a sibling of the contact profile (Profile.tsx): who the company is in the head (website, phone,
 * address), its history (activity of the company and all its contacts, notes, tasks) taking most of the screen, and on the
 * right the contacts, the open deals, the fields and the custom fields in folding sections. Rare actions (canvas, merge,
 * delete, classic page) sit in the ⋯ menu. Everything pages/Companies.tsx CompanyDetail can do is here. Data: GET /api/companies/:id.
 */

type Sec = 'contacts' | 'deals' | 'info' | 'custom' | 'links';
type Tab = 'act' | 'note' | 'task';
const OPEN_KEY = 'aif.company.open';
const money = (v: number) => fmtMoney((Number(v) || 0) * 100, defaultCurrency(), { maximumFractionDigits: 0 });

function Section({ k, title, aside, open, toggle, tour, holds, children }: { k: Sec; title: string; aside?: ReactNode; open: boolean; toggle: (k: Sec) => void; tour?: string; holds?: string; children: ReactNode }) {
  return (
    <section className="hs-sec" data-tour={tour}>
      <button type="button" className="hs-sech" aria-expanded={open} data-tour-holds={open ? undefined : holds} onClick={() => toggle(k)}>
        <ChevronRight size={14} aria-hidden="true" className="hs-chev" />
        {title}
        {aside != null && aside !== '' ? <span className="hs-aside">{aside}</span> : null}
      </button>
      {open && (
        <div className="hs-secb">
          <Suspense fallback={<div aria-busy="true" className="hs-wait-s" />}>{children}</Suspense>
        </div>
      )}
    </section>
  );
}

/** One line to write and a button (a note, a task). */
function QuickInput({ hint, button, onSave, extra, inputRef }: { hint: string; button: string; onSave: (text: string) => Promise<unknown>; extra?: ReactNode; inputRef?: React.Ref<HTMLInputElement> }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="hs-quick"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!v.trim()) return;
        setBusy(true);
        const ok = await onSave(v.trim());
        setBusy(false);
        if (ok) setV('');
      }}
    >
      <input ref={inputRef} value={v} onChange={(e) => setV(e.target.value)} placeholder={hint} aria-label={hint} />
      {extra}
      <button className="btn" disabled={busy || !v.trim()}>
        {button}
      </button>
    </form>
  );
}

/** "Gộp công ty": pick another company; its contacts, deals, notes and empty fields move here and it is deleted. */
function MergeModal({ company, onClose, onDone }: { company: { id: string; name: string }; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState(company.name.replace(/^Công ty (TNHH |Cổ phần )?/i, '').split(/\s+/)[0] ?? '');
  const [found, setFound] = useState<any[]>([]);
  useEffect(() => {
    const t = setTimeout(() => api.get<any>(`/api/companies?q=${encodeURIComponent(q)}&limit=8`).then((r) => setFound(r.companies.filter((c: any) => c.id !== company.id))), 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <Modal title="Gộp công ty" onClose={onClose}>
      <p className="cty-muted cty-mtop">
        Công ty được chọn sẽ gộp vào <strong>{company.name}</strong>: liên hệ, cơ hội, ghi chú và các trường trống chuyển sang đây, rồi công ty kia bị xóa.
      </p>
      <Input value={q} onChange={setQ} placeholder="Tìm công ty…" autoFocus />
      <div className="cty-found">
        {found.map((c) => (
          <button
            type="button"
            key={c.id}
            onClick={async () => {
              if (!confirmAsk(`Gộp “${c.name}” vào “${company.name}”?`)) return;
              if (await act(() => api.post(`/api/companies/${company.id}/merge`, { from_id: c.id }), 'Đã gộp')) onDone();
            }}
          >
            <strong>{c.name}</strong> <small className="cty-muted">{[c.domain, c.city, `${c.contacts_count} liên hệ`].filter(Boolean).join(' · ')}</small>
          </button>
        ))}
        {!found.length && <span className="cty-muted">Không thấy công ty nào khác.</span>}
      </div>
    </Modal>
  );
}

export function CompanyProfile({ id }: { id: string }) {
  const session = useSession();
  const users = useUsers();
  const c = useLoad(() => api.get<any>(`/api/companies/${id}`), [id]);
  const meta = useLoad(() => api.get<any>('/api/properties?object=company').catch(() => null), []);
  const pipes = useLoad(() => api.get<any>('/api/pipelines').catch(() => null), []);
  const [tab, setTab] = useState<Tab>('act');
  const [edit, setEdit] = useState<Record<string, any> | null>(null);
  const [editCustom, setEditCustom] = useState<Record<string, any> | null>(null);
  const [due, setDue] = useState('');
  const [merge, setMerge] = useState(false);
  const [pin, setPin] = useState(false);
  const noteRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    try {
      return { contacts: true, deals: true, ...JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}') };
    } catch {
      return { contacts: true, deals: true };
    }
  });
  const toggle = (k: Sec, v = !open[k]) => {
    const next = { ...open, [k]: v };
    setOpen(next);
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify(next));
    } catch {
      /* private window */
    }
  };

  const co = c.data;
  if (!co)
    return (
      <div className="hs-page">
        <section className="hs-main">{c.error ? <p className="hs-empty">{c.error}</p> : <div aria-busy="true" className="hs-wait" />}</section>
      </div>
    );

  const custom: FieldDef[] = (meta.data?.properties ?? []).map((p: any) => ({ ...p, key: `custom.${p.key}` }));
  const groups: { key: string; label: string }[] = meta.data?.groups ?? [];
  const values = { ...co, ...Object.fromEntries(Object.entries(co.custom ?? {}).map(([k, v]) => [`custom.${k}`, v])) };
  const save = async (v: Record<string, any>) => {
    const body: any = { custom: {} };
    for (const [k, val] of Object.entries(v)) {
      if (k.startsWith('custom.')) body.custom[k.slice(7)] = val;
      else body[k] = val;
    }
    const r = await act(() => api.patch(`/api/companies/${id}`, body), 'Đã lưu');
    if (r) c.reload();
    return r;
  };
  const pipeList: any[] = pipes.data?.pipelines ?? (Array.isArray(pipes.data) ? pipes.data : []);
  const stageName = (d: any) => {
    const p = pipeList.find((x) => x.id === d.pipeline_id);
    return [p?.name, p?.stages?.find((s: any) => s.id === d.stage_id)?.name].filter(Boolean).join(' · ');
  };
  const contacts: any[] = co.contacts;
  const deals: any[] = co.deals;
  const openDeals = deals.filter((d) => d.status === 'open');
  const closed = deals.filter((d) => d.status !== 'open');
  const openValue = openDeals.reduce((s, d) => s + (Number(d.value) || 0), 0);
  const openTasks = co.tasks.filter((t: any) => !t.done).length;
  const site = siteLabel(co.website, co.domain);
  const place = [co.address, co.city].filter(Boolean).join(', ');
  // a note shows its own text in the feed, so the bare "note added" line of the company log is left out
  const feed = (co.timeline as any[]).filter((a) => !(a.kind === 'company' && a.type === 'note.added')) as { id: string; at: string; kind: string; type: string; summary: string; by?: string | null; contact_id?: string; contact_name?: string }[];
  const customFilled = custom.filter((f) => values[f.key] != null && values[f.key] !== '' && !(Array.isArray(values[f.key]) && !values[f.key].length)).length;
  const addNote = (body: string) => act(() => api.post(`/api/companies/${id}/notes`, { body }), 'Đã ghi').then((r) => (r && c.reload(), r));
  const TABS: [Tab, string, number][] = [
    ['act', 'Hoạt động', feed.length],
    ['note', 'Ghi chú', co.notes.length],
    ['task', 'Công việc', openTasks + co.contact_tasks.length],
  ];

  return (
    <div className="hs-page cty-prof">
      <section className="hs-main">
        <header className="hs-head">
          <button className="btn secondary hs-ico cty-back" aria-label="Về danh sách công ty" onClick={() => navigate('companies')}>
            <ArrowLeft size={16} aria-hidden="true" />
          </button>
          <CoBadge name={co.name} big />
          <div className="hs-who">
            <h1 translate="no">{co.name}</h1>
            <p className="hs-meta">
              {site && (
                <span>
                  <a href={siteHref(co.website, co.domain)} target="_blank" rel="noreferrer noopener" translate="no">
                    {site}
                  </a>
                </span>
              )}
              {co.phone && (
                <span>
                  <a href={`tel:${co.phone.replace(/\s+/g, '')}`} className="num">
                    {co.phone}
                  </a>
                </span>
              )}
              {place && <span translate="no">{place}</span>}
              {co.lifecycle_stage && (
                <span>
                  <span className={`t2-st ${stageTone(co.lifecycle_stage)}`}>{STAGE_VI[co.lifecycle_stage] ?? co.lifecycle_stage}</span>
                </span>
              )}
            </p>
          </div>
          <div className="hs-acts">
            {co.phone && (
              <a className="btn" href={`tel:${co.phone.replace(/\s+/g, '')}`}>
                <Icon name="phone" size={15} /> Gọi
              </a>
            )}
            <button
              className={`btn${co.phone ? ' secondary' : ''}`}
              onClick={() => {
                setTab('act');
                noteRef.current?.focus();
              }}
            >
              <Icon name="note" size={15} /> Ghi chú
            </button>
            <CoMenu label="Thêm thao tác" holds="company-merge">
              {(close) => (
                <>
                  <button role="menuitem" onClick={close(() => (toggle('info', true), setEdit(Object.fromEntries(CO_FIELDS.map((f) => [f.key, values[f.key] ?? ''])))))}>
                    <Icon name="edit" size={15} /> Sửa thông tin
                  </button>
                  {can(session, 'canvas') && (
                    <button role="menuitem" onClick={close(() => setPin(true))}>
                      <Icon name="canvas" size={15} /> Lên canvas
                    </button>
                  )}
                  <button role="menuitem" data-tour="company-merge" onClick={close(() => setMerge(true))}>
                    <Icon name="merge" size={15} /> Gộp công ty
                  </button>
                  <A to={`companies/${id}?view=full`} className="cty-mi">
                    <Icon name="columns" size={15} /> Trang đầy đủ
                  </A>
                  <hr />
                  <button
                    role="menuitem"
                    className="cty-danger"
                    onClick={close(async () => {
                      if (confirmAsk('Xóa công ty này? Liên hệ và cơ hội vẫn giữ nguyên.') && (await act(() => api.del(`/api/companies/${id}`), 'Đã xóa'))) navigate('companies');
                    })}
                  >
                    <Icon name="trash" size={15} /> Xóa công ty
                  </button>
                </>
              )}
            </CoMenu>
          </div>
        </header>

        <div className="hs-body">
          <div className="hs-hist" data-tour="company-activity">
            <nav className="c2-tabs hs-tabs" role="tablist" aria-label="Lịch sử công ty">
              {TABS.map(([k, label, n]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                  {label}
                  <span className="num">{n}</span>
                </button>
              ))}
            </nav>
            <div className="hs-tab" role="tabpanel">
              {tab === 'act' && (
                <>
                  <QuickInput hint="Ghi nhanh (lưu thành ghi chú)…" button="Ghi" onSave={addNote} inputRef={noteRef} />
                  {feed.length ? (
                    <ul className="hs-feed">
                      {feed.map((a) => (
                        <li key={`${a.kind}-${a.id}`}>
                          <span className="hs-when num">{when(a.at)}</span>
                          <span>
                            <span className="hs-what" translate={a.kind === 'note' ? 'no' : undefined}>
                              {activityVi(a)}
                            </span>
                            <small className="hs-muted">
                              {a.kind === 'contact' && a.contact_id ? (
                                <A to={`contacts/${a.contact_id}`}>{a.contact_name}</A>
                              ) : a.kind === 'note' ? (
                                `Ghi chú${a.by ? ` · ${a.by}` : ''}`
                              ) : (
                                a.by || 'Công ty'
                              )}
                            </small>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="hs-empty">Chưa có hoạt động nào.</p>
                  )}
                </>
              )}
              {tab === 'note' && (
                <>
                  <QuickInput hint="Viết ghi chú…" button="Lưu" onSave={addNote} />
                  {co.notes.length ? (
                    <ul className="hs-feed">
                      {co.notes.map((n: any) => (
                        <li key={n.id}>
                          <span className="hs-when num">{when(n.created_at)}</span>
                          <span>
                            <span className="hs-what" translate="no">
                              {n.body}
                            </span>
                            <small className="hs-muted">
                              {n.user_name ?? 'Tự động'} ·{' '}
                              <button className="cty-link" onClick={() => confirmAsk('Xóa ghi chú này?') && act(() => api.del(`/api/record-notes/${n.id}`), 'Đã xóa').then(c.reload)}>
                                Xóa
                              </button>
                            </small>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="hs-empty">Chưa có ghi chú.</p>
                  )}
                </>
              )}
              {tab === 'task' && (
                <>
                  <QuickInput
                    hint="Công việc mới cho công ty…"
                    button="Thêm"
                    extra={<input type="date" className="hs-due" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Hạn" />}
                    onSave={(title) =>
                      act(() => api.post(`/api/companies/${id}/tasks`, { title, due_at: due ? new Date(`${due}T12:00:00`).toISOString() : null }), 'Đã thêm').then((r) => {
                        if (r) (setDue(''), c.reload());
                        return r;
                      })
                    }
                  />
                  <ul className="hs-feed hs-tasks">
                    {co.tasks.map((t: any) => (
                      <li key={t.id}>
                        <label className="cty-task">
                          <input type="checkbox" checked={!!t.done} onChange={(e) => act(() => api.patch(`/api/tasks/${t.id}`, { done: e.target.checked })).then(c.reload)} />
                          <span className={t.done ? 'hs-done' : undefined}>{t.title}</span>
                          {t.due_at && <small className="hs-muted num">hạn {when(t.due_at).replace(/ \d\d:\d\d$/, '')}</small>}
                        </label>
                      </li>
                    ))}
                  </ul>
                  {co.contact_tasks.length > 0 && (
                    <>
                      <h4 className="hs-subh">Việc đang mở của các liên hệ</h4>
                      <ul className="hs-feed hs-tasks">
                        {co.contact_tasks.map((t: any) => (
                          <li key={t.id}>
                            <span>
                              {t.title} · <A to={`contacts/${t.contact_id}`}>{t.contact_name}</A>
                              {t.due_at && <small className="hs-muted num"> · hạn {when(t.due_at).replace(/ \d\d:\d\d$/, '')}</small>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {!co.tasks.length && !co.contact_tasks.length && <p className="hs-empty">Chưa có công việc.</p>}
                </>
              )}
            </div>
          </div>

          <aside className="hs-side" aria-label="Chi tiết công ty">
            <Section k="contacts" title="Liên hệ" aside={contacts.length} open={!!open.contacts} toggle={toggle}>
              {contacts.length ? (
                <ul className="cty-people">
                  {contacts.map((p) => (
                    <li key={p.record_id}>
                      <A to={`contacts/${p.record_id}`} className="cty-person">
                        <span className="hs-lav" aria-hidden="true">
                          {initial(undefined, (p.name ?? '').split(/\s+/).pop() ?? '')}
                        </span>
                        <span className="hs-lt">
                          <span className="hs-ln">{p.name}</span>
                          <small>{[p.labels?.map((l: any) => l.name).join(', '), p.sub].filter(Boolean).join(' · ')}</small>
                        </span>
                        {p.primary && <span className="cty-tag">Chính</span>}
                      </A>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="hs-empty">Chưa có liên hệ.</p>
              )}
              <button className="btn small ghost hs-add" onClick={() => toggle('links', true)}>
                + Gắn liên hệ
              </button>
            </Section>
            <Section k="deals" title="Cơ hội đang mở" aside={openDeals.length ? money(openValue) : '0'} open={!!open.deals} toggle={toggle} tour="company-stats">
              {openDeals.map((d) => (
                <div key={d.record_id} className="hs-deal">
                  <span>
                    <A to={`opportunities?pipeline=${d.pipeline_id}`}>{d.name}</A>
                    <small className="hs-muted" translate="no">
                      {stageName(d)}
                    </small>
                  </span>
                  <b className="num">{money(d.value)}</b>
                </div>
              ))}
              {!openDeals.length && <p className="hs-empty">Không có cơ hội đang mở.</p>}
              {closed.length > 0 && (
                <>
                  <h4 className="hs-subh">Đã đóng</h4>
                  {closed.map((d) => {
                    const [word, tone] = DEAL_STATUS[d.status] ?? [d.status, 'none'];
                    return (
                      <div key={d.record_id} className="hs-deal">
                        <span>
                          <A to={`opportunities?pipeline=${d.pipeline_id}`}>{d.name}</A>
                          <small className="hs-muted">
                            <span className={`t2-st ${tone}`}>{word}</span>
                          </small>
                        </span>
                        <b className="num">{money(d.value)}</b>
                      </div>
                    );
                  })}
                </>
              )}
              <p className="hs-muted cty-sum num">Tổng (trừ thua): {money(co.deals_value)}</p>
            </Section>
            <Section k="info" title="Thông tin" aside={[co.industry, co.owner_name].filter(Boolean).join(' · ')} open={!!open.info} toggle={toggle} holds="prop-card">
              <div className="hs-flat cty-props">
                <PropertyCard id="company-props" title="Thông tin" fields={CO_FIELDS as FieldDef[]} groups={[]} values={values} edit={edit} setEdit={setEdit} users={users} onSave={save} />
                <p className="hs-muted cty-sum">
                  Tạo {when(co.created_at)}
                  {co.source ? ` · nguồn: ${sourceVi(co.source)}` : ''}
                </p>
              </div>
            </Section>
            <Section k="custom" title="Trường tùy chỉnh" aside={custom.length ? `${customFilled}/${custom.length}` : ''} open={!!open.custom} toggle={toggle}>
              {custom.length ? (
                <div className="hs-flat cty-props">
                  <PropertyCard id="company-custom" title="Trường tùy chỉnh" fields={custom} groups={groups} values={values} edit={editCustom} setEdit={setEditCustom} users={users} onSave={save} />
                </div>
              ) : (
                <p className="hs-empty">
                  Chưa có trường tùy chỉnh. <A to="properties">Tạo trường</A>
                </p>
              )}
            </Section>
            <Section k="links" title="Liên kết" open={!!open.links} toggle={toggle} holds="assoc assoc-add">
              <div className="hs-flat">
                <AssociationsPanel type="company" id={id} title="Liên hệ, cơ hội & khác" exclude={['task']} onChange={c.reload} compact />
              </div>
            </Section>
          </aside>
        </div>
      </section>
      {merge && <MergeModal company={co} onClose={() => setMerge(false)} onDone={() => (setMerge(false), c.reload())} />}
      {pin && <PinDialog kind="company" id={id} name={co.name} onClose={() => setPin(false)} />}
    </div>
  );
}
