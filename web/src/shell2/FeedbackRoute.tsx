import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { shellVersion } from './flag';

/**
 * Routes feedback and wishes: the new screens (FeedbackHome.tsx, WishesHome.tsx) in shell v2 unless ?view=full asks for the classic
 * pages (pages/Feedback.tsx, pages/Wishes.tsx). The top-bar FeedbackButton of the classic frame is passed through unchanged.
 * Decided here rather than in main.tsx, so the first download does not grow; everything loads on demand.
 */
const { FeedbackHome } = lazyPages(() => import('./FeedbackHome'), 'FeedbackHome');
const { WishesHome } = lazyPages(() => import('./WishesHome'), 'WishesHome');
const { FeedbackPage: ClassicFeedback, FeedbackButton } = lazyPages(() => import('../pages/Feedback'), 'FeedbackPage', 'FeedbackButton');
const { WishesPage: ClassicWishes } = lazyPages(() => import('../pages/Wishes'), 'WishesPage');

export { FeedbackButton };

function useV2() {
  const session = useSession();
  return shellVersion(session.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
}

export function FeedbackPage() {
  return useV2() ? <FeedbackHome /> : <ClassicFeedback />;
}

export function WishesPage() {
  return useV2() ? <WishesHome /> : <ClassicWishes />;
}
