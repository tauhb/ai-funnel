import type { App } from '../core/app.js';
import { HttpError, type Ctx } from '../core/http.js';

/**
 * May this request read the area behind `path` (a route of core/permissions.ts)? Asks the app's own guards, as if the request
 * went there. For pages that bring several areas together (Hôm nay, hồ sơ 360°, Marketing): each part only for people who have its area.
 */
export function mayRead(app: App, ctx: Ctx, path: string): boolean {
  const url = new URL(path, 'http://local');
  try {
    for (const g of app.guards) g({ ...ctx, method: 'GET', url, path: url.pathname, params: {}, query: url.searchParams, body: {}, rawBody: '' } as Ctx, 'location');
    return true;
  } catch (e) {
    if (e instanceof HttpError) return false;
    throw e;
  }
}
