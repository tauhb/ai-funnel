import type { Module } from '../core/app.js';
import { viText } from '../i18n/vi.js';

/**
 * Tự động & AI (shell v2, research/revamp phase 3): what runs by itself, said in plain words.
 *
 *   GET /api/automation/overview  location – {
 *     workflows: [{ id, name, status, when, runs30, waiting, failed30 }]   active first, then paused, then drafts,
 *     totals:    { active, runs7 },
 *     agents:    [{ id, name, emoji, description }]                         the AI staff of this sub-account
 *   }
 * Switching a workflow on or off is the existing PATCH /api/workflows/:id { status }.
 */

/** A trigger as a sentence: "Khi …". Unknown ones (added by other modules) fall back to a neutral phrase. */
export const TRIGGER_WORDS: Record<string, string> = {
  'contact.created': 'có khách mới',
  'contact.tag_added': 'khách được gắn thẻ',
  'contact.tag_removed': 'khách bị gỡ thẻ',
  'contact.updated': 'thông tin khách thay đổi',
  'contact.unsubscribed': 'khách hủy nhận tin',
  'form.submitted': 'khách gửi form',
  'appointment.booked': 'khách đặt lịch',
  'appointment.status_changed': 'lịch hẹn đổi trạng thái',
  'opportunity.created': 'có cơ hội mới',
  'opportunity.stage_changed': 'cơ hội sang giai đoạn khác',
  'opportunity.status_changed': 'cơ hội thắng hoặc mất',
  'message.inbound': 'khách nhắn tin',
  'invoice.paid': 'hóa đơn được thanh toán',
  'product.purchased': 'khách mua sản phẩm',
  'review.received': 'có đánh giá mới',
  'email.opened': 'khách mở email',
  'email.clicked': 'khách bấm link trong email',
  'link.clicked': 'khách bấm link theo dõi',
  'date.reached': 'đến một ngày đã hẹn',
  'contract.signed': 'khách ký hợp đồng',
  'contract.declined': 'khách từ chối hợp đồng',
  'ai.handoff': 'AI chuyển khách cho người',
  'course.enrolled': 'khách ghi danh khóa học',
  'course.started': 'khách bắt đầu học',
  'lesson.completed': 'khách học xong một bài',
  'course.completed': 'khách học xong khóa',
  manual: 'bạn tự thêm khách vào',
  webhook: 'hệ thống khác gửi dữ liệu tới',
  'call.missed': 'có cuộc gọi nhỡ',
  'sla.breached': 'tin nhắn quá hạn trả lời',
  'ticket.created': 'có phiếu hỗ trợ mới',
  'checkout.abandoned': 'khách bỏ dở thanh toán',
  'composio.event': 'ứng dụng kết nối báo sự kiện',
};
export const whenText = (type: string | undefined) => `Khi ${TRIGGER_WORDS[type ?? ''] ?? 'có sự kiện'}`;

const DAY = 864e5;
const ORDER: Record<string, number> = { active: 0, paused: 1, draft: 2 };

export const automationOverviewModule: Module = {
  name: 'automation-overview',
  register(app) {
    const { db, router } = app;

    router.get('/api/automation/overview', 'location', (ctx) => {
      const loc = ctx.locationId;
      const now = Date.now();
      const since30 = new Date(now - 30 * DAY).toISOString();
      const since7 = new Date(now - 7 * DAY).toISOString();
      const workflows = db
        .all<{ id: string; name: string; status: string; type: string | null; runs30: number; waiting: number; failed30: number }>(
          `SELECT w.id, w.name, w.status, json_extract(w.trigger, '$.type') AS type,
             (SELECT COUNT(*) FROM workflow_runs r WHERE r.workflow_id = w.id AND r.created_at >= ?) AS runs30,
             (SELECT COUNT(*) FROM workflow_runs r WHERE r.workflow_id = w.id AND r.status = 'waiting') AS waiting,
             (SELECT COUNT(*) FROM workflow_runs r WHERE r.workflow_id = w.id AND r.status = 'failed' AND r.created_at >= ?) AS failed30
           FROM workflows w WHERE w.location_id = ? ORDER BY w.updated_at DESC`,
          since30,
          since30,
          loc,
        )
        .map((w) => ({ id: w.id, name: viText(w.name), status: w.status, when: whenText(w.type ?? undefined), runs30: w.runs30, waiting: w.waiting, failed30: w.failed30 }))
        .sort((a, b) => (ORDER[a.status] ?? 3) - (ORDER[b.status] ?? 3));
      const runs7 = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM workflow_runs WHERE location_id = ? AND created_at >= ?`, loc, since7)!.n;
      const me = ctx.user?.id ?? '';
      // The person's own agents and the shared ones (agent-custom.ts: visibility private | location).
      const agents = db
        .all<{ id: string; name: string; emoji: string; description: string }>(
          `SELECT id, name, emoji, description FROM agents WHERE location_id = ? AND (owner_id = ? OR visibility != 'private') ORDER BY name`,
          loc,
          me,
        )
        .map((a) => ({ ...a, name: viText(a.name), description: viText(a.description) }));
      return { workflows, totals: { active: workflows.filter((w) => w.status === 'active').length, runs7 }, agents };
    });
  },
};
