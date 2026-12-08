import type { Module } from '../core/app.js';
import { text } from '../core/http.js';
import { licenseInfo, licensePage } from '../services/license-info.js';
import { APP_NAME, APP_VERSION } from '../version.js';

/**
 * GET /api/version – public: product name and version (package.json), plus the demo-mode details the
 * login page and the banner need. Monitoring and the setup docs use it to check a deploy.
 */
export const versionModule: Module = {
  name: 'version',
  register(app) {
    app.router.get('/api/version', 'public', () => ({
      name: APP_NAME,
      version: APP_VERSION,
      node: process.versions.node,
      demo: app.services.demo?.info?.() ?? null,
      cloud: app.services.cloud?.info?.() ?? null,
      setup_required: !app.db.get('SELECT id FROM users LIMIT 1'),
      // AI Funnel: AGPL-3.0 §13 – where the source of this modified version is (login page, Cài đặt, Android, shell2 menu).
      license: licenseInfo(),
    }));
    /** AI Funnel: the public licence page (AGPL-3.0, NOTICE, attribution to HyperLevel, link to the source). */
    app.router.get('/license', 'public', () => text(licensePage({ brand: (app.services.brandName?.() as string | undefined) ?? APP_NAME }), 'text/html; charset=utf-8'));
    app.router.get('/api/license', 'public', () => licenseInfo());
  },
};
