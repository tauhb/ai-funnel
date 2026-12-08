import type { Module } from '../core/app.js';
import { bad } from '../core/http.js';
import { now } from '../core/util.js';
import { INDUSTRY_PACKS, packLines, packOf } from '../services/industry-packs.js';
import { INDUSTRIES, isIndustry } from '../services/industry-model.js';
import { applyTemplate, templateApplied } from './hq-template.js';

/**
 * Chào mừng theo ngành (shell v2, research/revamp phase 4): which industry a sub-account is in and the set-up it got.
 *
 *   GET /api/industry            location – { industry, ask, packs }: ask = offer the wizard (an empty sub-account nobody answered for)
 *   PUT /api/settings/industry   location, area settings – { industry } sets it and loads its pack once; { later: true } closes the wizard
 *
 * Changing the industry later changes the menu and adds the new pack; nothing is removed.
 */
export const industryModule: Module = {
  name: 'industry',
  migrations: [['001-init', `CREATE TABLE location_industry (location_id TEXT PRIMARY KEY REFERENCES locations(id) ON DELETE CASCADE, industry TEXT, answered_at TEXT NOT NULL);`]],
  register(app) {
    const { db, router } = app;
    app.services.builtinTemplates = [...(app.services.builtinTemplates ?? []), ...INDUSTRY_PACKS];

    const row = (loc: string) => db.get<{ industry: string | null }>('SELECT industry FROM location_industry WHERE location_id = ?', loc);
    const any = (table: string, loc: string) => !!db.get(`SELECT 1 AS x FROM ${table} WHERE location_id = ? LIMIT 1`, loc);
    const packs = INDUSTRIES.map((i) => ({ key: i.key, lines: packLines(packOf(i.key)) }));

    router.get('/api/industry', 'location', (ctx) => {
      const loc = ctx.locationId;
      const r = row(loc);
      return { industry: r?.industry ?? null, ask: !r && !['contacts', 'opportunities', 'forms', 'workflows', 'invoices'].some((t) => any(t, loc)), packs };
    });

    router.put('/api/settings/industry', 'location', async (ctx) => {
      const loc = ctx.locationId;
      const key = ctx.body?.industry;
      const later = ctx.body?.later === true;
      if (!later && !isIndustry(key)) throw bad('Chọn một ngành trong danh sách');
      let loaded = false;
      if (!later) {
        const pack = packOf(key);
        if (!templateApplied(app, loc, pack.id)) {
          await applyTemplate(app, ctx, loc, pack, { activate: true });
          loaded = true;
        }
      }
      const industry = later ? (row(loc)?.industry ?? null) : key;
      db.run('INSERT INTO location_industry (location_id, industry, answered_at) VALUES (?, ?, ?) ON CONFLICT(location_id) DO UPDATE SET industry = excluded.industry, answered_at = excluded.answered_at', loc, industry, now());
      return { industry, loaded };
    });
  },
};
