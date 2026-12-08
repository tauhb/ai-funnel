import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { shellVersion } from './flag';

/**
 * Route inventory[/<tab>]: Kho hàng of shell v2 (KhoHome.tsx) unless ?view=full asks for the classic page (pages/Inventory.tsx).
 * Decided here rather than in main.tsx, so the first download does not grow; both load on demand.
 */
const { KhoHome } = lazyPages(() => import('./KhoHome'), 'KhoHome');
const { Inventory: Classic } = lazyPages(() => import('../pages/Inventory'), 'Inventory');

export function Inventory({ tab }: { tab?: string }) {
  const session = useSession();
  return shellVersion(session.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full' ? <KhoHome tab={tab} /> : <Classic tab={tab} />;
}
