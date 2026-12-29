import { ChevronLeft, EyeOff, Heart, ImageIcon, MessageCircle, Pin, Search, Settings2, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { lazyPages, PageSuspense } from '../lazy';
import { act, ActionMenu, confirmAsk, Modal, Spinner, useLoad } from '../ui';
import { authorOf, channelGroups, feedQuery, NO_FEED_FILTER, plain, since, type Channel, type FeedFilter } from './community-model';
import { A, dayMonth } from './parts';
import { initials } from './profile-model';
import './community.css';

const { TeamPost, PostModal, Channels, Events, Leaderboard, GroupSettings, Reports } = lazyPages(() => import('../pages/Community'), 'TeamPost', 'PostModal', 'Channels', 'Events', 'Leaderboard', 'GroupSettings', 'Reports');
const { JoinTab } = lazyPages(() => import('../pages/CommunityJoin'), 'JoinTab');
const { StatsTab } = lazyPages(() => import('../pages/CommunityStats'), 'StatsTab');
const { GrowthTab } = lazyPages(() => import('../pages/CommunityGrowth'), 'GrowthTab');
const { EngageTab } = lazyPages(() => import('../pages/CommunityEngage'), 'EngageTab');
const { MessagesTab } = lazyPages(() => import('../pages/CommunityMessages'), 'MessagesTab');
const { ImportModal } = lazyPages(() => import('../pages/CommunityImport'), 'ImportModal');

/** The four tabs in view; the rarer parts of a group open from "⋯" and show as a fifth tab while open. */
const MAIN = [
  ['feed', 'Bảng tin'],
  ['members', 'Thành viên'],
  ['events', 'Sự kiện'],
  ['stats', 'Thống kê'],
] as const;
const MORE = [
  ['reports', 'Báo cáo vi phạm'],
  ['channels', 'Kênh'],
  ['leaderboard', 'Bảng xếp hạng'],
  ['join', 'Tham gia & thu phí'],
  ['engage', 'Huy hiệu, thử thách & điểm'],
  ['growth', 'Chào mừng & thư chung'],
  ['messages', 'Tin nhắn & điều phối viên'],
  ['settings', 'Cài đặt nhóm'],
] as const;
type Tab = (typeof MAIN)[number][0] | (typeof MORE)[number][0];

/**
 * One community group in shell v2: a slim channel list, the feed of posts in the middle (moderation behind ⋯ on each
 * post) and the members behind a tab. Events and statistics are tabs too; everything else opens from ⋯ or the gear.
 */
export function CommunityGroup2({ id }: { id: string }) {
  const g = useLoad(() => api.get<any>(`/api/community/groups/${id}`), [id]);
  const [tab, setTab] = useState<Tab>('feed');
  const [moving, setMoving] = useState(false);
  if (g.error)
    return (
      <div className="cm2 cm2-empty">
        <p>{g.error}</p>
        <A to="community" className="btn secondary">
          Về Cộng đồng
        </A>
      </div>
    );
  if (!g.data) return <Spinner />;
  const group = g.data;
  const reload = () => void g.reload();
  const extra = MORE.find(([k]) => k === tab);

  return (
    <div className="cm2 cm2-group" data-tour="community-group">
      <header className="cm2-head">
        <div className="cm2-title">
          <A to="community" className="cm2-back">
            <ChevronLeft size={16} aria-hidden /> Cộng đồng
          </A>
          <h1>{group.name}</h1>
          <p>
            {group.status !== 'active' && <span className="cm2-pill">Đã lưu trữ</span>}
            <span>{group.members} thành viên</span>
            <span>{group.posts} bài</span>
            <a href={group.url} target="_blank" rel="noreferrer">
              Khu thành viên ↗
            </a>
          </p>
        </div>
        <div className="cm2-acts">
          <ActionMenu label="Thêm thao tác cho nhóm" tour="community-group-more" holds={`community-import-open ${MORE.map(([k]) => `tab-${k}`).join(' ')}`}>
            {MORE.filter(([k]) => k !== 'settings').map(([k, l]) => (
              <button key={k} type="button" className="btn secondary" data-tour={`tab-${k}`} onClick={() => setTab(k)}>
                {l}
                {k === 'reports' && group.open_reports ? ` (${group.open_reports})` : ''}
              </button>
            ))}
            <button type="button" className="btn secondary" data-tour="community-import-open" onClick={() => setMoving(true)}>
              Nhập / xuất dữ liệu
            </button>
            <A to={`community/${group.id}?view=full`} className="btn secondary">
              Bản đầy đủ
            </A>
          </ActionMenu>
          <button type="button" className="btn secondary cm2-icon-btn" aria-label="Cài đặt nhóm" title="Cài đặt nhóm" data-tour="tab-settings" aria-pressed={tab === 'settings'} onClick={() => setTab('settings')}>
            <Settings2 size={17} aria-hidden />
          </button>
        </div>
      </header>

      <div className="cm2-tabs" role="tablist" aria-label="Phần của nhóm">
        {MAIN.map(([k, l]) => (
          <button key={k} type="button" role="tab" data-tour={`tab-${k}`} aria-selected={tab === k} onClick={() => setTab(k)}>
            {l}
            {k === 'members' ? <span>{group.members}</span> : k === 'events' && group.upcoming_events ? <span>{group.upcoming_events}</span> : null}
          </button>
        ))}
        {extra && (
          <button type="button" role="tab" data-tour={`tab-${extra[0]}`} aria-selected>
            {extra[1]}
          </button>
        )}
        {group.open_reports > 0 && tab !== 'reports' && (
          <button type="button" className="cm2-alert" onClick={() => setTab('reports')}>
            <ShieldAlert size={14} aria-hidden /> {group.open_reports} báo cáo vi phạm
          </button>
        )}
      </div>

      <PageSuspense key={tab}>
        {tab === 'feed' && <Feed group={group} onChange={reload} />}
        {tab === 'members' && <Members group={group} onChange={reload} onImport={() => setMoving(true)} />}
        {tab !== 'feed' && tab !== 'members' && (
          <section className="cm2-pane">
            {tab === 'events' && <Events group={group} onChange={reload} />}
            {tab === 'stats' && <StatsTab group={group} />}
            {tab === 'reports' && <Reports groupId={group.id} onChange={reload} />}
            {tab === 'channels' && <Channels group={group} reload={reload} />}
            {tab === 'leaderboard' && <Leaderboard group={group} />}
            {tab === 'join' && <JoinTab group={group} onChange={reload} />}
            {tab === 'engage' && <EngageTab group={group} onChange={reload} />}
            {tab === 'growth' && <GrowthTab group={group} onChange={reload} />}
            {tab === 'messages' && <MessagesTab group={group} onChange={reload} />}
            {tab === 'settings' && <GroupSettings group={group} onSaved={reload} />}
          </section>
        )}
      </PageSuspense>
      {moving && (
        <PageSuspense>
          <ImportModal group={group} onClose={() => setMoving(false)} onDone={reload} />
        </PageSuspense>
      )}
    </div>
  );
}

// --- feed --------------------------------------------------------------------------------------------------
function Feed({ group, onChange }: { group: any; onChange: () => void }) {
  const [f, setF] = useState<FeedFilter>(NO_FEED_FILTER);
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setF((x) => (x.q === q ? x : { ...x, q })), 300);
    return () => clearTimeout(t);
  }, [q]);
  const qs = feedQuery(f);
  const list = useLoad(() => api.get<any[]>(`/api/community/groups/${group.id}/posts?${qs}`), [group.id, qs]);
  const [writing, setWriting] = useState(false);
  const [view, setView] = useState('');
  const [editChannels, setEditChannels] = useState(false);
  const refresh = () => (void list.reload(), onChange());
  const channels: Channel[] = group.channels;
  const posts = (list.data ?? []).filter((p) => f.view !== 'reported' || p.reports > 0);
  const pick = (channel: string) => setF({ ...f, channel });

  return (
    <div className="cm2-board">
      <nav className="cm2-chan" aria-label="Kênh">
        <button type="button" className="cm2-ch" aria-current={!f.channel || undefined} onClick={() => pick('')}>
          <span className="cm2-ch-emoji" aria-hidden>
            #
          </span>
          Tất cả bài
        </button>
        {channelGroups(channels).map((cg) => (
          <div key={cg.category} className="cm2-ch-group">
            {cg.category && <small>{cg.category}</small>}
            {cg.channels.map((c) => (
              <button key={c.id} type="button" className="cm2-ch" aria-current={f.channel === c.id || undefined} onClick={() => pick(c.id)}>
                <span className="cm2-ch-emoji" aria-hidden>
                  {c.emoji || '#'}
                </span>
                <span className="cm2-ch-name">{c.name}</span>
                {c.admin_only ? <Pin size={12} aria-label="Chỉ nhóm quản trị đăng" /> : null}
              </button>
            ))}
          </div>
        ))}
        <button type="button" className="cm2-ch-edit" onClick={() => setEditChannels(true)}>
          Sửa kênh
        </button>
      </nav>

      <div className="cm2-chan-pick">
        <select value={f.channel} onChange={(e) => pick(e.target.value)} aria-label="Chọn kênh">
          <option value="">Tất cả bài</option>
          {channels.map((c) => (
            <option key={c.id} value={c.id}>
              {c.emoji ? `${c.emoji} ` : ''}
              {c.name}
            </option>
          ))}
        </select>
        <button type="button" className="btn secondary" onClick={() => setEditChannels(true)}>
          Sửa kênh
        </button>
      </div>

      <section className="cm2-feed-col" aria-label="Bảng tin">
        <div className="cm2-tools">
          <label className="cm2-search">
            <Search size={15} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm bài…" aria-label="Tìm bài" />
          </label>
          <div className="cm2-chips" role="toolbar" aria-label="Lọc bài">
            {(
              [
                ['', 'Tất cả'],
                ['hidden', 'Đã ẩn'],
                ['reported', 'Bị báo cáo'],
              ] as [FeedFilter['view'], string][]
            ).map(([k, l]) => (
              <button key={k} type="button" className="cm2-chip" aria-pressed={f.view === k} onClick={() => setF({ ...f, view: k })}>
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="cm2-feed">
          <button type="button" className="cm2-compose" onClick={() => setWriting(true)}>
            <span className="cm2-av team" aria-hidden>
              {group.name.trim().charAt(0).toUpperCase()}
            </span>
            Viết bài với tư cách nhóm…
          </button>
          {list.loading && !list.data ? (
            <Spinner />
          ) : posts.length ? (
            posts.map((p) => <Post key={p.id} p={p} onOpen={() => setView(p.id)} onChanged={refresh} />)
          ) : (
            <div className="cm2-empty">
              <p>{f.channel || f.view || f.q ? 'Không có bài khớp bộ lọc.' : 'Chưa có bài nào.'}</p>
              {f.channel || f.view || f.q ? (
                <button type="button" className="btn secondary" onClick={() => (setF(NO_FEED_FILTER), setQ(''))}>
                  Bỏ lọc
                </button>
              ) : null}
            </div>
          )}
        </div>
      </section>

      {writing && <TeamPost group={group} onClose={() => setWriting(false)} onDone={() => (setWriting(false), refresh())} />}
      {view && <PostModal postId={view} onClose={() => setView('')} onChanged={refresh} />}
      {editChannels && (
        <Modal title="Kênh của nhóm" wide onClose={() => setEditChannels(false)} className="cm2-modal">
          <Channels group={group} reload={onChange} />
        </Modal>
      )}
    </div>
  );
}

function Post({ p, onOpen, onChanged }: { p: any; onOpen: () => void; onChanged: () => void }) {
  const who = authorOf(p);
  const patch = async (body: any, ok: string) => (await act(() => api.patch(`/api/community/posts/${p.id}`, body), ok)) && onChanged();
  const del = async () => confirmAsk(`Xóa bài “${p.title}” cùng mọi bình luận? Điểm của bài cũng mất.`) && (await act(() => api.del(`/api/community/posts/${p.id}`), 'Đã xóa bài')) && onChanged();
  const hidden = p.status === 'hidden';
  return (
    <article className={`cm2-post${hidden ? ' hidden' : ''}${p.reports > 0 ? ' flagged' : ''}`}>
      <span className={`cm2-av${p.by_team ? ' team' : ''}`} aria-hidden>
        {initials(who)}
      </span>
      <div className="cm2-post-main">
        <div className="cm2-post-top">
          <strong className="cm2-who">{p.contact ? <A to={`contacts/${p.contact.id}`}>{who}</A> : who}</strong>
          {p.by_team && <span className="cm2-tag team">Nhóm</span>}
          <span className="cm2-tag">{p.channel_name}</span>
          <time className="cm2-muted" dateTime={p.created_at}>
            {since(p.created_at)}
          </time>
          <span className="cm2-grow" />
          {p.pinned ? (
            <span className="cm2-flag">
              <Pin size={13} aria-hidden /> Đã ghim
            </span>
          ) : null}
          {hidden && (
            <span className="cm2-flag warn">
              <EyeOff size={13} aria-hidden /> Đã ẩn
            </span>
          )}
          {p.reports > 0 && (
            <span className="cm2-flag red">
              <ShieldAlert size={13} aria-hidden /> {p.reports} báo cáo
            </span>
          )}
          <span className="cm2-more">
            <ActionMenu label={`Thao tác cho bài “${p.title}”`} tour="community-post-more">
              <button type="button" className="btn secondary" onClick={onOpen}>
                Mở bài &amp; bình luận
              </button>
              <button type="button" className="btn secondary" onClick={() => patch({ pinned: !p.pinned }, p.pinned ? 'Đã bỏ ghim' : 'Đã ghim')}>
                {p.pinned ? 'Bỏ ghim' : 'Ghim lên đầu'}
              </button>
              <button type="button" className="btn secondary" onClick={() => patch({ status: hidden ? 'visible' : 'hidden' }, hidden ? 'Đã hiện lại' : 'Đã ẩn')}>
                {hidden ? 'Hiện lại' : 'Ẩn khỏi thành viên'}
              </button>
              {p.contact && (
                <A to={`contacts/${p.contact.id}`} className="btn secondary">
                  Mở hồ sơ khách
                </A>
              )}
              <button type="button" className="btn secondary danger" onClick={del}>
                Xóa bài
              </button>
            </ActionMenu>
          </span>
        </div>
        <h3 className="cm2-post-title">
          <button type="button" onClick={onOpen}>
            {p.title}
          </button>
        </h3>
        {p.body && <p className="cm2-post-text">{plain(p.body)}</p>}
        <div className="cm2-post-foot">
          <span>
            <Heart size={14} aria-hidden /> {p.like_count}
          </span>
          <button type="button" onClick={onOpen}>
            <MessageCircle size={14} aria-hidden /> {p.comment_count} bình luận
          </button>
          {p.images?.length > 0 && (
            <span>
              <ImageIcon size={14} aria-hidden /> {p.images.length}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

// --- members -----------------------------------------------------------------------------------------------
function Members({ group, onChange, onImport }: { group: any; onChange: () => void; onImport: () => void }) {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const list = useLoad(() => api.get<any[]>(`/api/community/groups/${group.id}/members${term ? `?q=${encodeURIComponent(term)}` : ''}`), [group.id, term]);
  const [ban, setBan] = useState<any>(null);
  const unban = async (m: any) => (await act(() => api.del(`/api/community/groups/${group.id}/members/${m.contact_id}/ban`), 'Đã mở khóa')) && (void list.reload(), onChange());
  const rows = list.data ?? [];
  return (
    <section className="cm2-members" aria-label="Thành viên">
      <div className="cm2-tools">
        <label className="cm2-search">
          <Search size={15} aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm thành viên…" aria-label="Tìm thành viên" />
        </label>
        <span className="cm2-grow" />
        <button type="button" className="btn secondary" data-tour="community-import-open" onClick={onImport}>
          Nhập / xuất
        </button>
      </div>
      {list.loading && !list.data ? (
        <Spinner />
      ) : rows.length ? (
        <div className="cm2-table-wrap">
          <table className="cm2-table">
            <thead>
              <tr>
                <th>Thành viên</th>
                <th>Cấp độ</th>
                <th className="num">Điểm</th>
                <th>Lần cuối vào</th>
                <th>
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.contact_id} className={m.banned_at ? 'off' : undefined}>
                  <td>
                    <div className="cm2-person">
                      <span className="cm2-av sm" aria-hidden>
                        {initials(m.name)}
                      </span>
                      <span>
                        <A to={`contacts/${m.contact_id}`}>{m.name}</A>
                        {m.banned_at ? (
                          <small className="cm2-flag red">Đã khóa{m.ban_reason ? `: ${m.ban_reason}` : ''}</small>
                        ) : (
                          <small className="cm2-muted">
                            {m.handle ? `@${m.handle} · ` : ''}từ {dayMonth(m.joined_at)}
                          </small>
                        )}
                      </span>
                    </div>
                  </td>
                  <td>
                    <span className="cm2-level">{m.level}</span> {m.level_name}
                  </td>
                  <td className="num">
                    <strong>{m.points}</strong>
                    <small className="cm2-muted">
                      {m.posts} bài · {m.comments} bình luận
                    </small>
                  </td>
                  <td className="cm2-muted">{m.last_seen_at ? since(m.last_seen_at) : '—'}</td>
                  <td className="cm2-row-act">
                    <ActionMenu label={`Thao tác cho ${m.name}`} tour="community-member-more">
                      <A to={`contacts/${m.contact_id}`} className="btn secondary">
                        Mở hồ sơ khách
                      </A>
                      {m.banned_at ? (
                        <button type="button" className="btn secondary" onClick={() => unban(m)}>
                          Mở khóa
                        </button>
                      ) : (
                        <button type="button" className="btn secondary danger" onClick={() => setBan(m)}>
                          Khóa khỏi nhóm…
                        </button>
                      )}
                    </ActionMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="cm2-empty">
          <p>{term ? 'Không tìm thấy thành viên.' : 'Chưa có ai. Thành viên hiện ở đây khi họ mở nhóm lần đầu.'}</p>
        </div>
      )}
      {ban && <BanDialog group={group} m={ban} onClose={() => setBan(null)} onDone={() => (setBan(null), void list.reload(), onChange())} />}
    </section>
  );
}

function BanDialog({ group, m, onClose, onDone }: { group: any; m: any; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [hide, setHide] = useState(false);
  const go = async () => (await act(() => api.post(`/api/community/groups/${group.id}/members/${m.contact_id}/ban`, { reason, hide_content: hide }), 'Đã khóa')) && onDone();
  return (
    <Modal
      title={`Khóa ${m.name}`}
      onClose={onClose}
      className="cm2-modal"
      footer={
        <button type="button" className="btn danger" onClick={go}>
          Khóa
        </button>
      }
    >
      <p className="cm2-muted cm2-note">Người bị khóa không thấy nhóm này nữa (nhóm và khóa học khác vẫn giữ). Mở khóa được bất cứ lúc nào.</p>
      <label className="cm2-field">
        <span>Lý do (chỉ đội ngũ thấy)</span>
        <input className="cm2-input" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </label>
      <label className="cm2-check">
        <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} /> Ẩn mọi bài và bình luận của người này
      </label>
    </Modal>
  );
}
