import { useContext } from 'react';
import { lazyPages } from '../lazy';
import { SessionCtx } from '../session';
import { shellVersion } from './flag';

/**
 * Route umzug: in shell v2 the calm move in four steps (UmzugHome.tsx) unless ?view=full asks for the classic assistant;
 * Settings and the agency embed the classic one themselves. Decided here, so main.tsx only points lazyPages at this file.
 */
const { UmzugHome } = lazyPages(() => import('./UmzugHome'), 'UmzugHome');
const { UmzugAssistent: Classic } = lazyPages(() => import('../pages/UmzugAssistent'), 'UmzugAssistent');

export function UmzugAssistent({ embedded }: { embedded?: boolean }) {
  const s = useContext(SessionCtx);
  const v2 = !embedded && !!s && shellVersion(s.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
  return v2 ? <UmzugHome /> : <Classic embedded={embedded} />;
}
