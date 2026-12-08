import type { Module } from '../core/app.js';
import { defaultCurrency, defaultTimezone } from '../i18n/locale.js';
import { viText } from '../i18n/vi.js';
import { mayRead } from '../services/area-access.js';
import { resolve, scopeClause } from '../services/record-access.js';
import { sourceLabel } from '../services/source-label.js';

/**
 * Marketing (shell v2, research/revamp phase 3): where do my new customers come from, what does it cost, what is running?
 *
 *   GET /api/marketing/overview  location – {
 *     contacts:  { last7, prev7 }                  new contacts,
 *     bookings:  { last7, prev7 }                  appointments booked (created) in the period,
 *     ads:       { connected, currency, spend7, leads7 }   from the ad platforms' daily figures (ads_daily),
 *     sources:   [{ source, contacts, booked, bought }]  new contacts of the last 30 days by source (top 6),
 *     running:   [{ kind, title, detail, to }]     scheduled / sending campaigns, upcoming social posts, ads spending
 *   }
 * The contact figures follow the person's view (record-access rules).
 */

const DAY = 864e5;

export const marketingOverviewModule: Module = {
  name: 'marketing-overview',
  register(app) {
    const { db, router } = app;

    router.get('/api/marketing/overview', 'location', (ctx) => {
      const loc = ctx.locationId;
      const now = Date.now();
      const iso = (ms: number) => new Date(ms).toISOString();
      const tz = app.location(loc)?.timezone || defaultTimezone();
      /** "09:00 08/12" in the sub-account's time zone. */
      const when = (v: string) => {
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).formatToParts(new Date(v)).map((x) => [x.type, x.value]));
        return `${p.hour}:${p.minute} ${p.day}/${p.month}`;
      };
      const scope = scopeClause(resolve(app, ctx), 'contacts', 'c');
      const cs = scope ? ` AND ${scope.sql}` : '';
      const cp = scope?.params ?? [];
      const n = (sql: string, ...p: unknown[]) => Number(Object.values(db.get(sql, ...(p as never[])) ?? { n: 0 })[0] ?? 0);

      const contacts = {
        last7: n(`SELECT COUNT(*) FROM contacts c WHERE c.location_id = ? AND c.created_at >= ?${cs}`, loc, iso(now - 7 * DAY), ...cp),
        prev7: n(`SELECT COUNT(*) FROM contacts c WHERE c.location_id = ? AND c.created_at >= ? AND c.created_at < ?${cs}`, loc, iso(now - 14 * DAY), iso(now - 7 * DAY), ...cp),
      };
      const booked = (from: number, to: number) => n(`SELECT COUNT(*) FROM appointments WHERE location_id = ? AND created_at >= ? AND created_at < ? AND status NOT IN ('cancelled', 'blocked')`, loc, iso(from), iso(to));
      const bookings = { last7: booked(now - 7 * DAY, now), prev7: booked(now - 14 * DAY, now - 7 * DAY) };

      const currency = defaultCurrency();
      const since7 = iso(now - 7 * DAY).slice(0, 10);
      const connected = n(`SELECT COUNT(*) FROM ads_accounts WHERE location_id = ? AND enabled = 1`, loc) > 0 || n(`SELECT COUNT(*) FROM ads_daily WHERE location_id = ?`, loc) > 0;
      const ad = db.get<{ s: number; l: number }>(`SELECT COALESCE(SUM(spend_cents), 0) AS s, COALESCE(SUM(leads), 0) AS l FROM ads_daily WHERE location_id = ? AND date >= ? AND currency = ?`, loc, since7, currency)!;

      const sources = db
        .all<{ source: string; contacts: number; booked: number; bought: number }>(
          `SELECT COALESCE(NULLIF(TRIM(c.source), ''), '') AS source, COUNT(*) AS contacts,
             SUM(EXISTS (SELECT 1 FROM appointments a WHERE a.contact_id = c.id AND a.status NOT IN ('cancelled', 'blocked'))) AS booked,
             SUM(EXISTS (SELECT 1 FROM invoices i WHERE i.contact_id = c.id AND i.location_id = c.location_id AND i.status = 'paid')
                 OR EXISTS (SELECT 1 FROM opportunities o WHERE o.contact_id = c.id AND o.status = 'won')) AS bought
           FROM contacts c WHERE c.location_id = ? AND c.created_at >= ?${cs}
           GROUP BY 1 ORDER BY contacts DESC, source LIMIT 6`,
          loc,
          iso(now - 30 * DAY),
          ...cp,
        )
        .map((r) => ({ ...r, source: r.source ? sourceLabel(r.source) : 'Không rõ nguồn' }));

      // What is running: campaigns scheduled or sending, social posts still to go out, ad campaigns that spent this week.
      const running: { kind: string; title: string; detail: string; to: string }[] = [];
      const mayCampaigns = mayRead(app, ctx, '/api/campaigns');
      const maySocial = mayRead(app, ctx, '/api/social/posts');
      const mayAds = mayRead(app, ctx, '/api/ads');
      if (mayCampaigns) for (const c of db.all<{ id: string; name: string; channel: string; status: string; scheduled_at: string | null }>(
        `SELECT id, name, channel, status, scheduled_at FROM campaigns WHERE location_id = ? AND status IN ('scheduled', 'sending') ORDER BY COALESCE(scheduled_at, created_at) LIMIT 3`,
        loc,
      ))
        running.push({
          kind: 'campaign',
          title: viText(c.name),
          detail: c.status === 'sending' ? 'Đang gửi' : c.scheduled_at ? `Gửi lúc ${when(c.scheduled_at)}` : 'Đã lên lịch',
          to: `campaigns/${c.id}`,
        });
      const posts = db.get<{ n: number; next: string | null }>(`SELECT COUNT(*) AS n, MIN(publish_at) AS next FROM social_posts WHERE location_id = ? AND publish_at >= ?`, loc, iso(now))!;
      if (posts.n && maySocial) running.push({ kind: 'social', title: `${posts.n} bài mạng xã hội đã lên lịch`, detail: `Bài tới: ${when(posts.next!)}`, to: 'social' });
      if (mayAds) for (const a of db.all<{ platform: string; campaign_name: string; s: number; l: number }>(
        `SELECT platform, campaign_name, SUM(spend_cents) AS s, SUM(leads) AS l FROM ads_daily WHERE location_id = ? AND date >= ? AND spend_cents > 0 GROUP BY platform, campaign_id ORDER BY s DESC LIMIT 3`,
        loc,
        since7,
      ))
        running.push({ kind: 'ads', title: a.campaign_name || a.platform, detail: `${a.platform} · ${a.l} khách để lại số trong 7 ngày`, to: 'ads' });

      return { contacts, bookings, ads: { connected, currency, spend7: ad.s, leads7: ad.l }, sources, running };
    });
  },
};
