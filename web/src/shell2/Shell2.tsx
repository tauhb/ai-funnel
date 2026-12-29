import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import './shell2.css';
import './menu.css';
import { api } from '../api';
import { leftDemo } from '../demo';
import { Icon } from '../icons';
import { modKey } from '../ios/shortcuts';
import type { Session } from '../session';
import { PRODUCT_ICON } from '../theme/brand-icon';
import { BASE, Modal, act, navigate, useRoute } from '../ui';
import { singleBusiness } from '../single-business';
import { setShellVersion } from './flag';
import { useIndustry, Welcome } from './Welcome';
import type { ConsentState } from './AiConsentForm';

// AI Funnel: the one-time question about AI providers abroad – its own chunk, loaded only when it is shown.
const AiConsentPrompt = lazy(() => import('./AiConsentPrompt'));
import { AGENCY_NAV2, NAV2_FOOT, navOf, activeKey, agencyCurrent, appEntries, baseRoute, currentSub, visibleNav, type Nav2Item } from './nav2';

/**
 * Shell v2 (PGHL_SHELL=v2, research/revamp phase 1). Two frames chosen by the route:
 *  - `agency/…` (admins): ink frame, the agency menu on the left, the page on the white sheet (same structure as the business frame);
 *  - everything else: jade frame, one top bar (brand · ← agency / business ▾ · search · avatar), the nine-entry
 *    business menu on the left with the sub-entries of the open entry, the page on a white sheet.
 * The pages are the app's own (main.tsx Page); `banners` go above the page, `layers` (palette, undo, agent …) after the frame.
 */

function Link({ to, current, currentValue = 'page', className, children, onPointerEnter, tour }: { to: string; tour?: string; current?: boolean; currentValue?: 'page' | 'true'; className?: string; children: ReactNode; onPointerEnter?: () => void }) {
  const href = `${BASE}/${to}`;
  return (
    <a
      href={href}
      className={className}
      data-tour={tour}
      aria-current={current ? currentValue : undefined}
      onPointerEnter={onPointerEnter}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(href);
      }}
    >
      {children}
    </a>
  );
}

/** Closes a popover on a click outside it or Esc. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open, close]);
  return ref;
}

function BusinessSwitch({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useDismiss(open, () => setOpen(false));
  const current = session.locations.find((l) => l.id === session.locationId);
  const many = session.locations.length > 1;
  const list = session.locations.filter((l) => l.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="s2-crumb" ref={ref}>
      {session.user.role === 'admin' && !singleBusiness() && (
        <>
          <Link to="agency" className="agb" tour="nav-agency">
            ← {session.branding.name}
          </Link>
          <span className="sep" aria-hidden="true">
            /
          </span>
        </>
      )}
      {current &&
        (many ? (
          <button className="biz" data-tour="project-switcher" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="listbox">
            {current.name} <Icon name="down" size={14} />
          </button>
        ) : (
          <span className="biz" data-tour="project-switcher" style={{ padding: '0 8px', fontWeight: 600 }}>
            {current.name}
          </span>
        ))}
      {open && (
        <div className="s2-pop" role="listbox" aria-label="Đổi doanh nghiệp">
          {session.locations.length > 7 && <input autoFocus placeholder="Tìm doanh nghiệp…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm doanh nghiệp" />}
          {list.map((l) => (
            <button
              key={l.id}
              role="option"
              aria-selected={l.id === session.locationId}
              aria-current={l.id === session.locationId ? 'true' : undefined}
              onClick={() => {
                setOpen(false);
                if (l.id !== session.locationId) session.switchLocation(l.id, 'dashboard');
              }}
            >
              {l.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AvatarMenu({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const initials =
    (session.user.name || session.user.email || '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(-2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '?';
  const logout = async () => {
    await act(() => api.post('/api/auth/logout'));
    leftDemo();
    location.href = BASE;
  };
  const go = (to: string) => (setOpen(false), navigate(to));
  return (
    <div className="s2-avwrap" ref={ref}>
      <button className="s2-av" data-tour="account" data-tour-holds={open ? undefined : 'nav-appearance nav-academy help'} onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" aria-label={`Tài khoản: ${session.user.name}`}>
        {initials}
      </button>
      {open && (
        <div className="s2-pop right" role="menu">
          <div className="who">
            {session.user.name}
            <small>{session.user.email}</small>
          </div>
          <button role="menuitem" onClick={() => go('settings')}>
            <Icon name="settings" size={16} /> Cài đặt
          </button>
          <button role="menuitem" data-tour="nav-appearance" onClick={() => go('settings/appearance')}>
            <Icon name="palette" size={16} /> Giao diện
          </button>
          <button role="menuitem" data-tour="nav-academy help" onClick={() => go('academy')}>
            <Icon name="courses" size={16} /> Học viện
          </button>
          <button role="menuitem" onClick={() => go('feedback')}>
            <Icon name="chat" size={16} /> Góp ý
          </button>
          {!singleBusiness() && (
            <button role="menuitem" onClick={() => setShellVersion('v1')}>
              <Icon name="undo" size={16} /> Giao diện cũ
            </button>
          )}
          {/* AI Funnel: AGPL-3.0 §13 – the source of this modified version stays reachable from every screen (also in Góp ý / Cài đặt). */}
          <a role="menuitem" href="/license" target="_blank" rel="noopener" onClick={() => setOpen(false)}>
            <Icon name="external" size={16} /> Mã nguồn mở · Giấy phép
          </a>
          <button role="menuitem" onClick={() => void logout()}>
            <Icon name="logout" size={16} /> Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}

function BusinessNav({ items, extra, foot, cur, preload }: { items: Nav2Item[]; extra: Nav2Item[]; foot: Nav2Item[]; cur: string; preload: (route: string) => void }) {
  const path = useRoute().join('/');
  const active = activeKey([...items, ...extra, ...foot], cur);
  const entry = (it: Nav2Item) => (
    <div key={it.key}>
      <Link to={it.route} current={active === it.key} onPointerEnter={() => preload(it.route)}>
        <Icon name={it.icon} size={18} />
        <span>{it.label}</span>
      </Link>
      {active === it.key && it.subs && it.subs.length > 1 && (
        <div className="s2-sub">
          {it.subs.map((s) => (
            <Link key={s.route} to={s.route} current={s.route === currentSub(it.subs!, path)} currentValue="true" onPointerEnter={() => preload(baseRoute(s.route))}>
              {s.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <>
      <nav className="s2-nav" aria-label="Menu doanh nghiệp">
        {items.map(entry)}
      </nav>
      {extra.length > 0 && (
        <nav className="s2-nav s2-apps" aria-label="Ứng dụng đã bật">
          {extra.map(entry)}
        </nav>
      )}
      <nav className="s2-nav s2-foot" aria-label="Ứng dụng và cài đặt">
        {foot.map(entry)}
      </nav>
    </>
  );
}

export function Shell2({ session, cur, may, permitted, apps, preload, banners, layers, children }: { session: Session; cur: string; may: (route: string) => boolean; permitted: (route: string) => boolean; apps: readonly string[]; preload: (route: string) => void; banners?: ReactNode; layers?: ReactNode; children: ReactNode }) {
  const route = useRoute();
  const isAdmin = session.user.role === 'admin';
  const agency = cur === 'agency' && isAdmin && !singleBusiness();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [route.join('/')]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);

  // AI Funnel: consent for AI providers abroad (modules/ai-consent.ts).
  // - First login of someone who may grant, for a sub-account without consent (or after a new text version): the one-time question.
  // - An AI call refused (HTTP 451): the question again if the last "Để sau" is a week old, else a short note – for people who cannot
  //   grant, "ask your admin".
  const [consentAsk, setConsentAsk] = useState<null | { mode: 'first' | 'version' | 'use' | 'blocked'; state?: ConsentState }>(null);
  useEffect(() => {
    if (!session.locationId) return;
    let off = false;
    api
      .get<ConsentState>('/api/ai-consent')
      .then((s) => {
        if (!off && s?.prompt) setConsentAsk({ mode: s.prompt, state: s });
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [session.locationId]);
  useEffect(() => {
    const on = () => {
      api
        .get<ConsentState>('/api/ai-consent')
        .then((s) => setConsentAsk({ mode: s.can_grant && (s.reask_due || s.prompt === 'first') ? 'use' : 'blocked', state: s }))
        .catch(() => setConsentAsk({ mode: 'blocked' }));
    };
    window.addEventListener('pghl:ai-consent', on);
    return () => window.removeEventListener('pghl:ai-consent', on);
  }, []);

  const industry = useIndustry(session.locationId);
  const welcomeOpen = !agency && !!industry.data && (industry.open || (industry.data.ask && permitted('settings')));
  // The login question waits for the welcome steps (industry) – one dialog at a time.
  const loginAsk = consentAsk?.mode === 'first' || consentAsk?.mode === 'version';
  const showPrompt = !!consentAsk && consentAsk.mode !== 'blocked' && !!consentAsk.state && (!loginAsk || (!!industry.data && !welcomeOpen));
  const { nav, below, own } = navOf(industry.data?.industry);
  // An industry's own main entry shows for everyone who may open it, whatever apps that person switched on.
  const mayNav = (r: string) => may(r) || (own.includes(r) && permitted(r));
  const items = visibleNav(nav, mayNav);
  const foot = visibleNav(NAV2_FOOT, may);
  const extra = [...visibleNav(below, may), ...appEntries(apps, may, nav)];
  const main = own[0] === 'courses' ? (['courses', 'courses', 'Khóa học'] as const) : own[0] === 'shop' ? (['shop', 'cart', 'Đơn'] as const) : (['calendars', 'calendars', 'Lịch'] as const);
  const agencyCur = agency ? agencyCurrent(route) : undefined;
  const b = session.branding;
  const logo = b.mark_url || PRODUCT_ICON;
  const palette = () => window.dispatchEvent(new Event('pghl:palette'));
  const agencyEntry = (n: (typeof AGENCY_NAV2)[number]) => (
    <div key={n.route}>
      <Link to={n.route} current={agencyCur === n.route}>
        <Icon name={n.icon} size={18} />
        <span>{n.label}</span>
      </Link>
      {agencyCur === n.route && n.subs && (
        <div className="s2-sub">
          {n.subs.map((x) => (
            <Link key={x.route} to={x.route} current={x.route === `agency/${route[1] ?? 'projects'}`} currentValue="true">
              {x.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className={`s2${agency ? ' s2-agency' : ''}`}>
      <header className="s2-top">
        <button className="s2-menu" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open} aria-controls="s2-side">
          <Menu size={20} />
        </button>
        <Link to={agency ? 'agency' : 'dashboard'} className="s2-brand">
          <img src={logo} alt="" />
          <span className="s2-brand-text">
            <span>{b.name}</span>
            {agency && <small className="s2-brand-tag">Agency</small>}
          </span>
        </Link>
        {!agency && <BusinessSwitch session={session} />}
        <button className="s2-search" data-tour="search" onClick={palette} aria-label="Tìm kiếm hoặc chuyển trang">
          <Icon name="search" size={16} />
          <span>Tìm khách, trang…</span>
          <kbd>{modKey(navigator.platform ?? '', navigator.userAgent) === '⌘' ? '⌘' : 'Ctrl'} K</kbd>
        </button>
        <AvatarMenu session={session} />
      </header>
      <aside id="s2-side" className={`s2-side${open ? ' open' : ''}`} aria-label="Menu">
        {agency ? (
          <nav className="s2-nav" aria-label="Menu agency">
            {AGENCY_NAV2.map(agencyEntry)}
          </nav>
        ) : (
          <BusinessNav items={items} extra={extra} foot={foot} cur={cur === 'agency' ? 'settings' : cur} preload={preload} />
        )}
      </aside>
      {open && <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 49 }} aria-hidden="true" />}
      {showPrompt && consentAsk && consentAsk.mode !== 'blocked' && consentAsk.state && (
        <Suspense fallback={null}>
          <AiConsentPrompt mode={consentAsk.mode} state={consentAsk.state} onDone={() => setConsentAsk(null)} />
        </Suspense>
      )}
      {consentAsk?.mode === 'blocked' && (
        <Modal
          title="AI nước ngoài đang tắt"
          onClose={() => setConsentAsk(null)}
          footer={
            consentAsk.state?.can_grant ? (
              <button className="btn pressable" onClick={() => (setConsentAsk(null), navigate('settings/ai-consent'))} aria-label="Mở Cài đặt, mục AI nước ngoài">
                Mở Cài đặt → AI
              </button>
            ) : undefined
          }
        >
          <p>{consentAsk.state?.can_grant ? 'Tính năng này dùng AI ở nước ngoài. Doanh nghiệp chưa bật – bạn có thể bật trong Cài đặt → AI.' : consentAsk.state?.cannot_message || 'Quản trị viên chưa bật AI cho doanh nghiệp – nhờ quản trị viên bật trong Cài đặt → AI.'}</p>
        </Modal>
      )}
      <main className="s2-sheet">
        <div className="content s2-content" key={session.locationId}>
          {banners}
          {children}
        </div>
      </main>
      {!agency && (
        // Phones: the four places used most, "Thêm" opens the whole menu (DE_XUAT_REVAMP_UX.md §6).
        <nav className="s2-tabs" aria-label="Thanh chính" data-tour="tabbar">
          {([['dashboard', 'dashboard', 'Hôm nay'], ['conversations', 'conversations', 'Tin nhắn'], ['contacts', 'contacts', 'Khách'], main] as const)
            .filter(([r]) => mayNav(r))
            .map(([r, icon, label]) => (
              <Link key={r} to={r} current={activeKey([...nav, ...below], cur) === activeKey([...nav, ...below], r)}>
                <Icon name={icon} size={20} />
                <span>{label}</span>
              </Link>
            ))}
          <button onClick={() => setOpen(true)} aria-expanded={open} aria-controls="s2-side">
            <Icon name="grid" size={20} />
            <span>Thêm</span>
          </button>
        </nav>
      )}
      {welcomeOpen && <Welcome session={session} industry={industry} permitted={permitted} />}
      {layers}
    </div>
  );
}
