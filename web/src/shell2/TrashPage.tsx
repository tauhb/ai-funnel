import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { useSession } from '../session';
import { act, ActionMenu, Modal, Spinner, useLoad } from '../ui';
import { requestUndo, type UndoEntry } from '../undo/shared';
import { A } from './parts';
import { SettingsFrame } from './Settings2';
import { settingsKeysFor } from './settings-model';
import { ACTOR_VI, daysLeft, ddmm, ddmmHm, kidsVi, trashKind, trashName, vi } from './gy-model';
import './gy.css';

/**
 * Thùng rác of shell v2, inside the Cài đặt frame (Nâng cao → Thùng rác). What was deleted in the last days (30 by default) as a
 * list of five columns – tên, loại, xóa bởi, ngày xóa, còn N ngày – with chips for the kinds. Khôi phục sits on each row; deleting
 * for good and emptying the bin are behind ⋯ and ask first. Same API as the classic page (pages/Trash.tsx, ?view=full).
 */

type Ask = { kind: 'one'; e: UndoEntry } | { kind: 'all' } | null;

function Confirm({ ask, onClose, onDone }: { ask: NonNullable<Ask>; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const one = ask.kind === 'one';
  return (
    <Modal
      title={one ? 'Xóa vĩnh viễn?' : 'Dọn sạch thùng rác?'}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Hủy
          </button>
          <button
            className="btn danger"
            disabled={busy}
            data-tour="trash-purge-confirm"
            onClick={async () => {
              setBusy(true);
              const r = await act(() => api.del(one ? `/api/undo/${ask.e.id}` : '/api/undo/trash'), one ? 'Đã xóa vĩnh viễn' : 'Đã dọn sạch thùng rác');
              setBusy(false);
              if (r) (onDone(), onClose());
            }}
          >
            {one ? 'Xóa vĩnh viễn' : 'Dọn sạch'}
          </button>
        </>
      }
    >
      <p className="gy-ask">
        {one ? (
          <>
            “{trashName(ask.e.label)}” sẽ bị xóa hẳn và <strong>không khôi phục lại được</strong>.
          </>
        ) : (
          <>
            Mọi mục trong thùng rác sẽ bị xóa hẳn và <strong>không khôi phục lại được</strong>.
          </>
        )}
      </p>
    </Modal>
  );
}

function Retention({ days, onSaved }: { days: number; onSaved: (n: number) => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  if (edit === null)
    return (
      <p className="gy-foot" data-tour="trash-retention">
        Mục đã xóa được giữ {days} ngày.{' '}
        <button type="button" className="gy-link" onClick={() => setEdit(String(days))}>
          Đổi
        </button>
      </p>
    );
  return (
    <form
      className="gy-foot gy-keep"
      data-tour="trash-retention"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await act(() => api.put<{ retention_days: number }>('/api/undo/settings', { retention_days: Number(edit) }), 'Đã lưu số ngày giữ');
        if (r) (onSaved(r.retention_days), setEdit(null));
      }}
    >
      <label htmlFor="gy-days">Giữ trong thùng rác và lịch sử</label>
      <input id="gy-days" type="number" min={1} max={365} value={edit} onChange={(e) => setEdit(e.target.value)} autoFocus />
      <span>ngày</span>
      <button className="btn" disabled={!edit || Number(edit) === days}>
        Lưu
      </button>
      <button type="button" className="btn ghost" onClick={() => setEdit(null)}>
        Hủy
      </button>
    </form>
  );
}

export function TrashPage() {
  const session = useSession();
  const admin = session.user.role === 'admin';
  const [q, setQ] = useState('');
  const [qd, setQd] = useState('');
  const [kind, setKind] = useState('');
  const [ask, setAsk] = useState<Ask>(null);
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setQd(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const list = useLoad(() => api.get<{ items: UndoEntry[]; retention_days: number; can_purge: boolean }>(`/api/undo/trash?${new URLSearchParams({ limit: '500', ...(qd ? { q: qd } : {}) })}`), [qd, session.locationId]);
  useEffect(() => {
    const on = () => void list.reload();
    window.addEventListener('pghl:undone', on);
    return () => window.removeEventListener('pghl:undone', on);
  }, [list.reload]);
  useEffect(() => {
    if (admin) api.get<{ retention_days: number }>('/api/undo/settings').then((s) => setDays(s.retention_days)).catch(() => undefined);
  }, [admin, session.locationId]);

  const all = list.data?.items ?? [];
  const kinds = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of all) {
      const k = e.entity === 'canvas_content' ? 'canvas' : e.entity;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [all]);
  const items = kind ? all.filter((e) => (e.entity === 'canvas_content' ? 'canvas' : e.entity) === kind) : all;
  const keep = days ?? list.data?.retention_days ?? 30;
  useEffect(() => {
    if (kind && !kinds.some(([k]) => k === kind)) setKind('');
  }, [kinds, kind]);

  return (
    <SettingsFrame keys={settingsKeysFor(admin, !!session.saas?.plan)} tab="trash" home={false}>
      <div className="gy gy-trash">
        <div className="gy-bar" data-tour="trash-filters">
          <label className="c2-search gy-search">
            <Icon name="search" size={16} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm trong thùng rác" aria-label="Tìm trong thùng rác" />
          </label>
          <span className="gy-acts">
            <button className="btn secondary" onClick={() => window.dispatchEvent(new Event('pghl:verlauf'))} data-tour="trash-history">
              <Icon name="history" size={16} /> Lịch sử
            </button>
            <ActionMenu label="Thêm thao tác cho thùng rác" tour="trash-more">
              {admin && all.length > 0 && (
                <button className="btn secondary danger-text" onClick={() => setAsk({ kind: 'all' })} data-tour="trash-empty">
                  Dọn sạch thùng rác…
                </button>
              )}
              <A to="trash?view=full" className="btn secondary">
                Bản đầy đủ
              </A>
            </ActionMenu>
          </span>
        </div>

        {kinds.length > 1 && (
          <div className="gy-chips" role="group" aria-label="Lọc theo loại">
            <button type="button" aria-pressed={!kind} onClick={() => setKind('')}>
              Tất cả <span>{all.length}</span>
            </button>
            {kinds.map(([k, n]) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(kind === k ? '' : k)}>
                {trashKind(k)[0]} <span>{n}</span>
              </button>
            ))}
          </div>
        )}

        {list.loading && !list.data ? (
          <Spinner />
        ) : items.length ? (
          <table className="t2-table gy-table gy-trash-table" data-tour="trash-list">
            <thead>
              <tr>
                <th>Tên</th>
                <th>Loại</th>
                <th>Xóa bởi</th>
                <th>Ngày xóa</th>
                <th>Còn lại</th>
                <th aria-label="Thao tác" />
              </tr>
            </thead>
            <tbody>
              {items.map((e) => {
                const name = trashName(e.label);
                const [kindName, icon] = trashKind(e.entity);
                const left = daysLeft(e.expires_at);
                const kids = kidsVi(e.kids_text);
                return (
                  <tr key={e.id} data-tour="trash-item">
                    <td className="gy-ncell">
                      <div className="gy-name">
                        <span className="gy-ico" aria-hidden="true">
                          <Icon name={icon} size={16} />
                        </span>
                        <span className="gy-nm">
                          <b translate="no">{name}</b>
                          {kids && <small>Khôi phục kèm: {kids}</small>}
                          {e.notice && <small className="gy-warn">{vi(e.notice)}</small>}
                          <small className="gy-phone">
                            {kindName} · {e.mine ? 'Bạn' : e.actor} · {ddmmHm(e.at)}
                          </small>
                        </span>
                      </div>
                    </td>
                    <td className="gy-kind" data-label="Loại">
                      {kindName}
                    </td>
                    <td className="gy-who" data-label="Xóa bởi">
                      {e.mine ? 'Bạn' : <span translate="no">{e.actor}</span>}
                      {ACTOR_VI[e.actor_kind] && <span className="gy-badge">{ACTOR_VI[e.actor_kind]}</span>}
                    </td>
                    <td className="gy-when" data-label="Ngày xóa" title={ddmmHm(e.at)}>
                      {ddmm(e.at)}
                    </td>
                    <td className={`gy-left${left <= 3 ? ' soon' : ''}`} data-label="Còn lại">
                      <span className="gy-phone-in">còn </span>
                      {left} ngày
                    </td>
                    <td className="gy-row-acts">
                      {e.can_undo ? (
                        <button
                          className="btn secondary"
                          data-tour="trash-restore"
                          aria-label={`Khôi phục: ${name}`}
                          onClick={async () => {
                            await requestUndo(e, { single: true });
                            void list.reload();
                          }}
                        >
                          Khôi phục
                        </button>
                      ) : (
                        <span className="gy-why">{e.restorable ? `Chỉ ${e.actor} hoặc admin` : vi(e.reason)}</span>
                      )}
                      {admin && (
                        <ActionMenu label={`Thao tác cho ${name}`}>
                          <button className="btn secondary danger-text" onClick={() => setAsk({ kind: 'one', e })}>
                            Xóa vĩnh viễn…
                          </button>
                        </ActionMenu>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="t2-empty" data-tour="trash-list">
            {qd || kind ? 'Không có mục nào khớp.' : 'Thùng rác trống. Khách, cơ hội, phễu… đã xóa sẽ nằm ở đây.'}
          </p>
        )}

        {admin && days !== null ? <Retention days={days} onSaved={(n) => (setDays(n), void list.reload())} /> : <p className="gy-foot">Mục đã xóa được giữ {keep} ngày.</p>}
      </div>
      {ask && <Confirm ask={ask} onClose={() => setAsk(null)} onDone={() => void list.reload()} />}
    </SettingsFrame>
  );
}
