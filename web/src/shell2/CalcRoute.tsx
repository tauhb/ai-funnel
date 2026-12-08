import { lazyPages } from '../lazy';
import { shellVersion } from './flag';

/**
 * Route calc[/<id>]: Máy tính lợi nhuận of shell v2 (CalcHome.tsx) unless ?view=full asks for the former page (pages/Calc.tsx).
 * Decided here rather than in main.tsx, so the first download does not grow; both load on demand.
 */
const { CalcHome } = lazyPages(() => import('./CalcHome'), 'CalcHome');
const { Calc: Classic } = lazyPages(() => import('../pages/Calc'), 'Calc');

export function Calc({ id, user }: { id?: string; user: object }) {
  return shellVersion(user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full' ? <CalcHome id={id} /> : <Classic id={id} />;
}
