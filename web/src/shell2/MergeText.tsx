import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Icon } from '../icons';
import { DEFAULT_FALLBACK, MERGE_GROUPS, UNSUBSCRIBE_PATH, mergeToken, tokenLabel, tokenize } from './campaign-model';
import './campaign-composer.css';

/**
 * Merge variables as readable chips ("Tên khách") in a text field, stored exactly as before (`{{contact.first_name}}`):
 * the field, read-only text with chips and the "+ Chèn biến" picker. Used by the campaign composer (CampaignComposer.tsx)
 * and the contract composer (ContractComposer.tsx).
 */

export type EditorApi = { insert: (token: string) => void };

// --- merge variables as chips --------------------------------------------------------------------------------------------

function chipNode(token: string, path: string, fallback: string | undefined, custom: Record<string, string>) {
  const s = document.createElement('span');
  s.className = 'cc-chip';
  s.contentEditable = 'false';
  s.dataset.token = token;
  s.title = token;
  s.textContent = tokenLabel(path, fallback, custom);
  return s;
}

function build(el: HTMLElement, value: string, custom: Record<string, string>) {
  el.replaceChildren(...tokenize(value).map((p) => ('text' in p ? document.createTextNode(p.text) : chipNode(p.token, p.path, p.fallback, custom))));
}

/** The editor's content back to the stored text: chips become their variable again. */
function serialize(root: Node, top = true): string {
  let out = '';
  const kids = [...root.childNodes];
  kids.forEach((n, i) => {
    if (n.nodeType === Node.TEXT_NODE) out += n.nodeValue ?? '';
    else if (n instanceof HTMLElement) {
      if (n.dataset.token) out += n.dataset.token;
      else if (n.tagName === 'BR') out += top && i === kids.length - 1 ? '' : '\n';
      else {
        if ((n.tagName === 'DIV' || n.tagName === 'P') && out && !out.endsWith('\n')) out += '\n';
        out += serialize(n, false);
      }
    }
  });
  return out;
}

/** A text field that shows merge variables as chips. Typed `{{…}}` turns into a chip when the field loses focus. */
export function MergeText({ value, onChange, single, disabled, placeholder, custom, label, onActive, apiRef, tour }: { value: string; onChange: (v: string) => void; single?: boolean; disabled?: boolean; placeholder?: string; custom: Record<string, string>; label: string; onActive?: (api: EditorApi) => void; apiRef?: MutableRefObject<EditorApi | null>; tour?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const range = useRef<Range | null>(null);
  const customKey = JSON.stringify(custom);
  useLayoutEffect(() => {
    if (!ref.current || value === last.current) return;
    build(ref.current, value ?? '', custom);
    last.current = value ?? '';
  }, [value]);
  useLayoutEffect(() => {
    if (ref.current) build(ref.current, last.current ?? value ?? '', custom);
  }, [customKey]);
  useEffect(() => {
    const keep = () => {
      const sel = document.getSelection();
      if (sel?.rangeCount && ref.current?.contains(sel.anchorNode)) range.current = sel.getRangeAt(0).cloneRange();
    };
    document.addEventListener('selectionchange', keep);
    return () => document.removeEventListener('selectionchange', keep);
  }, []);
  // The insert API outlives renders (the composer keeps the field last used): it reads the latest props from here.
  const latest = useRef({ onChange, custom, disabled, single });
  latest.current = { onChange, custom, disabled, single };
  const emit = () => {
    if (!ref.current) return;
    let v = serialize(ref.current);
    if (latest.current.single) v = v.replace(/\n/g, ' ');
    last.current = v;
    latest.current.onChange(v);
  };
  const editorApi = useMemo<EditorApi>(
    () => ({
      insert(token) {
        const el = ref.current;
        if (!el || latest.current.disabled) return;
        el.focus();
        const sel = document.getSelection()!;
        let r = range.current && el.contains(range.current.startContainer) ? range.current : null;
        if (!r) {
          // no caret in the field yet: at the end, after a space
          r = document.createRange();
          r.selectNodeContents(el);
          r.collapse(false);
          const text = serialize(el);
          if (text && !/\s$/.test(text)) {
            const gap = document.createTextNode(' ');
            r.insertNode(gap);
            r.setStartAfter(gap);
            r.collapse(true);
          }
        }
        const m = /^\{\{\s*([\w.]+)\s*(?:\|([^}]*))?\}\}$/.exec(token)!;
        const chip = chipNode(token, m[1], m[2], latest.current.custom);
        r.deleteContents();
        r.insertNode(chip);
        // an empty text node after the chip gives the caret a place to stand
        const after = document.createTextNode('');
        chip.after(after);
        r.setStart(after, 0);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
        range.current = r.cloneRange();
        emit();
      },
    }),
    [],
  );
  if (apiRef) apiRef.current = editorApi;
  return (
    <div
      ref={ref}
      className={`cc-text${single ? ' single' : ''}${disabled ? ' off' : ''}`}
      contentEditable={disabled ? false : ('plaintext-only' as unknown as boolean)}
      suppressContentEditableWarning
      role="textbox"
      aria-multiline={!single}
      aria-label={label}
      aria-disabled={disabled || undefined}
      data-placeholder={placeholder}
      data-tour={tour}
      tabIndex={disabled ? -1 : 0}
      onInput={emit}
      onFocus={() => onActive?.(editorApi)}
      onKeyDown={(e) => {
        if (single && e.key === 'Enter') e.preventDefault();
      }}
      onBlur={() => {
        const el = ref.current;
        if (el && [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && /\{\{[^}]+\}\}/.test(n.nodeValue ?? ''))) build(el, last.current ?? '', custom);
      }}
    />
  );
}

/** Read-only text with its variables as chips (the summary of step 3). */
export function ChipText({ value, custom }: { value: string; custom: Record<string, string> }) {
  return (
    <>
      {tokenize(value).map((p, i) =>
        'text' in p ? (
          <span key={i}>{p.text}</span>
        ) : (
          <span key={i} className="cc-chip" title={p.token}>
            {tokenLabel(p.path, p.fallback, custom)}
          </span>
        ),
      )}
    </>
  );
}

/** The "+ Biến" picker: inserts a variable into the field last used (subject or text). */
export function VarPicker({ onPick, custom, email, disabled, extra = [] }: { onPick: (token: string) => void; custom: [string, string][]; email: boolean; disabled?: boolean; extra?: { label: string; fields: [string, string][] }[] }) {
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
  const pick = (token: string) => (onPick(token), setOpen(false));
  // mousedown keeps the caret in the text field
  const item = (token: string, label: string) => (
    <button type="button" key={token} role="menuitem" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(token)}>
      <span className="cc-chip">{label}</span>
    </button>
  );
  return (
    <div className="cc-vars" ref={ref}>
      <button type="button" className="btn secondary small" disabled={disabled} aria-haspopup="menu" aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(!open)} data-tour="campaign-vars">
        <Icon name="plus" size={14} /> Chèn biến
      </button>
      {open && (
        <div className="s2-pop cc-vars-pop" role="menu">
          <div className="cc-vars-head">Gợi ý</div>
          {item(mergeToken('contact.first_name', DEFAULT_FALLBACK), tokenLabel('contact.first_name', DEFAULT_FALLBACK))}
          {[...MERGE_GROUPS, ...extra].map((g) => (
            <div key={g.label}>
              <div className="cc-vars-head">{g.label}</div>
              {g.fields.map(([path, label]) => item(mergeToken(path), label))}
            </div>
          ))}
          {custom.length > 0 && (
            <div>
              <div className="cc-vars-head">Trường riêng</div>
              {custom.map(([key, label]) => item(mergeToken(`contact.custom.${key}`), label))}
            </div>
          )}
          {email && (
            <div>
              <div className="cc-vars-head">Khác</div>
              {item(mergeToken(UNSUBSCRIBE_PATH), tokenLabel(UNSUBSCRIBE_PATH, undefined))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

