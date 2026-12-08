import { useContext } from 'react';
import { lazyPages } from '../lazy';
import { SessionCtx } from '../session';
import { shellVersion } from './flag';

/**
 * Route canvas: in shell v2 the boards as cards (CanvasHome.tsx) unless ?view=full asks for the classic list; one board
 * (canvas/<id>) always opens the editor of canvas/CanvasPage.tsx, whose frame follows the chosen look. Decided here rather
 * than in main.tsx, so the first download does not grow; both load on demand.
 */
const { CanvasHome } = lazyPages(() => import('./CanvasHome'), 'CanvasHome');
const { CanvasPage: Classic } = lazyPages(() => import('../canvas/CanvasPage').then((m) => ({ CanvasPage: m.default })), 'CanvasPage');

export function CanvasPage({ id }: { id?: string }) {
  const s = useContext(SessionCtx);
  const v2 = !!s && shellVersion(s.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
  return v2 && !id ? <CanvasHome /> : <Classic id={id} />;
}
