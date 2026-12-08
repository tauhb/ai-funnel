import { MoreHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { coInitial } from './companies-model';

/** The square badge of a company (a person's avatar is round). */
export function CoBadge({ name, big }: { name: string; big?: boolean }) {
  return (
    <span className={`cty-badge${big ? ' big' : ''}`} aria-hidden="true">
      {coInitial(name)}
    </span>
  );
}

/** A "⋯" button with a menu of rare actions; `children` gets a closer for each item. */
export function CoMenu({ label, children }: { label: string; children: (close: (fn?: () => void) => () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('mousedown', out), document.removeEventListener('keydown', key));
  }, [open]);
  const close = (fn?: () => void) => () => (setOpen(false), fn?.());
  return (
    <div className="cty-more" ref={box}>
      <button className="btn secondary cty-ico" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="cty-menu" role="menu">
          {children(close)}
        </div>
      )}
    </div>
  );
}
