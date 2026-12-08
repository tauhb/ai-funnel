import { lazyPages } from '../lazy';
import { useSession } from '../session';
import { shellVersion } from './flag';

/**
 * Routes werkstatt[/…] and plugin/<id>: the new screens (WorkshopHome.tsx, WorkshopPlugin.tsx) in shell v2 unless ?view=full
 * asks for the classic pages (werkstatt/Werkstatt.tsx, werkstatt/PluginFrame.tsx). Decided here rather than in main.tsx, so
 * the first download does not grow; all of them load on demand.
 */
const { WorkshopHome } = lazyPages(() => import('./WorkshopHome'), 'WorkshopHome');
const { WorkshopPluginPage } = lazyPages(() => import('./WorkshopPlugin'), 'WorkshopPluginPage');
const { WerkstattPage: Classic } = lazyPages(() => import('../werkstatt/Werkstatt'), 'WerkstattPage');
const { PluginPage: ClassicPlugin } = lazyPages(() => import('../werkstatt/PluginFrame'), 'PluginPage');

const useV2 = () => {
  const s = useSession();
  return shellVersion((s.user ?? {}) as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
};

export function WerkstattPage() {
  return useV2() ? <WorkshopHome /> : <Classic />;
}

export function PluginPage() {
  return useV2() ? <WorkshopPluginPage /> : <ClassicPlugin />;
}
