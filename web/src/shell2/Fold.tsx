import { useState, type ReactNode } from 'react';

/** A section that folds away (cc-fold of campaign-composer.css); open when one of `values` is set, remembered per id. `tour`: its data-tour key, `holds`: the keys inside (tour/engine.tsx). */
export function Fold({ id, label, values, tour, holds, children }: { id: string; label: string; values?: readonly unknown[]; tour?: string; holds?: string; children: ReactNode }) {
  const key = `cc.fold.${id}`;
  const filled = (values ?? []).some((v) => (Array.isArray(v) ? v.length > 0 : !!v));
  const [open] = useState(() => {
    try {
      const v = localStorage.getItem(key);
      return filled || v === '1';
    } catch {
      return filled;
    }
  });
  return (
    <details
      className="cc-fold"
      data-tour={tour}
      open={open}
      onToggle={(e) => {
        try {
          localStorage.setItem(key, (e.currentTarget as HTMLDetailsElement).open ? '1' : '0');
        } catch {
          /* private window */
        }
      }}
    >
      <summary data-tour-holds={holds}>{label}</summary>
      <div className="cc-fold-body">{children}</div>
    </details>
  );
}
