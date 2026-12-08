import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { shellVersion } from './flag';

/**
 * Route trash: the new screen (TrashPage.tsx, inside the Cài đặt frame) in shell v2 unless ?view=full asks for the classic page
 * (pages/Trash.tsx). Decided here rather than in main.tsx, so the first download does not grow; both load on demand.
 */
const { TrashPage } = lazyPages(() => import('./TrashPage'), 'TrashPage');
const { Trash: Classic } = lazyPages(() => import('../pages/Trash'), 'Trash');

export function Trash() {
  const session = useSession();
  return shellVersion(session.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full' ? <TrashPage /> : <Classic />;
}
