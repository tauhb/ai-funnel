import { lazyPages } from '../lazy';
import { shellVersion } from './flag';

/**
 * Route lead-scoring: the new screen (ScoringHome.tsx) in shell v2 unless ?view=full asks for the classic page
 * (pages/LeadScoring.tsx). Decided here rather than in main.tsx, so the first download does not grow; both load on demand.
 */
const { ScoringHome } = lazyPages(() => import('./ScoringHome'), 'ScoringHome');
const { LeadScoring: Classic } = lazyPages(() => import('../pages/LeadScoring'), 'LeadScoring');

export function LeadScoring({ user }: { user: object }) {
  return shellVersion(user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full' ? <ScoringHome /> : <Classic />;
}
