import { lazyPages } from '../lazy';
import { shellVersion } from './flag';

/**
 * Route marktplatz[/:id]: the new Chợ ứng dụng (MarketHome.tsx) in shell v2 unless ?view=full asks for the classic page
 * (werkstatt/Marktplatz.tsx). Decided here rather than in main.tsx, so the first download does not grow; both load on demand.
 */
const { MarketHome } = lazyPages(() => import('./MarketHome'), 'MarketHome');
const { MarktplatzPage: Classic } = lazyPages(() => import('../werkstatt/Marktplatz'), 'MarktplatzPage');

export function MarktplatzPage({ user }: { user?: object }) {
  return shellVersion((user ?? {}) as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full' ? <MarketHome /> : <Classic />;
}
