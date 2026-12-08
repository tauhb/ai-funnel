import { BASE, navigate } from '../ui';

/** A link inside the app. */
export function A({ to, className, children, current }: { to: string; className?: string; children: React.ReactNode; current?: boolean }) {
  return (
    <a
      href={`${BASE}/${to}`}
      className={className}
      aria-current={current ? 'page' : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

/** "16/12" (a bare YYYY-MM-DD as that day). */
export const dayMonth = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** The title line of a page: name, one sentence, at most two buttons. */
export function Head({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="t2-head">
      <div>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {actions && <div className="t2-acts">{actions}</div>}
    </header>
  );
}

export function St({ s }: { s: readonly [string, string] }) {
  return <span className={`t2-st ${s[1]}`}>{s[0]}</span>;
}
