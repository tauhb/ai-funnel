import { useState } from 'react';
import { api } from '../api';
import { lazyPages } from '../lazy';
import { act, ActionMenu, Check, Modal, navigate, pressable, useLoad } from '../ui';
import { A } from './parts';
import { money, num } from './shop-parts';
import { CONFIDENCE, PACE_TONE, SEQ_STATE, periodLabel, salesTab } from './sales-model';
import { SalesTabs } from './sales-parts';
import './sales2.css';

/**
 * Bán hàng v2 – the tabs beside Báo giá (route sales/<tab>): email sequences, quotas with the ranking, duplicate contacts and
 * who sees which records. Lists in at most five columns; the editors (sequence, quotas, merging, access rules) are the
 * classic dialogs, loaded on demand. The classic page stays under ?view=full.
 */
const { SequenceEditor, SequenceDetail } = lazyPages(() => import('../pages/SalesSequences'), 'SequenceEditor', 'SequenceDetail');
const { QuotaEditor } = lazyPages(() => import('../pages/SalesQuotas'), 'QuotaEditor');
const { MergeDialog } = lazyPages(() => import('../pages/SalesDupes'), 'MergeDialog');
const { SalesAccess } = lazyPages(() => import('../pages/SalesAccess'), 'SalesAccess');

export function SalesHome({ tab }: { tab?: string }) {
  const cur = salesTab(tab);
  return (
    <div className="s2-today sl2">
      <SalesTabs cur={cur} />
      {cur === 'sequences' && <Sequences />}
      {cur === 'quotas' && <Quotas />}
      {cur === 'dupes' && <Dupes />}
      {cur === 'access' && <Access />}
    </div>
  );
}

function More({ tab }: { tab: string }) {
  return (
    <ActionMenu label="Thêm thao tác">
      <A to="opportunities">Cơ hội</A>
      <A to={`sales/${tab}?view=full`}>Bản đầy đủ</A>
    </ActionMenu>
  );
}

// --- sequences ----------------------------------------------------------------------------------------------------------------------

interface Seq {
  id: string;
  name: string;
  status: string;
  mode: string;
  steps: number;
  enrolled: number;
  active: number;
  sent: number;
  replied: number;
  meetings: number;
}

function Sequences() {
  const list = useLoad<Seq[]>(() => api.get('/api/sequences'), []);
  const cfg = useLoad<{ tokens: string[]; my_mailbox?: { connected: boolean; address?: string; tracking?: boolean }; can_configure?: boolean; daily_limit: number; max_daily_limit: number }>(() => api.get('/api/sequence-settings'), []);
  const [open, setOpen] = useState<string | null>(null);
  const [create, setCreate] = useState(false);
  const [limit, setLimit] = useState<string | null>(null);
  const tokens = cfg.data?.tokens ?? [];
  const mb = cfg.data?.my_mailbox;
  const rows = list.data ?? [];
  const running = rows.filter((s) => s.status === 'active').length;
  return (
    <>
      <header className="t2-head">
        <div>
          <h1>Chuỗi email bám đuổi</h1>
          <p>
            {rows.length ? (
              <>
                <b className="num">{num(running)}</b> chuỗi đang chạy ·{' '}
              </>
            ) : null}
            {mb ? (
              mb.connected ? (
                <>
                  Gửi từ <b>{mb.address}</b>
                  {mb.tracking ? '' : ' · không đếm lượt mở'}
                </>
              ) : (
                <>
                  Chưa nối hộp thư – <A to="settings">nối trong Cài đặt</A>
                </>
              )
            ) : null}
          </p>
        </div>
        <div className="t2-acts">
          <button className="btn" onClick={() => setCreate(true)} data-tour="seq-new">
            + Chuỗi mới
          </button>
          <ActionMenu label="Thêm thao tác">
            {cfg.data?.can_configure && (
              <button type="button" onClick={() => setLimit(String(cfg.data!.daily_limit))}>
                Giới hạn gửi mỗi ngày
              </button>
            )}
            <A to="opportunities">Cơ hội</A>
            <A to="sales/sequenzen?view=full">Bản đầy đủ</A>
          </ActionMenu>
        </div>
      </header>
      {!list.data ? (
        <div aria-busy="true" />
      ) : !rows.length ? (
        <div className="sl2-empty" data-tour="seq-list">
          <p>Chăm khách mới qua nhiều bước – email, gọi, LinkedIn – và tự dừng khi khách trả lời.</p>
          <button className="btn" onClick={() => setCreate(true)}>
            Tạo chuỗi đầu tiên
          </button>
        </div>
      ) : (
        <table className="t2-table sl2-table" data-tour="seq-list">
          <thead>
            <tr>
              <th>Chuỗi</th>
              <th>Trạng thái</th>
              <th className="r sl2-hm">Bước</th>
              <th className="r">Đang chạy</th>
              <th className="r">Trả lời</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const st = SEQ_STATE[s.status] ?? [s.status, ''];
              return (
                <tr key={s.id} {...pressable(() => setOpen(s.id))} aria-label={`Mở ${s.name}`}>
                  <td>
                    <b>{s.name}</b>
                    {s.mode === 'individual' && <small className="sl2-sub">Thư riêng từng người</small>}
                  </td>
                  <td>
                    <span className={`sl2-pill ${st[1]}`}>{st[0]}</span>
                  </td>
                  <td className="r num sl2-hm">{num(s.steps)}</td>
                  <td className="r num">
                    {num(s.active)}
                    <small className="sl2-sub">/{num(s.enrolled)} đã nhận</small>
                  </td>
                  <td className="r num">
                    {num(s.replied)}
                    {s.meetings > 0 && <small className="sl2-sub">{num(s.meetings)} lịch hẹn</small>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {create && <SequenceEditor tokens={tokens} onClose={() => setCreate(false)} onSaved={(s: Seq) => (setCreate(false), list.reload(), setOpen(s.id))} />}
      {open && <SequenceDetail id={open} tokens={tokens} onClose={() => setOpen(null)} onChanged={list.reload} />}
      {limit !== null && cfg.data && (
        <Modal
          title="Giới hạn gửi mỗi ngày"
          onClose={() => setLimit(null)}
          footer={
            <button className="btn" onClick={async () => (await act(() => api.put('/api/sequence-settings', { daily_limit: Number(limit) }), 'Đã lưu giới hạn')) && (setLimit(null), cfg.reload())}>
              Lưu
            </button>
          }
        >
          <label className="sl2-f">
            <span>Số email từ chuỗi mỗi người được gửi một ngày (tối đa {num(cfg.data.max_daily_limit)})</span>
            <input type="number" min={0} max={cfg.data.max_daily_limit} value={limit} onChange={(e) => setLimit(e.target.value)} aria-label="Giới hạn mỗi ngày" />
          </label>
        </Modal>
      )}
    </>
  );
}

// --- quotas -------------------------------------------------------------------------------------------------------------------------

interface QuotaRow {
  scope: string;
  subject_id: string;
  name: string;
  target: number | null;
  achieved: number;
  attainment_pct: number | null;
  pace: string;
  pace_label: string;
  weighted_pipeline: number;
  gap: number | null;
}
interface Quotas {
  period: { kind: string; start: string; label: string; prev: string; next: string; elapsed_pct: number; days_left: number };
  metric: string;
  metric_labels: Record<string, string>;
  currency: string;
  visibility: string;
  can_edit: boolean;
  rows: QuotaRow[];
  leaderboard?: string | null;
}

function Quotas() {
  const [kind, setKind] = useState('month');
  const [start, setStart] = useState('');
  const [metric, setMetric] = useState('won_value');
  const qs = `period=${kind}&metric=${metric}${start ? `&start=${start}` : ''}`;
  const q = useLoad<Quotas>(() => api.get(`/api/quotas?${qs}`), [qs]);
  const lb = useLoad<{ rows: (QuotaRow & { rank: number; me?: boolean })[]; visibility: string; total: number } | null>(() => api.get<any>(`/api/leaderboard?${qs}`).catch(() => null), [qs]);
  const [edit, setEdit] = useState(false);
  const data = q.data;
  const isMoney = metric === 'won_value';
  const fmt = (n: number | null | undefined) => (n == null ? '—' : isMoney ? money(n * 100, data?.currency ?? 'VND') : num(n));
  const people = (data?.rows ?? []).filter((r) => r.scope === 'user');
  const teams = (data?.rows ?? []).filter((r) => r.scope === 'team');
  const board = lb.data?.rows ?? [];
  const top = board.length ? Math.max(1, ...board.map((r) => r.achieved)) : 1;
  const table = (list: QuotaRow[]) => (
    <table className="t2-table sl2-table">
      <thead>
        <tr>
          <th>Tên</th>
          <th className="r sl2-hm">Mục tiêu</th>
          <th className="r">Đã đạt</th>
          <th className="sl2-barh">Tiến độ</th>
          <th className="r sl2-hm">Còn thiếu</th>
        </tr>
      </thead>
      <tbody>
        {list.map((r) => (
          <tr key={`${r.scope}${r.subject_id}`}>
            <td>
              <b>{r.name}</b>
            </td>
            <td className="r num sl2-hm">{fmt(r.target)}</td>
            <td className="r num">{fmt(r.achieved)}</td>
            <td>
              <span className="sl2-prog">
                <span className={`sl2-bar ${PACE_TONE[r.pace] ?? ''}`} role="img" aria-label={r.attainment_pct == null ? 'Chưa có mục tiêu' : `${r.attainment_pct}%`}>
                  <i style={{ width: `${Math.max(0, Math.min(100, r.attainment_pct ?? 0))}%` }} />
                </span>
                <small>{r.attainment_pct == null ? r.pace_label : `${r.attainment_pct}% · ${r.pace_label}`}</small>
              </span>
            </td>
            <td className="r num sl2-hm">
              {r.gap == null ? '—' : fmt(r.gap)}
              {isMoney && r.weighted_pipeline > 0 && <small className="sl2-sub">đang theo {fmt(r.weighted_pipeline)}</small>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <>
      <header className="t2-head">
        <div>
          <h1>Chỉ tiêu & xếp hạng</h1>
          <p>{data ? `${periodLabel(data.period.kind, data.period.start)} · đã qua ${Math.round(data.period.elapsed_pct)}% thời gian${data.period.days_left ? `, còn ${data.period.days_left} ngày` : ''}` : ' '}</p>
        </div>
        <div className="t2-acts">
          {data?.can_edit && (
            <button className="btn" onClick={() => setEdit(true)} data-tour="quota-edit">
              Đặt chỉ tiêu
            </button>
          )}
          <More tab="quoten" />
        </div>
      </header>
      <div className="sl2-tools" data-tour="quota-page">
        <div className="sl2-seg" role="group" aria-label="Kỳ">
          {(
            [
              ['month', 'Tháng'],
              ['quarter', 'Quý'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => (setKind(k), setStart(''))}>
              {l}
            </button>
          ))}
        </div>
        {data && (
          <span className="sl2-nav">
            <button type="button" className="icon-btn" onClick={() => setStart(data.period.prev)} aria-label="Kỳ trước">
              ‹
            </button>
            <b>{periodLabel(data.period.kind, data.period.start)}</b>
            <button type="button" className="icon-btn" onClick={() => setStart(data.period.next)} aria-label="Kỳ sau">
              ›
            </button>
          </span>
        )}
        <select className="sl2-sel" value={metric} onChange={(e) => setMetric(e.target.value)} aria-label="Tính theo">
          {Object.entries(data?.metric_labels ?? { won_value: 'Doanh thu đã chốt', won_count: 'Số cơ hội đã chốt' }).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </div>
      {!data ? (
        <div aria-busy="true" />
      ) : data.visibility === 'off' ? (
        <p className="t2-empty">Chỉ tiêu đang tắt ở doanh nghiệp này.</p>
      ) : (
        <div className="sl2-two">
          <section data-tour="quota-table">
            {people.length ? table(people) : <p className="t2-empty">Kỳ này chưa có chỉ tiêu và chưa chốt được gì.</p>}
            {teams.length > 0 && (
              <>
                <h2 className="sl2-h2">Nhóm</h2>
                {table(teams)}
              </>
            )}
          </section>
          <aside className="sl2-board" data-tour="quota-board">
            <h2 className="sl2-h2">Xếp hạng</h2>
            {!board.length ? (
              <p className="c2-muted">Kỳ này chưa ai chốt được.</p>
            ) : (
              <ol>
                {board.map((r) => (
                  <li key={r.subject_id} className={r.me ? 'me' : ''}>
                    <span className="sl2-rank">{r.rank}</span>
                    <span className="sl2-who">
                      <b>
                        {r.name}
                        {r.me ? ' (bạn)' : ''}
                      </b>
                      <span className="sl2-bar">
                        <i style={{ width: `${(r.achieved / top) * 100}%` }} />
                      </span>
                    </span>
                    <span className="num">{fmt(r.achieved)}</span>
                  </li>
                ))}
              </ol>
            )}
            {lb.data?.visibility === 'own' && <p className="c2-muted sl2-small">Bạn chỉ thấy vị trí của mình – có {num(lb.data.total)} người trong bảng.</p>}
          </aside>
        </div>
      )}
      {edit && data && <QuotaEditor data={data} onClose={() => setEdit(false)} onSaved={() => (setEdit(false), q.reload(), lb.reload())} />}
    </>
  );
}

// --- duplicates ---------------------------------------------------------------------------------------------------------------------

interface DupeContact {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  company?: string;
  city?: string;
  created_at: string;
  owner_name?: string;
  counts?: Record<string, number>;
}
interface DupeGroup {
  key: string;
  confidence: string;
  reasons: string[];
  keep: string;
  contacts: DupeContact[];
}

function Dupes() {
  const [min, setMin] = useState('');
  const list = useLoad<{ scanned: number; total: number; groups: DupeGroup[]; reasons: Record<string, string> }>(() => api.get(`/api/contact-duplicates${min ? `?min=${min}` : ''}`), [min]);
  const [merge, setMerge] = useState<{ keep: string; from: string } | null>(null);
  const [keeps, setKeeps] = useState<Record<string, string>>({});
  const data = list.data;
  return (
    <>
      <header className="t2-head">
        <div>
          <h1>Khách trùng lặp</h1>
          <p>{data ? `Đã kiểm ${num(data.scanned)} khách · ${num(data.total)} cặp có thể trùng` : ' '}</p>
        </div>
        <div className="t2-acts">
          <More tab="dubletten" />
        </div>
      </header>
      <div className="sl2-tools">
        <Check checked={min === 'high'} onChange={(v) => setMin(v ? 'high' : '')} label="Chỉ trường hợp chắc chắn" />
      </div>
      {!data ? (
        <div aria-busy="true" />
      ) : !data.groups.length ? (
        <p className="t2-empty" data-tour="dupe-list">Không thấy khách trùng. Hệ thống so email, số điện thoại (mọi cách viết) và tên cùng công ty.</p>
      ) : (
        <div className="sl2-dupes" data-tour="dupe-list">
          {data.groups.map((g) => {
            const keepId = keeps[g.key] ?? g.keep;
            const conf = CONFIDENCE[g.confidence] ?? [g.confidence, ''];
            return (
              <section className="sl2-dupe" key={g.key}>
                <header>
                  <span className={`sl2-pill ${conf[1]}`}>{conf[0]}</span>
                  <small className="c2-muted">{g.reasons.map((r) => data.reasons[r] ?? r).join(' · ')}</small>
                  <button type="button" className="btn small ghost" onClick={async () => (await act(() => api.post('/api/contact-duplicates/ignore', { contact_ids: g.contacts.map((c) => c.id) }), 'Sẽ không gợi ý nữa')) && list.reload()}>
                    Không phải một người
                  </button>
                </header>
                <div className="sl2-people">
                  {g.contacts.map((c) => {
                    const keep = c.id === keepId;
                    return (
                      <div key={c.id} className={`sl2-person${keep ? ' keep' : ''}`}>
                        <div className="sl2-ptop">
                          <A to={`contacts/${c.id}`}>{c.name}</A>
                          {keep && <span className="sl2-pill run">Giữ lại</span>}
                        </div>
                        <small>{[c.email, c.phone].filter(Boolean).join(' · ') || '—'}</small>
                        <small className="c2-muted">{[c.company, c.city, c.owner_name].filter(Boolean).join(' · ') || ' '}</small>
                        <div className="sl2-pacts">
                          {keep ? (
                            <small className="c2-muted">Cái còn lại sẽ gộp vào đây</small>
                          ) : (
                            <>
                              <button type="button" className="btn small ghost" onClick={() => setKeeps({ ...keeps, [g.key]: c.id })}>
                                Giữ cái này
                              </button>
                              <button type="button" className="btn small" data-tour={merge ? undefined : 'dupe-merge'} onClick={() => setMerge({ keep: keepId, from: c.id })}>
                                Gộp vào cái giữ lại…
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {merge && <MergeDialog keepId={merge.keep} fromId={merge.from} onClose={() => setMerge(null)} onDone={() => (setMerge(null), list.reload())} />}
    </>
  );
}

// --- access -------------------------------------------------------------------------------------------------------------------------

function Access() {
  return (
    <>
      <header className="t2-head">
        <div>
          <h1>Ai xem được gì</h1>
          <p>Nhóm bán hàng và quyền xem khách, cơ hội của từng người.</p>
        </div>
        <div className="t2-acts">
          <button type="button" className="btn secondary" onClick={() => navigate('settings/team')}>
            Thành viên
          </button>
          <More tab="zugriff" />
        </div>
      </header>
      <div className="sl2-classic">
        <SalesAccess />
      </div>
    </>
  );
}
