import { APP_GROUPS, type AppDef } from '../../../server/services/apps-model';
import { Icon, type IconName } from '../icons';
import { update, useLook } from '../theme/store';
import { BASE, navigate } from '../ui';

/**
 * Ứng dụng (shell v2, research/revamp/aifunnel-prototype.html vApps): the features a business does not need every day, one
 * switch each. On, the app shows in the menu at once; off, it leaves the menu (its data stays). The switches are the person's
 * `apps` preference; when the agency locked the menu they are shown but cannot be changed.
 * `permitted`: routes this person may open at all (role, plan) – apps without one are not offered.
 */
export function Apps({ permitted }: { permitted: (route: string) => boolean }) {
  const look = useLook();
  const on = look.prefs.apps;
  const locked = !!look.locks.modules;
  const groups = APP_GROUPS.map((g) => ({ ...g, apps: g.apps.filter((a) => a.routes.some(permitted)) })).filter((g) => g.apps.length);
  const count = groups.reduce((n, g) => n + g.apps.filter((a) => on.includes(a.key)).length, 0);
  const toggle = (a: AppDef) => void update({ apps: on.includes(a.key) ? on.filter((k) => k !== a.key) : [...on, a.key] });

  return (
    <div className="s2-today s2-apps-page">
      <header className="t2-head">
        <div>
          <h1>Ứng dụng</h1>
          <p>{locked ? 'Agency đã cố định menu cho tài khoản này.' : count ? `Đang bật ${count}. Bật thêm khi doanh nghiệp cần, ứng dụng hiện ngay trên menu.` : 'Chưa bật ứng dụng nào. Bật cái nào, nó hiện ngay trên menu.'}</p>
        </div>
        {permitted('apps') && (
          <div className="t2-acts">
            <a
              className="btn secondary"
              href={`${BASE}/apps/catalog`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.button !== 0) return;
                e.preventDefault();
                navigate('apps/catalog');
              }}
            >
              Kết nối ứng dụng
            </a>
          </div>
        )}
      </header>

      {groups.map((g) => (
        <section key={g.label} className="t2-sec">
          <div className="t2-sech">
            <h2>{g.label}</h2>
          </div>
          <ul className="a2-grid">
            {g.apps.map((a) => {
              const isOn = on.includes(a.key);
              const route = a.routes.find(permitted)!;
              return (
                <li key={a.key} className="t2-row">
                  <span className="t2-ch" aria-hidden="true">
                    <Icon name={a.icon as IconName} size={15} />
                  </span>
                  <span className="t2-t">
                    {isOn ? (
                      <a
                        href={`${BASE}/${route}`}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.button !== 0) return;
                          e.preventDefault();
                          navigate(route);
                        }}
                      >
                        <b>{a.label}</b>
                      </a>
                    ) : (
                      <b>{a.label}</b>
                    )}
                    <small>{a.text}</small>
                  </span>
                  <button className="a2-switch" role="switch" aria-checked={isOn} aria-label={`${isOn ? 'Tắt' : 'Bật'} ${a.label}`} disabled={locked} onClick={() => toggle(a)} />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
