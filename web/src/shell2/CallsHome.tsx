import { ArrowLeft, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api, currentLocation } from '../api';
import { Icon, type IconName } from '../icons';
import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { act, ActionMenu, confirmAsk, navigate, pressable, Spinner, toast, useLoad } from '../ui';
import { A } from './parts';
import { initials } from './profile-model';
import { Delta, RankList, TrendChart } from './ReportParts';
import {
  directionWord,
  fullTime,
  intelStateWord,
  keepRow,
  lengthOf,
  listTime,
  MORE_TABS,
  perDay,
  rankBy,
  routeWord,
  sentimentWord,
  statusWord,
  TABS,
  talkText,
  duration,
  viewOf,
  type CallTab,
  type SetupTab,
} from './calls-model';
import './inbox.css';
import './reports.css';
import './calls.css';

// The classic parts are loaded on demand (they keep their own chunks): the call button, the notes, the browser phone,
// the AI call history, the ticket dialog and the whole pages behind the small tabs.
const { CallButton, TelephonySettings } = lazyPages(() => import('../pages/Calls'), 'CallButton', 'TelephonySettings');
const { CallNotes } = lazyPages(() => import('../pages/CallsNotes'), 'CallNotes');
const { PhoneDialButton } = lazyPages(() => import('../pages/Phone'), 'PhoneDialButton');
const { AiCallButton } = lazyPages(() => import('../pages/VoiceAi'), 'AiCallButton');
const { NewTicket } = lazyPages(() => import('../pages/Tickets'), 'NewTicket');
const { CallsNumbers } = lazyPages(() => import('../pages/CallsNumbers'), 'CallsNumbers');
const { CallsFlows } = lazyPages(() => import('../pages/CallsFlows'), 'CallsFlows');
const { CallScripts } = lazyPages(() => import('../pages/CallScripts'), 'CallScripts');
const { CallsDialer } = lazyPages(() => import('../pages/CallsDialer'), 'CallsDialer');
const { CallsIntel } = lazyPages(() => import('../pages/CallsIntel'), 'CallsIntel');

/** Whether the signed-in person may change the telephone setup (numbers, menus, scripts, settings). */
function useCanSettings(): boolean {
  const s = useSession();
  return s.user.role === 'admin' || !s.user.permissions || s.user.permissions.includes('settings');
}

const callIcon = (c: { direction: string; status: string; missed?: boolean }): IconName => (c.status === 'voicemail' ? 'voicemail' : c.missed ? 'callMissed' : c.direction === 'in' ? 'callIn' : 'callOut');
const tone = (c: any) => (c.missed && c.status !== 'voicemail' ? 'bad' : c.status === 'voicemail' ? 'warn' : c.answered ? '' : 'off');
const numberOf = (c: any) => (c.direction === 'in' ? c.from_number : c.to_number) as string;
const who = (c: any) => c.contact_name || numberOf(c) || 'Số ẩn';

/**
 * Cuộc gọi of shell v2: the call log in two columns like Tin nhắn – the list with Tất cả / Gọi nhỡ / Có ghi âm and the open call
 * (recording, voicemail text, AI summary, notes, Gọi lại). Thống kê and Tổng đài (numbers, phone menus, scripts, settings) are small
 * views beside it; the power dialer and the conversation analysis open from ⋯. The classic page stays under ?view=full.
 * Addresses: `calls`, `calls/log/<id>`, `calls/stats`, `calls/numbers|ivr|scripts|settings`, `calls/dialer`, `calls/intel[/<id>]`.
 */
export function CallsHome({ tab, item }: { tab?: string; item?: string }) {
  const { view, setup } = viewOf(tab);
  const can = useCanSettings();
  if (view === 'stats')
    return (
      <Page on="stats">
        <Stats />
      </Page>
    );
  if (view === 'setup')
    return <Page on="setup">{can ? <Setup tab={setup!} /> : <p className="cg3-empty">Số điện thoại, menu tổng đài và cài đặt do agency hoặc người có quyền cài đặt quản lý.</p>}</Page>;
  if (view === 'dialer')
    return (
      <Page on="dialer">
        <div className="cg3-embed">
          <CallsDialer />
        </div>
      </Page>
    );
  if (view === 'intel')
    return (
      <Page on="intel">
        <div className="cg3-embed">
          <CallsIntel open={item} />
        </div>
      </Page>
    );
  return <Log initial={tab === 'log' ? item : undefined} />;
}

/** Nhật ký · Thống kê · Tổng đài. */
function Views({ on }: { on: string }) {
  const can = useCanSettings();
  return (
    <nav className="cg3-views" aria-label="Chế độ xem cuộc gọi">
      <A to="calls" className={on === 'log' ? 'on' : ''}>
        Nhật ký
      </A>
      <A to="calls/stats" className={on === 'stats' ? 'on' : ''} holds={on === 'stats' ? undefined : 'calls-stats'}>
        Thống kê
      </A>
      {can && (
        <A to="calls/numbers" className={on === 'setup' ? 'on' : ''} holds={on === 'setup' ? undefined : 'tab-ivr'}>
          Tổng đài
        </A>
      )}
    </nav>
  );
}

/** The ⋯ of the screen: the power dialer, the conversation analysis, the classic page. */
function MoreMenu({ children }: { children?: React.ReactNode }) {
  return (
    <ActionMenu label="Thêm">
      {children}
      <A to="calls/dialer" className="btn secondary">
        <Icon name="phone" size={16} /> Power-Dialer
      </A>
      <A to="calls/intel" className="btn secondary">
        <Icon name="sparkles" size={16} /> Phân tích hội thoại
      </A>
      <A to="calls?view=full" className="btn secondary">
        <Icon name="external" size={16} /> Bản đầy đủ
      </A>
    </ActionMenu>
  );
}

function Page({ on, children }: { on: string; children: React.ReactNode }) {
  const label = on === 'dialer' ? 'Power-Dialer' : on === 'intel' ? 'Phân tích hội thoại' : '';
  return (
    <div className="s2-today r2 cg3-page">
      <header className="t2-head cg3-page-head">
        <div>
          <h1>
            Cuộc gọi{label && <span className="cg3-sub"> · {label}</span>}
          </h1>
          <Views on={on} />
        </div>
        <div className="t2-acts">
          <PhoneDialButton />
          <MoreMenu />
        </div>
      </header>
      {children}
    </div>
  );
}

// --- the log ----------------------------------------------------------------------------------------------------------------

function Log({ initial }: { initial?: string }) {
  const can = useCanSettings();
  const [sel, setSel] = useState(initial ?? '');
  const [pane, setPane] = useState<'list' | 'thread'>(initial ? 'thread' : 'list');
  const [tab, setTab] = useState<CallTab>('all');
  const [qText, setQText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(qText.trim()), 250);
    return () => clearTimeout(t);
  }, [qText]);
  useEffect(() => {
    if (initial && initial !== sel) (setSel(initial), setPane('thread'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);
  const status = useLoad(() => api.get<{ ready: boolean; missing: string[] }>('/api/calls/status').catch(() => null), []);
  // One list for every tab: the counts come for free and switching tabs needs no request.
  const list = useLoad(() => api.get<{ calls: any[]; stats: any }>(`/api/calls?limit=500${q ? `&q=${encodeURIComponent(q)}` : ''}`), [q]);
  useEffect(() => {
    const t = setInterval(() => void list.reload(), 20000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const all = list.data?.calls ?? [];
  const match = (k: CallTab, c: any) => {
    if (k === 'missed') return c.direction === 'in' && (c.status === 'missed' || c.status === 'voicemail');
    if (k === 'voicemail') return c.status === 'voicemail';
    if (k === 'out') return c.direction === 'out';
    return keepRow(k, c);
  };
  const rows = all.filter((c) => match(tab, c));
  const count = (k: CallTab) => all.filter((c) => match(k, c)).length;
  // A wide window opens the newest call at once; a phone starts on the list.
  useEffect(() => {
    if (!sel && rows.length && typeof window !== 'undefined' && window.innerWidth >= 720) setSel(rows[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.length]);
  const open = (id: string) => {
    setSel(id);
    setPane('thread');
    navigate(`calls/log/${id}`);
  };
  const cur = all.find((c) => c.id === sel);
  const extra = MORE_TABS.find(([k]) => k === tab);

  return (
    <div className={`ib3 cg3 no-side has-sel pane-${pane}`}>
      <section className="ib3-list" aria-label="Danh sách cuộc gọi">
        <header className="ib3-head">
          <h1>Cuộc gọi</h1>
          <div className="cg3-head-acts">
            <PhoneDialButton />
            <MoreMenu>
              {MORE_TABS.map(([k, l]) => (
                <button key={k} type="button" className="btn secondary" aria-pressed={tab === k} onClick={() => setTab(tab === k ? 'all' : k)}>
                  <Icon name={k === 'out' ? 'callOut' : 'voicemail'} size={16} /> Chỉ {l.toLowerCase()}
                </button>
              ))}
            </MoreMenu>
          </div>
        </header>
        <Views on="log" />
        <div className="ib3-find" data-tour="calls-search">
          <label className="ib3-search">
            <Search size={16} />
            <input value={qText} onChange={(e) => setQText(e.target.value)} placeholder="Số, tên, lời voicemail…" aria-label="Tìm cuộc gọi" />
            {qText && (
              <button type="button" className="ib3-x" onClick={() => setQText('')} aria-label="Xóa tìm kiếm">
                <X size={14} />
              </button>
            )}
          </label>
        </div>
        {status.data && !status.data.ready && (
          <div className="cg3-setup" data-tour="calls-setup">
            <Icon name="phone" size={16} />
            <span>
              Tổng đài chưa thiết lập.{' '}
              {can ? <A to="calls/settings">Thiết lập ngay</A> : 'Hãy hỏi agency.'}
            </span>
          </div>
        )}
        <div className="cg3-tabs" role="tablist" aria-label="Lọc cuộc gọi" data-tour="calls-tabs">
          {TABS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className="cg3-tab" data-tour={`tab-${k}`} onClick={() => setTab(k)}>
              {l} {list.data && <span>{count(k)}</span>}
            </button>
          ))}
        </div>
        {extra && (
          <div className="ib3-active">
            Chỉ {extra[1].toLowerCase()}
            <button type="button" onClick={() => setTab('all')} aria-label="Bỏ lọc">
              <X size={12} />
            </button>
          </div>
        )}
        <div className="ib3-rows" data-tour="calls-list">
          {!list.data ? (
            <Spinner />
          ) : rows.length ? (
            rows.map((c) => {
              const [st] = statusWord(c.status);
              const len = lengthOf(c);
              return (
                <div key={c.id} className={`ib3-row cg3-row${c.id === sel ? ' on' : ''}`} {...pressable(() => open(c.id))} aria-current={c.id === sel || undefined}>
                  <span className={`cg3-dir ${tone(c)}`} title={directionWord(c)}>
                    <Icon name={callIcon(c)} size={17} />
                  </span>
                  <div className="ib3-row-main">
                    <div className="ib3-row-top">
                      <strong>{who(c)}</strong>
                      <time dateTime={c.started_at}>{listTime(c.started_at)}</time>
                    </div>
                    <div className="ib3-row-bottom">
                      <span className={`cg3-st ${tone(c)}`}>{st}</span>
                      {len && <span className="ib3-prev cg3-len">· {len}</span>}
                      <span className="cg3-marks">
                        {c.has_recording && (
                          <span role="img" aria-label="Có ghi âm" title="Có ghi âm">
                            <Icon name="voicemail" size={13} />
                          </span>
                        )}
                        {c.notes_count > 0 && (
                          <span role="img" aria-label="Có ghi chú" title="Có ghi chú">
                            <Icon name="note" size={13} />
                          </span>
                        )}
                        {c.intel_id && (
                          <span role="img" aria-label="Có phân tích AI" title="Có phân tích AI">
                            <Icon name="sparkles" size={13} />
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <p className="ib3-empty">{tab === 'all' && !q ? 'Chưa có cuộc gọi. Cuộc gọi đến số tổng đài và lượt bấm "Gọi" ở hồ sơ khách sẽ hiện ở đây.' : 'Không có cuộc gọi trong mục này.'}</p>
          )}
        </div>
      </section>
      {cur ? (
        <Detail key={cur.id} c={cur} onBack={() => (setPane('list'), navigate('calls'))} onChanged={list.reload} />
      ) : (
        <section className="ib3-thread">
          <div className="ib3-none">{list.data ? 'Chọn một cuộc gọi để nghe lại và ghi chú.' : <Spinner />}</div>
        </section>
      )}
    </div>
  );
}

// --- one call -----------------------------------------------------------------------------------------------------------------

function Detail({ c, onBack, onChanged }: { c: any; onBack: () => void; onChanged: () => void }) {
  const [ticket, setTicket] = useState(false);
  const [busy, setBusy] = useState(false);
  const [st, stTone] = statusWord(c.status);
  const len = lengthOf(c);
  const ai = String(c.reason).startsWith('ai');
  const facts: [string, string][] = [
    ['Số', c.contact_id || numberOf(c) ? '' : 'Số ẩn'],
    ['Đường đi', routeWord(c)],
    ['Hộp thư', c.voicemail_box],
    ['Nguồn', [c.attr_source, c.attr_medium, c.attr_campaign].filter(Boolean).join(' / ')],
    ['Chờ máy', c.wait_seconds > 0 ? duration(c.wait_seconds) : ''],
  ].filter(([, v]) => v) as [string, string][];
  const analyse = async () => {
    setBusy(true);
    const r = await act(() => api.post<{ id: string }>(`/api/call-intel/calls/${c.id}/analyze`));
    setBusy(false);
    if (r) {
      toast('Đang phân tích – mất vài phút.');
      onChanged();
    }
  };
  const canAnalyse = !c.intel_id && !!c.has_recording && !!c.answered;
  return (
    <section className="ib3-thread cg3-detail" aria-label="Chi tiết cuộc gọi">
      <header className="ib3-thead">
        <button type="button" className="ib3-icon ib3-back" onClick={onBack} aria-label="Về danh sách">
          <ArrowLeft size={18} />
        </button>
        <button type="button" className="ib3-who" onClick={() => c.contact_id && navigate(`contacts/${c.contact_id}`)} title={c.contact_id ? 'Mở hồ sơ khách' : undefined} disabled={!c.contact_id}>
          <span className="ib3-avatar">{c.contact_id ? initials(c.contact_name) : <Icon name="phone" size={16} />}</span>
          <span className="ib3-who-text">
            <strong>{who(c)}</strong>
            <small>{c.contact_id ? numberOf(c) : 'Chưa gắn khách'}</small>
          </span>
        </button>
        <div className="ib3-tacts">
          {c.contact_id && <CallButton contactId={c.contact_id} phone={c.contact_phone || numberOf(c)} label="Gọi lại" onStarted={onChanged} />}
          <ActionMenu label="Thêm thao tác">
            {c.contact_id && (
              <A to={`contacts/${c.contact_id}`} className="btn secondary">
                <Icon name="contact" size={16} /> Hồ sơ khách
              </A>
            )}
            {c.contact_id && (
              <button type="button" className="btn secondary" onClick={() => setTicket(true)}>
                <Icon name="ticket" size={16} /> Tạo phiếu hỗ trợ
              </button>
            )}
            {c.intel_id && (
              <A to={`calls/intel/${c.intel_id}`} className="btn secondary">
                <Icon name="sparkles" size={16} /> Mở phân tích
              </A>
            )}
            {ai && <AiCallButton callId={c.id} />}
            {c.has_recording && (
              <button
                type="button"
                className="btn secondary cg3-danger"
                onClick={async () => confirmAsk('Xóa vĩnh viễn bản ghi âm – cả ở Twilio?') && (await act(() => api.del(`/api/calls/${c.id}/recording`), 'Đã xóa ghi âm')) && onChanged()}
              >
                <Icon name="trash" size={16} /> Xóa ghi âm
              </button>
            )}
          </ActionMenu>
        </div>
      </header>
      <div className="cg3-body">
        <div className="cg3-state">
          <span className={`cg3-chip ${stTone}`}>{st}</span>
          <span className="cg3-chip">
            <Icon name={c.direction === 'in' ? 'callIn' : 'callOut'} size={13} /> {directionWord(c)}
          </span>
          {len && <span className="cg3-chip">{len}</span>}
          <span className="cg3-chip">{fullTime(c.started_at)}</span>
          {ai && <span className="cg3-chip ai">AI</span>}
          {c.missed && c.reason === 'closed' && <span className="cg3-chip">Ngoài giờ</span>}
          {c.consent_announced ? <span className="cg3-chip">Đã báo ghi âm</span> : null}
        </div>
        {c.error && <p className="cg3-err">{c.error}</p>}
        <dl className="cg3-facts">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>

        {(c.has_recording || c.transcription) && (
          <section className="cg3-sec" data-tour="call-recording">
            <h2>{c.status === 'voicemail' ? 'Hộp thư thoại' : 'Ghi âm'}</h2>
            {c.has_recording && <audio className="cg3-audio" controls preload="none" src={`${c.recording}?locationId=${encodeURIComponent(currentLocation())}`} />}
            {c.transcription && <blockquote className="cg3-quote">{c.transcription}</blockquote>}
          </section>
        )}

        {(c.intel_id || canAnalyse) && (
          <section className="cg3-sec" data-tour="call-summary">
            <h2>
              <Icon name="sparkles" size={15} /> Tóm tắt AI
            </h2>
            {c.intel_id ? (
              <Summary id={c.intel_id} state={c.intel_status} />
            ) : (
              <div className="cg3-ask">
                <span>Chép lời, tóm tắt và việc cần làm từ bản ghi âm.</span>
                <button type="button" className="btn secondary" disabled={busy} onClick={analyse}>
                  <Icon name="sparkles" size={15} /> Phân tích
                </button>
              </div>
            )}
          </section>
        )}

        <section className="cg3-sec cg3-notes">
          <h2>Ghi chú</h2>
          <CallNotes callId={c.id} />
        </section>
      </div>
      {ticket && <NewTicket initial={{ call_id: c.id, priority: c.missed ? 'hoch' : 'normal' }} onClose={() => setTicket(false)} onSaved={(tk: any) => navigate(`tickets/${tk.id}`)} />}
    </section>
  );
}

/** The analysis of a call in short: summary, next step, to-dos, topics; the transcript sits behind "Mở phân tích". */
function Summary({ id, state }: { id: string; state?: string | null }) {
  const { data } = useLoad(() => api.get<any>(`/api/call-intel/${encodeURIComponent(id)}`).catch(() => null), [id, state]);
  if (!data) return <Spinner />;
  if (data.status !== 'done') return <p className="cg3-muted">{intelStateWord(data.status)}</p>;
  const todo = (data.action_items ?? []) as { text: string }[];
  const mood = sentimentWord(data.sentiment?.overall);
  return (
    <div className="cg3-sum">
      {data.summary && <p>{data.summary}</p>}
      {data.next_step && (
        <p className="cg3-next">
          <b>Bước tiếp theo:</b> {data.next_step}
        </p>
      )}
      {todo.length > 0 && (
        <ul className="cg3-todo">
          {todo.map((t, i) => (
            <li key={i}>{t.text}</li>
          ))}
        </ul>
      )}
      <div className="cg3-tags">
        {mood && <span className={`cg3-mood m-${data.sentiment?.overall}`}>{mood}</span>}
        {(data.topics ?? []).slice(0, 4).map((t: string) => (
          <span key={t}>{t}</span>
        ))}
        <A to={`calls/intel/${id}`} className="cg3-link">
          Lời thoại & chi tiết →
        </A>
      </div>
    </div>
  );
}

// --- Thống kê -------------------------------------------------------------------------------------------------------------------

function Stats() {
  const [series, setSeries] = useState<'all' | 'missed'>('all');
  const { data } = useLoad(() => api.get<{ calls: any[]; stats: any }>('/api/calls?limit=500'), []);
  const calc = useMemo(() => {
    if (!data) return null;
    const since = Date.now() - 30 * 864e5;
    const before = Date.now() - 60 * 864e5;
    const prev = data.calls.filter((c) => {
      const t = new Date(c.started_at).getTime();
      return t >= before && t < since;
    });
    const recent = data.calls.filter((c) => new Date(c.started_at).getTime() >= since);
    const complete = data.calls.length < 500;
    const missedOf = (xs: any[]) => xs.filter((c) => c.direction === 'in' && (c.status === 'missed' || c.status === 'voicemail')).length;
    return { prev, recent, complete, prevMissed: missedOf(prev) };
  }, [data]);
  if (!data || !calc) return <Spinner />;
  const s = data.stats;
  const missed = s.missed + s.voicemail;
  const tiles: [string, React.ReactNode, React.ReactNode, string?][] = [
    ['Cuộc gọi · 30 ngày', s.total, <>{s.inbound} đến · {s.outbound} đi {calc.complete && calc.prev.length > 0 && <Delta cur={s.total} prev={calc.prev.length} title="So với 30 ngày trước" />}</>],
    ['Gọi nhỡ', missed, <>{s.voicemail} để lại lời nhắn {calc.complete && calc.prevMissed > 0 && <Delta cur={missed} prev={calc.prevMissed} down title="So với 30 ngày trước" />}</>, missed ? 'bad' : ''],
    ['Đã nghe', s.total ? `${Math.round((s.answered / s.total) * 100)}%` : '—', `${s.answered} cuộc`],
    ['Thời gian đàm thoại', talkText(s.talk_seconds), s.answered ? `TB ${duration(s.talk_seconds / s.answered)} mỗi cuộc` : '—'],
  ];
  const trend = perDay(calc.recent, 30, series === 'missed' ? (c) => c.direction === 'in' && (c.status === 'missed' || c.status === 'voicemail') : undefined);
  return (
    <>
      <div className="cg3-tiles" data-tour="calls-stats">
        {tiles.map(([l, v, sub, t]) => (
          <div key={l} className={`cg3-tile ${t ?? ''}`}>
            <span className="r2-kpi-l">{l}</span>
            <b className="num">{v}</b>
            <small>{sub}</small>
          </div>
        ))}
      </div>
      <section className="t2-sec cg3-psec">
        <div className="t2-sech">
          <h2>Theo ngày</h2>
          <div className="r2-seg" role="radiogroup" aria-label="Chuỗi số liệu">
            {(
              [
                ['all', 'Tất cả'],
                ['missed', 'Gọi nhỡ'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={series === k} onClick={() => setSeries(k)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <TrendChart keys={trend.keys} values={trend.values} fmt="number" label={series === 'missed' ? 'Gọi nhỡ' : 'Cuộc gọi'} />
      </section>
      <div className="cg3-ranks">
        <section className="t2-sec cg3-psec">
          <h2>Theo kết quả</h2>
          <RankList rows={rankBy(calc.recent, (c) => statusWord(c.status)[0])} fmt="number" empty="Chưa có cuộc gọi." />
        </section>
        <section className="t2-sec cg3-psec">
          <h2>Theo nguồn</h2>
          <RankList rows={rankBy(calc.recent, (c) => c.attr_source)} fmt="number" empty="Chưa có cuộc gọi gắn chiến dịch." />
        </section>
        <section className="t2-sec cg3-psec">
          <h2>Theo đường đi</h2>
          <RankList rows={rankBy(calc.recent.filter((c) => c.direction === 'in'), (c) => routeWord(c))} fmt="number" empty="Chưa có cuộc gọi qua menu hay nhóm." />
        </section>
      </div>
    </>
  );
}

// --- Tổng đài ---------------------------------------------------------------------------------------------------------------------

const SETUP: [SetupTab, string][] = [
  ['numbers', 'Số điện thoại'],
  ['ivr', 'Menu tổng đài'],
  ['scripts', 'Kịch bản gọi'],
  ['settings', 'Cài đặt'],
];

function Setup({ tab }: { tab: SetupTab }) {
  return (
    <>
      <div className="r2-seg cg3-seg" role="tablist" aria-label="Tổng đài">
        {SETUP.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} data-tour={`tab-${k}`} onClick={() => navigate(`calls/${k}`)}>
            {l}
          </button>
        ))}
      </div>
      <div className="cg3-embed">
        {tab === 'numbers' && <CallsNumbers />}
        {tab === 'ivr' && <CallsFlows />}
        {tab === 'scripts' && <CallScripts />}
        {tab === 'settings' && <TelephonySettings />}
      </div>
    </>
  );
}
