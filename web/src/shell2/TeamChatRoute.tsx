import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { shellVersion } from './flag';

/**
 * Route team-chat[/<id>]: Chat nội bộ of shell v2 (ChatNoiBo.tsx); ?view=full and the classic shell get the classic page
 * (pages/TeamChat.tsx). Decided here rather than in main.tsx, so the first download does not grow.
 */
const { ChatNoiBo } = lazyPages(() => import('./ChatNoiBo'), 'ChatNoiBo');
const { TeamChat: Classic } = lazyPages(() => import('../pages/TeamChat'), 'TeamChat');

export function TeamChat({ id }: { id?: string }) {
  const session = useSession();
  const v2 = shellVersion(session.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
  return v2 ? <ChatNoiBo id={id} /> : <Classic id={id} />;
}
