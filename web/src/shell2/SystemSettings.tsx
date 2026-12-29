import { useEffect } from 'react';
import { useSession } from '../session';
import { systemEntry } from '../single-business';
import { BASE } from '../ui';
import { AgencyMore } from './AgencyRoute';
import { SettingsFrame } from './Settings2';
import { settingsKeysFor } from './settings-model';

/** AI Funnel: Cài đặt → Hệ thống of an instance for one business – the agency's own pages inside the Cài đặt frame. */
export function SystemSettings({ tab }: { tab?: string }) {
  const session = useSession();
  return (
    <SettingsFrame keys={settingsKeysFor(true, !!session.saas?.plan)} tab={systemEntry(tab) ?? ''} home={false}>
      <AgencyMore tab={tab} />
    </SettingsFrame>
  );
}

/** An old link or bookmark to an agency page that is gone: Hôm nay, without a step in the history to fall back into. */
export function GoToday({ to = '/dashboard' }: { to?: string }) {
  useEffect(() => {
    history.replaceState(null, '', `${BASE}${to}`);
    window.dispatchEvent(new Event('pghl:nav'));
  }, [to]);
  return null;
}
