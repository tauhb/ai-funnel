import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLocale, useT } from '../i18n';
import { Icon } from '../icons';
import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { singleBusiness } from '../single-business';
import { ProfilePickerModal } from '../theme/Profiles';
import { GROUPS, JOURNEY, MODULE_TOURS, badges, journeyStatus, searchTours, visibleTours } from '../tour/catalog';
import { accessOf, startTour } from '../tour/engine';
import { handbookLang, tourText } from '../tour/handbook';
import { Handover } from '../tour/handover';
import { resetTour, useAcademy } from '../tour/progress';
import type { Tour, TourGroup, TourProgress } from '../tour/types';
import { act, navigate } from '../ui';
import './hoc-vien.css';

const { SandboxCard } = lazyPages(() => import('../pages/Academy'), 'SandboxCard');

/**
 * Học viện of shell v2: the big guide "Tiếp quản công ty" with its progress and the badges on top, the lessons as calm cards
 * by group (chips) below, and the practice company, menu profile and hand-over status at the end. Every data-tour target of
 * the academy tours stays on the page (nothing hides in a tab). Handbook and docs stay the classic page (AcademyRoute).
 */

const resumeAt = (p?: TourProgress) => (p && !p.done && p.step > 0 && p.step < p.total - 1 ? p.step : 0);
const share = (p?: TourProgress) => (p ? (p.done ? 1 : Math.min(1, (p.max_step + 1) / Math.max(1, p.total))) : 0);

function useTourText() {
  const locale = useLocale();
  const brand = useSession().branding.name || 'AI Funnel';
  return (s: string) => tourText(s, handbookLang(locale)).replace(/\{brand\}/g, brand);
}

function Bar({ value, label }: { value: number; label: string }) {
  return (
    <div className="hv-bar" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

function LessonCard({ tour, p, group }: { tour: Tour; p?: TourProgress; group?: string }) {
  const tx = useTourText();
  const at = resumeAt(p);
  const label = at ? 'Tiếp tục' : p?.done ? 'Học lại' : 'Bắt đầu';
  return (
    <article className={`hv-card${p?.done ? ' done' : ''}`}>
      <div className="hv-card-top">
        <span className="hv-ico">
          <Icon name={p?.done ? 'check' : tour.icon} size={18} />
        </span>
        <div className="hv-card-text">
          <h3>{tx(tour.title)}</h3>
          <small>
            {group ? `${group} · ` : ''}
            {tour.steps.length} bước · {tour.minutes} phút{tour.admin ? (singleBusiness() ? ' · Quản trị viên' : ' · Agency') : ''}
          </small>
        </div>
      </div>
      <p className="hv-sum">{tx(tour.summary)}</p>
      {p && !p.done && <Bar value={share(p)} label={`Tiến độ ${tx(tour.title)}`} />}
      <div className="hv-card-acts">
        <button className={`btn small${p?.done ? ' secondary' : ''}`} onClick={() => startTour(tour.id, at)}>
          <Icon name="play" size={14} /> {label}
        </button>
        {at > 0 && (
          <button className="hv-link" onClick={() => act(() => resetTour(tour.id)).then(() => startTour(tour.id, 0))}>
            Học lại từ đầu
          </button>
        )}
      </div>
    </article>
  );
}

export function HocVien() {
  const t = useT('academy');
  const tx = useTourText();
  const session = useSession();
  const academy = useAcademy();
  const locale = useLocale();
  const [q, setQ] = useState('');
  const [chapters, setChapters] = useState(false);
  const [profiles, setProfiles] = useState(false);
  const access = accessOf(session);
  const admin = session.user.role === 'admin';
  const progress = academy?.tours ?? {};
  const mods = visibleTours(access, MODULE_TOURS);
  const groups = GROUPS.filter((g) => mods.some((x) => x.group === g.id));
  const started = mods.filter((x) => progress[x.id] && !progress[x.id].done && resumeAt(progress[x.id]) > 0);
  // until a chip is picked: the lessons in progress, else the first group
  const [picked, setGroup] = useState<TourGroup | 'doing' | null>(null);
  const group = picked ?? (started.length ? 'doing' : (groups[0]?.id ?? 'start'));
  const hits = useMemo(() => {
    const found = searchTours(mods, q);
    if (locale !== 'en' || !q.trim()) return found;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return mods.filter((x) => found.includes(x) || words.every((w) => `${tx(x.title)} ${tx(x.summary)}`.toLowerCase().includes(w)));
  }, [q, session.user, locale]);
  const journey = visibleTours(access, JOURNEY);
  const j = journeyStatus(progress, access);
  const earned = badges(progress, access);
  const all = visibleTours(access);
  const done = all.filter((x) => progress[x.id]?.done).length;
  const hours = Math.round(journey.reduce((s, c) => s + c.minutes, 0) / 60);
  const next = j.next;
  const groupName = (id: TourGroup) => tx(GROUPS.find((g) => g.id === id)?.label ?? '');
  const shown = q ? hits : group === 'doing' ? started : mods.filter((x) => x.group === group);
  const doneIn = (id: TourGroup) => mods.filter((x) => x.group === id && progress[x.id]?.done).length;

  if (!academy) return <div className="s2-today hv-page" aria-busy="true" />;

  return (
    <div className="s2-today hv-page">
      <header className="t2-head">
        <div>
          <h1>Học viện</h1>
          <p>Tour hướng dẫn ngay trên giao diện thật, tạm dừng và học tiếp lúc nào cũng được.</p>
        </div>
        <div className="t2-acts">
          <label className="hv-search">
            <input type="search" data-tour="academy-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm bài học" aria-label="Tìm bài học" />
          </label>
          <button className="btn secondary" data-tour="academy-handbook" onClick={() => navigate('academy/handbuch')}>
            <Icon name="printer" size={15} /> Sổ tay
          </button>
        </div>
      </header>

      {!q && (
        <section className="hv-top">
          <div className="hv-journey" data-tour="academy-journey">
            <div className="hv-journey-head">
              <span className="hv-trophy">
                <Icon name="trophy" size={22} />
              </span>
              <div className="hv-journey-text">
                <small>
                  Hướng dẫn tổng hợp · {journey.length} chương · khoảng {hours} giờ
                </small>
                <h2>{t('Firma übernehmen')}</h2>
              </div>
              {next ? (
                <button className="btn" onClick={() => startTour(next.id, resumeAt(progress[next.id]))}>
                  <Icon name="play" size={15} /> {j.done || resumeAt(progress[next.id]) ? 'Tiếp tục' : 'Bắt đầu ngay'}
                </button>
              ) : (
                <span className="hv-done">Đã xong tất cả 🏆</span>
              )}
            </div>
            <div className="hv-journey-bar">
              <Bar value={j.share} label="Tiến độ hướng dẫn tổng hợp" />
              <span>
                {j.done}/{j.total} chương
              </span>
            </div>
            {next && (
              <p className="hv-next">
                Chương kế tiếp: <b>{next.chapter}. {tx(next.title)}</b> · {next.steps.length} bước · {next.minutes} phút
              </p>
            )}
            <button className="hv-link" aria-expanded={chapters} onClick={() => setChapters((v) => !v)}>
              <ChevronRight size={14} className={chapters ? 'hv-turn' : undefined} aria-hidden /> {chapters ? 'Thu gọn các chương' : `Xem ${journey.length} chương`}
            </button>
            {chapters && (
              <ol className="hv-chapters">
                {journey.map((c) => {
                  const p = progress[c.id];
                  return (
                    <li key={c.id} className={`${p?.done ? 'done' : ''}${next?.id === c.id ? ' cur' : ''}`}>
                      <button onClick={() => startTour(c.id, resumeAt(p))} title={tx(c.summary)}>
                        <span className="hv-num">{p?.done ? '✓' : c.chapter}</span>
                        <span className="hv-ch-text">
                          {tx(c.title)}
                          <small>
                            {c.steps.length} bước · {c.minutes} phút{p && !p.done && resumeAt(p) ? ' · đang học' : ''}
                          </small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          <aside className="hv-badges" data-tour="academy-badges">
            <h2>Huy hiệu</h2>
            <p>
              Đã xong <b>{done}</b>/{all.length} bài
            </p>
            <Bar value={all.length ? done / all.length : 0} label="Tất cả bài học" />
            <ul className="hv-badge-list">
              {earned.map((b) => (
                <li key={b.id} className={b.earned ? 'on' : ''} title={`${t(b.label)} – ${t(b.hint)}`} aria-label={`${t(b.label)}${b.earned ? '' : ' (chưa có)'}`}>
                  <Icon name={b.icon} size={18} />
                </li>
              ))}
            </ul>
            <small>{earned.filter((b) => b.earned).length}/{earned.length} huy hiệu</small>
          </aside>
        </section>
      )}

      <section className="hv-lessons" data-tour="academy-tours">
        {q ? (
          <h2 className="hv-h2">{hits.length} bài học khớp “{q}”</h2>
        ) : (
          <div className="hv-chips" role="group" aria-label="Nhóm bài học">
            {started.length > 0 && (
              <button className="hv-chip" aria-pressed={group === 'doing'} onClick={() => setGroup('doing')}>
                Đang học dở <span className="num">{started.length}</span>
              </button>
            )}
            {groups.map((g) => (
              <button key={g.id} className="hv-chip" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>
                {tx(g.label)}{' '}
                <span className="num">
                  {doneIn(g.id)}/{mods.filter((x) => x.group === g.id).length}
                </span>
              </button>
            ))}
          </div>
        )}
        {shown.length ? (
          <div className="hv-grid">
            {shown.map((x) => (
              <LessonCard key={x.id} tour={x} p={progress[x.id]} group={q || group === 'doing' ? groupName(x.group) : undefined} />
            ))}
          </div>
        ) : (
          <p className="t2-empty">Không có bài học nào khớp. Thử một từ khác, hoặc hỏi ở nút “?” góc trên.</p>
        )}
      </section>

      {!q && (
        <section className="hv-tools">
          <div className="hv-tool-row">
            {admin && !singleBusiness() && <SandboxCard />}
            <div className="card hv-profile" data-tour="academy-profiles">
              <h2>
                <Icon name="eyeOff" size={18} /> Gọn menu
              </h2>
              <p className="muted small">Không cần mọi thứ? Chọn một hồ sơ khởi đầu và ẩn những phần không dùng.</p>
              <button className="btn small secondary" onClick={() => setProfiles(true)}>
                Chọn hồ sơ
              </button>
            </div>
          </div>
          {admin && <Handover />}
        </section>
      )}
      {profiles && <ProfilePickerModal onClose={() => setProfiles(false)} />}
    </div>
  );
}
