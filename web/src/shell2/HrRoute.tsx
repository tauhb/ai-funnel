import { api } from '../api';
import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { useLoad } from '../ui';
import { shellVersion } from './flag';

/**
 * Route personal[/<tab>]: Nhân sự of shell v2 (NhanSuHome.tsx) for HR staff. People without the HR area (their own record only),
 * and ?view=full, get the classic page (pages/Hr.tsx). Decided here rather than in main.tsx, so the first download does not grow.
 */
const { NhanSuHome } = lazyPages(() => import('./NhanSuHome'), 'NhanSuHome');
const { Hr: Classic } = lazyPages(() => import('../pages/Hr'), 'Hr');

export function Hr({ tab }: { tab?: string }) {
  const session = useSession();
  const v2 = shellVersion(session.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
  return v2 ? <V2 tab={tab} /> : <Classic tab={tab} />;
}

function V2({ tab }: { tab?: string }) {
  const me = useLoad<any>(() => api.get('/api/me/hr'), []);
  if (!me.data) return me.error ? <p className="t2-empty">{me.error}</p> : <div className="s2-today" aria-busy="true" />;
  if (!me.data.is_hr) return <Classic tab={tab} />;
  return <NhanSuHome tab={tab} me={me.data} reloadMe={() => void me.reload()} />;
}
