import { installIntlShim } from './i18n/locale.js';
import { installPdfFonts } from './i18n/pdf-fonts.js';
import { createApp } from './core/app.js';
import { loadConfig } from './config.js';
import { MODULES } from './modules/index.js';
import { bootstrapAdmin } from './bootstrap.js';
import { warnIfNotSellable } from './services/sellable-check.js';
import { logError } from './core/log-scrub.js';

// AI Funnel (V4): dates and numbers in vi-VN for a Vietnamese instance (server/i18n/locale.ts)
installIntlShim();
// AI Funnel: Vietnamese in PDFs – embedded Be Vietnam Pro (server/i18n/pdf-fonts.ts)
await installPdfFonts();

// Many modules send a mail without waiting for it. One tenant's unreachable mail server must not stop the process of all the others
// (Node ends it on a rejection nobody handles); uncaught exceptions still do.
process.on('unhandledRejection', (e) => logError('[unhandled]', e));

const config = loadConfig();
const instance = createApp(config, MODULES);
bootstrapAdmin(instance.app, process.env);
await instance.listen();
// AI Funnel: a sellable instance (cloud mode / PGHL_PRODUCTION=1) says loudly what is missing (source link, push relay, consent default …)
warnIfNotSellable();
console.log(`AI Funnel läuft auf ${config.baseUrl} (lauscht auf ${config.host}:${config.port}, Daten in ${config.dataDir})`);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    await instance.close();
    process.exit(0);
  });
}
