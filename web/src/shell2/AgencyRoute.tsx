import { PageSuspense, lazyPages } from '../lazy';

/**
 * The agency tabs of shell v2 that wave 10 rebuilt, picked by tab; every other tab (and all of them under ?view=full,
 * which main.tsx sends to the classic page) stays the classic `Agency` page in the v2 frame. Each screen is its own chunk.
 */
const { Agency } = lazyPages(() => import('../pages/Agency'), 'Agency');
const { AgencyAllLists } = lazyPages(() => import('./AgencyLists2'), 'AgencyAllLists');
const { BrandHome } = lazyPages(() => import('./BrandHome'), 'BrandHome');
const { PartnerDocs } = lazyPages(() => import('./PartnerDocs'), 'PartnerDocs');
const { AiHub } = lazyPages(() => import('./AiHub'), 'AiHub');
const { SystemLog } = lazyPages(() => import('./SystemLog'), 'SystemLog');

export function AgencyMore({ tab }: { tab?: string }) {
  const own =
    tab === 'contacts' || tab === 'deals' || tab === 'tasks' ? (
      <AgencyAllLists tab={tab} />
    ) : tab === 'branding' || tab === 'domains' || tab === 'login' ? (
      <BrandHome tab={tab} />
    ) : tab === 'partner-links' || tab === 'docs' ? (
      <PartnerDocs tab={tab} />
    ) : tab === 'integrations' || tab === 'ai-providers' || tab === 'ai-tools' || tab === 'api' || tab === 'mcp-servers' ? (
      <AiHub tab={tab} />
    ) : tab === 'system' || tab === 'audit' || tab === 'feedback' ? (
      <SystemLog tab={tab} />
    ) : undefined;
  return <PageSuspense key={tab}>{own ?? <Agency tab={tab} v2 />}</PageSuspense>;
}
