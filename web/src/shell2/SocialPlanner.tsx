import { useEffect, useMemo, useState } from 'react';
import { api, dt } from '../api';
import { ownWords } from '../single-business';
import { Icon } from '../icons';
import { lazyPages, PageSuspense } from '../lazy';
import { act, ActionMenu, confirmAsk, Modal, navigate, pressable, Spinner, toast, useLoad } from '../ui';
import { useSession } from '../session';
import { A } from './parts';
import { Glyph, SocialComposer } from './SocialComposer';
import { byDay, dayTitle, hhmm, PLATFORM, pctChange, shiftAnchor, slotFor, stateCounts, stateOf, viewDays, viewTitle, WEEKDAYS, whenShort, ymd, type Channel, type Post, type View } from './social-model';
import './campaign-composer.css';
import './social-planner.css';

/**
 * Mạng xã hội in the new frame (shell v2): a content calendar (week / month / list; a list by day on a phone) with the posts
 * as small cards, a composer with a live preview per channel (social/new, SocialComposer.tsx), and the rarer parts as tabs:
 * comments, analytics, client approval and recurring posts. Connected channels sit behind "Kênh đã kết nối".
 * Everything of the classic planner (web/src/pages/Social.tsx) is here; it stays under `?view=full`.
 */

const { SocialExtras } = lazyPages(() => import('../pages/SocialExtras'), 'SocialExtras');
const { CommentActions, SocialCommentsSettings } = lazyPages(() => import('../pages/SocialComments'), 'CommentActions', 'SocialCommentsSettings');
const { SignupLink } = lazyPages(() => import('../referrals'), 'SignupLink');

type Tab = 'calendar' | 'comments' | 'stats' | 'approvals' | 'evergreen';
const TABS: [Tab, string][] = [
  ['calendar', 'Lịch'],
  ['comments', 'Bình luận'],
  ['stats', 'Hiệu quả'],
  ['approvals', 'Chờ khách duyệt'],
  ['evergreen', 'Bài lặp lại'],
];

interface Info {
  configured: boolean;
  channels: Channel[];
  connectable: string[];
  postiz_url?: string;
}

const NARROW = '(max-width: 640px)';
function useNarrow() {
  const [n, setN] = useState(() => typeof matchMedia === 'function' && matchMedia(NARROW).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(NARROW);
    const on = () => setN(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return n;
}

export function SocialPlanner({ tab: rawTab }: { tab?: string }) {
  const session = useSession();
  const admin = session.user.role === 'admin';
  const info = useLoad<Info>(() => api.get('/api/social'), []);
  const [channelsOpen, setChannelsOpen] = useState(false);
  if (rawTab === 'new') return <SocialComposer />;
  const tab: Tab = rawTab === 'list' ? 'calendar' : TABS.some(([k]) => k === rawTab) ? (rawTab as Tab) : 'calendar';
  if (!info.data) return <div className="sp" aria-busy="true" />;
  const s = info.data;
  if (!s.configured)
    return (
      <div className="sp">
        <header className="t2-head">
          <div>
            <h1>Mạng xã hội</h1>
            <p>{ownWords(admin ? 'Kết nối Postiz một lần ở Agency → Tích hợp, rồi lên lịch bài cho mọi kênh tại đây.' : 'Agency của bạn chưa bật phần đăng bài mạng xã hội.')}</p>
          </div>
          {admin && (
            <div className="t2-acts">
              <button className="btn" data-tour="social-connect" onClick={() => navigate('agency/integrations')}>
                Kết nối ngay
              </button>
            </div>
          )}
        </header>
        {admin && (
          <PageSuspense>
            <SignupLink id="postiz" />
          </PageSuspense>
        )}
      </div>
    );
  const reloadInfo = () => info.reload();
  return (
    <div className="sp">
      <Top info={s} admin={admin} onChannels={() => setChannelsOpen(true)} />
      <div className="c2-tabs sp-tabs" role="tablist" aria-label="Phần của Mạng xã hội" data-tour="tab-calendar">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => navigate(k === 'calendar' ? 'social' : `social/${k}`)}>
            {l}
          </button>
        ))}
      </div>
      {!s.channels.length && tab !== 'comments' ? (
        <div className="sp-empty">
          <Icon name="social" size={28} />
          <p>Chưa có kênh nào cho dự án này.</p>
          <button className="btn" onClick={() => setChannelsOpen(true)}>
            Kết nối kênh
          </button>
        </div>
      ) : tab === 'calendar' ? (
        <Planner channels={s.channels} />
      ) : tab === 'comments' ? (
        <Comments />
      ) : tab === 'stats' ? (
        <Stats channels={s.channels} />
      ) : (
        <div className="sp-extras">
          <PageSuspense>
            <SocialExtras tab={tab} channels={s.channels} />
          </PageSuspense>
        </div>
      )}
      {channelsOpen && <ChannelsModal info={s} admin={admin} onClose={() => (setChannelsOpen(false), reloadInfo())} onRefresh={reloadInfo} />}
    </div>
  );
}

function Top({ info, admin, onChannels }: { info: Info; admin: boolean; onChannels: () => void }) {
  const n = info.channels.length;
  return (
    <header className="t2-head">
      <div>
        <h1>Mạng xã hội</h1>
        <p>{n ? `Một lịch cho ${n} kênh.` : 'Kết nối kênh để bắt đầu lên lịch bài.'}</p>
      </div>
      <div className="t2-acts">
        <button className="btn secondary" data-tour="social-connect social-channels" onClick={onChannels}>
          <span className="sp-stack" aria-hidden="true">
            {info.channels.slice(0, 3).map((c) => (
              <Glyph key={c.id} c={c} size="s" />
            ))}
          </span>
          <span>
            Kênh<span className="sp-long"> đã kết nối</span>
          </span>
        </button>
        <button className="btn" data-tour="social-new" disabled={!n} onClick={() => navigate('social/new')}>
          <Icon name="plus" size={15} /> Bài đăng
        </button>
        {admin && info.postiz_url && (
          <ActionMenu label="Thêm thao tác">
            <a href={info.postiz_url} target="_blank" rel="noreferrer">
              Mở Postiz
            </a>
            <a href="?view=full">Màn cổ điển</a>
          </ActionMenu>
        )}
      </div>
    </header>
  );
}

// --- the calendar ----------------------------------------------------------------------------------------------------------

function Planner({ channels }: { channels: Channel[] }) {
  const narrow = useNarrow();
  const [pref, setPref] = useState<View>(() => {
    const v = (() => {
      try {
        return localStorage.getItem('sp.view');
      } catch {
        return null;
      }
    })();
    return v === 'week' || v === 'month' || v === 'list' ? v : new URLSearchParams(location.search).get('view') === 'list' ? 'list' : 'month';
  });
  const view: View = narrow ? 'list' : pref;
  const [anchor, setAnchor] = useState(() => {
    // social?d=YYYY-MM-DD: the composer comes back to the day it planned for
    const d = new URLSearchParams(location.search).get('d');
    const at = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`) : null;
    return at && !Number.isNaN(at.getTime()) ? at : new Date();
  });
  const [refresh, setRefresh] = useState(0);
  const [open, setOpen] = useState<Post | null>(null);
  const days = useMemo(() => viewDays(view, anchor), [view, anchor]);
  const from = days[0];
  const to = new Date(days[days.length - 1].getFullYear(), days[days.length - 1].getMonth(), days[days.length - 1].getDate() + 1);
  const posts = useLoad<Post[]>(() => api.get(`/api/social/posts?from=${from.toISOString()}&to=${to.toISOString()}${refresh ? '&refresh=1' : ''}`), [from.getTime(), to.getTime(), refresh]);
  const setView = (v: View) => {
    setPref(v);
    try {
      localStorage.setItem('sp.view', v);
    } catch {
      /* private window */
    }
  };
  const map = useMemo(() => byDay(posts.data ?? []), [posts.data]);
  const counts = stateCounts(posts.data ?? []);
  const compose = (d: Date) => {
    const at = slotFor(d);
    if (at) navigate(`social/new?at=${encodeURIComponent(at.toISOString())}`);
  };
  const reload = () => setRefresh((n) => n + 1);
  return (
    <section className="sp-cal" aria-label="Lịch đăng bài">
      <div className="sp-bar">
        <div className="sp-nav">
          <button className="btn secondary sp-ico" aria-label={view === 'week' ? 'Tuần trước' : 'Tháng trước'} onClick={() => setAnchor(shiftAnchor(view, anchor, -1))}>
            ‹
          </button>
          <button className="btn secondary" onClick={() => setAnchor(new Date())}>
            Hôm nay
          </button>
          <button className="btn secondary sp-ico" aria-label={view === 'week' ? 'Tuần sau' : 'Tháng sau'} onClick={() => setAnchor(shiftAnchor(view, anchor, 1))}>
            ›
          </button>
          <h2>{viewTitle(view, anchor)}</h2>
        </div>
        <div className="sp-legend" aria-label="Trong khoảng này">
          {counts.QUEUE > 0 && <span className="t2-st plan">{counts.QUEUE} đã lên lịch</span>}
          {counts.PUBLISHED > 0 && <span className="t2-st ok">{counts.PUBLISHED} đã đăng</span>}
          {counts.DRAFT > 0 && <span className="t2-st draft">{counts.DRAFT} nháp</span>}
          {counts.ERROR > 0 && <span className="t2-st bad">{counts.ERROR} lỗi</span>}
        </div>
        {!narrow && (
          <div className="cc-seg small" role="radiogroup" aria-label="Kiểu xem">
            {(
              [
                ['week', 'Tuần'],
                ['month', 'Tháng'],
                ['list', 'Danh sách'],
              ] as [View, string][]
            ).map(([k, l]) => (
              <button key={k} role="radio" aria-checked={view === k} onClick={() => setView(k)}>
                {l}
              </button>
            ))}
          </div>
        )}
        <button className="btn secondary sp-ico" aria-label="Tải lại từ các kênh" title="Tải lại từ các kênh" onClick={reload}>
          <Icon name="refresh" size={15} />
        </button>
      </div>
      {posts.error ? (
        <p className="sp-err">{String(posts.error)}</p>
      ) : !posts.data ? (
        <div className="sp-loading">
          <Spinner />
        </div>
      ) : view === 'list' ? (
        <DayList days={days} map={map} onOpen={setOpen} onDay={compose} />
      ) : (
        <Grid view={view} days={days} anchor={anchor} map={map} onOpen={setOpen} onDay={compose} onMore={(d) => (setAnchor(d), setView('week'))} />
      )}
      {open && <PostPanel post={open} channels={channels} onClose={() => setOpen(null)} onDeleted={() => (setOpen(null), reload())} />}
    </section>
  );
}

function Card({ p, onOpen, wide }: { p: Post; onOpen: (p: Post) => void; wide?: boolean }) {
  const st = stateOf(p.state);
  return (
    <button
      type="button"
      className={`sp-card ${st.tone}${wide ? ' wide' : ''}`}
      aria-label={`${p.integration?.name ?? ''}, ${hhmm(p.publishDate)}, ${st.label}: ${p.content.slice(0, 80)}`}
      title={st.label}
      onClick={(e) => (e.stopPropagation(), onOpen(p))}
    >
      <Glyph c={p.integration} size="s" />
      <time>{hhmm(p.publishDate)}</time>
      {!wide && st.tone === 'bad' && <span className="sp-flag">Lỗi</span>}
      <span className="sp-card-text">{p.content}</span>
      {wide && <span className={`t2-st ${st.tone}`}>{st.label}</span>}
    </button>
  );
}

function Grid({ view, days, anchor, map, onOpen, onDay, onMore }: { view: View; days: Date[]; anchor: Date; map: Map<string, Post[]>; onOpen: (p: Post) => void; onDay: (d: Date) => void; onMore: (d: Date) => void }) {
  const today = ymd(new Date());
  const max = view === 'week' ? 99 : 3;
  return (
    <div className={`sp-grid ${view}`}>
      {WEEKDAYS.map((w, i) => (
        <div key={w} className="sp-wd">
          {w}
          {view === 'week' && <b className={ymd(days[i]) === today ? 'today' : undefined}>{days[i].getDate()}</b>}
        </div>
      ))}
      {days.map((d) => {
        const k = ymd(d);
        const list = map.get(k) ?? [];
        const past = k < today;
        return (
          <div key={k} className={`sp-day${view === 'month' && d.getMonth() !== anchor.getMonth() ? ' other' : ''}${k === today ? ' today' : ''}${past ? ' past' : ''}`} {...(past ? {} : pressable(() => onDay(d)))} aria-label={past ? undefined : `${dayTitle(d)}: thêm bài`}>
            {view === 'month' && <span className="sp-date">{d.getDate()}</span>}
            {list.slice(0, max).map((p) => (
              <Card key={p.id} p={p} onOpen={onOpen} />
            ))}
            {list.length > max && (
              <button type="button" className="sp-more" onClick={(e) => (e.stopPropagation(), onMore(d))}>
                +{list.length - max} bài
              </button>
            )}
            {!past && (
              <span className="sp-add" aria-hidden="true">
                <Icon name="plus" size={14} />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function DayList({ days, map, onOpen, onDay }: { days: Date[]; map: Map<string, Post[]>; onOpen: (p: Post) => void; onDay: (d: Date) => void }) {
  const today = ymd(new Date());
  const shown = days.filter((d) => map.has(ymd(d)) || ymd(d) === today);
  if (!shown.length) return <p className="sp-none">Chưa có bài nào trong tháng này.</p>;
  const day = (d: Date) => {
    const k = ymd(d);
    const list = map.get(k) ?? [];
    return (
      <section key={k} className={`sp-lday${k === today ? ' today' : ''}`}>
        <h3>
          <span>{k === today ? `Hôm nay · ${dayTitle(d)}` : dayTitle(d)}</span>
          {k >= today && (
            <button type="button" className="btn secondary sp-ico" aria-label={`Thêm bài ${dayTitle(d)}`} onClick={() => onDay(d)}>
              <Icon name="plus" size={14} />
            </button>
          )}
        </h3>
        {list.length ? list.map((p) => <Card key={p.id} p={p} onOpen={onOpen} wide />) : <p className="sp-none small">Chưa có bài.</p>}
      </section>
    );
  };
  // Days already gone fold away when the period reaches today or later: what comes next is on top.
  const past = shown.filter((d) => ymd(d) < today);
  const next = shown.filter((d) => ymd(d) >= today);
  const pastCount = past.reduce((n, d) => n + (map.get(ymd(d))?.length ?? 0), 0);
  return (
    <div className="sp-list">
      {past.length > 0 && next.length > 0 ? (
        <details className="cc-fold sp-past">
          <summary>Đã qua · {pastCount} bài</summary>
          <div className="sp-list">{past.map(day)}</div>
        </details>
      ) : (
        past.map(day)
      )}
      {next.map(day)}
    </div>
  );
}

function PostPanel({ post, channels, onClose, onDeleted }: { post: Post; channels: Channel[]; onClose: () => void; onDeleted: () => void }) {
  const st = stateOf(post.state);
  const ch = channels.find((c) => c.id === post.integration?.id);
  const copy = () => {
    try {
      sessionStorage.setItem('sp.copy', JSON.stringify({ text: post.content, channels: ch ? [ch.id] : [] }));
    } catch {
      /* private window */
    }
    navigate('social/new');
  };
  return (
    <Modal
      title={`${post.integration?.name ?? 'Bài đăng'} · ${whenShort(post.publishDate)}`}
      onClose={onClose}
      footer={
        <>
          {post.state !== 'PUBLISHED' && (
            <button
              className="btn danger"
              onClick={async () => {
                if (!confirmAsk('Xóa bài đăng này?')) return;
                const r = await act(() => api.del(`/api/social/posts/${post.id}?date=${encodeURIComponent(post.publishDate)}`), 'Đã xóa');
                if (r) onDeleted();
              }}
            >
              Xóa
            </button>
          )}
          <button className="btn secondary" onClick={copy}>
            Nhân bản
          </button>
          {post.releaseURL && (
            <a className="btn" href={post.releaseURL} target="_blank" rel="noreferrer">
              Xem trên {PLATFORM[post.integration?.identifier ?? ''] ?? 'nền tảng'}
            </a>
          )}
        </>
      }
    >
      <div className="sp-detail">
        <div className="sp-detail-head">
          <Glyph c={post.integration} size="l" />
          <div>
            <b>{post.integration?.name}</b>
            <span className="muted">{ch?.label ?? PLATFORM[post.integration?.identifier ?? ''] ?? ''}</span>
          </div>
          <span className={`t2-st ${st.tone}`}>{st.label}</span>
        </div>
        <p className="sp-detail-text">{post.content}</p>
      </div>
    </Modal>
  );
}

// --- connected channels ----------------------------------------------------------------------------------------------------

function ChannelsModal({ info, admin, onClose, onRefresh }: { info: Info; admin: boolean; onClose: () => void; onRefresh: () => void }) {
  const [pick, setPick] = useState(info.connectable[0] ?? '');
  const [adding, setAdding] = useState(!info.channels.length);
  const connect = async () => {
    const r = await act(() => api.post<{ url: string }>(`/api/social/connect/${pick}`));
    if (r?.url) {
      window.open(r.url, '_blank', 'noopener');
      toast('Đăng nhập ở tab mới – xong thì kênh sẽ hiện ở đây');
    }
  };
  return (
    <Modal
      title="Kênh đã kết nối"
      onClose={onClose}
      footer={
        <>
          {admin && info.postiz_url && (
            <a className="btn secondary" href={info.postiz_url} target="_blank" rel="noreferrer">
              Mở Postiz
            </a>
          )}
          <button className="btn secondary" onClick={onRefresh}>
            Làm mới
          </button>
          {!adding && (
            <button className="btn" onClick={() => setAdding(true)}>
              <Icon name="plus" size={15} /> Kết nối kênh
            </button>
          )}
        </>
      }
    >
      <ul className="sp-channels">
        {info.channels.map((c) => (
          <li key={c.id}>
            <Glyph c={c} size="l" />
            <div>
              <b>{c.name}</b>
              <span className="muted">{c.label}</span>
            </div>
            {c.disabled ? <span className="t2-st bad">Đã tắt trong Postiz</span> : !c.supported ? <span className="t2-st draft">{c.video ? 'Chỉ đăng video' : 'Chỉ đăng trong Postiz'}</span> : <span className="t2-st ok">Sẵn sàng</span>}
          </li>
        ))}
        {!info.channels.length && <li className="muted">Chưa có kênh nào.</li>}
      </ul>
      {adding && (
        <div className="sp-connect">
          <label className="field">
            <span>Nền tảng</span>
            <select value={pick} onChange={(e) => setPick(e.target.value)}>
              {info.connectable.map((p) => (
                <option key={p} value={p}>
                  {PLATFORM[p] ?? p}
                </option>
              ))}
            </select>
          </label>
          <button className="btn" disabled={!pick} onClick={connect}>
            Tiếp tục đăng nhập
          </button>
          <p className="muted small">Kênh mới tự thuộc về dự án này sau khi đăng nhập.</p>
        </div>
      )}
    </Modal>
  );
}

// --- comments --------------------------------------------------------------------------------------------------------------

interface Comment {
  id: string;
  platform: string;
  platform_label: string;
  author: string;
  text: string;
  permalink: string;
  contact_id: string | null;
  hidden: boolean;
  reply: string | null;
  created_at: string;
}

function Comments() {
  const [open, setOpen] = useState(true);
  const [settings, setSettings] = useState(false);
  const list = useLoad<{ comments: Comment[] }>(() => api.get(`/api/social-comments?limit=100${open ? '&status=open' : ''}`), [open]);
  return (
    <section className="sp-comments" aria-label="Bình luận">
      <div className="sp-bar">
        <div className="cc-seg small" role="radiogroup" aria-label="Lọc bình luận">
          <button role="radio" aria-checked={open} onClick={() => setOpen(true)}>
            Chưa trả lời
          </button>
          <button role="radio" aria-checked={!open} onClick={() => setOpen(false)}>
            Tất cả
          </button>
        </div>
        <span className="grow" />
        <button className="btn secondary" onClick={() => setSettings(true)}>
          <Icon name="settings" size={15} /> Nguồn bình luận
        </button>
      </div>
      {!list.data ? (
        <div className="sp-loading">
          <Spinner />
        </div>
      ) : !list.data.comments.length ? (
        <p className="sp-none">{open ? 'Không còn bình luận nào chờ trả lời.' : 'Chưa có bình luận nào.'}</p>
      ) : (
        <ul className="sp-clist">
          {list.data.comments.map((c) => (
            <li key={c.id} className={c.hidden ? 'hidden' : undefined}>
              <span className="sp-who" aria-hidden="true">
                {c.author.slice(0, 1).toUpperCase()}
              </span>
              <div className="sp-cbody">
                <div className="sp-cmeta">
                  <b>{c.author || 'Ẩn danh'}</b>
                  <span className="muted">{dt(c.created_at)}</span>
                  {c.contact_id && <A to={`contacts/${c.contact_id}`}>Hồ sơ</A>}
                </div>
                <p>{c.text}</p>
                {c.reply && <p className="sp-reply">↳ {c.reply}</p>}
                <PageSuspense>
                  <CommentActions message={{ comment: c }} onChanged={list.reload} />
                </PageSuspense>
              </div>
            </li>
          ))}
        </ul>
      )}
      {settings && (
        <Modal title="Nguồn bình luận" onClose={() => (setSettings(false), list.reload())} wide>
          <PageSuspense>
            <SocialCommentsSettings />
          </PageSuspense>
        </Modal>
      )}
    </section>
  );
}

// --- analytics -------------------------------------------------------------------------------------------------------------

function Stats({ channels }: { channels: Channel[] }) {
  const [ch, setCh] = useState(channels[0]?.id ?? '');
  const [days, setDays] = useState('30');
  const stats = useLoad<any[]>(() => (ch ? api.get(`/api/social/analytics/${ch}?days=${days}`) : Promise.resolve([])), [ch, days]);
  return (
    <section className="sp-stats" aria-label="Hiệu quả">
      <div className="sp-bar">
        <div className="sp-chpick" role="radiogroup" aria-label="Kênh">
          {channels.map((c) => (
            <button key={c.id} role="radio" aria-checked={ch === c.id} onClick={() => setCh(c.id)} title={c.label}>
              <Glyph c={c} size="s" /> {c.name}
            </button>
          ))}
        </div>
        <div className="cc-seg small" role="radiogroup" aria-label="Khoảng thời gian">
          {(
            [
              ['7', '7 ngày'],
              ['30', '30 ngày'],
              ['90', '90 ngày'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={days === k} onClick={() => setDays(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {stats.loading && !stats.data ? (
        <div className="sp-loading">
          <Spinner />
        </div>
      ) : stats.error ? (
        <p className="sp-err">{String(stats.error)}</p>
      ) : !stats.data?.length ? (
        <p className="sp-none">Nền tảng này không cung cấp số liệu.</p>
      ) : (
        <div className="sp-tiles">
          {stats.data.map((m) => {
            const last = m.data?.[m.data.length - 1]?.total;
            const ch2 = Number(m.percentageChange);
            const series: number[] = (m.data ?? []).map((x: any) => Number(x.total)).filter((x: number) => Number.isFinite(x));
            return (
              <div key={m.label} className="sp-tile">
                <span className="muted">{m.label}</span>
                <b>{Number.isFinite(Number(last)) ? Number(last).toLocaleString('vi-VN') : '—'}</b>
                {Number.isFinite(ch2) && <span className={ch2 >= 0 ? 'up' : 'down'}>{pctChange(ch2)} trong kỳ</span>}
                {series.length > 1 && <Spark values={series} />}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Spark({ values }: { values: number[] }) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - min) / span) * 24}`).join(' ');
  return (
    <svg className="sp-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
