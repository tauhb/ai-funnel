import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { shellVersion } from './flag';

/**
 * Route academy[/...]: Học viện of shell v2 (HocVien.tsx) for the overview; the handbook (academy/handbuch), the docs
 * (academy/docs/<name>), ?view=full and the classic shell get the classic page (pages/Academy.tsx).
 */
const { HocVien } = lazyPages(() => import('./HocVien'), 'HocVien');
const { Academy: Classic } = lazyPages(() => import('../pages/Academy'), 'Academy');

export function Academy({ path = [] }: { path?: string[] }) {
  const session = useSession();
  const v2 = shellVersion(session.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
  return v2 && !path.length ? <HocVien /> : <Classic path={path} />;
}
