/**
 * Nhân viên AI of the new frame (AgentsHome.tsx, AgentSetup.tsx): the words, the steps and the plain rules shared by the list
 * and the set-up. The defaults and the body that is saved are the ones of the classic editor (web/src/agent/AgentEditor.tsx
 * reads them from here), so both save the same agent.
 */

export interface Responder {
  enabled: boolean;
  channels: string[];
  mode: 'draft' | 'send';
  outside_hours: boolean;
}
export interface Schedule {
  id?: string;
  enabled?: boolean;
  cadence: string;
  weekday?: number;
  day?: number;
  time: string;
  prompt: string;
  deliver: string;
}
export interface Agent {
  id?: string;
  name: string;
  emoji: string;
  color: string;
  description: string;
  instructions: string;
  connection_id: string;
  model: string;
  tools: string[] | null;
  mode: string;
  confirm_sensitive: boolean;
  knowledge: { sources: string[]; text: string };
  starters: string[];
  visibility: string;
  web_fetch: boolean;
  max_steps: number;
  memory: boolean;
  responder: Responder;
  schedules: Schedule[];
  can_edit?: boolean;
  owner?: string;
  owner_id?: string;
  runs_7d?: number;
  [k: string]: unknown;
}

/** A new agent as the classic editor starts it; what `agent` holds wins. */
export const agentDefaults = (agent?: Partial<Agent> | null): Agent => ({
  name: '',
  emoji: '🤖',
  color: '',
  description: '',
  instructions: '',
  connection_id: '',
  model: '',
  tools: null,
  mode: 'ask',
  confirm_sensitive: true,
  knowledge: { sources: ['agent', 'ai', 'kb'], text: '' },
  starters: [],
  visibility: 'private',
  web_fetch: false,
  max_steps: 12,
  memory: true,
  responder: { enabled: false, channels: [], mode: 'draft', outside_hours: false },
  schedules: [],
  ...(agent ?? {}),
});

/** What is sent to /api/agents: no read-only fields, no empty starter lines, the "always confirm" switch only from an admin. */
export const agentBody = (a: Agent, admin: boolean): Record<string, unknown> => {
  const body: Record<string, unknown> = { ...a, starters: a.starters.filter((s) => s.trim()) };
  for (const k of ['id', 'owner', 'owner_id', 'location_id', 'can_edit', 'created_at', 'updated_at', 'template', 'runs_7d']) delete body[k];
  if (!admin) delete body.confirm_sensitive;
  return body;
};

export const EMOJIS = ['🤖', '💼', '🛟', '📣', '🗂️', '🧾', '🎓', '🧹', '🔎', '✨', '📈', '🗓️', '✍️', '🧠', '💬', '🛍️'];

export const MODES: [string, string, string][] = [
  ['read', 'Chỉ đọc', 'Chỉ đọc và phân tích, gợi ý thay đổi nhưng không tự làm.'],
  ['ask', 'Hỏi trước khi đổi', 'Mỗi thay đổi hiện thành thẻ, bạn bấm "Thực hiện". Nên dùng.'],
  ['book', 'Tự đặt lịch', 'Như "Hỏi trước", nhưng tự xem giờ trống và đặt lịch cho khách.'],
  ['auto', 'Tự chủ', 'Tự thay đổi. Gửi, xoá, thanh toán và đăng bài vẫn cần bạn xác nhận.'],
];
export const modeLabel = (m: string) => MODES.find(([k]) => k === m)?.[1] ?? m;

export const KNOWLEDGE: [string, string][] = [
  ['agent', 'Kiến thức riêng (bên dưới)'],
  ['ai', 'Kiến thức của Trợ lý AI'],
  ['kb', 'Bài viết trợ giúp'],
  ['docs', 'Tài liệu dự án'],
  ['project', 'Hồ sơ dự án'],
];

export const CHANNELS: [string, string][] = [
  ['chat', 'Chat website'],
  ['messenger', 'Messenger'],
  ['instagram', 'Instagram'],
  ['whatsapp', 'WhatsApp'],
  ['zalo', 'Zalo cá nhân'],
  ['zalo_oa', 'Zalo OA'],
  ['telegram', 'Telegram'],
  ['email', 'Email'],
  ['sms', 'SMS'],
];
export const channelLabel = (c: string) => CHANNELS.find(([k]) => k === c)?.[1] ?? c;

export const CADENCE: [string, string][] = [
  ['daily', 'Hằng ngày'],
  ['weekdays', 'Ngày làm việc'],
  ['weekly', 'Hằng tuần'],
  ['monthly', 'Hằng tháng'],
];
export const WEEKDAYS: [string, string][] = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'].map((d, i) => [String(i), d]);
export const DELIVER: [string, string][] = [
  ['notification', 'Thông báo'],
  ['email', 'Email cho tôi'],
  ['task', 'Công việc'],
];

export const VISIBILITY: [string, string][] = [
  ['private', 'Chỉ mình tôi'],
  ['team', 'Nhóm agency (các admin)'],
  ['location', 'Mọi người trong doanh nghiệp'],
];

export const STEPS = [
  ['role', 'Vai trò'],
  ['knowledge', 'Kiến thức'],
  ['channels', 'Kênh & công cụ'],
  ['test', 'Thử trò chuyện'],
] as const;
export type Step = (typeof STEPS)[number][0];
export const isStep = (s: unknown): s is Step => STEPS.some(([k]) => k === s);

/** "Đang trả lời Messenger, Chat website" / "Tự trả lời đang tắt" / "Chỉ trò chuyện" – the channels column of the list. */
export const channelLine = (r: Responder | undefined): string => {
  if (!r?.channels?.length) return 'Chỉ trò chuyện nội bộ';
  return r.channels.map(channelLabel).join(', ');
};

/** The switch of a row: on = it answers customers on its channels. Without a channel there is nothing to switch on yet. */
export const switchState = (a: Pick<Agent, 'responder' | 'can_edit'>): 'on' | 'off' | 'setup' | 'locked' => {
  if (a.can_edit === false) return 'locked';
  if (!a.responder?.channels?.length) return 'setup';
  return a.responder.enabled ? 'on' : 'off';
};

/** Can the set-up go on from this step? (only the name is needed – everything else has a default) */
export const stepProblem = (a: Pick<Agent, 'name' | 'responder'>, step: Step): string | null => {
  if (!a.name.trim()) return 'Đặt tên cho nhân viên AI trước đã.';
  if (step === 'channels' && a.responder.enabled && !a.responder.channels.length) return 'Chọn ít nhất một kênh để tự trả lời.';
  return null;
};

export const SOURCE_LABEL: Record<string, string> = { chat: 'Trò chuyện', responder: 'Tự trả lời', schedule: 'Lịch chạy', workflow: 'Quy trình', mcp: 'ChatGPT/Claude', mobile: 'Điện thoại', api: 'API' };
export const RUN_STATUS: Record<string, string> = { done: 'Xong', ok: 'Xong', error: 'Lỗi', failed: 'Lỗi', running: 'Đang chạy', waiting: 'Chờ duyệt', cancelled: 'Đã huỷ' };
