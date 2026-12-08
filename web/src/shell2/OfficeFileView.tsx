import { useState } from 'react';
import { ArrowLeft, MoreHorizontal, PanelRight, Pencil, Save } from 'lucide-react';
import { ago, currentLocation } from '../api';
import { BASE, Link, toast } from '../ui';
import { BuilderTop } from '../pages/BuilderTop';
import { ACCEPT, MIME } from '../pages/office-kit';
import { OfficeEditor } from '../pages/OfficeEditor';
import { AiBox, Comments, LinksPanel, RenameDialog, Versions, useOfficeFile } from '../pages/OfficeFile';
import { Faces, KindIcon } from '../pages/OfficeParts';
import { Pop } from './DealTable';
import { KIND_ONE, SetupLine, sizeVi } from './OfficeHome';
import './office2.css';

/**
 * One Office file in shell v2 (`office/<id>`), in the editors' frame (BuilderTop, like the page builder): back, the name with
 * its state below, the one action of the moment (Sửa → Lưu / Xong, or Đóng) and ⋯ for the rest (chỉ xem, tải xuống, tải
 * phiên bản mới lên, xuất PDF, đổi tên, xoá). The editor fills the sheet; the side panel (Phiên bản, Bình luận, Nhờ AI, Chi
 * tiết) can be folded away. Lock, versions, comments and the AI hand-over are those of the classic view (useOfficeFile).
 */

type Tab = 'versions' | 'comments' | 'ai' | 'links';

export function OfficeFileView({ id }: { id: string }) {
  const { file, f, s, mode, setMode, lock, mine, lockedByOther, reload, startEdit, done, uploadVersion, exportPdf, remove, editor, upload, others } = useOfficeFile(id);
  const [tab, setTab] = useState<Tab>('versions');
  const [side, setSide] = useState(() => typeof matchMedia === 'undefined' || !matchMedia('(max-width: 900px)').matches);
  const [menu, setMenu] = useState(false);
  const [rename, setRename] = useState(false);

  if (file.error) return <p className="t2-empty">{file.error}</p>;
  if (!f || !s) return <div className="ct-wait" aria-busy="true" />;

  const editorReady = s.editors[f.kind];
  const download = `/api/office/files/${id}/download?locationId=${encodeURIComponent(currentLocation())}`;
  const state =
    mode === 'edit' ? (
      <span className="t2-st ok">Đang sửa</span>
    ) : mode === 'read' ? (
      <span className="t2-st">Chỉ xem</span>
    ) : lock ? (
      <span className="t2-st wait">{mine ? 'Bạn đang giữ quyền sửa' : `${lock.user_name} đang sửa`}</span>
    ) : null;
  const sub = (
    <span className="bld-sub of2-sub">
      {state}
      <span>
        {KIND_ONE[f.kind]} · v{f.version} · {sizeVi(f.size)} · sửa {ago(f.updated_at)}
        {f.updated_by_name ? ` bởi ${f.updated_by_name}` : ''}
      </span>
    </span>
  );
  const tabs: [Tab, string][] = [
    ['versions', 'Phiên bản'],
    ['comments', f.open_comments ? `Bình luận · ${f.open_comments}` : 'Bình luận'],
    ['ai', 'Nhờ AI'],
    ['links', 'Chi tiết'],
  ];
  const go = (fn: () => void) => () => (setMenu(false), fn());

  return (
    <div className="bld of2-file">
      <BuilderTop
        className="of2-top"
        back={
          <Link to="office" className="icon-btn" label="Về danh sách tài liệu">
            <ArrowLeft size={18} />
          </Link>
        }
        title={
          <span className="of2-title">
            <span className={`of2-ic of2-${f.kind}`}>
              <KindIcon kind={f.kind} size={17} />
            </span>
            <span className="of2-tname">{f.name}</span>
          </span>
        }
        sub={sub}
      >
        <Faces list={others} label={`Đang mở: ${others.map((p) => p.name).join(', ')}`} />
        {mode === 'closed' && editorReady && (
          <button className="btn" onClick={startEdit} disabled={!!lockedByOther} data-tour="office-edit">
            <Pencil size={15} /> Sửa
          </button>
        )}
        {mode === 'closed' && !editorReady && (
          <a className="btn secondary" href={download} download>
            Tải xuống
          </a>
        )}
        {mode === 'edit' && (
          <>
            <button className="btn secondary" onClick={done}>
              Xong
            </button>
            <button className="btn" onClick={() => editor.current?.save()} title="Lưu trong trình chỉnh sửa (như Ctrl+S) – thành phiên bản mới">
              <Save size={15} /> Lưu
            </button>
          </>
        )}
        {mode === 'read' && (
          <button className="btn secondary" onClick={done}>
            Đóng
          </button>
        )}
        <button className={`icon-btn${side ? ' on' : ''}`} aria-label={side ? 'Ẩn bảng bên' : 'Hiện bảng bên'} aria-pressed={side} onClick={() => setSide(!side)}>
          <PanelRight size={18} />
        </button>
        <span className="ct-rel">
          <button className="icon-btn" aria-label="Thêm thao tác" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <MoreHorizontal size={18} />
          </button>
          {menu && (
            <Pop right onClose={() => setMenu(false)}>
              {mode === 'closed' && editorReady && <button onClick={go(() => setMode('read'))}>Mở chỉ xem</button>}
              <a className="of2-mlink" href={download} download onClick={() => setMenu(false)}>
                Tải xuống
              </a>
              <button disabled={!!lockedByOther} onClick={go(() => upload.current?.click())}>
                Tải phiên bản mới lên
              </button>
              {f.kind !== 'pdf' && s.engines[f.kind] && <button onClick={go(() => void exportPdf())}>Xuất thành PDF</button>}
              <button onClick={go(() => setRename(true))}>Đổi tên</button>
              <button onClick={go(() => (location.href = `${BASE}/office/${id}?view=full`))}>Mở bản đầy đủ</button>
              <button className="of2-danger" disabled={!!lockedByOther} onClick={go(() => void remove())}>
                Xoá tệp
              </button>
            </Pop>
          )}
        </span>
        <input ref={upload} type="file" hidden accept={ACCEPT.split(',').filter((x) => x.includes(f.kind) || x === MIME[f.kind]).join(',')} onChange={(e) => void uploadVersion(e.target.files)} aria-label="Tải phiên bản mới lên" />
      </BuilderTop>

      {(!editorReady || (mode === 'edit' && f.kind === 'pptx' && !s.engines.pptx)) && (
        <div className="of2-notes">
          {!editorReady && <SetupLine status={s} />}
          {mode === 'edit' && f.kind === 'pptx' && !s.engines.pptx && <p className="of2-note">Để lưu, chọn “File → Export → PowerPoint Presentation (.pptx)” trong menu của trình chỉnh sửa.</p>}
        </div>
      )}

      <div className={`of2-work${side ? ' with-side' : ''}`}>
        <main className="of2-sheet">
          {mode !== 'closed' && editorReady ? (
            <OfficeEditor ref={editor} file={f} status={s} readonly={mode === 'read'} onSaved={reload} onExported={() => toast('Đã có trong danh sách tài liệu')} />
          ) : (
            <div className="of2-cover">
              <span className={`of2-big of2-${f.kind}`}>
                <KindIcon kind={f.kind} size={40} />
              </span>
              <h2>{f.name}</h2>
              <p>
                {lockedByOther
                  ? `${lockedByOther} đang sửa tệp này – bạn vẫn mở chỉ xem được.`
                  : editorReady
                    ? '“Sửa” mở trình chỉnh sửa và giữ tệp cho riêng bạn đến khi bấm “Xong”.'
                    : 'Máy chủ chưa có trình chỉnh sửa – tải xuống, sửa rồi tải lên thành phiên bản mới, hoặc nhờ AI.'}
              </p>
              {editorReady && (
                <div className="of2-cover-acts">
                  {!lockedByOther && (
                    <button className="btn" onClick={startEdit}>
                      <Pencil size={15} /> Sửa
                    </button>
                  )}
                  <button className="btn secondary" onClick={() => setMode('read')}>
                    Mở chỉ xem
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
        {side && (
          <aside className="of2-side" aria-label="Phiên bản, bình luận và AI">
            <div className="c2-tabs of2-tabs" role="tablist" aria-label="Bảng bên">
              {tabs.map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                  {l}
                </button>
              ))}
            </div>
            <div className="of2-pane">
              {tab === 'versions' && <Versions file={f} onChange={reload} />}
              {tab === 'comments' && <Comments file={f} />}
              {tab === 'ai' && <AiBox file={f} status={s} lockedByOther={lockedByOther} />}
              {tab === 'links' && <LinksPanel file={f} onChange={reload} />}
            </div>
          </aside>
        )}
      </div>
      {rename && <RenameDialog file={f} onClose={() => setRename(false)} onDone={reload} />}
    </div>
  );
}
