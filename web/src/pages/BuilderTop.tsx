import type { ReactNode, Ref } from 'react';
import './builder-top.css';

/**
 * The one top bar of the full-screen editors (page builder, e-mail designer, workflow editor in full-screen mode):
 * back, the name with a line below it, the sections as tabs and the editor's tools on the right. `toolsRef` lets an
 * editor portal its own tools into the bar (the page builder does); otherwise they come as `children`.
 */
export function BuilderTop({
  back,
  title,
  sub,
  tabs,
  tab,
  onTab,
  tabsLabel,
  toolsRef,
  toolsTour,
  className,
  children,
}: {
  back: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  tabs?: [string, ReactNode][];
  tab?: string;
  onTab?: (key: string) => void;
  tabsLabel?: string;
  toolsRef?: Ref<HTMLDivElement>;
  toolsTour?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <header className={`bld-top${className ? ` ${className}` : ''}`}>
      {back}
      <div className="bld-name">
        <h1>{title}</h1>
        {sub}
      </div>
      {tabs && tabs.length > 0 && (
        <nav className="bld-tabs" aria-label={tabsLabel}>
          {tabs.map(([k, l]) => (
            <button key={k} type="button" className={k === tab ? 'on' : ''} aria-current={k === tab ? 'page' : undefined} onClick={() => onTab?.(k)} data-tour={`tab-${k}`}>
              {l}
            </button>
          ))}
        </nav>
      )}
      <div className="bld-tools" ref={toolsRef} data-tour={toolsTour}>
        {children}
      </div>
    </header>
  );
}
