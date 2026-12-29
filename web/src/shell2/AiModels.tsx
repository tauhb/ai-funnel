import { useState } from 'react';
import { api } from '../api';
import { useSession } from '../session';
import { singleBusiness } from '../single-business';
import { act, Select, useLoad } from '../ui';
import './ai-hub.css';

/**
 * Which AI does which job, and how hard it thinks: one row per job instead of the two tables of the classic page (Routing in
 * pages/AiConnections.tsx, pages/AiEffort.tsx). The jobs people meet come first; the others show on demand or once they are set.
 */

type Json = Record<string, any>;

/** [usage, name, capability of the thinking level] – `voice` has no connection of its own, it follows `text`. */
const JOBS: [string, string, string?][] = [
  ['agent', 'Nhân viên AI', 'agent'],
  ['text', 'Trả lời khách và viết nhanh', 'text'],
  ['summary', 'Tóm tắt', 'summary'],
  ['image', 'Tạo ảnh'],
  ['voice', 'AI gọi điện', 'voice'],
  ['workflows', 'Dựng quy trình tự động'],
  ['sites', 'Viết website, phễu và blog'],
  ['video', 'Tạo video'],
  ['audio_tts', 'Đọc thành tiếng'],
  ['stt', 'Chép lời từ ghi âm'],
  ['audio_music', 'Tạo nhạc'],
  ['embeddings', 'Tìm kiếm theo ý nghĩa'],
  ['werkstatt', 'Xưởng: làm tính năng', 'werkstatt'],
  ['werkstatt_review', 'Xưởng: kiểm tra lại', 'review'],
];
const FIRST = 4;
const LEVEL: Record<string, string> = { low: 'thấp', medium: 'vừa', high: 'cao', xhigh: 'cao nhất' };

export function AiModels({ agency = false }: { agency?: boolean }) {
  const session = useSession();
  const [scope, setScope] = useState<'location' | 'agency'>(agency ? 'agency' : 'location');
  const [all, setAll] = useState(false);
  const meta = useLoad<Json>(() => api.get('/api/ai-connections/presets'), []);
  const conn = useLoad<Json>(() => api.get('/api/ai-connections'), []);
  const effort = useLoad<Json>(() => api.get('/api/ai-effort'), []);
  if (!meta.data || !conn.data || !effort.data) return <div className="ag3-wait" aria-busy="true" />;
  const routing: Json = conn.data.routing[scope];
  const e = effort.data;
  const route = async (usage: string, connection_id: string, model = '', fallbacks?: string) => {
    if (await act(() => api.put('/api/ai-connections/routing', { scope, usage, connection_id, model, ...(fallbacks !== undefined ? { fallbacks } : {}) }), 'Đã lưu')) void conn.reload();
  };
  const think = async (body: Json) => {
    if (await act(() => api.put('/api/ai-effort', { scope, ...body }), 'Đã lưu')) void effort.reload();
  };
  const own = (scope === 'agency' ? e.agency : e.own).default ?? '';
  const inherited = (scope === 'location' && e.agency.default) || e.builtin_default;
  const levels = (strict = false): [string, string][] => Object.entries(LEVEL).filter(([k]) => !strict || k === 'high' || k === 'xhigh').map(([k, l]) => [k, `Suy nghĩ ${l}`]);
  const rows = JOBS.map(([id, label, capId]) => {
    const usage = meta.data!.usages.find((u: Json) => u.id === id);
    const cap = e.caps.find((c: Json) => c.id === capId);
    return { id, label, usage, cap, set: routing[id] as Json | undefined, level: ((scope === 'agency' ? cap?.agency : cap?.own) ?? '') as string };
  });
  const shown = rows.filter((r, i) => all || i < FIRST || r.set?.connection_id || r.level);
  return (
    <div className="ai4" data-tour="aic-routing">
      <div className="ai4-top" data-tour="aic-effort">
        <label>
          <span>Mức suy nghĩ chung</span>
          <Select value={own} onChange={(v) => void think({ default: v })} aria="Mức suy nghĩ chung" options={[['', `Mặc định (${LEVEL[inherited]})`], ...levels()]} />
        </label>
        {session.user.role === 'admin' && !agency && !singleBusiness() && (
          <label>
            <span>Áp dụng cho</span>
            <Select value={scope} onChange={(v) => setScope(v as 'location' | 'agency')} aria="Áp dụng cho" options={[['location', 'Doanh nghiệp này'], ['agency', 'Mọi doanh nghiệp']]} />
          </label>
        )}
        <p>Suy nghĩ càng cao thì trả lời càng kỹ, nhưng chậm và tốn hơn.</p>
      </div>
      <ul className="ai4-rows">
        {shown.map(({ id, label, usage, cap, set, level }) => {
          const now = conn.data!.routing.effective[id];
          const options = usage ? conn.data!.connections.filter((c: Json) => c.capabilities.includes(usage.capability) && (scope === 'location' || c.scope === 'agency')) : [];
          return (
            <li key={id}>
              <span className="ai4-what">
                <b>{label}</b>
                <small>{!usage ? 'Cùng AI với việc trả lời khách' : now ? `Đang dùng ${now.label}${now.model ? ` · ${now.model}` : ''}` : 'Chưa có AI làm được việc này'}</small>
              </span>
              {usage ? (
                <Select value={set?.connection_id ?? ''} onChange={(v) => void route(id, v)} aria={`AI cho việc: ${label}`} options={[['', 'Tự động'], ...options.map((c: Json) => [c.id, c.label] as [string, string])]} />
              ) : (
                <span />
              )}
              {cap ? (
                <Select value={level} onChange={(v) => void think({ caps: { [cap.id]: v } })} aria={`Mức suy nghĩ cho việc: ${label}`} options={[['', 'Suy nghĩ như mức chung'], ...levels(cap.strict)]} />
              ) : (
                <span />
              )}
              {set?.connection_id && (
                <details className="ai4-model" open={!!(set.model || set.fallbacks?.length)}>
                  <summary>Chọn model cụ thể</summary>
                  <div>
                    <label>
                      <span>Model</span>
                      <input key={`${set.connection_id}:${set.model ?? ''}`} defaultValue={set.model ?? ''} placeholder="Theo kết nối" onBlur={(x) => x.target.value.trim() !== (set.model ?? '') && void route(id, set.connection_id, x.target.value.trim())} />
                    </label>
                    {usage?.capability === 'text' && (
                      <label>
                        <span>Model dự phòng, cách nhau bằng dấu phẩy</span>
                        <input
                          key={(set.fallbacks ?? []).join(',')}
                          defaultValue={(set.fallbacks ?? []).join(', ')}
                          placeholder="Theo nhà cung cấp"
                          onBlur={(x) => x.target.value.trim() !== (set.fallbacks ?? []).join(', ') && void route(id, set.connection_id, set.model ?? '', x.target.value.trim())}
                        />
                      </label>
                    )}
                  </div>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {(all || shown.length < rows.length) && (
        <button className="btn ghost ai4-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Thu gọn' : `Hiện thêm ${rows.length - shown.length} việc khác`}
        </button>
      )}
    </div>
  );
}
