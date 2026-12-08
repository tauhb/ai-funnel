import { Suspense, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { Icon } from '../icons';
import { lazyPages } from '../lazy';
import { ddmmHm, statusVi, toneOf, vi, type Status, type ThreadEntry } from './gy-model';
import './gy.css';

/**
 * Parts shared by Góp ý (FeedbackHome.tsx) and Mong muốn (WishesHome.tsx): the side panel (full screen on a phone), the status
 * pill, the conversation with the team, the screenshots and the screenshot picker (paste, file, screen capture – the classic
 * page's picker, loaded on demand so pages/Feedback keeps its own chunk).
 */

const { ScreenshotPicker } = lazyPages(() => import('../pages/Feedback'), 'ScreenshotPicker');

export function Shot({ value, onChange, compact }: { value: string; onChange: (v: string) => void; compact?: boolean }) {
  return (
    <Suspense fallback={<span className="gy-muted">…</span>}>
      <ScreenshotPicker value={value} onChange={onChange} compact={compact} />
    </Suspense>
  );
}

/** Side panel: scrim, focus in and back, Esc closes. */
export function GyPanel({ label, onClose, children, head }: { label: string; onClose: () => void; children: React.ReactNode; head?: React.ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-bg, .modal') && onClose();
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('keydown', key), back?.focus?.());
  }, [onClose]);
  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel gy-panel" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
        <header className="gy-ph">
          {head ?? <h2>{label}</h2>}
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>
        {children}
      </aside>
    </>
  );
}

export function Pill({ s, kind }: { s: Status; kind: string }) {
  return <span className={`gy-pill ${toneOf(s)}`}>{statusVi(s, kind)}</span>;
}

/** Team replies, own messages and status changes (never internal notes). */
export function Thread({ items, empty = 'Chưa có trả lời – anh chị sẽ được báo khi nhóm trả lời.' }: { items: ThreadEntry[]; empty?: string }) {
  if (!items.length) return <p className="gy-muted">{empty}</p>;
  return (
    <ol className="gy-thread">
      {items.map((e) =>
        e.type === 'status' ? (
          <li key={e.id} className="gy-sys">
            <Icon name="flag" size={13} /> Trạng thái: {vi(e.label)} · {ddmmHm(e.at)}
          </li>
        ) : (
          <li key={e.id} className={`gy-msg ${e.type === 'team' ? 'team' : e.mine ? 'mine' : 'other'}`}>
            <p>{e.body}</p>
            <small>
              {e.type === 'team' ? <Icon name="service" size={12} /> : null} {e.mine ? 'Bạn' : e.author} · {ddmmHm(e.at)}
            </small>
          </li>
        ),
      )}
    </ol>
  );
}

export function Shots({ files }: { files: { id: string; url: string }[] }) {
  if (!files?.length) return null;
  return (
    <div className="gy-shots">
      {files.map((f) => (
        <a key={f.id} href={f.url} target="_blank" rel="noreferrer" title="Mở ảnh chụp">
          <img src={f.url} alt="Ảnh chụp màn hình" loading="lazy" />
        </a>
      ))}
    </div>
  );
}

/** A short notice line (merged, shipped in a version, the team's reason). */
export function Note({ tone, children }: { tone?: 'ok'; children: React.ReactNode }) {
  return <p className={`gy-note${tone === 'ok' ? ' ok' : ''}`}>{children}</p>;
}
