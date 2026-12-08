// The site builder's preview picker, shared with the form builder (pages/FormBuilder.tsx).

/**
 * The preview document with the builder's picker (/pghl-picker.js): a click selects the block under the pointer, the editor's
 * selection is outlined, and the page reopens where it was scrolled to. The frame is a sandboxed srcdoc without an origin that
 * inherits the app's CSP, so 'self' cannot load the file there: it is fetched once, inlined verbatim and allowed by its hash
 * (server/core/app.ts). It talks through postMessage; its start values ride on a meta tag.
 */
let pickerJs: Promise<string> | null = null;
export function loadPicker(): Promise<string> {
  pickerJs ??= fetch("/pghl-picker.js")
    .then((r) => (r.ok ? r.text() : ""))
    .then((t) => (/<\/script/i.test(t) ? "" : t))
    .catch(() => "");
  return pickerJs;
}

export function withPicker(html: string, js: string, y: number, sel: string): string {
  if (!js) return html;
  const esc = (v: string) => v.replace(/[^A-Za-z0-9_-]/g, "");
  const add = `<style>.pghl-hov{outline:1px dashed rgba(23,120,95,.7)!important;outline-offset:2px}.pghl-sel{outline:2px solid #17785f!important;outline-offset:2px}[data-bid]{cursor:pointer}</style><meta name="pghl-picker" data-y="${Math.max(0, Math.round(y))}" data-sel="${esc(sel)}"><script>${js}</script>`;
  return /<\/body>/i.test(html)
    ? html.replace(/<\/body>/i, () => `${add}</body>`)
    : html + add;
}
