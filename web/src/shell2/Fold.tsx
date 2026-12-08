import { useState, type ReactNode } from 'react';

/** A section that folds away (cc-fold of campaign-composer.css); open when one of `values` is set, remembered per id. */
export function Fold({ id, label, values, children }: { id: string; label: string; values?: readonly unknown[]; children: ReactNode }) {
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
      open={open}
      onToggle={(e) => {
        try {
          localStorage.setItem(key, (e.currentTarget as HTMLDetailsElement).open ? '1' : '0');
        } catch {
          /* private window */
        }
      }}
    >
      <summary>{label}</summary>
      <div className="cc-fold-body">{children}</div>
    </details>
  );
}
