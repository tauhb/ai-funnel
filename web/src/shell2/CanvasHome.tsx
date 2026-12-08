import { useState } from 'react';
import { Copy, MoreHorizontal, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { ago, api } from '../api';
import { BASE, Field, Input, Modal, Select, act, confirmDialog, navigate, pressable, toast, useLoad } from '../ui';
import { TEMPLATES } from '../../../server/services/canvas-templates';
import { Preview, useTemplatePreviews } from '../canvas/dialogs-insert';
import { withLocation } from '../canvas/media';
import type { BoardMeta } from '../canvas/Editor';
import { Pop } from './DealTable';
import { Head, dayMonth } from './parts';
import './canvas2.css';

/**
 * Canvas (route `canvas`) in shell v2: the boards as cards. Three blocks: the head ("+ Bảng mới", ⋯), the calm AI line
 * ("Mô tả bảng muốn AI vẽ…") and the boards – small tabs (Tất cả, Của tôi, Được chia sẻ) with a search, then cards with the
 * thumbnail, name, elements and day, "Riêng tư" / "đang xem" and a ⋯ per card (nhân bản, xoá). A board opens in the editor
 * (canvas/<id>, canvas/CanvasPage.tsx). Same API as the classic list (still under ?view=full).
 */

interface BoardRow extends BoardMeta {
  element_count: number;
  updated_at: string;
  updated_by: string;
  watching: number;
}

/** The templates in Vietnamese (canvas-templates.ts is the German source the server translates). */
export const TEMPLATE_VI: Record<string, [string, string]> = {
  mindmap: ['Sơ đồ tư duy', 'Một chủ đề ở giữa, các nhánh để gom ý tưởng.'],
  flowchart: ['Lưu đồ', 'Quy trình có rẽ nhánh – bắt đầu, các bước, có/không.'],
  journey: ['Hành trình khách hàng', 'Giai đoạn, điểm chạm, cảm xúc và cơ hội.'],
  funnel: ['Kế hoạch phễu', 'Các trang của phễu thành khung – từ đó tạo trang phễu.'],
  sales: ['Quy trình bán hàng', 'Từ lead đến chốt đơn, kèm người phụ trách.'],
  org: ['Sơ đồ tổ chức', 'Cơ cấu nhóm từ trên xuống.'],
  swot: ['Phân tích SWOT', 'Điểm mạnh, điểm yếu, cơ hội, rủi ro.'],
  kanban: ['Kanban', 'Cần làm, đang làm, xong – ghi chú thành công việc.'],
  wireframe: ['Bộ wireframe', 'Khung máy tính và điện thoại: menu, hero, thẻ và form.'],
  social: ['Bố cục bài mạng xã hội', 'Vuông, dọc và ngang – sẵn cho Social Planner.'],
};

function NewBoard({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('');
  const [team, setTeam] = useState<'edit' | 'view' | 'none'>('edit');
  const [busy, setBusy] = useState(false);
  const previews = useTemplatePreviews();
  const create = async () => {
    setBusy(true);
    const r = await act(() => api.post('/api/canvas', { name: name.trim() || TEMPLATE_VI[template]?.[0] || 'Bảng mới', template: template || undefined, team_access: team }));
    setBusy(false);
    if (r) {
      onClose();
      navigate(`canvas/${r.id}`);
    }
  };
  return (
    <Modal
      title="Bảng mới"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" onClick={create} disabled={busy} data-tour="canvas-new-create">
            Tạo bảng
          </button>
        </>
      }
    >
      <div className="grid2">
        <Field label="Tên">
          <Input value={name} onChange={setName} placeholder="ví dụ: Chiến dịch Tết" autoFocus maxLength={200} data-tour="canvas-new-name" />
        </Field>
        <Field label="Ai trong nhóm được xem?">
          <Select
            value={team}
            onChange={(v) => setTeam(v as typeof team)}
            options={[
              ['edit', 'Mọi người được sửa'],
              ['view', 'Mọi người được xem'],
              ['none', 'Chỉ mình tôi (riêng tư)'],
            ]}
          />
        </Field>
      </div>
      <div className="cv2-tpls">
        <button className={`cv2-tpl${template === '' ? ' on' : ''}`} aria-pressed={template === ''} onClick={() => setTemplate('')}>
          <span className="cv2-tpl-empty">Trống</span>
          <b>Bảng trống</b>
          <small>Mặt phẳng vô hạn để vẽ.</small>
        </button>
        {TEMPLATES.map((t) => (
          <button key={t.key} className={`cv2-tpl${template === t.key ? ' on' : ''}`} aria-pressed={template === t.key} onClick={() => setTemplate(t.key)}>
            <Preview els={previews[t.key]} max={260} prefix={`n${t.key}`} />
            <b>{TEMPLATE_VI[t.key]?.[0] ?? t.name}</b>
            <small>{TEMPLATE_VI[t.key]?.[1] ?? t.description}</small>
          </button>
        ))}
      </div>
    </Modal>
  );
}

type Tab = 'all' | 'mine' | 'shared';

export function CanvasHome() {
  const list = useLoad(() => api.get<{ boards: BoardRow[]; mentions: number }>('/api/canvas'), []);
  const [creating, setCreating] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [menu, setMenu] = useState('');

  const all = list.data?.boards ?? [];
  const mine = all.filter((b) => b.access === 'owner');
  const counts: Record<Tab, number> = { all: all.length, mine: mine.length, shared: all.length - mine.length };
  const boards = (tab === 'mine' ? mine : tab === 'shared' ? all.filter((b) => b.access !== 'owner') : all).filter((b) => !q.trim() || b.name.toLowerCase().includes(q.trim().toLowerCase()));
  const mentions = list.data?.mentions ?? 0;

  const drawNew = async () => {
    const text = prompt.trim();
    if (!text) return;
    setBusy(true);
    const b = await act(() => api.post('/api/canvas', { name: text.slice(0, 60) }));
    if (!b) return setBusy(false);
    // the board exists now; the drawing is made on it before it opens
    const r = await act(() => api.post(`/api/canvas/${b.id}/ai`, { mode: 'draw', prompt: text }));
    setBusy(false);
    if (r?.summary) toast(r.summary);
    navigate(`canvas/${b.id}`);
  };
  const duplicate = async (b: BoardRow) => {
    setMenu('');
    if (await act(() => api.post(`/api/canvas/${b.id}/duplicate`, {}), 'Đã nhân bản bảng')) await list.reload();
  };
  const remove = async (b: BoardRow) => {
    setMenu('');
    if (!(await confirmDialog(`Xoá bảng “${b.name}”? Mọi phần tử, bình luận và phiên bản sẽ mất hẳn.`, { confirm: 'Xoá bảng', danger: true }))) return;
    if (await act(() => api.del(`/api/canvas/${b.id}`), 'Đã xoá bảng')) await list.reload();
  };

  return (
    <div className="s2-today cv2">
      <Head
        title="Canvas"
        actions={
          <>
            <button className="btn" onClick={() => setCreating(true)} data-tour="canvas-new">
              <Plus size={16} /> Bảng mới
            </button>
            <span className="ct-rel">
              <button className="icon-btn" aria-label="Thêm thao tác" aria-expanded={menu === 'more'} onClick={() => setMenu(menu === 'more' ? '' : 'more')}>
                <MoreHorizontal size={18} />
              </button>
              {menu === 'more' && (
                <Pop right onClose={() => setMenu('')}>
                  <button onClick={() => (location.href = `${BASE}/canvas?view=full`)}>Mở bản đầy đủ</button>
                </Pop>
              )}
            </span>
          </>
        }
      >
        {!list.data ? (
          ' '
        ) : mentions ? (
          <span data-tour="canvas-mentions">
            {all.length} bảng · <b>bạn được nhắc trong {mentions} bình luận</b>
          </span>
        ) : all.length ? (
          `${all.length} bảng vẽ, lên kế hoạch và thiết kế`
        ) : (
          'Bảng vô hạn để vẽ, lên kế hoạch và thiết kế – có số liệu sống từ CRM'
        )}
      </Head>

      <form
        className="cv2-ai"
        data-tour="canvas-ai-new"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void drawNew();
        }}
      >
        <Sparkles size={17} className="cv2-ai-ic" />
        <input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Mô tả bảng muốn AI vẽ – “hành trình khách khoá học online”, “wireframe landing page”…" disabled={busy} aria-label="Nhờ AI vẽ bảng mới" />
        <button className="btn" type="submit" disabled={busy || !prompt.trim()}>
          {busy ? 'AI đang vẽ…' : 'Vẽ'}
        </button>
      </form>

      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Lọc bảng">
          {(
            [
              ['all', 'Tất cả'],
              ['mine', 'Của tôi'],
              ['shared', 'Được chia sẻ'],
            ] as [Tab, string][]
          ).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
              {l}
              <span className="num">{counts[k]}</span>
            </button>
          ))}
        </div>
        <label className="cv2-search">
          <Search size={15} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm bảng" aria-label="Tìm bảng" />
        </label>
      </div>

      {!list.data ? (
        list.error ? <p className="t2-empty">{list.error}</p> : <div className="ct-wait" aria-busy="true" />
      ) : boards.length ? (
        <div className="cv2-grid" data-tour="canvas-boards">
          {boards.map((b) => (
            <article key={b.id} className="cv2-card" {...pressable(() => navigate(`canvas/${b.id}`))} aria-label={`Mở ${b.name}`}>
              <div className="cv2-thumb">{b.element_count ? <img src={withLocation(`/api/canvas/${b.id}/svg?thumb=1`)} alt="" loading="lazy" /> : <span>Trống</span>}</div>
              <div className="cv2-meta">
                <b title={b.name}>{b.name}</b>
                <small>
                  {b.element_count} phần tử · <span className="num">{dayMonth(b.updated_at)}</span>
                  {b.updated_by ? ` · ${b.updated_by}` : ''}
                </small>
                {(b.team_access === 'none' || b.watching > 0 || b.access === 'view') && (
                  <span className="cv2-tags">
                    {b.team_access === 'none' && <span className="t2-st">Riêng tư</span>}
                    {b.access === 'view' && <span className="t2-st">Chỉ xem</span>}
                    {b.watching > 0 && <span className="t2-st ok">{b.watching} đang xem</span>}
                  </span>
                )}
              </div>
              <span className="ct-rel cv2-more" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                <button className="icon-btn" aria-label={`Thao tác với ${b.name}`} aria-expanded={menu === b.id} onClick={() => setMenu(menu === b.id ? '' : b.id)} title={ago(b.updated_at)}>
                  <MoreHorizontal size={17} />
                </button>
                {menu === b.id && (
                  <Pop right onClose={() => setMenu('')}>
                    <button onClick={() => void duplicate(b)}>
                      <Copy size={15} /> Nhân bản
                    </button>
                    {b.access === 'owner' && (
                      <button className="cv2-danger" onClick={() => void remove(b)}>
                        <Trash2 size={15} /> Xoá bảng
                      </button>
                    )}
                  </Pop>
                )}
              </span>
            </article>
          ))}
        </div>
      ) : (
        <div className="cv2-empty" data-tour="canvas-empty-list">
          <p className="t2-empty">{q || tab !== 'all' ? 'Không có bảng nào phù hợp.' : 'Chưa có bảng nào. Bắt đầu trống, từ mẫu hoặc nhờ AI vẽ.'}</p>
          {!q && tab === 'all' && (
            <button className="btn secondary" onClick={() => setCreating(true)}>
              Tạo bảng đầu tiên
            </button>
          )}
        </div>
      )}
      {creating && <NewBoard onClose={() => setCreating(false)} />}
    </div>
  );
}
