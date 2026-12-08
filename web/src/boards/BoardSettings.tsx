import { useState } from 'react';
import { api } from '../api';
import { ACCENTS, BOARD_ICONS } from '../../../server/services/boards-consts';
import { Icon, type IconName } from '../icons';
import { Check, Field, Input, Modal, Select, act, confirmAsk, navigate, toast } from '../ui';
import { TemplateSave } from './TemplateSave';
import type { BoardFull } from './types';

/** Name, look, who may see and change the board, start page, the assistant's behaviour – and duplicate, template, delete. */
export function BoardSettings({ board, admin, home, autoApply, onPatch, onReload, onHome, onAutoApply, onClose }: { board: BoardFull; admin: boolean; home: boolean; autoApply: string; onPatch: (ops: Record<string, unknown>[]) => Promise<unknown>; onReload: () => Promise<void>; onHome: (on: boolean) => void; onAutoApply: (v: string) => void; onClose: () => void }) {
  const owner = board.access === 'owner';
  const canEdit = board.access !== 'view';
  const [name, setName] = useState(board.name);
  const [tpl, setTpl] = useState(false);
  const saveName = async () => {
    const n = name.trim();
    if (n && n !== board.name) await onPatch([{ op: 'rename', name: n }]);
  };
  return (
    <>
      <Modal
        title="Cài đặt bảng"
        onClose={async () => {
          await saveName();
          onClose();
        }}
        footer={
          <button
            className="btn"
            onClick={async () => {
              await saveName();
              onClose();
            }}
          >
            Xong
          </button>
        }
      >
        <Field label="Tên">
          <Input value={name} onChange={setName} maxLength={80} disabled={!canEdit} onBlur={saveName} />
        </Field>
        <div className="field">
          <span>Biểu tượng</span>
          <div className="bd-icons" role="radiogroup" aria-label="Biểu tượng">
            {BOARD_ICONS.map((i) => (
              <button key={i} type="button" role="radio" aria-checked={board.icon === i} className={board.icon === i ? 'on' : ''} disabled={!canEdit} onClick={() => onPatch([{ op: 'rename', icon: i }])} title={i}>
                <Icon name={i as IconName} size={18} />
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Màu nhấn</span>
          <div className="bd-swatches" role="radiogroup" aria-label="Màu nhấn">
            <button type="button" role="radio" aria-checked={!board.accent} className={`bd-swatch default${!board.accent ? ' on' : ''}`} disabled={!canEdit} onClick={() => onPatch([{ op: 'theme', accent: '' }])} title="Mặc định" />
            {Object.entries(ACCENTS).map(([n, hex]) => (
              <button key={n} type="button" role="radio" aria-checked={board.accent === hex} className={`bd-swatch${board.accent === hex ? ' on' : ''}`} style={{ background: hex }} disabled={!canEdit} onClick={() => onPatch([{ op: 'theme', accent: hex }])} title={n} aria-label={n} />
            ))}
          </div>
        </div>

        <h4 className="bd-h4">Ai xem được bảng?</h4>
        <div className="field">
          <div className="chips" role="radiogroup" aria-label="Quyền xem">
            {(
              [
                ['personal', 'Chỉ mình tôi'],
                ['shared', 'Cả nhóm'],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={board.scope === v}
                className={`chip${board.scope === v ? ' on' : ''}`}
                disabled={!owner}
                onClick={async () => {
                  if (board.scope === v) return;
                  if (v === 'personal' && !confirmAsk('Người khác sẽ không thấy bảng này nữa. Tiếp tục?')) return;
                  if (await act(() => api.patch(`/api/boards/${board.id}`, { scope: v }))) await onReload();
                }}
              >
                {l}
              </button>
            ))}
          </div>
          {board.scope === 'shared' && (
            <Field label="Cả nhóm được">
              <Select
                value={board.team_access}
                onChange={async (v) => {
                  if (await act(() => api.patch(`/api/boards/${board.id}`, { team_access: v }))) await onReload();
                }}
                options={[['view', 'chỉ xem'], ['edit', 'xem và sửa']]}
              />
            </Field>
          )}
          {!owner && <small className="muted">Chỉ {board.owner_name || 'chủ bảng'} hoặc agency đổi được mục này.</small>}
          <small className="muted">Mỗi người chỉ thấy trong widget những gì họ vốn được xem.</small>
        </div>

        <h4 className="bd-h4">Cho tôi</h4>
        <Check checked={home} onChange={onHome} label="Dùng làm trang chủ của tôi" tour="board-home" />
        <Check checked={autoApply === 'layout'} onChange={(v) => onAutoApply(v ? 'layout' : 'off')} label="Tự áp dụng thay đổi bố cục nhỏ (vị trí, cỡ, màu) – việc khác sẽ hỏi bạn trước" />

        <h4 className="bd-h4">Khác</h4>
        <div className="bd-actions-row">
          <button
            type="button"
            className="btn secondary"
            onClick={async () => {
              const r = await act(() => api.post<BoardFull>(`/api/boards/${board.id}/duplicate`, {}), 'Đã tạo bản sao');
              if (r) {
                onClose();
                navigate(`boards/${r.id}`);
              }
            }}
          >
            <Icon name="copy" size={15} /> Nhân bản
          </button>
          <button type="button" className="btn secondary" onClick={() => setTpl(true)} disabled={!canEdit}>
            <Icon name="template" size={15} /> Lưu làm mẫu
          </button>
          <button
            type="button"
            className="btn ghost danger-text"
            disabled={!owner}
            onClick={async () => {
              if (!confirmAsk(`Xóa vĩnh viễn “${board.name}”? Lịch sử cũng sẽ mất.`)) return;
              if (await act(() => api.del(`/api/boards/${board.id}`), 'Đã xóa bảng')) {
                onClose();
                navigate('boards');
              }
            }}
          >
            <Icon name="trash" size={15} /> Xóa
          </button>
        </div>
      </Modal>
      {tpl && <TemplateSave board={board} admin={admin} onClose={() => setTpl(false)} onDone={(t) => toast(`Đã lưu “${t.name}” vào mục Mẫu`)} />}
    </>
  );
}
