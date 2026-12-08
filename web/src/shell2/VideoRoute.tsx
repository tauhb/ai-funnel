import { lazyPages } from '../lazy';
import { shellVersion } from './flag';

/**
 * Route video-studio: the new screen (VideoHome.tsx) in shell v2 unless ?view=full asks for the classic page
 * (pages/VideoStudio.tsx). Decided here rather than in main.tsx, so the first download does not grow; both load on demand.
 */
const { VideoHome } = lazyPages(() => import('./VideoHome'), 'VideoHome');
const { VideoStudio: Classic } = lazyPages(() => import('../pages/VideoStudio'), 'VideoStudio');

export function VideoStudio({ path, user }: { path?: string[]; user?: object }) {
  return shellVersion((user ?? {}) as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full' ? <VideoHome path={path} /> : <Classic path={path} />;
}
