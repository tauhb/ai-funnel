import { Suspense, useEffect, useState } from 'react';
import { api, currentLocation } from '../api';
import { singleBusiness } from '../single-business';
import { collectDiagnostics, installDiagnostics, setAutoCapture, type DiagnosticsBlock } from '../feedback/diagnostics';
import { Icon } from '../icons';
import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { act, ActionMenu, Check, navigate, pressable, Spinner, toastError, useLoad, useRoute } from '../ui';
import { GyPanel, Note, Pill, Shot, Shots, Thread } from './GyParts';
import { A } from './parts';
import { AREA_VI, CATEGORIES, ddmm, ddmmHm, DIAG_KEYS, DIAG_LABEL, KIND_VI, SEVERITY_VI, vi, type Category, type DiagKey, type FeedbackMe, type Report, type ThreadEntry } from './gy-model';

/**
 * Góp ý of shell v2 (route feedback, feedback/<id>). One calm form – loại (lỗi / ý tưởng / khác), nội dung, ảnh chụp; the rare
 * fields (mong đợi, các bước, mức độ, thông tin kỹ thuật) fold away – and below it "Góp ý đã gửi" as a small list with status.
 * One report opens in a side panel (conversation, reply, reopen). An idea becomes a wish of Mong muốn. Same API as the classic
 * page (pages/Feedback.tsx, still under ?view=full); the team works the reports in agency/feedback.
 */

const { BuildHint } = lazyPages(() => import('../werkstatt/Build'), 'BuildHint');

const meLoad = () => api.get<FeedbackMe>('/api/feedback/me');

function diagPayload(d: DiagnosticsBlock, removed: Set<DiagKey>) {
  const out: Record<string, unknown> = {};
  if (!removed.has('page')) Object.assign(out, { url: d.url, route: d.route });
  if (!removed.has('account')) Object.assign(out, { location_id: d.location_id });
  if (!removed.has('version')) Object.assign(out, { build: d.build });
  if (!removed.has('browser')) Object.assign(out, { user_agent: d.user_agent, browser: d.browser, os: d.os, language: d.language, timezone: d.timezone, online: d.online });
  if (!removed.has('window')) Object.assign(out, { viewport: d.viewport, screen: d.screen });
  if (!removed.has('errors')) out.errors = d.errors;
  if (!removed.has('api')) out.api_errors = d.api_errors;
  return out;
}

/** What a bug report or question carries along: one line, opened it shows every part with ✕. */
function Diag({ d, removed, setRemoved, account }: { d: DiagnosticsBlock; removed: Set<DiagKey>; setRemoved: (s: Set<DiagKey>) => void; account: string }) {
  const [raw, setRaw] = useState(false);
  const value: Record<DiagKey, string> = {
    page: d.route,
    account,
    version: d.build,
    browser: `${d.browser} · ${d.os}`,
    window: d.viewport,
    errors: d.errors.length ? String(d.errors.length) : 'không có',
    api: d.api_errors.length ? String(d.api_errors.length) : 'không có',
  };
  const keys = DIAG_KEYS.filter((k) => !removed.has(k));
  return (
    <details className="gy-fold" data-tour="fb-diagnostics">
      <summary>
        <Icon name="shield" size={14} /> {keys.length ? 'Gửi kèm thông tin kỹ thuật' : 'Không gửi thông tin kỹ thuật'}
      </summary>
      <div className="gy-diag">
        {keys.length > 0 && (
          <div className="gy-tags">
            {keys.map((k) => (
              <span key={k} className="gy-tag">
                <span className="gy-muted">{DIAG_LABEL[k]}:</span> {value[k]}
                <button type="button" onClick={() => setRemoved(new Set([...removed, k]))} aria-label={`Bỏ ${DIAG_LABEL[k]}`}>
                  ✕
                </button>
              </span>
            ))}
          </div>
        )}
        <span className="gy-row-btns">
          {keys.length > 0 && (
            <button type="button" className="btn small ghost" onClick={() => setRaw(!raw)} aria-expanded={raw}>
              {raw ? 'Ẩn chi tiết' : 'Xem chi tiết'}
            </button>
          )}
          {removed.size > 0 ? (
            <button type="button" className="btn small ghost" onClick={() => setRemoved(new Set())}>
              Lấy lại tất cả
            </button>
          ) : (
            <button type="button" className="btn small ghost" onClick={() => setRemoved(new Set(DIAG_KEYS))}>
              Bỏ tất cả
            </button>
          )}
        </span>
        {raw && keys.length > 0 && <pre className="gy-pre">{JSON.stringify(diagPayload(d, removed), null, 2)}</pre>}
        <small className="gy-muted">Chỉ thông tin kỹ thuật – không có nội dung biểu mẫu, mật khẩu hay khóa. Giúp nhóm tìm lỗi nhanh hơn.</small>
      </div>
    </details>
  );
}

type Done = { id: string; kind: string; number?: number };

function Form({ me, onSent }: { me?: FeedbackMe; onSent: () => void }) {
  const session = useSession();
  const deep = new URLSearchParams(location.search).get('report');
  const [cat, setCat] = useState<Category>(deep === 'wish' || deep === 'question' ? deep : 'bug');
  const blank = { what: '', title: '', expected: '', steps: '', severity: 'mittel', area: 'Sonstiges' };
  const [f, setF] = useState(blank);
  const [shot, setShot] = useState('');
  const [diag, setDiag] = useState(() => collectDiagnostics());
  const [removed, setRemoved] = useState<Set<DiagKey>>(new Set());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => {
    const v = e.target.value;
    setF((x) => ({ ...x, [k]: v }));
  };
  const loc = session.locations.find((l) => l.id === currentLocation());
  const account = `${loc?.name || '–'} · ${session.user.role === 'admin' ? (singleBusiness() ? 'Quản trị viên' : 'Admin agency') : singleBusiness() ? 'Nhân viên' : 'Tài khoản khách'}`;

  const send = async () => {
    if (cat === 'wish' ? !f.title.trim() : !f.what.trim()) return toastError(new Error(cat === 'wish' ? 'Anh chị đặt tên cho ý tưởng nhé' : cat === 'question' ? 'Anh chị viết câu hỏi nhé' : 'Anh chị tả ngắn chuyện gì đã xảy ra nhé'));
    setBusy(true);
    try {
      const body: Record<string, unknown> = { category: cat, location_id: currentLocation(), screenshot: shot || undefined };
      if (cat === 'wish') Object.assign(body, { title: f.title, what: f.what, area: f.area });
      else
        Object.assign(body, {
          what: f.what,
          expected: cat === 'bug' ? f.expected : '',
          steps: cat === 'bug' ? f.steps : '',
          severity: f.severity,
          diagnostics: removed.size === DIAG_KEYS.length ? false : diagPayload(diag, removed),
        });
      const r = await api.post<Done>('/api/feedback/reports', body);
      setDone(r);
      onSent();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <section className="gy-card gy-done" data-tour="fb-done" aria-live="polite">
        <Icon name="ok" size={28} />
        <div>
          <h2>{done.kind === 'wish' ? 'Ý tưởng đã vào Mong muốn' : `Đã nhận ${done.kind === 'question' ? 'câu hỏi' : 'góp ý'} #${done.number ?? ''}`}</h2>
          <p className="gy-muted">{done.kind === 'wish' ? 'Mọi người giờ có thể bình chọn cho ý tưởng này.' : 'Anh chị sẽ được báo khi nhóm trả lời hoặc đổi trạng thái.'}</p>
          <span className="gy-row-btns">
            <button className="btn" onClick={() => navigate(done.kind === 'wish' ? `wishes/${done.id}` : `feedback/${done.id}`)}>
              {done.kind === 'wish' ? 'Xem mong muốn' : 'Xem góp ý'}
            </button>
            {done.kind === 'wish' && (
              <Suspense fallback={null}>
                <BuildHint wishId={done.id} onBefore={() => setDone(null)} />
              </Suspense>
            )}
            <button className="btn ghost" onClick={() => (setDone(null), setF(blank), setShot(''), setRemoved(new Set()), setDiag(collectDiagnostics()))}>
              Gửi thêm
            </button>
          </span>
        </div>
      </section>
    );

  return (
    <section className="gy-card gy-form" aria-label="Gửi góp ý">
      <div className="gy-seg" role="radiogroup" aria-label="Loại góp ý" data-tour="fb-category">
        {CATEGORIES.map(([k, l, icon]) => (
          <button key={k} type="button" role="radio" aria-checked={cat === k} onClick={() => setCat(k)}>
            <Icon name={icon} size={15} /> {l}
          </button>
        ))}
      </div>
      {cat === 'wish' && (
        <label className="gy-f" data-tour="fb-title">
          <span>Tên ý tưởng</span>
          <input value={f.title} onChange={set('title')} maxLength={200} placeholder="Ví dụ: nhắc lịch hẹn qua Zalo" />
        </label>
      )}
      <label className="gy-f" data-tour="fb-what">
        <span>{cat === 'wish' ? 'Mô tả' : cat === 'question' ? 'Câu hỏi' : 'Chuyện gì đã xảy ra?'}</span>
        <textarea
          rows={4}
          value={f.what}
          onChange={set('what')}
          placeholder={cat === 'wish' ? 'Anh chị muốn làm được gì? Dùng thường xuyên không?' : cat === 'question' ? 'Làm sao để…' : 'Ví dụ: bấm Lưu ở hồ sơ khách thì vòng xoay quay mãi.'}
        />
      </label>
      {cat === 'wish' && (
        <label className="gy-f gy-f-half">
          <span>Lĩnh vực</span>
          <select value={f.area} onChange={set('area')}>
            {(me?.areas ?? Object.keys(AREA_VI)).map((a) => (
              <option key={a} value={a}>
                {AREA_VI[a] ?? a}
              </option>
            ))}
          </select>
        </label>
      )}
      {cat === 'bug' && (
        <details className="gy-fold">
          <summary>Thêm chi tiết · mức độ: {SEVERITY_VI[f.severity] ?? f.severity}</summary>
          <div className="gy-two">
            <label className="gy-f">
              <span>Anh chị mong đợi điều gì?</span>
              <textarea rows={2} value={f.expected} onChange={set('expected')} />
            </label>
            <label className="gy-f">
              <span>Các bước để thấy lại lỗi</span>
              <textarea rows={2} value={f.steps} onChange={set('steps')} placeholder={'1. …\n2. …'} />
            </label>
          </div>
          <label className="gy-f gy-f-half" data-tour="fb-severity">
            <span>Mức độ</span>
            <select value={f.severity} onChange={set('severity')}>
              {(me?.severities ?? Object.entries(SEVERITY_VI)).map(([k]) => (
                <option key={k} value={k}>
                  {SEVERITY_VI[k] ?? k}
                </option>
              ))}
            </select>
          </label>
        </details>
      )}
      <div className="gy-f">
        <span>Ảnh chụp</span>
        <Shot value={shot} onChange={setShot} />
      </div>
      {cat !== 'wish' ? <Diag d={diag} removed={removed} setRemoved={setRemoved} account={account} /> : <small className="gy-muted">Ý tưởng hiện cho mọi người dùng, không kèm tên và tài khoản của anh chị.</small>}
      <div className="gy-send">
        <button className="btn" data-tour="fb-send" disabled={busy} onClick={() => void send()}>
          <Icon name="send" size={15} /> {busy ? 'Đang gửi…' : 'Gửi'}
        </button>
      </div>
    </section>
  );
}

function Sent({ list }: { list: ReturnType<typeof useLoad<Report[]>> }) {
  const [filter, setFilter] = useState<'all' | 'open' | 'done'>('all');
  const rows = (list.data ?? []).filter((r) => (filter === 'all' ? true : filter === 'open' ? !r.status.done : r.status.done));
  const open = (r: Report) => navigate(r.url.replace(/^\/app\//, ''));
  return (
    <section className="gy-sent" aria-label="Góp ý đã gửi">
      <div className="gy-sent-head">
        <h2>Góp ý đã gửi</h2>
        <div className="gy-chips" role="group" aria-label="Lọc góp ý" data-tour="fb-filter">
          {(
            [
              ['all', 'Tất cả'],
              ['open', 'Đang mở'],
              ['done', 'Đã xong'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {list.loading && !list.data ? (
        <Spinner />
      ) : rows.length ? (
        <ul className="t2-rows gy-list" data-tour="fb-list">
          {rows.map((r) => {
            const [kind, icon] = KIND_VI[r.kind] ?? KIND_VI.bug;
            return (
              <li key={r.id} className={`t2-row gy-item${r.unread ? ' unread' : ''}`} {...pressable(() => open(r))} aria-label={`${kind} ${r.number ? `#${r.number} ` : ''}${r.title}`}>
                <span className={`gy-kind-ico k-${r.kind}`} aria-hidden="true">
                  <Icon name={icon} size={15} />
                </span>
                <span className="gy-nm">
                  <b>
                    {r.number ? <span className="gy-muted">#{r.number} </span> : null}
                    {r.title}
                  </b>
                  <small>
                    {kind} · cập nhật {ddmm(r.updated_at)}
                    {r.version ? ` · phiên bản ${r.version}` : ''}
                    {r.duplicate_of ? ` · gộp với #${r.duplicate_of.number}` : ''}
                  </small>
                </span>
                {r.unread && <span className="gy-dot" aria-label="Mới" />}
                <Pill s={r.status} kind={r.kind} />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="t2-empty" data-tour="fb-list">
          {filter === 'all' ? 'Chưa gửi góp ý nào.' : 'Không có góp ý nào ở đây.'}
        </p>
      )}
    </section>
  );
}

function Prefs({ me, onChange, onClose }: { me: FeedbackMe; onChange: (m: FeedbackMe) => void; onClose: () => void }) {
  const save = async (p: Record<string, unknown>) => {
    const r = await act(() => api.put<FeedbackMe>('/api/feedback/prefs', p), 'Đã lưu');
    if (r) (onChange(r), setAutoCapture(r.prefs.auto_capture && r.capture_client));
  };
  return (
    <GyPanel label="Tùy chọn góp ý" onClose={onClose}>
      <div className="gy-prefs" data-tour="fb-prefs">
        <Check
          checked={me.prefs.auto_capture}
          onChange={(v) => void save({ auto_capture: v })}
          label={
            <span>
              Tự báo lỗi kỹ thuật <small className="gy-muted">– lỗi của trình duyệt gửi cho nhóm, không kèm nội dung{me.auto_capture_default ? ' (mặc định cho admin)' : ''}</small>
            </span>
          }
        />
        <Check checked={me.prefs.email} onChange={(v) => void save({ email: v })} label="Gửi email khi nhóm trả lời hoặc đổi trạng thái" />
        <small className="gy-muted">Thông báo đẩy chỉnh ở Cài đặt → Tài khoản của tôi.</small>
      </div>
    </GyPanel>
  );
}

function ReportPanel({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const d = useLoad<any>(() => api.get(`/api/feedback/reports/${id}`), [id]);
  const [text, setText] = useState('');
  const [shot, setShot] = useState('');
  const [busy, setBusy] = useState(false);
  const [reopen, setReopen] = useState<string | null>(null);
  useEffect(() => void (d.data && onChanged()), [d.data?.report?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const r: Report & { created_at: string; platform?: string; reason?: string; note?: string } | undefined = d.data?.report;
  const [kind] = r ? (KIND_VI[r.kind] ?? KIND_VI.bug) : ['Góp ý'];
  return (
    <GyPanel
      label={r ? `${r.number ? `#${r.number} ` : ''}${r.title}` : 'Góp ý'}
      onClose={onClose}
      head={
        r ? (
          <div className="gy-ph-t">
            <h2>
              {r.number ? <span className="gy-muted">#{r.number} </span> : null}
              {r.title}
            </h2>
            <span className="gy-meta">
              <Pill s={r.status} kind={r.kind} /> {kind} · gửi {ddmmHm(r.created_at)}
              {r.platform === 'android' ? ' · ứng dụng Android' : ''}
            </span>
          </div>
        ) : undefined
      }
    >
      {d.error ? (
        <p className="t2-empty">{vi(d.error)}</p>
      ) : !d.data || !r ? (
        <Spinner />
      ) : (
        <>
          {r.duplicate_of && (
            <Note>
              Đã gộp với{' '}
              <A to={r.duplicate_of.url.replace(/^\/app\//, '')} className="gy-link">
                #{r.duplicate_of.number} {r.duplicate_of.title}
              </A>{' '}
              – anh chị sẽ được báo ở đó.
            </Note>
          )}
          {r.version && (
            <Note tone="ok">
              <Icon name="ok" size={14} /> {r.kind === 'wish' ? 'Đã làm' : 'Đã sửa'} ở phiên bản <b>{r.version}</b>
              {r.note ? ` – ${r.note}` : ''}
            </Note>
          )}
          {r.reason && <Note>Lý do của nhóm: {vi(r.reason)}</Note>}
          <div className="gy-body">
            {d.data.body ? <p className="gy-text">{d.data.body}</p> : <p className="gy-muted">Tự ghi nhận – nhóm xem chi tiết.</p>}
            {d.data.expected && (
              <>
                <h3>Mong đợi</h3>
                <p className="gy-text">{d.data.expected}</p>
              </>
            )}
            {d.data.steps && (
              <>
                <h3>Các bước</h3>
                <p className="gy-text">{d.data.steps}</p>
              </>
            )}
            <Shots files={d.data.files} />
          </div>
          <div data-tour="fb-thread">
            <h3>Trao đổi</h3>
            <Thread items={d.data.thread as ThreadEntry[]} />
          </div>
          {d.data.can_reply && (
            <div className="gy-reply" data-tour="fb-reply">
              <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Thêm thông tin cho nhóm…" aria-label="Trả lời nhóm" />
              <div className="gy-reply-foot">
                <Shot value={shot} onChange={setShot} compact />
                <button
                  className="btn"
                  disabled={busy || (!text.trim() && !shot)}
                  onClick={async () => {
                    setBusy(true);
                    const x = await act(() => api.post(`/api/feedback/reports/${id}/messages`, { body: text, screenshot: shot || undefined }), 'Đã gửi');
                    setBusy(false);
                    if (x) (setText(''), setShot(''), d.setData(x));
                  }}
                >
                  <Icon name="send" size={14} /> Gửi
                </button>
              </div>
            </div>
          )}
          {d.data.can_reopen &&
            (reopen === null ? (
              <button className="btn secondary gy-self" data-tour="fb-reopen" onClick={() => setReopen('')}>
                <Icon name="refresh" size={14} /> Mở lại
              </button>
            ) : (
              <div className="gy-reply">
                <label className="gy-f">
                  <span>Điều gì vẫn chưa được?</span>
                  <textarea rows={3} value={reopen} onChange={(e) => setReopen(e.target.value)} autoFocus />
                </label>
                <span className="gy-row-btns">
                  <button
                    className="btn"
                    onClick={async () => {
                      const x = await act(() => api.post(`/api/feedback/reports/${id}/reopen`, { reason: reopen }), 'Đã mở lại');
                      if (x) (d.setData(x), setReopen(null), onChanged());
                    }}
                  >
                    Mở lại
                  </button>
                  <button className="btn ghost" onClick={() => setReopen(null)}>
                    Hủy
                  </button>
                </span>
              </div>
            ))}
          {d.data.diagnostics && Object.keys(d.data.diagnostics).length > 0 && (
            <details className="gy-fold">
              <summary>Thông tin kỹ thuật đã gửi kèm</summary>
              <pre className="gy-pre">{JSON.stringify(d.data.diagnostics, null, 2)}</pre>
            </details>
          )}
        </>
      )}
    </GyPanel>
  );
}

export function FeedbackHome() {
  const route = useRoute();
  const session = useSession();
  const me = useLoad(meLoad, []);
  const list = useLoad<Report[]>(() => api.get('/api/feedback/reports'), []);
  const [prefs, setPrefs] = useState(false);
  const id = route[1];
  useEffect(() => installDiagnostics(), []);
  const reload = () => (void list.reload(), void me.reload());
  return (
    <div className="s2-today gy gy-fb">
      <header className="t2-head">
        <div>
          <h1>Góp ý</h1>
          <p>Báo lỗi, gửi ý tưởng hay hỏi nhóm – kèm ảnh chụp.</p>
        </div>
        <div className="t2-acts">
          <A to="wishes" className="btn secondary">
            <Icon name="vote" size={15} /> Mong muốn
          </A>
          <ActionMenu label="Thêm thao tác cho góp ý" tour="fb-more" holds="fb-prefs">
            {me.data && (
              <button className="btn secondary" data-tour-holds="fb-prefs" onClick={() => setPrefs(true)}>
                Tùy chọn
              </button>
            )}
            <A to="wishes/changelog" className="btn secondary">
              Có gì mới
            </A>
            {session.user.role === 'admin' && (
              <A to="agency/feedback" className="btn secondary">
                {singleBusiness() ? 'Xử lý góp ý' : 'Xử lý góp ý (agency)'}
              </A>
            )}
            <A to="feedback?view=full" className="btn secondary">
              Bản đầy đủ
            </A>
          </ActionMenu>
        </div>
      </header>
      <div className="gy-cols">
        <Form me={me.data} onSent={reload} />
        <Sent list={list} />
      </div>
      {prefs && me.data && <Prefs me={me.data} onChange={me.setData} onClose={() => setPrefs(false)} />}
      {id && <ReportPanel key={id} id={id} onClose={() => navigate('feedback')} onChanged={reload} />}
    </div>
  );
}
