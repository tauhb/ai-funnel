import { useContext } from 'react';
import { SessionCtx } from '../session';
import { shellVersion } from './flag';

const useShell = () => {
  const s = useContext(SessionCtx);
  return s ? shellVersion(s.user as { ui_shell?: unknown }) : 'v1';
};

/** Is this page inside shell v2? (false on public pages, which have no session) */
export const useV2 = (): boolean => useShell() === 'v2';
/** Shell v3 ("Ngọc"): the classic frame with every feature, calmer (web/src/ngoc). */
export const useNgoc = (): boolean => useShell() === 'v3';
/** What v2 and v3 share: quiet page heads and the two-column inbox. */
export const useCalm = (): boolean => useShell() !== 'v1';
