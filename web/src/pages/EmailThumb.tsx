import { useEffect, useRef, useState } from 'react';

/** Width the e-mail is laid out at before it is scaled down into the thumbnail (e-mails are about 600 px wide). */
const PAGE = 640;

/**
 * A real, scaled-down rendering of an e-mail for template pickers and galleries. The HTML is made (`load`) and the frame
 * is created only once the card comes near the screen, so a long list stays fast. The frame is sandboxed without
 * scripts; `allow-same-origin` only lets the browser paint it – a frame with an empty sandbox stays blank in the
 * admin (its inherited policy blocks the opaque document), which is what showed grey boxes before.
 */
export function EmailThumb({ load, html: ready, title, className = '' }: { load?: () => string | Promise<string>; html?: string | null; title: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState<string | null>(ready ?? null);
  const [scale, setScale] = useState(0.3);
  useEffect(() => {
    if (ready !== undefined && ready !== null) setHtml(ready);
  }, [ready]);
  useEffect(() => {
    if (html !== null || !load) return;
    const el = box.current;
    let off = false;
    const go = () =>
      void Promise.resolve()
        .then(load)
        .then((h) => !off && setHtml(h))
        .catch(() => !off && setHtml(''));
    if (!el || typeof IntersectionObserver === 'undefined') {
      go();
      return () => void (off = true);
    }
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          io.disconnect();
          go();
        }
      },
      { rootMargin: '240px' },
    );
    io.observe(el);
    return () => {
      off = true;
      io.disconnect();
    };
  }, [load, html]);
  // The e-mail fills the card's width whatever the card's size (grid, phone, font size).
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => el.clientWidth && setScale(el.clientWidth / PAGE));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className={`eb-thumb${html === null ? ' wait' : ''}${className ? ` ${className}` : ''}`} aria-hidden="true">
      {html ? (
        <iframe
          title={title}
          srcDoc={html}
          sandbox="allow-same-origin"
          tabIndex={-1}
          loading="lazy"
          style={{ width: PAGE, height: `${100 / scale}%`, transform: `scale(${scale})` }}
        />
      ) : null}
    </div>
  );
}
