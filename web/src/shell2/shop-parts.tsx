import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { fmtMoney } from '../i18n';
import { A } from './parts';
import { SHOP_TABS, type ShopTab, type Tone } from './shop-model';
import './pills.css';

/** Parts shared by Sản phẩm & dịch vụ (ProductsBoard.tsx) and Đơn hàng (OrdersBoard.tsx). Styles: shop2.css (sp-*). */

export const money = (cents: number, cur: string) => fmtMoney(cents, cur, cur === 'VND' ? { maximumFractionDigits: 0 } : {});
export const num = (n: number) => n.toLocaleString('vi-VN');

export function Pill({ s }: { s: readonly [string, Tone] }) {
  return <span className={`sp-pill ${s[1]}`}>{s[0]}</span>;
}

/** The side panel of the new frame (like the deal panel): scrim, focus inside, Esc and ✕ close, focus goes back afterwards. */
export function SidePanel({ label, onClose, head, children, foot, wide }: { label: string; onClose: () => void; head: React.ReactNode; children: React.ReactNode; foot?: React.ReactNode; wide?: boolean }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal, .sp-pop') && onClose();
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      back?.focus?.();
    };
  }, [onClose]);
  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className={`c2-panel sp-panel${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
        <header className="c2-ph">
          {head}
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>
        {children}
        {foot && <footer className="sp-pfoot" data-tour="modal-foot">{foot}</footer>}
      </aside>
    </>
  );
}

/** "Lọc" with a count and a pop-up of chips; closes on a click outside and on Esc. */
export function FilterButton({ count, children, onClear }: { count: number; children: React.ReactNode; onClear: () => void }) {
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
    <div className="sp-filterw" ref={ref}>
      <button className={`btn secondary sp-filterb${count ? ' on' : ''}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        Lọc{count ? <span className="num"> · {count}</span> : null}
      </button>
      {open && (
        <div className="sp-pop" role="dialog" aria-label="Lọc">
          {children}
          <div className="sp-fend">
            <button className="btn small ghost" onClick={onClear} disabled={!count}>
              Xóa lọc
            </button>
            <button className="btn small" onClick={() => setOpen(false)}>
              Xong
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** One group of chips in the filter pop-up; several may be on. */
export function Chips<K extends string | number>({ label, items, value, onChange, single }: { label: string; items: [K, string][]; value: K[]; onChange: (v: K[]) => void; single?: boolean }) {
  return (
    <fieldset className="sp-fsec">
      <legend>{label}</legend>
      <div className="sp-chips">
        {items.map(([k, l]) => {
          const on = value.includes(k);
          return (
            <button key={String(k)} type="button" className="sp-chip" aria-pressed={on} onClick={() => onChange(single ? (on ? [] : [k]) : on ? value.filter((x) => x !== k) : [...value, k])}>
              {l}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="c2-search sp-search">
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </label>
  );
}

/** The small bar over Đơn hàng and the store tabs (shop, shop/products, shop/collections, shop/settings). */
export function ShopTabs({ cur }: { cur: ShopTab }) {
  return (
    <nav className="s2-pills" aria-label="Cửa hàng">
      {SHOP_TABS.map(([k, l, to]) => (
        <A key={k} to={to} current={k === cur}>
          {l}
        </A>
      ))}
    </nav>
  );
}
