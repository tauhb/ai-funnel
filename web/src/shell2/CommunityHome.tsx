import { CalendarDays, MessageSquareText, ShieldAlert, Users } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { lazyPages, PageSuspense } from '../lazy';
import { SortableGrid } from '../sortable/Sortable';
import { ActionMenu, navigate, pressable, Spinner, useLoad } from '../ui';
import { accessShort, homeSummary } from './community-model';
import { A } from './parts';
import './community.css';

const { NewGroup, Reports, DigestSettings } = lazyPages(() => import('../pages/Community'), 'NewGroup', 'Reports', 'DigestSettings');

type Tab = 'groups' | 'reports' | 'settings';

/**
 * Cộng đồng of shell v2: the groups as cards (cover, name, members, posts of the last 7 days) and "+ Nhóm".
 * Reports of every group and the general settings (portal address, daily digest) sit behind two small tabs.
 */
export function CommunityHome({ tab: initial }: { tab?: string }) {
  const groups = useLoad(() => api.get<any[]>('/api/community/groups'), []);
  const courses = useLoad(() => api.get<any[]>('/api/courses').catch(() => []), []);
  const [tab, setTabState] = useState<Tab>(initial === 'reports' || initial === 'settings' ? initial : 'groups');
  const [adding, setAdding] = useState(false);
  const setTab = (t: Tab) => (setTabState(t), history.replaceState(history.state, '', `${location.pathname.replace(/\/community(\/.*)?$/, '/community')}${t === 'groups' ? '' : `/${t}`}`));
  const list = groups.data ?? [];
  const open = list.reduce((n, g) => n + (g.open_reports || 0), 0);
  const title = (id: string) => (courses.data ?? []).find((c: any) => c.id === id)?.title;

  return (
    <div className="cm2" data-tour="community">
      <header className="cm2-head">
        <div className="cm2-title">
          <h1>Cộng đồng</h1>
          <p>{groups.data ? homeSummary(list) : '…'}</p>
        </div>
        <div className="cm2-acts">
          <ActionMenu label="Thêm thao tác cho cộng đồng" tour="community-more">
            <A to="community?view=full" className="btn secondary">
              Bản đầy đủ
            </A>
          </ActionMenu>
          <button type="button" className="btn" data-tour="community-new" onClick={() => setAdding(true)}>
            + Nhóm
          </button>
        </div>
      </header>

      <div className="cm2-tabs" role="tablist" aria-label="Phần của cộng đồng">
        {(
          [
            ['groups', 'Nhóm', list.length],
            ['reports', 'Báo cáo vi phạm', open],
            ['settings', 'Cài đặt chung', 0],
          ] as [Tab, string, number][]
        ).map(([k, l, n]) => (
          <button key={k} type="button" role="tab" data-tour={`tab-${k}`} aria-selected={tab === k} className={k === 'reports' && n ? 'warn' : undefined} onClick={() => setTab(k)}>
            {l}
            {n ? <span>{n}</span> : null}
          </button>
        ))}
      </div>

      {tab === 'reports' ? (
        <section className="cm2-pane">
          <PageSuspense>
            <Reports onChange={groups.reload} />
          </PageSuspense>
        </section>
      ) : tab === 'settings' ? (
        <section className="cm2-pane">
          <PageSuspense>
            <DigestSettings />
          </PageSuspense>
        </section>
      ) : !groups.data ? (
        <Spinner />
      ) : list.length ? (
        <SortableGrid id="community-list" className="cm2-grid" pinned={["add"]} data-tour="community-list">
          {list.map((g, i) => (
            <article key={g.id} className={`cm2-card${g.status === 'active' ? '' : ' off'}`} aria-label={g.name} {...pressable(() => navigate(`community/${g.id}`))}>
              <div className="cm2-cover" style={g.cover_image ? { backgroundImage: `url("${g.cover_image}")` } : ({ '--cm2-turn': `${(i * 67) % 360}` } as React.CSSProperties)}>
                {!g.cover_image && <span aria-hidden>{g.name.trim().charAt(0).toUpperCase()}</span>}
                <span className="cm2-pills">
                  {g.status !== 'active' && <span className="cm2-pill">Đã lưu trữ</span>}
                  {g.open_reports > 0 && (
                    <span className="cm2-pill red">
                      <ShieldAlert size={13} aria-hidden /> {g.open_reports} báo cáo
                    </span>
                  )}
                </span>
              </div>
              <div className="cm2-card-body">
                <h2>{g.name}</h2>
                <p className="cm2-muted">{accessShort(g.access, title)}</p>
                <p className="cm2-figs">
                  <span>
                    <Users size={15} aria-hidden /> {g.members} thành viên
                  </span>
                  <span className={g.posts_week ? 'on' : undefined}>
                    <MessageSquareText size={15} aria-hidden /> {g.posts_week ?? 0} bài tuần này
                  </span>
                  {g.upcoming_events > 0 && (
                    <span>
                      <CalendarDays size={15} aria-hidden /> {g.upcoming_events} sự kiện
                    </span>
                  )}
                </p>
              </div>
            </article>
          ))}
          <button key="add" type="button" className="cm2-card cm2-add" onClick={() => setAdding(true)}>
            <span aria-hidden>+</span> Nhóm mới
          </button>
        </SortableGrid>
      ) : (
        <div className="cm2-empty">
          <p>Chưa có nhóm nào. Học viên sẽ đăng bài, bình luận và tích điểm trong khu thành viên.</p>
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            Tạo nhóm đầu tiên
          </button>
        </div>
      )}

      {adding && (
        <PageSuspense>
          <NewGroup onClose={() => setAdding(false)} />
        </PageSuspense>
      )}
    </div>
  );
}
