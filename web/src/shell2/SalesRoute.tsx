import { useContext } from 'react';
import { lazyPages } from '../lazy';
import { SessionCtx } from '../session';
import { shellVersion } from './flag';

/**
 * Route sales/<tab> (all but quotes, which main.tsx sends to the v2 quote list): in shell v2 the calm tabs of SalesHome.tsx
 * – email sequences, quotas & ranking, duplicates, record access – with a small bar shared with Báo giá; ?view=full keeps
 * the classic page (pages/Sales.tsx).
 */
const { SalesHome } = lazyPages(() => import('./SalesHome'), 'SalesHome');
const { QuoteList } = lazyPages(() => import('./DocLists'), 'QuoteList');
const { Sales: Classic } = lazyPages(() => import('../pages/Sales'), 'Sales');

export function Sales({ tab }: { tab?: string }) {
  const s = useContext(SessionCtx);
  const v2 = !!s && shellVersion(s.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
  if (!v2) return <Classic tab={tab} />;
  if (tab === 'angebote') return <QuoteList />;
  return <SalesHome key={tab ?? ''} tab={tab} />;
}
