import { useContext } from 'react';
import { lazyPages } from '../lazy';
import { SessionCtx } from '../session';
import { shellVersion } from './flag';

/**
 * Route project (the profile of the business as a project): in shell v2 the calm page with tabs (ProjectHome.tsx), the
 * classic profile under ?view=full. Decided here, so main.tsx only points lazyPages at this file.
 */
const { ProjectHome } = lazyPages(() => import('./ProjectHome'), 'ProjectHome');
const { Project: Classic } = lazyPages(() => import('../pages/Project'), 'Project');

export function Project() {
  const s = useContext(SessionCtx);
  const v2 = !!s && shellVersion(s.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
  return v2 ? <ProjectHome /> : <Classic />;
}
