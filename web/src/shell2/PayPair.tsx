import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal, X } from 'lucide-react';
import { navigate } from '../ui';
import './payment-plans.css';

/**
 * Parts shared by Trả góp (PaymentPlansHome.tsx) and Nhắc nợ (DunningHome.tsx): the small tabs that link the two pages, the
 * ⋯ menu of rare actions and the side panel frame (focus, Esc, the scrim) – the look of the approved affiliates/deals panels.
 */

export function PayPair({ on }: { on: 'plans' | 'dunning' }) {
  return (
    <nav className="pp-pair" aria-label="Thu tiền">
      <button data-tour="nav-payment-plans" aria-current={on === 'plans' ? 'page' : undefined} onClick={() => navigate('payment-plans')}>
        Trả góp
      </button>
      <button data-tour="nav-dunning" aria-current={on === 'dunning' ? 'page' : undefined} onClick={() => navigate('dunning')}>
        Nhắc nợ
      </button>
    </nav>
  );
}

/** ⋯: a small menu of rare things; `holds`: the data-tour keys of its items (tour/engine.tsx). */
export function More({ label, holds, children }: { label: string; holds?: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off);
    window.addEventListener('keydown', esc);
    return () => (document.removeEventListener('mousedown', off), window.removeEventListener('keydown', esc));
  }, [open]);
  return (
    <div className="dl-new" ref={ref}>
      <button className="btn secondary pp-ico" data-tour-holds={open ? undefined : holds} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div className="dl-pop" role="menu">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** The panel on the right with its head (badge, name, a line below, ⋯ and close). */
export function SidePanel({ label, badge, title, sub, menu, onClose, wide, children }: { label: string; badge?: ReactNode; title: ReactNode; sub?: ReactNode; menu?: ReactNode; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal, .dl-pop') && onClose();
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('keydown', key), back?.focus?.());
  }, [onClose]);
  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className={`c2-panel pp-panel${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
        <header className="c2-ph">
          {badge}
          <div className="c2-who">
            <h2>{title}</h2>
            {sub && <small>{sub}</small>}
          </div>
          {menu}
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>
        {children}
      </aside>
    </>
  );
}

export const St = ({ s }: { s?: readonly [string, string] }) => (s ? <span className={`t2-st ${s[1]}`}>{s[0]}</span> : null);
