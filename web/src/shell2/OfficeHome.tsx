import { useMemo, useRef, useState } from 'react';
import { MoreHorizontal, Plus, Search, Upload } from 'lucide-react';
import { ago, api } from '../api';
import { BASE, Field, Input, Modal, act, navigate, pressable, toastError, useLoad } from '../ui';
import { ACCEPT, MIME, OFFICE_KINDS, postBytes, type OfficeFileRow, type OfficeKind, type OfficeStatus } from '../pages/office-kit';
import { Faces, KindIcon, useOpenBy } from '../pages/OfficeParts';
import { Pop } from './DealTable';
import { Head, dayMonth } from './parts';
import './office2.css';

/**
 * Tài liệu (route `office`) in shell v2: documents, spreadsheets, presentations and PDFs of the sub-account. Three blocks: the
 * head ("+ Tạo" with the kinds and "Tải tệp lên", rare things behind ⋯), small kind tabs with counts and a search, and the
 * files in four columns (Tên, Phiên bản, Sửa lần cuối, Trạng thái). Files can also be dropped onto the page. A row opens
 * the file (OfficeFileView.tsx). Same API as the classic page (pages/Office.tsx, still under ?view=full).
 */

export const KIND_ONE: Record<OfficeKind, string> = { docx: 'Tài liệu', xlsx: 'Bảng tính', pptx: 'Trình chiếu', pdf: 'PDF' };
/** "27 KB", "1,5 MB", "2 GB" (Vietnamese decimal comma). */
export const sizeVi = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} GB` : n >= 1024 * 1024 ? `${(n / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const KIND_TAB: Record<OfficeKind, string> = { docx: 'Tài liệu', xlsx: 'Bảng tính', pptx: 'Trình chiếu', pdf: 'PDF' };
const NEW_TITLE: Record<OfficeKind, string> = { docx: 'Tài liệu mới', xlsx: 'Bảng tính mới', pptx: 'Bài trình chiếu mới', pdf: 'PDF mới' };

function NewDialog({ kind, onClose }: { kind: OfficeKind; onClose: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    const f = await act(() => api.post<OfficeFileRow>('/api/office/files', { kind, name: name.trim() || undefined }), 'Đã tạo');
    setBusy(false);
    if (f) {
      onClose();
      navigate(`office/${f.id}`);
    }
  };
  return (
    <Modal
      title={NEW_TITLE[kind]}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" disabled={busy} onClick={create} data-tour="office-create">
            Tạo
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <Field label="Tên">
          <Input value={name} onChange={setName} autoFocus placeholder={NEW_TITLE[kind]} maxLength={150} />
        </Field>
      </form>
    </Modal>
  );
}

/** One short line when an editor or the office engine is missing on this server; the details fold out. */
export function SetupLine({ status }: { status: OfficeStatus }) {
  const editors = OFFICE_KINDS.filter((k) => status.editors[k]).length;
  const engines = OFFICE_KINDS.filter((k) => status.engines[k]).length;
  if (editors === 4 && engines === 4) return null;
  return (
    <details className="of2-note" data-tour="office-setup">
      <summary>{editors === 0 ? 'Chưa cài trình chỉnh sửa trên máy chủ' : editors < 4 ? 'Chưa cài đủ trình chỉnh sửa' : 'Chưa có Office engine'} – vẫn tạo, tải lên, tải xuống và nhờ AI sửa được</summary>
      {editors < 4 && <p>Để sửa ngay trên trình duyệt, agency đặt các trình chỉnh sửa trên máy chủ (PGHL_OFFICE_DIR, xem docs/office.md).</p>}
      {engines < 4 && <p>Không có Office engine (PGHL_OFFICE_BIN_DIR), Agent AI chỉ đọc được phần chữ, chưa sửa hay xuất PDF được.</p>}
    </details>
  );
}

export function OfficeHome() {
  const [kind, setKind] = useState<'' | OfficeKind>('');
  const [q, setQ] = useState('');
  const [newKind, setNewKind] = useState<OfficeKind | null>(null);
  const [menu, setMenu] = useState<'' | 'new' | 'more'>('');
  const [uploading, setUploading] = useState(false);
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const status = useLoad<OfficeStatus>(() => api.get('/api/office/status'), []);
  const list = useLoad<OfficeFileRow[]>(() => api.get(`/api/office/files?${new URLSearchParams({ ...(q.trim() ? { q: q.trim() } : {}), limit: '200' })}`), [q]);
  const open = useOpenBy();

  const upload = async (files: FileList | File[] | null) => {
    if (!files?.length) return;
    setUploading(true);
    let last: OfficeFileRow | undefined;
    for (const f of [...files]) {
      const ext = f.name.toLowerCase().split('.').pop() as OfficeKind;
      if (!OFFICE_KINDS.includes(ext)) {
        toastError(new Error(`„${f.name}“: chỉ nhận .docx, .xlsx, .pptx hoặc .pdf`));
        continue;
      }
      try {
        last = await postBytes<OfficeFileRow>('/api/office/files', f, { name: f.name, kind: ext, mime: f.type || MIME[ext] });
      } catch (e) {
        toastError(e);
      }
    }
    setUploading(false);
    if (fileInput.current) fileInput.current.value = '';
    void list.reload();
    if (last && files.length === 1) navigate(`office/${last.id}`);
  };

  const all = list.data ?? [];
  const counts = useMemo(() => {
    const c: Record<string, number> = { '': all.length };
    for (const f of all) c[f.kind] = (c[f.kind] ?? 0) + 1;
    return c;
  }, [all]);
  const rows = kind ? all.filter((f) => f.kind === kind) : all;
  const editing = all.filter((f) => f.lock).length;
  const s = status.data;
  const summary = !list.data ? ' ' : all.length ? `${all.length} tệp${editing ? ` · ${editing} đang được sửa` : ''}${s ? ` · đã dùng ${sizeVi(s.limits.used_bytes)}${s.limits.quota_bytes ? ` / ${sizeVi(s.limits.quota_bytes)}` : ''}` : ''}` : 'Tài liệu, bảng tính, trình chiếu và PDF – sửa ngay trên trình duyệt';

  return (
    <div
      className={`s2-today of2${over ? ' of2-over' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files?.length) return;
        e.preventDefault();
        setOver(false);
        void upload(e.dataTransfer.files);
      }}
    >
      <Head
        title="Tài liệu"
        actions={
          <>
            <span className="ct-rel" data-tour="office-new">
              <button className="btn" aria-haspopup="menu" aria-expanded={menu === 'new'} onClick={() => setMenu(menu === 'new' ? '' : 'new')}>
                <Plus size={16} /> Tạo
              </button>
              {menu === 'new' && (
                <Pop right onClose={() => setMenu('')}>
                  {(['docx', 'xlsx', 'pptx'] as OfficeKind[]).map((k) => (
                    <button key={k} className="of2-mi" onClick={() => (setMenu(''), setNewKind(k))}>
                      <KindIcon kind={k} size={16} /> {KIND_ONE[k]}
                    </button>
                  ))}
                  <button className="of2-mi" disabled={uploading} onClick={() => (setMenu(''), fileInput.current?.click())} data-tour="office-upload">
                    <Upload size={16} aria-hidden="true" /> Tải tệp lên
                  </button>
                </Pop>
              )}
            </span>
            <span className="ct-rel">
              <button className="icon-btn" aria-label="Thêm thao tác" aria-expanded={menu === 'more'} onClick={() => setMenu(menu === 'more' ? '' : 'more')}>
                <MoreHorizontal size={18} />
              </button>
              {menu === 'more' && (
                <Pop right onClose={() => setMenu('')}>
                  {s && (
                    <span className="of2-mnote">
                      Bộ nhớ: {sizeVi(s.limits.used_bytes)} / {s.limits.quota_bytes ? sizeVi(s.limits.quota_bytes) : 'không giới hạn'} · tối đa {sizeVi(s.limits.max_bytes)} mỗi tệp
                    </span>
                  )}
                  <button onClick={() => (setMenu(''), setNewKind('pdf'))}>PDF trống mới</button>
                  <button onClick={() => (location.href = `${BASE}/office?view=full`)}>Mở bản đầy đủ</button>
                </Pop>
              )}
            </span>
            <input ref={fileInput} type="file" accept={ACCEPT} multiple hidden onChange={(e) => void upload(e.target.files)} aria-label="Tải tệp lên" />
          </>
        }
      >
        {uploading ? 'Đang tải lên…' : summary}
      </Head>
      {s && <SetupLine status={s} />}

      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Lọc theo loại">
          {(['', ...OFFICE_KINDS] as ('' | OfficeKind)[]).map((k) => (
            <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>
              {k ? KIND_TAB[k] : 'Tất cả'}
              <span className="num">{counts[k] ?? 0}</span>
            </button>
          ))}
        </div>
        <label className="of2-search">
          <Search size={15} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tệp" aria-label="Tìm tệp" />
        </label>
      </div>

      {!list.data ? (
        <div className="ct-wait" aria-busy="true" />
      ) : rows.length ? (
        <table className="t2-table of2-table">
          <thead>
            <tr>
              <th>Tên</th>
              <th className="of2-hm">Phiên bản</th>
              <th className="of2-hs">Sửa lần cuối</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => {
              const here = open.filter((p) => p.page === `/office/${f.id}`);
              const linked = [f.contact_name, f.deal_name].filter(Boolean).join(' · ');
              return (
                <tr key={f.id} {...pressable(() => navigate(`office/${f.id}`))} aria-label={`Mở ${f.name}`}>
                  <td>
                    <div className="of2-name">
                      <span className={`of2-ic of2-${f.kind}`}>
                        <KindIcon kind={f.kind} size={17} />
                      </span>
                      <span className="of2-who">
                        <b>{f.name}</b>
                        <small>{linked || KIND_ONE[f.kind]}</small>
                      </span>
                    </div>
                  </td>
                  <td className="of2-hm c2-muted num">
                    v{f.version} · {sizeVi(f.size)}
                  </td>
                  <td className="of2-hs">
                    <span className="of2-who">
                      <span className="num">{dayMonth(f.updated_at)}</span>
                      <small>{f.updated_by_name || ago(f.updated_at)}</small>
                    </span>
                  </td>
                  <td>
                    <span className="of2-state">
                      {f.lock ? <span className="t2-st wait">{f.lock.user_name} đang sửa</span> : f.open_comments ? <span className="t2-st">{f.open_comments} bình luận</span> : <span className="t2-st ok">Sẵn sàng</span>}
                      <Faces list={here} label={`Đang mở: ${here.map((p) => p.name).join(', ')}`} />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div className="of2-empty" data-tour="office-empty">
          <p className="t2-empty">{q || kind ? 'Không có tệp phù hợp.' : 'Chưa có tệp nào. Tạo một tài liệu hoặc kéo tệp vào đây.'}</p>
          {!q && !kind && (
            <button className="btn secondary" onClick={() => setNewKind('docx')}>
              Tài liệu mới
            </button>
          )}
        </div>
      )}
      {over && <div className="of2-drop">Thả tệp để tải lên</div>}
      {newKind && <NewDialog kind={newKind} onClose={() => setNewKind(null)} />}
    </div>
  );
}
