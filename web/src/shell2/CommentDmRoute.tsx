import { lazyPages } from '../lazy';
import { shellVersion } from './flag';

/**
 * Route comment-dm: the new screen (CommentDmHome.tsx) in shell v2 unless ?view=full asks for the classic page
 * (pages/CommentDm.tsx). Decided here rather than in main.tsx, so the first download does not grow; both load on demand.
 */
const { CommentDmHome } = lazyPages(() => import('./CommentDmHome'), 'CommentDmHome');
const { CommentDm: Classic } = lazyPages(() => import('../pages/CommentDm'), 'CommentDm');

export function CommentDm({ id, user }: { id?: string; user: object }) {
  return shellVersion(user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full' ? <CommentDmHome id={id} /> : <Classic />;
}
