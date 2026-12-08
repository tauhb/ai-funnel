import { api } from '../api';
import { germanLaw } from '../german-law';
import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { useLoad } from '../ui';
import { shellVersion } from './flag';

/**
 * Route accounting[/<tab>]: Kế toán of shell v2 (KeToanHome.tsx) for the Vietnamese books (Thông tư 133). The classic page
 * (pages/Accounting.tsx) stays for ?view=full, the German charts (SKR) and the first-time setup. Decided here rather than in
 * main.tsx, so the first download does not grow; everything loads on demand.
 */
const { KeToanHome } = lazyPages(() => import('./KeToanHome'), 'KeToanHome');
const { Accounting: Classic } = lazyPages(() => import('../pages/Accounting'), 'Accounting');

export function Accounting({ tab }: { tab?: string }) {
  const session = useSession();
  const v2 = shellVersion(session.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full' && !germanLaw();
  return v2 ? <V2 tab={tab} /> : <Classic tab={tab} />;
}

function V2({ tab }: { tab?: string }) {
  const status = useLoad<any>(() => api.get('/api/accounting/status'), []);
  const st = status.data;
  if (!st) return status.error ? <p className="t2-empty">{status.error}</p> : <div className="s2-today" aria-busy="true" />;
  // Not set up yet, or another chart: the classic page has the setup form and the rest.
  if (!st.enabled || st.standard !== 'tt133') return <Classic tab={tab} />;
  return <KeToanHome tab={tab} st={st} reload={() => void status.reload()} />;
}
