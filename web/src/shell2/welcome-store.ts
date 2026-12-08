import { DEFAULT_APPS } from '../../../server/services/apps-model';

/** Opens the welcome wizard from anywhere (Cài đặt → Thông tin doanh nghiệp). */
export const WELCOME_EVENT = 'aif:welcome';
export const openWelcome = () => void window.dispatchEvent(new Event(WELCOME_EVENT));

/** The app switches are the person's, across sub-accounts: the defaults give way to the industry's apps, own choices stay on. */
export const withApps = (on: readonly string[], wanted: readonly string[]): string[] =>
  on.length === DEFAULT_APPS.length && DEFAULT_APPS.every((a) => on.includes(a)) ? [...wanted] : [...new Set([...on, ...wanted])];
