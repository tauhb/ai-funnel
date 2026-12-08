import type { App, Module } from '../core/app.js';
import { HttpError, type Ctx } from '../core/http.js';
import { now } from '../core/util.js';
import { limitOf } from '../services/saas.js';
import { notifyTeam } from '../services/messaging.js';
import { cloudEnabled, storageUsedBytes } from './cloud.js';
import { accountOf } from './saas.js';

/**
 * AI Funnel: disk space per sold sub-account (self-hosted SaaS, plans sold by hand). The plan's "Dung lượng (MB)" limit
 * (`storage_mb`, default 1024 MB – `PGHL_SAAS_STORAGE_MB`) caps everything the sub-account stores on the server: the media
 * library, course and community videos, call recordings, form files, project files, Office files and video testimonials.
 * Public form files and video testimonials ask the same meter (`app.services.storageMeter`) before they take a file.
 *
 * Only sub-accounts with a SaaS subscription are capped; the agency's own sub-accounts are not. In cloud mode modules/cloud.ts
 * owns the same services (fair use per cloud plan) and this module stays out of the way. The team hears about it once at 90 %
 * and once at 100 % (e-mail to the team and a push notice), armed again when the usage drops below 90 %.
 */

const MB = 1024 * 1024;

/** Office files and video testimonials are not in the cloud's meter (they have quotas of their own there); here they count too. */
function extraBytes(app: App, locationId: string): number {
  let sum = 0;
  for (const table of ['office_versions', 'video_testimonials']) {
    try {
      sum += Number(app.db.get<{ n: number }>(`SELECT COALESCE(SUM(size), 0) AS n FROM ${table} WHERE location_id = ?`, locationId)?.n ?? 0);
    } catch {
      /* the module that owns the table is not loaded */
    }
  }
  return sum;
}

export function storageMeterOf(app: App, locationId: string): { used: number; limit: number | null; plan: string } | undefined {
  const acc = accountOf(app, locationId);
  if (!acc) return undefined;
  const mb = limitOf(acc.plan, 'storage_mb');
  return { used: storageUsedBytes(app, locationId) + extraBytes(app, locationId), limit: mb === null ? null : mb * MB, plan: acc.plan.name };
}

const fmt = (bytes: number) => `${(bytes / MB).toLocaleString('vi-VN', { maximumFractionDigits: bytes < 10 * MB ? 1 : 0 })} MB`;

export const fullMessage = (limit: number, plan: string) =>
  `Đã hết dung lượng: gói “${plan}” có ${fmt(limit)} cho ảnh, video và tệp. Hãy xóa bớt tệp cũ, hoặc liên hệ agency để nâng dung lượng. Video khóa học nên để trên YouTube, Vimeo hoặc Bunny rồi dán link vào bài học.`;

export const storageQuotaModule: Module = {
  name: 'storage-quota',
  migrations: [
    [
      '001-alerts',
      `CREATE TABLE storage_quota_alerts (
        location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE, level INTEGER NOT NULL, at TEXT NOT NULL,
        PRIMARY KEY (location_id, level)
      );`,
    ],
  ],
  register(app) {
    if (cloudEnabled(app)) return;
    const { db } = app;

    const alert = (locationId: string, used: number, limit: number, level: number) => {
      if (!db.run('INSERT OR IGNORE INTO storage_quota_alerts (location_id, level, at) VALUES (?, ?, ?)', locationId, level, now()).changes) return;
      const title = level >= 100 ? 'Đã hết dung lượng lưu trữ' : `Dung lượng lưu trữ đã dùng ${level}%`;
      const body =
        level >= 100
          ? `Sub-account đã dùng hết ${fmt(limit)} dung lượng (ảnh, video, tệp). Tải lên mới, kể cả tệp khách gửi qua form, sẽ bị từ chối cho đến khi xóa bớt tệp hoặc nâng dung lượng.`
          : `Sub-account đã dùng ${fmt(used)} trên ${fmt(limit)} dung lượng (ảnh, video, tệp). Khi đầy, tải lên mới sẽ bị từ chối. Hãy xóa bớt tệp cũ hoặc liên hệ agency để nâng dung lượng.`;
      void notifyTeam(app, locationId, title, `${body}\n\n${app.baseUrl()}/app/settings`).catch(() => undefined);
      void Promise.resolve(app.services.pushNotify?.({ locationId, kind: 'storage', title, body, url: '/app/settings', tag: 'storage-quota', urgency: level >= 100 ? 'high' : 'normal' })).catch(() => undefined);
    };

    /** Refuses what would take the sub-account over its plan's storage; tells the team at 90 % and 100 %. */
    const storageGate = (locationId: string, incoming: number) => {
      const m = storageMeterOf(app, locationId);
      if (!m || m.limit === null) return;
      if (m.used < m.limit * 0.9) db.run('DELETE FROM storage_quota_alerts WHERE location_id = ?', locationId);
      const after = m.used + Math.max(0, incoming);
      if (after > m.limit) {
        alert(locationId, m.used, m.limit, 100);
        throw new HttpError(413, fullMessage(m.limit, m.plan));
      }
      if (after >= m.limit * 0.9) alert(locationId, after, m.limit, 90);
    };
    app.services.storageGate = storageGate;
    app.services.storageMeter = (locationId: string): { used: number; limit: number | null; withTestimonials: boolean } | undefined => {
      const m = storageMeterOf(app, locationId);
      return m && { used: m.used, limit: m.limit, withTestimonials: true };
    };

    // Uploads that do not ask the gate themselves (the course and community videos, project files and Office do).
    app.guards.push((ctx: Ctx) => {
      if (ctx.method !== 'POST' || !ctx.locationId) return;
      if (ctx.path === '/api/uploads') storageGate(ctx.locationId, Math.floor((String(ctx.body?.data ?? '').length * 3) / 4));
      else if ((ctx.path === '/api/call-intel/upload' || ctx.path === '/api/telephony/audio') && ctx.rawBuffer) storageGate(ctx.locationId, ctx.rawBuffer.length);
    });
  },
};
