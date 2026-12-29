import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { navigate } from '../ui';
import { agoLabel } from './customers-model';
import { dayMonth } from './parts';
import './agency3.css';

/**
 * Small shared pieces of the agency screens of shell v2 (wave 10: Danh sách chung, Thương hiệu riêng, Đối tác & tài liệu,
 * AI & tích hợp, Hệ thống & nhật ký): the tab row that walks between the sub-pages of one screen, a row of filter chips,
 * the side panel, a debounced value and a date the way people read it ("Hôm qua", else dd/mm).
 */

/** The sub-pages of one screen as tabs; each tab is its own route (agency/contacts, agency/deals …). */
export function RouteTabs({ label, tabs, value }: { label: string; tabs: readonly (readonly [string, string, number?])[]; value: string }) {
  return (
    <div className="c2-tabs ag3-tabs" role="tablist" aria-label={label}>
      {tabs.map(([route, text, n]) => (
        <button key={route} role="tab" aria-selected={route === value} data-tour={`tab-${route.split('/').pop()}`} onClick={() => navigate(route)}>
          {text}
          {n !== undefined && <span>{n}</span>}
        </button>
      ))}
    </div>
  );
}

/** One choice out of a few, as chips (Tất cả · Spa Ánh Dương 12 · …). */
export function Chips<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: readonly (readonly [T, string, number?])[] }) {
  return (
    <div className="ag3-chips" role="group" aria-label={label}>
      {options.map(([k, text, n]) => (
        <button key={k || 'all'} className="ag3-chip" aria-pressed={k === value} onClick={() => onChange(k)}>
          {text}
          {n !== undefined && <span>{n}</span>}
        </button>
      ))}
    </div>
  );
}

/** The side panel of shell v2 (the look of Customers/ConnectHome): Escape and the scrim close it, focus comes back. */
export function SidePanel({ label, head, onClose, children, wide }: { label: string; head: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal')) onClose();
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      back?.focus?.();
    };
  }, [onClose]);
  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className={`c2-panel ag3-panel${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
        <header className="c2-ph">
          <div className="c2-who">{head}</div>
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>
        {children}
      </aside>
    </>
  );
}

/** A value that settles 250 ms after the last change (search boxes). */
export function useSettled<T>(v: T, ms = 250): T {
  const [x, setX] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setX(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return x;
}

/** "Vừa xong", "3 giờ trước", "Hôm qua", "4 ngày trước", else dd/mm. */
export function when(iso?: string | null): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '—';
  return Date.now() - t < 7 * 864e5 ? agoLabel(iso) : dayMonth(iso);
}

/** "dd/mm hh:mm". */
export function dayTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${dayMonth(iso)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
