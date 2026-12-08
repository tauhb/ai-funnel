import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { shellVersion } from './flag';

/**
 * Routes companies and companies/:id: the new screens (CompaniesHome.tsx, CompanyProfile.tsx) in shell v2 unless ?view=full asks
 * for the classic page (pages/Companies.tsx). Decided here rather than in main.tsx, so the first download does not grow; all load on demand.
 */
const { CompaniesHome } = lazyPages(() => import('./CompaniesHome'), 'CompaniesHome');
const { CompanyProfile } = lazyPages(() => import('./CompanyProfile'), 'CompanyProfile');
const { Companies: ClassicList, CompanyDetail: ClassicDetail } = lazyPages(() => import('../pages/Companies'), 'Companies', 'CompanyDetail');

function useV2() {
  const session = useSession();
  return shellVersion(session.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
}

export function Companies() {
  return useV2() ? <CompaniesHome /> : <ClassicList />;
}

export function CompanyDetail({ id }: { id: string }) {
  return useV2() ? <CompanyProfile key={id} id={id} /> : <ClassicDetail id={id} />;
}
