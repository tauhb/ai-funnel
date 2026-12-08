import { useContext } from 'react';
import { lazyPages } from '../lazy';
import { SessionCtx } from '../session';
import { shellVersion } from './flag';

/**
 * Route office: the new screens (OfficeHome.tsx: the list, OfficeFileView.tsx: one file in the editors' frame) in shell v2
 * unless ?view=full asks for the classic page (pages/Office.tsx). Decided here rather than in main.tsx, so the first download
 * does not grow; both load on demand.
 */
const { OfficeHome } = lazyPages(() => import('./OfficeHome'), 'OfficeHome');
const { OfficeFileView } = lazyPages(() => import('./OfficeFileView'), 'OfficeFileView');
const { Office: Classic } = lazyPages(() => import('../pages/Office'), 'Office');

export function Office({ id }: { id?: string }) {
  const s = useContext(SessionCtx);
  const v2 = !!s && shellVersion(s.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
  if (!v2) return <Classic id={id} />;
  return id ? <OfficeFileView key={id} id={id} /> : <OfficeHome />;
}
