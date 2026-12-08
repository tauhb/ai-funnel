import type { App } from './core/app.js';
import { defaultTimezone } from './i18n/locale.js';
import { viActive, viText } from './i18n/vi.js';
import { createLocation } from './modules/core.js';
import { sourceLabel } from './services/source-label.js';
import { translateGermanDefaults } from './modules/forms.js';
import { hashPassword, id, now } from './core/util.js';

/**
 * With PGHL_ADMIN_EMAIL and PGHL_ADMIN_PASSWORD set, the first start creates the admin and a
 * first sub-account, so a server can come up without anyone visiting the setup page.
 */
export function bootstrapAdmin(app: App, env: NodeJS.ProcessEnv) {
  // AI Funnel: sub-accounts made before the default name was Vietnamese still carry the German one
  if (viActive()) app.db.run("UPDATE locations SET name = ? WHERE name = 'Meine Firma'", viText('Meine Firma'));
  if (viActive()) relabelCreatedActivities(app);
  // …and forms still carry the German default labels ("Vorname", "E-Mail"…)
  translateGermanDefaults(app);
  const email = env.PGHL_ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.PGHL_ADMIN_PASSWORD;
  if (!email || !password || app.db.get('SELECT id FROM users LIMIT 1')) return;
  if (password.length < 8) {
    console.warn('PGHL_ADMIN_PASSWORD braucht mindestens 8 Zeichen – übersprungen');
    return;
  }
  app.db.insert('users', { id: id(), email, name: env.PGHL_ADMIN_NAME || email, password_hash: hashPassword(password), role: 'admin', locations: [], created_at: now() });
  createLocation(app.db, env.PGHL_COMPANY_NAME || viText('Meine Firma'), env.PGHL_TIMEZONE || defaultTimezone());
  console.log(`Admin ${email} angelegt.`);
}

/**
 * AI Funnel: "Đã tạo khách hàng (manuell)" – contacts made before the activity used the readable source still carry upstream's
 * marker (or the whole German line, or the lower-case "nhập tay" of an older dictionary). Rewritten once to the label the
 * profile's head shows ("Nhập tay", "Nhập file", "Form …"); GLOB is case-sensitive, so later starts find nothing to do.
 */
export function relabelCreatedActivities(app: App) {
  const rows = app.db.all<{ id: string; summary: string }>(
    `SELECT id, summary FROM activities WHERE type = 'contact.created' AND (summary GLOB 'Kontakt angelegt (*' OR summary GLOB '*(manuell)'
       OR summary GLOB '*(nhập tay)' OR summary GLOB '*(Formular:*' OR summary GLOB '*(import)' OR summary GLOB '*(csv-import)'
       OR summary GLOB '*(Opportunity)' OR summary GLOB '*(live-chat)' OR summary GLOB '*(livechat)')`,
  );
  for (const r of rows) {
    const m = /\((.*)\)$/.exec(r.summary);
    if (!m) continue;
    const label = m[1].trim().toLowerCase() === 'nhập tay' ? 'Nhập tay' : sourceLabel(m[1]);
    const next = viText(`Kontakt angelegt (${label})`);
    if (next !== r.summary) app.db.run('UPDATE activities SET summary = ? WHERE id = ?', next, r.id);
  }
}
