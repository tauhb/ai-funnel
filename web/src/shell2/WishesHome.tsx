import { Suspense, useEffect, useState } from 'react';
import { api, currentLocation } from '../api';
import { Icon } from '../icons';
import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { act, ActionMenu, navigate, pressable, Spinner, toastError, useLoad, useRoute } from '../ui';
import { GyPanel, Note, Pill, Shot, Shots, Thread } from './GyParts';
import { A } from './parts';
import { AREA_VI, areaVi, ddmm, vi, WISH_BOARD, WISH_SORT, type FeedbackMe, type ThreadEntry, type Wish } from './gy-model';

/**
 * Mong muốn of shell v2 (routes wishes, wishes/roadmap, wishes/changelog, wishes/new, wishes/<id>). The wishes as rows with their
 * vote count and status (đang xem xét / đã lên kế hoạch / đang làm / đã xong / không làm – the chips stand in for the roadmap
 * board), a "Thêm mong muốn" button and a side panel for one wish with its comments. "Có gì mới" is a panel too. Same API as the
 * classic page (pages/Wishes.tsx, still under ?view=full).
 */

const { WishBuilds } = lazyPages(() => import('../werkstatt/Build'), 'WishBuilds');

type Vote = Pick<Wish, 'id' | 'votes' | 'my_vote' | 'status'>;

function VoteBtn({ w, onChange, big }: { w: Vote; onChange: (votes: number, mine: boolean) => void; big?: boolean }) {
  const [busy, setBusy] = useState(false);
  const closed = w.status.board === 'declined';
  return (
    <button
      type="button"
      className={`gy-vote${w.my_vote ? ' on' : ''}${big ? ' big' : ''}`}
      disabled={busy || (closed && !w.my_vote)}
      aria-pressed={w.my_vote}
      aria-label={w.my_vote ? `Bỏ bình chọn (${w.votes} bình chọn)` : `Bình chọn (${w.votes} bình chọn)`}
      title={w.my_vote ? 'Bỏ bình chọn' : 'Bình chọn'}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        const r = await act(() => (w.my_vote ? api.del<{ votes: number; my_vote: boolean }>(`/api/feedback/wishes/${w.id}/vote`) : api.post<{ votes: number; my_vote: boolean }>(`/api/feedback/wishes/${w.id}/vote`)));
        setBusy(false);
        if (r) onChange(r.votes, r.my_vote);
      }}
    >
      <Icon name="up" size={big ? 17 : 15} />
      <b>{w.votes}</b>
      {big && <span>{w.my_vote ? 'Đã bình chọn' : 'Bình chọn'}</span>}
    </button>
  );
}

function NewWish({ me, onClose, onDone }: { me?: FeedbackMe; onClose: () => void; onDone: (id: string) => void }) {
  const [f, setF] = useState({ title: '', what: '', area: 'Sonstiges' });
  const [shot, setShot] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!f.title.trim()) return toastError(new Error('Anh chị đặt tên cho mong muốn nhé'));
    setBusy(true);
    try {
      const r = await api.post<{ id: string }>('/api/feedback/reports', { category: 'wish', location_id: currentLocation(), title: f.title, what: f.what, area: f.area, screenshot: shot || undefined });
      onDone(r.id);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <GyPanel label="Thêm mong muốn" onClose={onClose}>
      <div className="gy-pform">
        <label className="gy-f" data-tour="fb-title">
          <span>Tên mong muốn</span>
          <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} placeholder="Ví dụ: nhắc lịch hẹn qua Zalo" autoFocus />
        </label>
        <label className="gy-f">
          <span>Mô tả</span>
          <textarea rows={4} value={f.what} onChange={(e) => setF({ ...f, what: e.target.value })} placeholder="Anh chị muốn làm được gì? Dùng thường xuyên không?" />
        </label>
        <label className="gy-f">
          <span>Lĩnh vực</span>
          <select value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}>
            {(me?.areas ?? Object.keys(AREA_VI)).map((a) => (
              <option key={a} value={a}>
                {areaVi(a)}
              </option>
            ))}
          </select>
        </label>
        <div className="gy-f">
          <span>Ảnh chụp</span>
          <Shot value={shot} onChange={setShot} />
        </div>
        <small className="gy-muted">Mọi người dùng đều thấy mong muốn này, không kèm tên và tài khoản của anh chị.</small>
        <button className="btn gy-self" data-tour="fb-send" disabled={busy} onClick={() => void send()}>
          {busy ? 'Đang gửi…' : 'Gửi mong muốn'}
        </button>
      </div>
    </GyPanel>
  );
}

function WishPanel({ id, onClose, onVote, onChanged }: { id: string; onClose: () => void; onVote: (id: string, votes: number, mine: boolean) => void; onChanged: () => void }) {
  const session = useSession();
  const d = useLoad<any>(() => api.get(`/api/feedback/wishes/${id}`), [id]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const w: Wish | undefined = d.data?.wish;
  return (
    <GyPanel
      label={w?.title ?? 'Mong muốn'}
      onClose={onClose}
      head={
        w ? (
          <div className="gy-ph-t">
            <h2>{w.title}</h2>
            <span className="gy-meta">
              <Pill s={w.status} kind="wish" /> {areaVi(w.area)} · gửi {ddmm(w.created_at)}
              {w.mine ? ' · của bạn' : w.author ? ` · ${w.author}${w.origin ? ` (${w.origin})` : ''}` : ''}
            </span>
          </div>
        ) : undefined
      }
    >
      {d.error ? (
        <p className="t2-empty">{vi(d.error)}</p>
      ) : !w ? (
        <Spinner />
      ) : (
        <>
          <div className="gy-vote-line">
            <VoteBtn
              big
              w={w}
              onChange={(votes, mine) => {
                d.setData({ ...d.data, wish: { ...w, votes, my_vote: mine } });
                onVote(w.id, votes, mine);
              }}
            />
            {d.data.wish.ticket && (
              <button className="btn secondary" data-tour="wish-ticket" onClick={() => session.switchLocation(d.data.wish.ticket.location_id, `tickets/${d.data.wish.ticket.id}`)}>
                <Icon name="ticket" size={14} /> Phiếu hỗ trợ #{w.number}
              </button>
            )}
          </div>
          {d.data.duplicate_of && (
            <Note>
              Đã gộp với{' '}
              <A to={d.data.duplicate_of.url.replace(/^\/app\//, '')} className="gy-link">
                {d.data.duplicate_of.title}
              </A>{' '}
              – bình chọn và bình luận tính ở đó.
            </Note>
          )}
          {w.version && (
            <Note tone="ok">
              <Icon name="ok" size={14} /> Đã làm ở phiên bản <b>{w.version}</b>
              {w.note ? ` – ${w.note}` : ''}
            </Note>
          )}
          {w.reason && <Note>Không làm: {vi(w.reason)}</Note>}
          {w.hidden && <Note>Đang ẩn với người dùng.</Note>}
          <div className="gy-body">
            {w.body ? <p className="gy-text">{w.body}</p> : <p className="gy-muted">Chưa có mô tả.</p>}
            <Shots files={d.data.files} />
          </div>
          {!d.data.duplicate_of && w.status.board !== 'declined' && (
            <Suspense fallback={null}>
              <WishBuilds wishId={w.id} />
            </Suspense>
          )}
          <div data-tour="wish-comments">
            <h3>Bình luận</h3>
            <Thread items={(d.data.thread as ThreadEntry[]).filter((e) => e.type !== 'status')} empty="Chưa có bình luận." />
            {!d.data.duplicate_of && (
              <div className="gy-reply">
                <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Anh chị cần điều này để làm gì? Góp thêm giúp nhóm lên kế hoạch." aria-label="Viết bình luận" />
                <button
                  className="btn gy-self"
                  disabled={busy || !text.trim()}
                  onClick={async () => {
                    setBusy(true);
                    const r = await act(() => api.post(`/api/feedback/wishes/${id}/comments`, { body: text }), 'Đã lưu bình luận');
                    setBusy(false);
                    if (r) (setText(''), d.setData(r), onChanged());
                  }}
                >
                  Bình luận
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </GyPanel>
  );
}

function Changelog({ onClose }: { onClose: () => void }) {
  const { data } = useLoad(() => api.get<{ entries: any[]; new_count: number }>('/api/feedback/changelog'), []);
  useEffect(() => {
    if (data?.new_count) void api.post('/api/feedback/changelog/seen').catch(() => undefined);
  }, [data]);
  const groups = new Map<string, any[]>();
  for (const e of data?.entries ?? []) groups.set(e.version, [...(groups.get(e.version) ?? []), e]);
  return (
    <GyPanel label="Có gì mới" onClose={onClose}>
      {!data ? (
        <Spinner />
      ) : !groups.size ? (
        <p className="gy-muted" data-tour="wish-changelog">
          Tính năng mới từ Mong muốn và lỗi đã sửa sẽ hiện ở đây, kèm số phiên bản.
        </p>
      ) : (
        <div className="gy-log" data-tour="wish-changelog">
          {[...groups.entries()].map(([version, items]) => {
            const wishes = items.filter((e) => e.kind === 'wish');
            const lines = items.filter((e) => e.kind !== 'wish' && e.title);
            const silent = items.filter((e) => e.kind !== 'wish' && !e.title).length;
            return (
              <section key={version}>
                <h3>
                  Phiên bản {version} <small className="gy-muted">{ddmm(items[0].at)}</small>
                </h3>
                {wishes.length > 0 && (
                  <ul>
                    {wishes.map((e) => (
                      <li key={e.id}>
                        <Icon name="idea" size={13} />{' '}
                        <A to={`wishes/${e.id}`} className="gy-link">
                          {e.title}
                        </A>
                        {e.note ? <span className="gy-muted"> – {e.note}</span> : null}
                      </li>
                    ))}
                  </ul>
                )}
                {(lines.length > 0 || silent > 0) && (
                  <ul>
                    {lines.map((e) => (
                      <li key={e.id}>
                        <Icon name="bug" size={13} /> {e.title}
                      </li>
                    ))}
                    {silent > 0 && (
                      <li className="gy-muted">
                        <Icon name="bug" size={13} /> {lines.length ? `và ${silent} lỗi khác đã sửa` : `${silent} lỗi đã sửa`}
                      </li>
                    )}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </GyPanel>
  );
}

export function WishesHome() {
  const route = useRoute();
  const session = useSession();
  const sub = route[1] ?? '';
  const me = useLoad(() => api.get<FeedbackMe>('/api/feedback/me'), []);
  const [q, setQ] = useState('');
  const [qd, setQd] = useState('');
  const [status, setStatus] = useState('');
  const [area, setArea] = useState('');
  const [sort, setSort] = useState(sub === 'roadmap' ? 'status' : 'votes');
  const [mine, setMine] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setQd(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  const params = new URLSearchParams({ q: qd, area, status, sort, ...(mine ? { mine: '1' } : {}) }).toString();
  const list = useLoad(() => api.get<Wish[]>(`/api/feedback/wishes?${params}`), [params]);
  const vote = (id: string, votes: number, my: boolean) => list.setData((l) => l?.map((w) => (w.id === id ? { ...w, votes, my_vote: my } : w)));
  const panel = ['', 'roadmap'].includes(sub) ? null : sub;
  const close = () => navigate('wishes');
  const filtered = !!(qd || area || status || mine);
  const newCount = me.data?.changelog_new ?? 0;

  return (
    <div className="s2-today gy gy-wish">
      <header className="t2-head">
        <div>
          <h1>Mong muốn</h1>
          <p>Bình chọn điều {session.branding?.name || 'AI Funnel'} nên làm tiếp, hoặc tự đề xuất.</p>
        </div>
        <div className="t2-acts">
          <ActionMenu label="Thêm thao tác cho mong muốn" tour="wish-more">
            <A to="wishes/changelog" className="btn secondary">
              {newCount ? `Có gì mới (${newCount})` : 'Có gì mới'}
            </A>
            <A to="feedback" className="btn secondary">
              Góp ý đã gửi
            </A>
            <A to="wishes?view=full" className="btn secondary">
              Bản đầy đủ
            </A>
          </ActionMenu>
          <button className="btn" data-tour="wish-new" onClick={() => navigate('wishes/new')}>
            + Thêm mong muốn
          </button>
        </div>
      </header>

      <div className="gy-bar" data-tour="wish-filters">
        <label className="c2-search gy-search">
          <Icon name="search" size={16} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mong muốn" aria-label="Tìm mong muốn" />
        </label>
        <span className="gy-acts">
          <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Lọc theo lĩnh vực" className="gy-sel">
            <option value="">Mọi lĩnh vực</option>
            {(me.data?.areas ?? Object.keys(AREA_VI)).map((a) => (
              <option key={a} value={a}>
                {areaVi(a)}
              </option>
            ))}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sắp xếp" className="gy-sel">
            {WISH_SORT.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </span>
      </div>
      <div className="gy-chips" role="group" aria-label="Lọc theo trạng thái" data-tour="wish-roadmap tab-roadmap">
        <button type="button" aria-pressed={!status} onClick={() => setStatus('')}>
          Tất cả
        </button>
        {WISH_BOARD.map(([k, l]) => (
          <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(status === k ? '' : k)}>
            {l}
          </button>
        ))}
        <button type="button" className="gy-chip-mine" aria-pressed={mine} onClick={() => setMine(!mine)}>
          Của tôi & đã bình chọn
        </button>
      </div>

      {list.loading && !list.data ? (
        <Spinner />
      ) : list.data?.length ? (
        <ul className="t2-rows gy-list gy-wishes" data-tour="wish-list">
          {list.data.map((w) => (
            <li key={w.id} className="t2-row gy-wrow" {...pressable(() => navigate(`wishes/${w.id}`))} aria-label={`Mở mong muốn ${w.title}`}>
              <VoteBtn w={w} onChange={(v, m) => vote(w.id, v, m)} />
              <span className="gy-nm">
                <b>{w.title}</b>
                {w.body && <span className="gy-sum">{w.body}</span>}
                <small>
                  {areaVi(w.area)}
                  {w.comments > 0 && (
                    <>
                      {' · '}
                      <Icon name="chat" size={12} /> {w.comments}
                    </>
                  )}
                  {w.mine ? ' · của bạn' : w.author ? ` · ${w.author}${w.origin ? ` · ${w.origin}` : ''}` : ''}
                  {w.version ? ` · phiên bản ${w.version}` : ''}
                  {w.hidden ? ' · đang ẩn' : ''}
                </small>
                {w.reason && <small className="gy-muted">Không làm: {vi(w.reason)}</small>}
                <span className="gy-phone">
                  <Pill s={w.status} kind="wish" />
                </span>
              </span>
              <span className="gy-desk">
                <Pill s={w.status} kind="wish" />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="t2-empty" data-tour="wish-list">
          {filtered ? 'Không có mong muốn nào khớp bộ lọc.' : 'Chưa có mong muốn nào – anh chị đề xuất điều đầu tiên nhé.'}
        </p>
      )}

      {panel === 'new' && <NewWish me={me.data} onClose={close} onDone={(id) => (void list.reload(), navigate(`wishes/${id}`))} />}
      {panel === 'changelog' && (
        <Changelog
          onClose={() => {
            void me.reload();
            close();
          }}
        />
      )}
      {panel && panel !== 'new' && panel !== 'changelog' && <WishPanel key={panel} id={panel} onClose={close} onVote={vote} onChanged={() => void list.reload()} />}
    </div>
  );
}
