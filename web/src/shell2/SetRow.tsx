import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Icon, type IconName } from '../icons';
import { BASE, navigate } from '../ui';
import './set-row.css';

/**
 * The one pattern of the longer pages of Cài đặt: a list of rows, each with its name, one line and its state; a click opens the form below it.
 *
 *   <SetRows>
 *     <SetRow icon="chat" label="Zalo OA" sub="Tài khoản chính thức" state={['Chưa nối']} tour="channels-zalo-oa">…form…</SetRow>
 *     <SetRow label="Chat trên website" to="settings/chat" />
 *   </SetRows>
 *
 * The form is mounted on the first opening and stays (hidden) afterwards, so nothing typed is lost by closing a row.
 * `headTour`: the data-tour key of the row's button. `holds`: the data-tour keys inside the form; a guided tour opens the row that holds its target (tour/engine.tsx).
 */
export type RowState = [text: ReactNode, tone?: 'ok' | 'wait' | 'bad'];

export function SetRows({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="sr">
      {title && <h3 className="sr-title">{title}</h3>}
      <div className="sr-rows">{children}</div>
    </section>
  );
}

/** The place of a row whose state is still loading. */
export const RowWait = () => <div className="sr-row sr-wait" aria-busy="true" />;

export function SetRow({ icon, label, sub, state, tour, headTour, holds = '', open: first = false, to, children }: { icon?: IconName; label: ReactNode; sub?: ReactNode; state?: RowState; tour?: string; headTour?: string; holds?: string; open?: boolean; to?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(first);
  const [seen, setSeen] = useState(first);
  const id = useId();
  const inner = (
    <>
      {icon && <Icon name={icon} size={18} />}
      <span className="sr-what">
        <b>{label}</b>
        {sub && <small>{sub}</small>}
      </span>
      {state && <span className={`t2-st ${state[1] ?? ''}`}>{state[0]}</span>}
      {to ? <ChevronRight size={16} className="sr-go" aria-hidden="true" /> : <ChevronDown size={16} className="sr-chev" aria-hidden="true" />}
    </>
  );
  if (to)
    return (
      <div className="sr-row">
        <a
          className="sr-head"
          href={`${BASE}/${to}`}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.button !== 0) return;
            e.preventDefault();
            navigate(to);
          }}
        >
          {inner}
        </a>
      </div>
    );
  return (
    <div className={`sr-row${open ? ' open' : ''}`}>
      <button type="button" className="sr-head" aria-expanded={open} aria-controls={id} data-tour={headTour} data-tour-holds={open ? undefined : `${tour ?? ''} ${holds}`.trim() || undefined} onClick={() => (setOpen(!open), setSeen(true))}>
        {inner}
      </button>
      <div id={id} className="sr-body" hidden={!open} data-tour={tour}>
        {seen && children}
      </div>
    </div>
  );
}
