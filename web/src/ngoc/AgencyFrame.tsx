import '../shell2/shell2.css';
import { useState, type ReactNode } from 'react';
import { useAppInfo } from '../demo';
import { Icon } from '../icons';
import { AGENCY_NAV2, agencyCurrent, type Nav2Sub } from '../shell2/nav2';
import { BASE, navigate } from '../ui';
import { searchAgency } from './agency-model';

/**
 * Agency of shell v3: the seven groups as a menu with a search on the left, one page on the right – the same frame as Cài đặt.
 * Every tab of the classic agency page is in it (tests/ngoc.test.ts).
 */
/** The classic views of a page that has a calmer one. */
const FULL: Record<string, Nav2Sub[]> = {
  'agency/clients': [
    { route: 'agency/projects?view=full', label: 'Xem dạng thẻ' },
    { route: 'agency/clients?view=full', label: 'Bảng đầy đủ' },
  ],
  'agency/saas': [{ route: 'agency/saas?view=full', label: 'Mọi cài đặt gói' }],
};

function A({ to, on, children }: { to: string; on: boolean; children: ReactNode }) {
  return (
    <a
      href={`${BASE}/${to}`}
      aria-current={on ? 'page' : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

export function AgencyFrame({ tab, home, children }: { tab: string; home: boolean; children: ReactNode }) {
  const [q, setQ] = useState('');
  const cloud = !!useAppInfo()?.cloud?.enabled;
  const path = `agency/${tab}`;
  const cur = agencyCurrent(['agency', tab]);
  const hits: Nav2Sub[] | null = q.trim() ? searchAgency(q) : null;
  return (
    <div className={`s2-today st2 ag3${home ? ' st2-home' : ''}`}>
      <h1 className="st2-h1">Agency</h1>
      <div className="st2-grid">
        <nav className="st2-nav" aria-label="Agency">
          <label className="c2-search">
            <Icon name="search" size={16} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mục" aria-label="Tìm mục" />
          </label>
          {hits ? (
            hits.length ? (
              <div className="st2-items">
                {hits.map((s) => (
                  <A key={s.route} to={s.route} on={s.route === path}>
                    {s.label}
                  </A>
                ))}
              </div>
            ) : (
              <p className="t2-empty">Không tìm thấy.</p>
            )
          ) : (
            AGENCY_NAV2.map((n) => (
              <div key={n.route} className="st2-group">
                <div className="st2-items ag3-top">
                  <A to={n.route} on={n.route === path}>
                    <Icon name={n.icon} size={16} /> {n.label}
                  </A>
                </div>
                {n.subs && cur === n.route ? (
                  <div className="st2-items ag3-subs">
                    {[...n.subs.slice(1), ...(FULL[n.route] ?? []), ...(cloud && n.route === 'agency/saas' ? [{ route: 'agency/cloud', label: 'Cloud' }] : [])].map((s) => (
                      <A key={s.route} to={s.route} on={s.route === path}>
                        {s.label}
                      </A>
                    ))}
                  </div>
                ) : null}
              </div>
            ))
          )}
        </nav>
        <div className="ag3-body">
          <a
            className="st2-back"
            href={`${BASE}/agency`}
            onClick={(e) => {
              e.preventDefault();
              navigate('agency');
            }}
          >
            ← Agency
          </a>
          {children}
        </div>
      </div>
    </div>
  );
}
