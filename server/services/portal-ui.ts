import { escapeHtml } from '../core/template.js';

/**
 * The look of the member area (modules/portal.ts): colours worked out from the sub-account's brand colour, the style sheet, the
 * icons and the lesson strip. Other member modules build on the class and variable names below (`--text --muted --line --bg --panel
 * --ok --soft --brand`, `.btn .panel .grid .li .pill .bar .notice .empty …`), so those keep their names.
 */

const svg = (d: string, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  home: svg('<path d="M3 5h7a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H3zM21 5h-7a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h7z"/>', 22),
  users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.5a6.5 6.5 0 0 1 3 5.5"/>', 22),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', 22),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 15),
  play: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', 16),
  file: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'),
  left: svg('<path d="m15 18-6-6 6-6"/>', 18),
  right: svg('<path d="m9 18 6-6-6-6"/>', 18),
  mail: svg('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>', 40),
};

// --- colours --------------------------------------------------------------------------------------------------------------
type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hex = (c: Rgb) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
/** `share` of a, the rest b. */
const mix = (a: string, b: string, share: number) => hex(rgb(a).map((x, i) => x * share + rgb(b)[i] * (1 - share)) as Rgb);
const luminance = (c: string) => {
  const [r, g, b] = rgb(c).map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** The brand colour as text: moved towards `towards` until it reads well on `ground`. */
const readable = (brand: string, towards: string, ground: string, share: number) => {
  while (share > 0 && contrast(mix(brand, towards, share), ground) < 5) share -= 0.05;
  return mix(brand, towards, Math.max(0, share));
};
const INK = '#17181c';
/** The theme of one portal, light and dark, from its brand colour (a pale or a dark one keeps buttons and links readable). */
export function brandCss(brand: string): string {
  const vars = (card: string, towards: string, share: number, t1: number, t2: number) => {
    const soft = mix(brand, card, t1);
    return `--soft:${soft};--t2:${mix(brand, card, t2)};--bi:${readable(brand, towards, soft, share)}`;
  };
  return `:root{--brand:${brand};--on:${contrast(brand, '#ffffff') >= 3 ? '#fff' : INK};${vars('#ffffff', INK, 0.85, 0.08, 0.18)}}@media (prefers-color-scheme: dark){:root{${vars('#19191c', '#ffffff', 0.45, 0.16, 0.34)}}}`;
}

// --- the lesson strip -------------------------------------------------------------------------------------------------------
/** d = done, n = next, l = locked, '' = open; "new" plays the fill once (the page after a lesson). */
export type Mark = 'd' | 'n' | 'l' | '' | 'd new';
/** One mark per lesson, one cluster per module. A long course gets a plain bar: its marks would be too thin to tell apart. */
export function lessonStrip(groups: Mark[][], label: string): string {
  const all = groups.flat();
  const done = all.filter((x) => x.startsWith('d')).length;
  if (all.length > 40) return `<div class="bar" role="img" aria-label="${escapeHtml(label)}"><i style="width:${(done / all.length) * 100}%"></i></div>`;
  return `<div class="seg" role="img" aria-label="${escapeHtml(label)}">${groups
    .filter((g) => g.length)
    .map((g) => `<span style="flex-grow:${g.length}">${g.map((x) => `<i class="${x}"></i>`).join('')}</span>`)
    .join('')}</div>`;
}

const CONFETTI = [[8, 70], [17, 130], [26, 52], [35, 110], [44, 40], [53, 96], [62, 58], [71, 126], [80, 66], [90, 112], [3, 150], [93, 34]];
export const confetti = () => `<div class="cf" aria-hidden="true">${CONFETTI.map(([x, y], i) => `<i style="left:${x}%;top:${y}px;rotate:${((i * 67) % 180) - 90}deg;animation-delay:${(i % 5) * 60}ms"></i>`).join('')}</div>`;

// --- style sheet --------------------------------------------------------------------------------------------------------------
const VI_RANGE = 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB';
const LATIN_RANGE = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const FONTS = [400, 600, 700]
  .flatMap((w) => [['vietnamese', VI_RANGE], ['latin', LATIN_RANGE]].map(([set, range]) => `@font-face{font-family:"Be Vietnam Pro";font-weight:${w};font-display:swap;src:url(/webfonts/be-vietnam-pro-${set}-${w}.woff2) format("woff2");unicode-range:${range}}`))
  .join('\n');

export const CSS = `${FONTS}
:root { --text:#17181c; --muted:#5f6470; --line:#e6e8ec; --ctl:#d3d7de; --bg:#f7f8fa; --panel:#fff; --ok:#047857; color-scheme: light; }
@media (prefers-color-scheme: dark) { :root { --text:#ededf0; --muted:#a2a5ae; --line:#2a2a2f; --ctl:#3b3b42; --bg:#111113; --panel:#19191c; --ok:#34d399; color-scheme: dark; } }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body { margin: 0; font: 16px/1.55 "Be Vietnam Pro", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--text); background: var(--bg); -webkit-font-smoothing: antialiased; }
a { color: var(--bi); }
:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
svg { flex: none; }
.top { background: var(--panel); border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 5; }
.top .in { max-width: 1120px; margin: 0 auto; padding: 0 24px; display: flex; align-items: center; gap: 8px; height: 60px; }
.brand { display: flex; align-items: center; gap: 10px; font-weight: 700; color: inherit; text-decoration: none; min-width: 0; margin-right: 16px; }
.brand img { max-height: 36px; max-width: 170px; object-fit: contain; }
.brand .mark { width: 32px; height: 32px; border-radius: 8px; background: var(--brand); color: var(--on); display: grid; place-items: center; flex: none; }
.brand span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tabs { display: flex; gap: 4px; }
.tabs a { display: flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: 8px; color: var(--muted); font-size: 15px; font-weight: 600; text-decoration: none; white-space: nowrap; }
.tabs a:hover { color: var(--text); } .tabs a[aria-current] { background: var(--soft); color: var(--bi); } .tabs svg { display: none; }
.who { margin-left: auto; display: flex; gap: 4px; align-items: center; }
.mine { width: 36px; height: 36px; border-radius: 50%; background: var(--t2); color: var(--bi); display: grid; place-items: center; font-size: 13px; font-weight: 600; text-decoration: none; }
.top .mine { margin: 0 0 0 8px; }
.who .pn-bell, .who .pn-msg { position: relative; width: 44px; height: 44px; display: inline-grid; place-items: center; color: var(--text); border-radius: 10px; text-decoration: none; }
.who .pn-msg b { position: absolute; top: 4px; right: 2px; background: #e11d48; color: #fff; border-radius: 99px; font-size: 11px; line-height: 16px; min-width: 16px; padding: 0 4px; text-align: center; }
.linkbtn { background: none; border: 0; color: var(--bi); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; padding: 0; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; text-decoration: none; }
main { max-width: 1120px; margin: 0 auto; padding: 32px 24px 72px; }
h1 { font-size: 24px; line-height: 1.3; margin: 0 0 8px; letter-spacing: -.01em; text-wrap: balance; }
h2 { font-size: 17px; line-height: 1.4; font-weight: 600; margin: 0 0 10px; }
.muted { color: var(--muted); } .small { font-size: 14px; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; background: var(--brand); color: var(--on); border: 1px solid transparent; border-radius: 10px; padding: 8px 20px; font: inherit; font-weight: 600; cursor: pointer; text-decoration: none; }
.btn:hover { filter: brightness(.94); } .btn:active { transform: translateY(1px); }
.btn.ghost { background: var(--panel); color: var(--text); border-color: var(--ctl); } .btn.ghost:hover { filter: none; background: var(--soft); }
.btn[disabled] { background: var(--t2); color: var(--muted); cursor: default; filter: none; }
.btn.wide { width: 100%; }
.bar { height: 8px; background: var(--t2); border-radius: 3px; overflow: hidden; }
.bar > i { display: block; height: 100%; background: var(--brand); }
.seg { display: flex; gap: 8px; } .seg span { display: flex; gap: 3px; flex: 1 1 0; } .seg i { height: 8px; flex: 1; border-radius: 3px; background: var(--t2); }
.seg .d { background: var(--brand); } .seg .n { background: var(--panel); box-shadow: inset 0 0 0 2px var(--brand); } .seg .l { background: var(--line); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 20px; }
.pill { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 600; padding: 2px 9px; border-radius: 6px; background: var(--soft); color: var(--bi); }
.pill.ok { background: none; padding: 0; color: var(--ok); }
.panel { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 20px; }
.cols { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 24px; align-items: start; } .cols.one { grid-template-columns: minmax(0, 1fr); } .cols.one > aside > .list:only-child { max-width: 680px; }
.col { display: flex; flex-direction: column; gap: 20px; min-width: 0; } .col > * { margin: 0 !important; min-width: 0; }
.cols > .first { grid-column: 2; grid-row: 1; } .cols > .first + .col { grid-column: 1; grid-row: 1; }
.cover { background-size: cover; background-position: center; background-color: var(--t2); color: var(--bi); display: grid; place-items: center; font-size: 26px; font-weight: 700; border-radius: 10px; flex: none; }
.next { padding: 0; overflow: hidden; display: grid; grid-template-columns: 44% minmax(0, 1fr); background: var(--soft); border-color: var(--t2); }
.next .cover { border-radius: 0; min-height: 264px; font-size: 64px; }
.next .body { padding: 24px; display: flex; flex-direction: column; gap: 14px; justify-content: center; align-items: stretch; } .next p { margin: 0; }
.next h2 { font-size: 22px; line-height: 1.3; font-weight: 700; margin: 2px 0 0; text-wrap: balance; } .next .btn { align-self: flex-start; }
.list { padding: 0; overflow: hidden; }
.li { display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 12px 20px; text-decoration: none; color: inherit; border-top: 1px solid var(--line); }
.list > .li:first-child { border-top: 0; } a.li:hover, button.li:hover { background: var(--soft); }
button.li { width: 100%; background: none; border-width: 1px 0 0; font: inherit; text-align: left; cursor: pointer; } .list form { margin: 0; }
.li .st { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; flex: none; border: 1.5px solid var(--ctl); color: var(--muted); }
.li.done .st { background: var(--brand); border-color: var(--brand); color: var(--on); } .li.now .st { border: 2px solid var(--brand); color: var(--bi); } .li.locked .st { border: 0; }
.li.locked { color: var(--muted); } .li.now, .li.current { background: var(--soft); } .li.current .t, .li.now .t { font-weight: 600; }
.li .t { flex: 1; min-width: 0; } .li .d { font-size: 13px; color: var(--muted); white-space: nowrap; }
.li > svg { color: var(--muted); }
.li .cover { width: 88px; height: 64px; } .li .cinfo { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; } .li .cinfo b { font-weight: 600; }
.mod { padding: 0; overflow: hidden; } .mod h2 { padding: 14px 20px 12px; margin: 0; font-size: 15px; display: flex; justify-content: space-between; gap: 10px; }
.mod h2 small { font-weight: 400; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
.about .cover { height: 160px; margin-bottom: 16px; font-size: 48px; } .about h1 { font-size: 20px; margin: 0 0 6px; } .about p { margin: 0 0 14px; } .about .btn { margin-top: 18px; }
.toc { padding: 0; overflow: hidden; } .toc summary { list-style: none; cursor: pointer; padding: 14px 20px; } .toc summary::-webkit-details-marker { display: none; }
.toc summary > span { display: flex; justify-content: space-between; gap: 8px; font-weight: 600; margin-bottom: 10px; } .toc summary small { font-weight: 400; font-size: 13px; color: var(--muted); }
.toc .mt { padding: 14px 20px 6px; font-size: 13px; font-weight: 600; color: var(--muted); border-top: 1px solid var(--line); }
.toc .li { border-top: 0; font-size: 15px; min-height: 48px; padding: 8px 20px; }
.crumb { font-size: 14px; color: var(--muted); margin: -10px 0 6px; } .crumb a { color: var(--muted); text-decoration: none; display: inline-flex; align-items: center; gap: 6px; min-height: 44px; } .crumb a:hover { color: var(--text); }
.tasks { padding: 0; overflow: hidden; } .tasks h2 { padding: 14px 20px 12px; margin: 0; font-size: 15px; display: flex; justify-content: space-between; gap: 10px; } .tasks h2 small { font-weight: 400; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
.tasks form { margin: 0; } .tasks .li .st svg { visibility: hidden; } .tasks .li.done .st svg { visibility: visible; } .tasks .li.done .t { color: var(--muted); } .tasks .li small, .li .t small { display: block; font-size: 13px; color: var(--muted); }
.finish .hint { margin: 8px 0 0; text-align: center; }
.wk + .wk { margin-top: 18px; } .wk h3 { font-size: 15px; font-weight: 600; margin: 0 0 8px; display: flex; justify-content: space-between; } .wk h3 small { font-weight: 400; font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; }
.days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
.dy { min-height: 56px; border-radius: 10px; border: 1px solid var(--line); display: flex; flex-direction: column; align-items: center; justify-content: center; text-decoration: none; color: var(--muted); background: var(--bg); font-variant-numeric: tabular-nums; } .dy b { font-weight: 600; line-height: 1.3; display: grid; place-items: center; min-height: 21px; } .dy small { font-size: 12px; line-height: 1.3; }
.dy.o { background: var(--panel); color: var(--text); border-color: var(--ctl); } .dy.d { background: var(--t2); color: var(--bi); border-color: transparent; } .dy.t { box-shadow: inset 0 0 0 2px var(--brand); } .dy.t.o { background: var(--brand); color: var(--on); border-color: transparent; }
a.dy:hover { border-color: var(--brand); }
.week h2 { margin: 0; } .week p { margin: 2px 0 0; } .wds { display: flex; justify-content: space-between; margin-top: 14px; } .wds + p { margin-top: 14px; }
.wd { display: flex; flex-direction: column; align-items: center; gap: 6px; } .wd i { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--bg); border: 1.5px solid var(--line); color: var(--on); } .wd small { font-size: 12px; color: var(--muted); }
.wd.d i { background: var(--brand); border-color: var(--brand); } .wd.t i { border-color: var(--brand); } .wd.t small { color: var(--text); font-weight: 600; }
.phone-only { display: none; }
.finish form { margin: 0; } .finish .linkbtn { width: 100%; margin-top: 6px; }
.md-video { position: relative; padding-top: 56.25%; border-radius: 14px; overflow: hidden; background: #000; margin: 0 0 18px; }
.player .md-video { margin: 0; } .col > .cvp { margin: 0 !important; }
.md-video iframe, .md-video video { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.prose { overflow-wrap: anywhere; max-width: 70ch; } .prose > :first-child { margin-top: 0; } .prose > :last-child { margin-bottom: 0; }
.prose h2 { font-size: 20px; margin: 28px 0 10px; } .prose h3 { font-size: 17px; margin: 22px 0 8px; } .prose h4 { font-size: 16px; margin: 18px 0 6px; }
.prose img { max-width: 100%; height: auto; border-radius: 12px; }
.prose blockquote > :first-child { margin-top: 0; } .prose blockquote > :last-child { margin-bottom: 0; }
.prose blockquote { margin: 16px 0; padding: 12px 18px; background: var(--soft); border-radius: 10px; }
.prose code { background: var(--soft); padding: 1px 6px; border-radius: 6px; font-size: .9em; }
.prose pre { background: #17181c; color: #ededf0; padding: 14px 16px; border-radius: 12px; overflow-x: auto; } .prose pre code { background: none; padding: 0; }
.prose hr { border: 0; border-top: 1px solid var(--line); margin: 26px 0; }
.files { padding: 0; overflow: hidden; } .files h2 { padding: 14px 20px 10px; margin: 0; } .files .li span { min-width: 0; overflow-wrap: anywhere; }
.nav { display: flex; gap: 10px; justify-content: space-between; } .nav .next-l { margin-left: auto; }
.locked-box { text-align: center; padding: 40px 22px; } .locked-box svg { width: 32px; height: 32px; color: var(--muted); } .locked-box p { margin: 0; }
.finale { position: relative; padding-top: 168px; display: grid; place-items: start center; }
.finale .box { position: relative; width: 100%; max-width: 520px; text-align: center; display: flex; flex-direction: column; gap: 20px; } .finale p { margin: 0; }
.finale h1 { font-size: 30px; margin: 0 0 6px; } .finale .seg i { height: 16px; border-radius: 5px; transform-origin: left; } .finale .new { animation: fill .7s .25s both cubic-bezier(.2,.8,.2,1); }
.finale .counts { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 12px; } .finale .count b { display: block; font-size: 26px; line-height: 1.3; font-variant-numeric: tabular-nums; } .finale .up { text-align: left; } .finale .up b { font-weight: 600; }
.finale .acts { display: flex; flex-direction: column; gap: 10px; }
.cf { position: absolute; inset: 0; overflow: hidden; pointer-events: none; } .cf i { position: absolute; width: 9px; height: 14px; border-radius: 2px; background: var(--brand); animation: cf .9s both cubic-bezier(.2,.8,.3,1); } .cf i:nth-child(3n) { background: var(--t2); } .cf i:nth-child(3n+1) { width: 10px; height: 10px; opacity: .6; }
@keyframes fill { from { transform: scaleX(0); } } @keyframes cf { from { transform: translateY(-220px); opacity: 0; } }
.col > .dc:not(.panel) { padding-top: 20px; }
.solo main { max-width: 728px; }
.auth { min-height: calc(100vh - 170px); display: grid; place-items: center; }
.auth .panel { width: 100%; max-width: 420px; padding: 32px; text-align: center; }
.auth .logo { max-height: 54px; max-width: 220px; margin-bottom: 12px; }
.auth form { text-align: left; margin-top: 18px; }
.auth label { display: block; font-weight: 600; font-size: 14px; margin-bottom: 6px; }
.auth input { width: 100%; min-height: 48px; padding: 10px 14px; border: 1px solid var(--ctl); border-radius: 10px; font: inherit; background: var(--panel); color: var(--text); margin-bottom: 14px; }
.auth input.code { font-size: 26px; font-weight: 600; letter-spacing: .35em; text-align: center; padding-left: calc(14px + .35em); font-variant-numeric: tabular-nums; } .auth .two { display: flex; justify-content: center; gap: 24px; margin-top: 8px; } .auth .two form { margin: 0; }
.auth input:focus { outline: 2px solid var(--brand); outline-offset: 0; border-color: transparent; }
.auth .err { color: #dc2626; font-size: 14px; margin: -4px 0 12px; }
.auth .icon { color: var(--bi); margin-bottom: 6px; }
.notice { background: var(--soft); color: var(--bi); padding: 12px 16px; border-radius: 12px; margin-bottom: 20px; font-weight: 600; }
.preview-flag { background: #fef3c7; color: #92400e; text-align: center; font-size: 13px; padding: 6px; }
.empty { text-align: center; padding: 56px 20px; }
@media (max-width: 860px) {
  .phone-only { display: block; } .wide-only { display: none; } .tasks { padding: 0 !important; } .tasks h2 { padding-left: 16px; padding-right: 16px; }
  main { padding: 20px 16px 104px; } .top .in { padding: 0 16px; height: 56px; } .brand { margin-right: 0; }
  .cols { grid-template-columns: minmax(0, 1fr); gap: 16px; } .col { gap: 16px; } .cols > .first, .cols > .first + .col { grid-column: 1; grid-row: auto; }
  .tabs { position: fixed; left: 0; right: 0; bottom: 0; z-index: 6; gap: 0; background: var(--panel); border-top: 1px solid var(--line); padding: 6px 0 max(8px, env(safe-area-inset-bottom)); }
  .tabs a { flex: 1; flex-direction: column; justify-content: center; gap: 2px; padding: 2px 4px; font-size: 12px; border-radius: 0; } .tabs a[aria-current] { background: none; } .tabs svg { display: block; }
  .next { grid-template-columns: minmax(0, 1fr); } .next .cover { min-height: 0; height: 168px; } .next .body { padding: 18px; } .next h2 { font-size: 20px; } .next .btn { align-self: stretch; }
  .panel { padding: 16px; } .list, .next, .mod, .toc, .files { padding: 0; } .li, .toc .li { padding-left: 16px; padding-right: 16px; } .mod h2, .files h2, .toc summary, .toc .mt { padding-left: 16px; padding-right: 16px; }
  .focus .top { display: none; } .focus main { padding-top: 14px; padding-bottom: 156px; }
  .focus .player .md-video, .focus .cvp .md-video { margin: 0 -16px; border-radius: 0; }
  .focus .finish { position: fixed; left: 0; right: 0; bottom: 0; z-index: 6; border-width: 1px 0 0; border-radius: 0; padding: 12px 16px max(12px, env(safe-area-inset-bottom)); }
  body .cm-install { bottom: calc(76px + env(safe-area-inset-bottom)); } body .dm-compose { bottom: calc(62px + env(safe-area-inset-bottom)); }
}
@media (max-width: 560px) { .auth .panel { padding: 24px 20px; } }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
`;

/**
 * One question at a time (`/portal-learn.js`, ES5): the quiz form of modules/quiz-portal.ts holds every question; with this script it
 * shows them one by one and keeps the answers in the tab until they are handed in. Without it the whole form stays usable.
 */
export const LEARN_JS = `(function(){
var box=document.getElementById('aufgaben');if(!box)return;
function each(l,fn){Array.prototype.forEach.call(l,fn)}
function update(){var all=box.querySelectorAll('.li'),done=box.querySelectorAll('.li.done').length,left=0;box.querySelector('h2 small').textContent=done+'/'+all.length;
each(all,function(x){if(x.getAttribute('data-must')&&!/ done/.test(x.className))left++});
each(document.querySelectorAll('.finish form[action$="/complete"] .btn'),function(b){b.disabled=left>0});
each(document.querySelectorAll('.finish .hint'),function(h){h.textContent=left===0?'Alles erledigt – jetzt abschließen.':left===1?'Noch 1 Pflichtaufgabe offen':'Noch {0} Pflichtaufgaben offen'.replace('{0}',left)})}
function set(li,on){li.className=on?'li done':'li'}
each(box.querySelectorAll('form[data-task]'),function(f){f.addEventListener('submit',function(e){e.preventDefault();var b=f.querySelector('button'),i=f.elements.on,on=i.value==='1';if(b.getAttribute('aria-busy'))return;b.setAttribute('aria-busy','true');
function back(){location.reload()}
fetch(f.action,{method:'POST',credentials:'same-origin',redirect:'manual',headers:{'content-type':'application/x-www-form-urlencoded'},body:'task='+encodeURIComponent(f.elements.task.value)+'&on='+i.value}).then(function(r){if(r.type!=='opaqueredirect'&&!r.ok)return back();set(b,on);b.setAttribute('aria-pressed',String(on));i.value=on?'0':'1';b.removeAttribute('aria-busy');update()}).catch(back)})});
document.addEventListener('lesson-watched',function(){var w=box.querySelector('[data-watch]');if(w){set(w,true);update()}});
})();
(function(){
var f=document.querySelector('form[data-quiz]');if(!f)return;
var qs=f.querySelectorAll('.q'),n=qs.length,go=f.querySelector('button.btn');if(!n||!go)return;
var key='quiz:'+f.getAttribute('action'),at=0,saved={};
try{saved=JSON.parse(sessionStorage.getItem(key)||'{}')||{}}catch(e){}
var ins=f.querySelectorAll('.q input');
for(var i=0;i<ins.length;i++){var x=ins[i];if(x.type==='text')x.value=saved[x.name]||'';else x.checked=saved[x.name]===x.value}
function keep(){var o={};for(var i=0;i<ins.length;i++){var x=ins[i];if(x.type==='text'?x.value:x.checked)o[x.name]=x.value}try{sessionStorage.setItem(key,JSON.stringify(o))}catch(e){}}
function ready(q){var l=q.querySelectorAll('input');for(var i=0;i<l.length;i++)if(l[i].type==='text'?l[i].value.trim():l[i].checked)return true;return false}
var head=document.createElement('div');head.className='qp';head.innerHTML='<div class="seg" aria-hidden="true"><span></span></div><p class="muted small" role="status"></p>';
for(var j=0;j<n;j++)head.querySelector('span').appendChild(document.createElement('i'));
f.insertBefore(head,qs[0]);
var back=document.createElement('button');back.type='button';back.className='btn ghost';back.textContent='Vorherige Frage';go.parentNode.insertBefore(back,go);
function show(i,focus){at=i;for(var k=0;k<n;k++){qs[k].hidden=k!==i;head.querySelectorAll('i')[k].className=k<i?'d':k===i?'n':''}
head.querySelector('p').textContent='Frage {0} von {1}'.replace('{0}',i+1).replace('{1}',n);back.hidden=i===0;go.textContent=i<n-1?'Antworten':'Antworten abgeben';go.disabled=!ready(qs[i]);
if(focus){var h=qs[i].querySelector('h3');h.tabIndex=-1;h.focus({preventScroll:true});f.scrollIntoView({block:'nearest'})}}
function changed(){keep();go.disabled=!ready(qs[at])}
f.addEventListener('change',changed);f.addEventListener('input',changed);
back.addEventListener('click',function(){show(at-1,true)});
f.addEventListener('submit',function(e){if(!ready(qs[at])){e.preventDefault();return}if(at<n-1){e.preventDefault();show(at+1,true);return}try{sessionStorage.removeItem(key)}catch(x){}});
f.classList.add('step');var first=0;while(first<n-1&&ready(qs[first]))first++;show(first,false);
})();`;
