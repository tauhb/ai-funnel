/**
 * Which app frame to show (research/revamp, phase 1). The instance decides with PGHL_SHELL=v2 (`user.ui_shell` in /api/me,
 * server/modules/ui-shell.ts); one browser can override it to try the new frame or go back: `?shell=v2` / `?shell=v1` in the
 * address, or the "Giao diện cũ" entry in the avatar menu. `?shell=auto` forgets the override.
 */
import { singleBusiness } from '../single-business';

/** v1 classic · v2 the rebuilt frame · v3 the classic frame with the Ngọc look, a calm top bar and the industry menu (web/src/ngoc). */
export type ShellVersion = 'v1' | 'v2' | 'v3';
const known = (v: unknown): v is ShellVersion => v === 'v1' || v === 'v2' || v === 'v3';
const KEY = 'pghl.shell';

function override(): ShellVersion | null {
  try {
    const q = new URLSearchParams(location.search).get('shell');
    if (known(q)) localStorage.setItem(KEY, q);
    else if (q === 'auto') localStorage.removeItem(KEY);
    const v = localStorage.getItem(KEY);
    return known(v) ? v : null;
  } catch {
    return null;
  }
}

export function shellVersion(user: { ui_shell?: unknown }): ShellVersion {
  // AI Funnel: only the new frame knows an instance without the agency
  if (singleBusiness()) return 'v2';
  return override() ?? (known(user.ui_shell) ? user.ui_shell : 'v2');
}

export function setShellVersion(v: ShellVersion | null) {
  try {
    if (v) localStorage.setItem(KEY, v);
    else localStorage.removeItem(KEY);
  } catch {
    /* private window: the instance default stays */
  }
  location.reload();
}
