import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { shellVersion } from './flag';

/**
 * Route apps/<tab> (Kết nối ứng dụng): the new hub (ConnectHome.tsx) in shell v2 unless ?view=full asks for the classic page
 * (pages/Composio.tsx → AppsHub). Decided here rather than in main.tsx, so the first download does not grow; both load on demand.
 */
const { ConnectHome } = lazyPages(() => import('./ConnectHome'), 'ConnectHome');
const { AppsHub: Classic } = lazyPages(() => import('../pages/Composio'), 'AppsHub');

export function AppsHub({ tab }: { tab?: string }) {
  const session = useSession();
  const v2 = shellVersion((session?.user ?? {}) as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
  return v2 ? <ConnectHome tab={tab} /> : <Classic tab={tab} />;
}
