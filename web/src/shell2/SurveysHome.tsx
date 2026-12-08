import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { PageSuspense, lazyPages } from '../lazy';
import { act, ActionMenu, BASE, confirmAsk, Field, Input, Modal, navigate, pressable, Select, TagInput, Textarea, useLoad } from '../ui';
import { useTags } from '../tags';
import { MoreFields } from '../areas/fields';
import { A, dayMonth } from './parts';
import { RankList } from './ReportParts';
import {
  audienceText,
  CHANNEL,
  decimal,
  downloadCsv,
  FACES,
  fileSlug,
  firstScore,
  firstText,
  LIST_TABS,
  num,
  NPS_GROUPS,
  npsStatus,
  npsTone,
  pct,
  pctText,
  questionKey,
  questionResults,
  stamp,
  toCsv,
  type ListTab,
  type Question,
  type SurveyRow,
} from './surveys-model';
import './reports.css';
import './doc-composer.css';
import './surveys.css';

/**
 * Khảo sát of the new frame. One list for every survey the app has – multi-question surveys (forms of kind "survey",
 * built in the approved forms builder at forms/<id>), NPS campaigns by e-mail/SMS and the CSAT question after a solved
 * ticket – with five columns (tên, trạng thái, phản hồi, hoàn thành, cập nhật). A row opens its results: key numbers,
 * a chart per question and the responses, the export behind ⋯. Routes: surveys, surveys/nps (the list on NPS),
 * surveys/csat, surveys/nps/<id>, surveys/f/<formId>. The classic page stays under ?view=full.
 */

const { TemplateGallery } = lazyPages(() => import('../pages/FormFields'), 'TemplateGallery');

/** A row opens its target; ⌘/Ctrl-click in a new tab; a button or link inside does its own thing. */
const open = (to: string) =>
  pressable((e) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    if ('metaKey' in e && (e.metaKey || e.ctrlKey)) return void window.open(`${BASE}/${to}`, '_blank');
    navigate(to);
  });

export function SurveysHome({ path }: { path: string[] }) {
  const [a, b] = path;
  if (a === 'csat') return <CsatResults />;
  if (a === 'nps' && b) return <NpsResults key={b} id={b} />;
  if (a === 'f' && b) return <FormResults key={b} id={b} />;
  return <SurveyList initial={a === 'nps' ? 'nps' : 'all'} />;
}

// --- the list ---------------------------------------------------------------------------------------------------------

interface FormRow {
  id: string;
  name: string;
  kind: string;
  fields: Question[];
  submissions: number;
  updated_at: string;
}

function useRows() {
  const forms = useLoad(() => api.get<FormRow[]>('/api/forms'), []);
  const nps = useLoad(() => api.get<any[]>('/api/surveys/nps'), []);
  const csat = useLoad(() => api.get<any>('/api/surveys/csat?days=90'), []);
  const hd = useLoad(() => api.get<any>('/api/helpdesk/settings').catch(() => null), []);
  const surveys = (forms.data ?? []).filter((f) => f.kind === 'survey');
  // How many of those who opened a survey sent it (the last 180 days of the page's own counting).
  const ids = surveys.slice(0, 40).map((f) => f.id).join(',');
  const stats = useLoad(() => Promise.all(surveys.slice(0, 40).map((f) => api.get<any>(`/api/forms/${f.id}/analytics?days=180`).catch(() => null))), [ids]);
  const reload = () => (forms.reload(), nps.reload());
  if (!forms.data || !nps.data || !csat.data) return { rows: null, reload };
  const rows: SurveyRow[] = [];
  surveys.forEach((f, i) => {
    const t = stats.data?.[i]?.totals;
    const asked = f.fields.filter((q) => !['heading', 'page_break', 'hidden'].includes(q.type)).length;
    rows.push({
      key: `f-${f.id}`,
      kind: 'form',
      name: f.name,
      sub: `Nhiều câu hỏi · ${num(asked)} câu`,
      status: f.submissions ? ['Đang nhận', 'ok'] : ['Chưa có phản hồi', ''],
      responses: f.submissions,
      completion: t && t.opened ? t.completion_percent : null,
      updated: f.updated_at,
      to: `surveys/f/${f.id}`,
    });
  });
  for (const c of nps.data)
    rows.push({
      key: `n-${c.id}`,
      kind: 'nps',
      name: c.name,
      sub: `NPS · ${CHANNEL[c.channel] ?? c.channel} · ${audienceText(c)}`,
      status: npsStatus(c.status),
      responses: c.stats.count,
      completion: pct(c.stats.count, c.sends?.total ?? 0),
      updated: c.updated_at,
      to: `surveys/nps/${c.id}`,
    });
  const s = csat.data.summary;
  const on = hd.data?.settings?.csat?.enabled;
  rows.push({
    key: 'csat',
    kind: 'csat',
    name: 'Hài lòng sau phiếu hỗ trợ (CSAT)',
    sub: 'CSAT · gửi khi phiếu hỗ trợ được giải quyết',
    status: on === false ? ['Đang tắt', ''] : ['Tự động', 'ok'],
    responses: s.count,
    completion: s.response_rate,
    updated: csat.data.responses[0]?.csat_at ?? null,
    to: 'surveys/csat',
  });
  rows.sort((x, y) => (y.updated ?? '').localeCompare(x.updated ?? ''));
  return { rows, reload };
}

function NewMenu({ onPick }: { onPick: (what: 'form' | 'template' | 'nps') => void }) {
  const [opened, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!opened) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off);
    window.addEventListener('keydown', esc);
    return () => (document.removeEventListener('mousedown', off), window.removeEventListener('keydown', esc));
  }, [opened]);
  const pick = (w: 'form' | 'template' | 'nps') => (setOpen(false), onPick(w));
  return (
    <div className="dl-new" ref={ref}>
      <button className="btn" aria-haspopup="menu" aria-expanded={opened} onClick={() => setOpen(!opened)} data-tour="surveys-new">
        <Icon name="plus" size={15} /> Khảo sát
      </button>
      {opened && (
        <div className="dl-pop" role="menu">
          <button role="menuitem" onClick={() => pick('form')}>
            <b>Khảo sát nhiều câu hỏi</b>
            <small>Sao, NPS, thang điểm, lựa chọn, nhảy câu</small>
          </button>
          <button role="menuitem" onClick={() => pick('template')}>
            <b>Từ mẫu có sẵn</b>
            <small>Hài lòng khách hàng, NPS, phản hồi sự kiện…</small>
          </button>
          <button role="menuitem" onClick={() => pick('nps')}>
            <b>NPS qua email / SMS</b>
            <small>Một câu 0–10 gửi theo tag hoặc Smart List</small>
          </button>
        </div>
      )}
    </div>
  );
}

function NewSurveyModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const create = async () => {
    const f = await act(() => api.post<{ id: string }>('/api/forms', { name: name.trim() || 'Khảo sát mới', kind: 'survey' }));
    if (f) navigate(`forms/${f.id}`);
  };
  return (
    <Modal title="Khảo sát mới" onClose={onClose} footer={<button className="btn" onClick={create}>Tạo và thêm câu hỏi</button>}>
      <Field label="Tên khảo sát">
        <Input value={name} onChange={setName} placeholder="Khảo sát hài lòng sau khóa học" autoFocus onKeyDown={(e) => e.key === 'Enter' && void create()} />
      </Field>
    </Modal>
  );
}

function SurveyList({ initial }: { initial: ListTab }) {
  const { rows, reload } = useRows();
  const [tab, setTab] = useState<ListTab>(initial);
  const [modal, setModal] = useState<'form' | 'template' | 'nps' | null>(null);
  useEffect(() => setTab(initial), [initial]);
  if (!rows) return <div className="s2-today sv" aria-busy="true" />;
  const counts = Object.fromEntries(LIST_TABS.map(([k]) => [k, k === 'all' ? rows.length : rows.filter((r) => r.kind === k).length])) as Record<ListTab, number>;
  const shown = tab === 'all' ? rows : rows.filter((r) => r.kind === tab);
  const week = rows.filter((r) => r.updated && Date.now() - new Date(r.updated).getTime() < 7 * 864e5).reduce((n, r) => n + (r.kind === 'csat' ? 0 : 1), 0);
  const total = rows.reduce((n, r) => n + r.responses, 0);
  return (
    <div className="s2-today sv">
      <header className="t2-head" data-tour="page-head">
        <div>
          <h1>Khảo sát</h1>
          <p>
            {total ? (
              <>
                <b>{num(total)} phản hồi</b> từ {num(rows.length)} khảo sát{week ? `, ${num(week)} khảo sát mới cập nhật tuần này.` : '.'}
              </>
            ) : (
              'Hỏi khách hàng bằng link, email hoặc SMS và xem kết quả ngay tại đây.'
            )}
          </p>
        </div>
        <div className="t2-acts dl-acts">
          <NewMenu onPick={setModal} />
        </div>
      </header>

      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Lọc theo loại">
          {LIST_TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => (setTab(k), history.replaceState(history.state, '', `${BASE}/surveys${k === 'nps' ? '/nps' : ''}`))}>
              {l}
              <span className="num">{num(counts[k])}</span>
            </button>
          ))}
        </div>
      </div>

      {shown.length ? (
        <table className="t2-table dl-table sv-table" data-tour={tab === 'nps' ? 'nps-list' : 'surveys-list'}>
          <thead>
            <tr>
              <th>Tên</th>
              <th>Trạng thái</th>
              <th className="r">Phản hồi</th>
              <th className="r">Hoàn thành</th>
              <th className="r">Cập nhật</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.key} {...open(r.to)}>
                <td className="sv-name" data-kind={r.kind}>
                  <b>{r.name}</b>
                  <small>{r.sub}</small>
                </td>
                <td className="sv-st">
                  <span className={`t2-st ${r.status[1]}`}>{r.status[0]}</span>
                </td>
                <td className="r num sv-n" data-l="phản hồi">
                  {num(r.responses)}
                </td>
                <td className="r sv-done" data-l="hoàn thành">
                  {r.completion == null ? (
                    <span className="c2-muted">—</span>
                  ) : (
                    <span className="sv-meter" aria-label={`${r.completion}% hoàn thành`}>
                      <i>
                        <b style={{ width: `${Math.min(100, r.completion)}%` }} />
                      </i>
                      <span className="num">{r.completion}%</span>
                    </span>
                  )}
                </td>
                <td className="r c2-muted num sv-at">{r.updated ? dayMonth(r.updated) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="t2-empty">{tab === 'nps' ? 'Chưa có khảo sát NPS nào – tạo ở nút "+ Khảo sát".' : 'Chưa có khảo sát nào.'}</p>
      )}

      {modal === 'form' && <NewSurveyModal onClose={() => setModal(null)} />}
      {modal === 'template' && (
        <PageSuspense>
          <TemplateGallery onClose={() => setModal(null)} />
        </PageSuspense>
      )}
      {modal === 'nps' && (
        <CampaignModal
          onClose={() => setModal(null)}
          onSaved={(c) => {
            setModal(null);
            reload();
            if (c?.id) navigate(`surveys/nps/${c.id}`);
          }}
        />
      )}
    </div>
  );
}

// --- shared pieces of the result pages ----------------------------------------------------------------------------------

function Back() {
  return (
    <A to="surveys" className="r2-back">
      <Icon name="back" size={14} /> Khảo sát
    </A>
  );
}

function Kpis({ items, tour }: { items: { label: string; value: string; sub?: string }[]; tour?: string }) {
  return (
    <div className="r2-kpis sv-kpis" style={{ ['--n' as string]: items.length }} data-tour={tour}>
      {items.map((k) => (
        <div key={k.label} className="r2-kpi sv-kpi">
          <span className="r2-kpi-l">{k.label}</span>
          <b>{k.value}</b>
          <span className="r2-kpi-d c2-muted">{k.sub ?? ''}</span>
        </div>
      ))}
    </div>
  );
}

function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; label: string }) {
  return (
    <div className="r2-seg" role="radiogroup" aria-label={label}>
      {options.map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)}>
          {l}
        </button>
      ))}
    </div>
  );
}

const DAYS = [
  ['30', '30 ngày'],
  ['90', '90 ngày'],
  ['365', '1 năm'],
] as const;

// --- a multi-question survey --------------------------------------------------------------------------------------------

function FormResults({ id }: { id: string }) {
  const [days, setDays] = useState<'30' | '90' | '180'>('90');
  const form = useLoad(() => api.get<any>(`/api/forms/${id}`), [id]);
  const subs = useLoad(() => api.get<any[]>(`/api/forms/${id}/submissions`), [id]);
  const stats = useLoad(() => api.get<any>(`/api/forms/${id}/analytics?days=${days}`), [id, days]);
  if (form.error) return <div className="s2-today sv"><Back /><p className="t2-empty">Không tìm thấy khảo sát này.</p></div>;
  if (!form.data || !subs.data) return <div className="s2-today sv" aria-busy="true" />;
  const f = form.data;
  const qs: Question[] = f.fields;
  const from = Date.now() - Number(days) * 864e5;
  const inRange = subs.data.filter((s) => new Date(s.created_at).getTime() >= from);
  const results = questionResults(qs, inRange.map((s) => s.data ?? {}));
  const t = stats.data?.totals;
  const exportCsv = () => {
    const asked = qs.filter((q) => !['heading', 'page_break'].includes(q.type));
    downloadCsv(
      `${fileSlug(f.name)}.csv`,
      toCsv(['Ngày gửi', 'Người trả lời', ...asked.map(questionKey)], subs.data!.map((s) => [stamp(s.created_at), s.contact_name ?? '', ...asked.map((q) => s.data?.[questionKey(q)] ?? '')])),
    );
  };
  const del = async () => {
    if (confirmAsk(`Xóa khảo sát “${f.name}” cùng ${num(subs.data!.length)} phản hồi?`) && (await act(() => api.del(`/api/forms/${id}`), 'Đã xóa'))) navigate('surveys');
  };
  return (
    <div className="s2-today sv sv-res">
      <Back />
      <header className="t2-head" data-tour="page-head">
        <div>
          <h1>{f.name}</h1>
          <p>
            Nhiều câu hỏi · <b>{num(subs.data.length)} phản hồi</b>
            {f.url && (
              <>
                {' · '}
                <a className="sv-link" href={f.url} target="_blank" rel="noreferrer">
                  Mở trang khảo sát <Icon name="external" size={13} />
                </a>
              </>
            )}
          </p>
        </div>
        <div className="t2-acts r2-acts">
          <button className="btn" onClick={() => navigate(`forms/${id}`)} data-tour="survey-edit">
            <Icon name="edit" size={15} /> Sửa câu hỏi
          </button>
          <ActionMenu label="Thêm thao tác với khảo sát">
            <button className="btn secondary" onClick={() => navigate(`forms/${id}?share=1`)}>
              <Icon name="link" size={15} /> Gửi bằng link hoặc nhúng
            </button>
            <button className="btn secondary" onClick={exportCsv} disabled={!subs.data.length}>
              <Icon name="csv" size={15} /> Xuất CSV
            </button>
            <button className="btn secondary" onClick={() => navigate(`forms/${id}?tab=results`)}>
              <Icon name="reports" size={15} /> Phân tích chi tiết
            </button>
            <button className="btn secondary danger" onClick={del}>
              <Icon name="trash" size={15} /> Xóa
            </button>
          </ActionMenu>
        </div>
      </header>

      <div className="sv-range">
        <Seg value={days} onChange={setDays} label="Khoảng thời gian" options={[['30', '30 ngày'], ['90', '90 ngày'], ['180', '180 ngày']]} />
      </div>
      <Kpis
        items={[
          { label: 'Phản hồi', value: num(inRange.length), sub: `${days} ngày qua` },
          { label: 'Tỉ lệ hoàn thành', value: pctText(t && t.opened ? t.completion_percent : null), sub: t?.opened ? `${num(t.submitted)} / ${num(t.opened)} lượt mở` : 'chưa có lượt mở' },
          { label: 'Thời gian trung bình', value: t?.avg_submit_seconds ? `${decimal(t.avg_submit_seconds / 60)} phút` : '—', sub: 'để trả lời xong' },
        ]}
      />

      <section className="sv-main">
        <div className="sv-charts" aria-label="Kết quả từng câu hỏi">
          {results.length ? (
            results.map((r, i) => (
              <article key={r.q.id} className="sv-q">
                <h3>
                  <span className="sv-qn num">{i + 1}</span>
                  <span>{r.q.label || r.q.name}</span>
                </h3>
                <p className="sv-qm">
                  {num(r.answered)} trả lời
                  {r.kind === 'scale' && r.avg != null && (
                    <>
                      {' · '}
                      {r.q.type === 'nps' ? (
                        <b>NPS {npsOf(r.rows)}</b>
                      ) : (
                        <b>
                          TB {decimal(r.avg)}
                          {r.q.type === 'rating' ? ` / ${r.q.max ?? 5}` : ''}
                        </b>
                      )}
                    </>
                  )}
                </p>
                {r.kind === 'text' ? (
                  r.samples.length ? (
                    <ul className="sv-quotes">
                      {r.samples.map((s, j) => (
                        <li key={j}>“{s}”</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="t2-empty">Chưa có câu trả lời.</p>
                  )
                ) : (
                  <RankList rows={r.rows} fmt="number" empty="Chưa có câu trả lời." />
                )}
              </article>
            ))
          ) : (
            <p className="t2-empty">Khảo sát chưa có câu hỏi để vẽ biểu đồ – bấm “Sửa câu hỏi”.</p>
          )}
        </div>

        <div className="sv-side">
          <h2 className="sv-h">Phản hồi gần đây</h2>
          {inRange.length ? (
            <ul className="sv-resp">
              {inRange.slice(0, 50).map((s) => {
                const score = firstScore(qs, s.data ?? {});
                const text = firstText(qs, s.data ?? {});
                return (
                  <li key={s.id}>
                    <div className="sv-resp-h">
                      {s.contact_id ? <A to={`contacts/${s.contact_id}`}>{s.contact_name}</A> : <span className="c2-muted">Ẩn danh</span>}
                      {score && <span className="sv-score">{score}</span>}
                      <span className="c2-muted num">{dayMonth(s.created_at)}</span>
                    </div>
                    {text && <p>“{text}”</p>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="t2-empty">Chưa có phản hồi trong {days} ngày qua.</p>
          )}
        </div>
      </section>
    </div>
  );
}

const npsOf = (rows: { n: number }[]) => {
  const all = rows.reduce((a, r) => a + r.n, 0);
  return all ? Math.round(((rows[0].n - rows[2].n) / all) * 100) : '—';
};

// --- an NPS campaign -----------------------------------------------------------------------------------------------------

function NpsResults({ id }: { id: string }) {
  const list = useLoad(() => api.get<any[]>('/api/surveys/nps'), []);
  const resp = useLoad(() => api.get<any[]>(`/api/surveys/nps/${id}/responses`), [id]);
  const [edit, setEdit] = useState(false);
  if (!list.data || !resp.data) return <div className="s2-today sv" aria-busy="true" />;
  const c = list.data.find((x) => x.id === id);
  if (!c)
    return (
      <div className="s2-today sv">
        <Back />
        <p className="t2-empty">Không tìm thấy khảo sát NPS này.</p>
      </div>
    );
  const st = c.stats;
  const sent = c.sends?.total ?? 0;
  const dist = Array.from({ length: 11 }, (_, v) => resp.data!.filter((r) => r.score === v).length);
  const maxD = Math.max(1, ...dist);
  const send = async () => {
    if (!confirmAsk(`Gửi “${c.name}” tới mọi liên hệ phù hợp? Ai đã nhận rồi sẽ không nhận lại.`)) return;
    const r = await act(() => api.post<{ queued: number; audience: number }>(`/api/surveys/nps/${c.id}/send`));
    if (r) {
      alert(`${num(r.queued)} liên hệ sẽ nhận khảo sát (${num(r.audience)} trong nhóm người nhận).`);
      list.reload();
    }
  };
  const del = async () => {
    if (confirmAsk(`Xóa “${c.name}” cùng mọi câu trả lời?`) && (await act(() => api.del(`/api/surveys/nps/${c.id}`), 'Đã xóa'))) navigate('surveys/nps');
  };
  const exportCsv = () =>
    downloadCsv(`${fileSlug(c.name)}.csv`, toCsv(['Ngày', 'Người trả lời', 'Email', 'Điểm', 'Nhóm', 'Lý do'], resp.data!.map((r) => [stamp(r.updated_at), r.contact_name ?? '', r.email ?? '', r.score, r.score >= 9 ? 'Ủng hộ' : r.score >= 7 ? 'Trung lập' : 'Phản đối', r.comment ?? ''])));
  return (
    <div className="s2-today sv sv-res">
      <Back />
      <header className="t2-head" data-tour="page-head">
        <div>
          <h1>{c.name}</h1>
          <p>
            NPS · {CHANNEL[c.channel] ?? c.channel} · {audienceText(c)} · <span className={`t2-st ${npsStatus(c.status)[1]}`}>{npsStatus(c.status)[0]}</span>
          </p>
        </div>
        <div className="t2-acts r2-acts">
          <button className="btn" onClick={send}>
            <Icon name="send" size={15} /> {c.status === 'draft' ? 'Gửi' : 'Gửi cho liên hệ mới'}
          </button>
          <ActionMenu label="Thêm thao tác với khảo sát NPS">
            <button className="btn secondary" onClick={() => setEdit(true)}>
              <Icon name="edit" size={15} /> Sửa
            </button>
            <button className="btn secondary" onClick={exportCsv} disabled={!resp.data.length}>
              <Icon name="csv" size={15} /> Xuất CSV
            </button>
            <button className="btn secondary danger" onClick={del}>
              <Icon name="trash" size={15} /> Xóa
            </button>
          </ActionMenu>
        </div>
      </header>

      <Kpis
        items={[
          { label: 'Điểm NPS', value: st.score == null ? '—' : String(st.score), sub: 'ủng hộ − phản đối' },
          { label: 'Phản hồi', value: num(st.count), sub: `trên ${num(sent)} người đã gửi` },
          { label: 'Tỉ lệ trả lời', value: pctText(pct(st.count, sent)), sub: c.sends?.failed ? `${num(c.sends.failed)} gửi lỗi` : c.sends?.pending ? `${num(c.sends.pending)} đang chờ gửi` : '' },
        ]}
      />

      <section className="sv-main">
        <div className="sv-charts">
          <article className="sv-q">
            <h3>
              <span>{c.question}</span>
            </h3>
            <p className="sv-qm">{num(st.count)} trả lời</p>
            <div className="sv-split" aria-hidden="true">
              {st.count > 0 && NPS_GROUPS.map((g) => <i key={g.key} className={g.tone} style={{ flex: st[g.key] }} />)}
            </div>
            <RankList rows={NPS_GROUPS.map((g) => ({ label: g.label, n: st[g.key] }))} fmt="number" empty="Chưa có câu trả lời." />
          </article>
          <article className="sv-q">
            <h3>
              <span>Điểm 0–10</span>
            </h3>
            <div className="sv-hist" role="img" aria-label={dist.map((n, v) => `${v} điểm: ${n}`).join('; ')}>
              {dist.map((n, v) => (
                <div key={v} className={n ? npsTone(v) : 'z'}>
                  <span className="num">{n || ''}</span>
                  <i style={{ height: `${Math.max(n ? 6 : 2, (n / maxD) * 100)}%` }} />
                  <small className="num">{v}</small>
                </div>
              ))}
            </div>
          </article>
        </div>

        <div className="sv-side">
          <h2 className="sv-h">Câu trả lời</h2>
          {resp.data.length ? (
            <ul className="sv-resp">
              {resp.data.map((r) => (
                <li key={r.id}>
                  <div className="sv-resp-h">
                    <A to={`contacts/${r.contact_id}`}>{r.contact_name}</A>
                    <span className={`sv-score sv-${npsTone(r.score) || 'mid'}`}>{r.score}/10</span>
                    <span className="c2-muted num">{dayMonth(r.updated_at)}</span>
                  </div>
                  {r.comment && <p>“{r.comment}”</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="t2-empty">{c.status === 'draft' ? 'Chưa gửi – bấm “Gửi” để hỏi khách hàng.' : 'Chưa có câu trả lời.'}</p>
          )}
        </div>
      </section>
      {edit && <CampaignModal c={c} onClose={() => setEdit(false)} onSaved={() => (setEdit(false), list.reload())} />}
    </div>
  );
}

const NPS_QUESTION = 'Bạn có sẵn lòng giới thiệu chúng tôi cho bạn bè hoặc đồng nghiệp không?';
const NPS_SUBJECT = 'Một câu hỏi nhanh: bạn có giới thiệu chúng tôi không?';
const NPS_BODY = 'Chào {{contact.first_name|bạn}},\n\nBạn có sẵn lòng giới thiệu chúng tôi cho bạn bè không? Trả lời chỉ mất 10 giây:\n\n{{nps_link}}\n\nCảm ơn bạn!\n{{location.name}}';

/** Creating or changing an NPS campaign: name, channel, who gets it, the message; the question and a Smart List under "Thêm". */
function CampaignModal({ c, onClose, onSaved }: { c?: any; onClose: () => void; onSaved: (c?: any) => void }) {
  const tags = useTags();
  const lists = useLoad(() => api.get<any[]>('/api/smart-lists'), []);
  const [f, setF] = useState<any>(c ?? { name: '', channel: 'email', tags: [], question: NPS_QUESTION, subject: NPS_SUBJECT, body: NPS_BODY });
  const save = async () => {
    const body = { name: f.name, question: f.question, channel: f.channel, subject: f.subject, body: f.body, tags: f.tags, smart_list_id: f.smart_list_id || '' };
    const r = await act(() => (c ? api.patch(`/api/surveys/nps/${c.id}`, body) : api.post('/api/surveys/nps', body)), 'Đã lưu');
    if (r) onSaved(r);
  };
  return (
    <Modal title={c ? 'Sửa khảo sát NPS' : 'Khảo sát NPS mới'} onClose={onClose} wide footer={<button className="btn" onClick={save}>Lưu</button>}>
      <div className="grid2">
        <Field label="Tên (nội bộ)">
          <Input value={f.name} onChange={(v) => setF({ ...f, name: v })} placeholder="NPS sau webinar tháng 12" autoFocus />
        </Field>
        <Field label="Kênh">
          <Select value={f.channel} onChange={(v) => setF({ ...f, channel: v })} options={[['email', 'Email'], ['sms', 'SMS']]} />
        </Field>
      </div>
      <Field label="Gửi cho liên hệ có một trong các tag">
        <TagInput value={f.tags ?? []} onChange={(v) => setF({ ...f, tags: v })} suggestions={tags} />
      </Field>
      {f.channel === 'email' && (
        <Field label="Tiêu đề email">
          <Input value={f.subject} onChange={(v) => setF({ ...f, subject: v })} />
        </Field>
      )}
      <Field label="Nội dung" hint="{{nps_link}} thành link khảo sát riêng của mỗi người; dùng thêm {{contact.first_name}}, {{location.name}}. Liên hệ bật “Không làm phiền” sẽ không nhận.">
        <Textarea value={f.body} onChange={(v) => setF({ ...f, body: v })} rows={7} />
      </Field>
      <MoreFields id="nps-campaign" values={[f.question !== NPS_QUESTION && f.question, f.smart_list_id]}>
        <Field label="Câu hỏi (trên trang khảo sát)">
          <Input value={f.question} onChange={(v) => setF({ ...f, question: v })} />
        </Field>
        <Field label="…hoặc theo Smart List">
          <Select value={f.smart_list_id} onChange={(v) => setF({ ...f, smart_list_id: v })} placeholder="– không chọn –" options={(lists.data ?? []).map((l) => [l.id, l.name])} />
        </Field>
      </MoreFields>
    </Modal>
  );
}

// --- CSAT after solved tickets ---------------------------------------------------------------------------------------------

function CsatResults() {
  const [days, setDays] = useState<'30' | '90' | '365'>('90');
  const [score, setScore] = useState('');
  const { data } = useLoad(() => api.get<any>(`/api/surveys/csat?days=${days}&score=${score}`), [days, score]);
  if (!data) return <div className="s2-today sv" aria-busy="true" />;
  const s = data.summary;
  const exportCsv = () =>
    downloadCsv(`csat-${days}-ngay.csv`, toCsv(['Ngày', 'Điểm', 'Bình luận', 'Ticket', 'Liên hệ', 'Phụ trách'], data.responses.map((r: any) => [stamp(r.csat_at), r.csat_score, r.csat_comment ?? '', `#${r.number} ${r.subject}`, r.contact_name ?? '', r.owner_name ?? ''])));
  return (
    <div className="s2-today sv sv-res">
      <Back />
      <header className="t2-head" data-tour="page-head">
        <div>
          <h1>Hài lòng sau phiếu hỗ trợ (CSAT)</h1>
          <p>Tự động hỏi “Bạn hài lòng không?” (1–5) khi phiếu hỗ trợ được giải quyết.</p>
        </div>
        <div className="t2-acts r2-acts">
          <ActionMenu label="Thêm thao tác với CSAT">
            <button className="btn secondary" onClick={exportCsv} disabled={!data.responses.length}>
              <Icon name="csv" size={15} /> Xuất CSV
            </button>
            <button className="btn secondary" onClick={() => navigate('settings/helpdesk?tab=csat')}>
              <Icon name="settings" size={15} /> Cài đặt CSAT
            </button>
          </ActionMenu>
        </div>
      </header>

      <div className="sv-range">
        <Seg value={days} onChange={setDays} label="Khoảng thời gian" options={DAYS} />
        <div className="sv-score-f">
          <Select value={score} onChange={setScore} aria="Lọc theo điểm" placeholder="Mọi điểm" options={[5, 4, 3, 2, 1].map((n) => [String(n), `${FACES[n - 1]} ${n} / 5`])} />
        </div>
      </div>
      <Kpis
        tour="csat-stats"
        items={[
          { label: 'Điểm trung bình', value: s.avg == null ? '—' : `${decimal(s.avg)} / 5`, sub: `${num(s.count)} đánh giá` },
          { label: 'Hài lòng (4–5)', value: pctText(s.satisfied_pct) },
          { label: 'Tỉ lệ phản hồi', value: pctText(s.response_rate), sub: `đã gửi ${num(s.sent)} khảo sát` },
        ]}
      />

      <section className="sv-main">
        <div className="sv-charts" data-tour="csat-dist">
          <article className="sv-q">
            <h3>
              <span>Phân bố điểm</span>
            </h3>
            <RankList rows={[5, 4, 3, 2, 1].map((n) => ({ label: `${FACES[n - 1]} ${n}`, n: s.distribution[n - 1] }))} fmt="number" empty="Chưa có đánh giá." />
          </article>
        </div>
        <div className="sv-side" data-tour="csat-list">
          <h2 className="sv-h">Đánh giá</h2>
          {data.responses.length ? (
            <ul className="sv-resp">
              {data.responses.map((r: any) => (
                <li key={r.id} className="sv-click" {...open(`tickets/${r.id}`)}>
                  <div className="sv-resp-h">
                    <span className="sv-face" aria-hidden="true">
                      {FACES[r.csat_score - 1]}
                    </span>
                    <b className="sv-tk">
                      #{r.number} {r.subject}
                    </b>
                    <span className="c2-muted num">{dayMonth(r.csat_at)}</span>
                  </div>
                  <p className="sv-meta">
                    <span className={`sv-score sv-${r.csat_score >= 4 ? 'ok' : r.csat_score <= 2 ? 'bad' : 'mid'}`}>{r.csat_score}/5</span>
                    {r.contact_id ? r.contact_name : '—'}
                    {r.owner_name ? <span className="c2-muted"> · {r.owner_name}</span> : null}
                  </p>
                  {r.csat_comment && <p>“{r.csat_comment}”</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="t2-empty">
              Chưa có đánh giá. Khi phiếu hỗ trợ được giải quyết, khách nhận link đánh giá tự động (<A to="settings/helpdesk?tab=csat">Cài đặt → Dịch vụ → Hài lòng</A>).
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
