/**
 * AI Funnel: an embedded TrueType font for the PDF writer (canvas-pdf.ts) – the PDF base fonts only know Western European
 * characters, so Vietnamese (ă, ơ, ệ …) printed as "?". With a font set here (server/i18n/pdf-fonts.ts does that for a
 * Vietnamese instance) text is written as glyph ids of an embedded Type0/CIDFontType2 font, and canvas-text.ts measures
 * with the font's own advance widths, so wrapping and right-aligned columns stay exact.
 *
 * Pure code without imports (canvas-pdf and canvas-text are also used in the browser – there no font is set).
 */

export interface UFont {
  /** PostScript name without spaces, e.g. BeVietnamPro-Regular. */
  name: string;
  /** The font file as it goes into the PDF (FontFile2), possibly deflated (`deflated`), and its original length. */
  file: Uint8Array;
  deflated: boolean;
  length1: number;
  unitsPerEm: number;
  ascent: number;
  descent: number;
  capHeight: number;
  bbox: [number, number, number, number];
  italicAngle: number;
  /** Glyph id of a code point (0 = missing). */
  gid(cp: number): number;
  /** Advance width of a glyph in 1/1000 em. */
  width(gid: number): number;
}

let fonts: { regular: UFont; bold: UFont } | null = null;
export const setUnicodeFonts = (f: { regular: UFont; bold: UFont } | null) => void (fonts = f);
export const unicodeFonts = () => fonts;

/** Width of one character in 1/1000 em with the embedded font, or undefined without one. */
export function ufontCharWidth(ch: string, bold: boolean): number | undefined {
  if (!fonts) return undefined;
  const f = bold ? fonts.bold : fonts.regular;
  const g = f.gid(ch.codePointAt(0) ?? 0);
  return g ? f.width(g) : undefined;
}

/** Parses the tables of a TrueType font that the PDF needs (cmap 4/12, hmtx, head, hhea, OS/2, post). */
export function parseTtf(data: Uint8Array, name: string, file: { bytes: Uint8Array; deflated: boolean } = { bytes: data, deflated: false }): UFont {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u16 = (o: number) => dv.getUint16(o);
  const i16 = (o: number) => dv.getInt16(o);
  const u32 = (o: number) => dv.getUint32(o);
  const tables: Record<string, number> = {};
  const n = u16(4);
  for (let i = 0; i < n; i++) {
    const r = 12 + i * 16;
    tables[String.fromCharCode(data[r], data[r + 1], data[r + 2], data[r + 3])] = u32(r + 8);
  }
  for (const t of ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'glyf']) if (tables[t] === undefined) throw new Error(`Font ${name}: table ${t} missing`);
  const head = tables.head;
  const unitsPerEm = u16(head + 18);
  const bbox: [number, number, number, number] = [i16(head + 36), i16(head + 38), i16(head + 40), i16(head + 42)];
  const hhea = tables.hhea;
  const numberOfHMetrics = u16(hhea + 34);
  const numGlyphs = u16(tables.maxp + 4);
  let ascent = i16(hhea + 4);
  let descent = i16(hhea + 6);
  let capHeight = ascent;
  if (tables['OS/2'] !== undefined) {
    const os2 = tables['OS/2'];
    ascent = i16(os2 + 68);
    descent = i16(os2 + 70);
    if (u16(os2) >= 2) capHeight = i16(os2 + 88);
  }
  const italicAngle = tables.post !== undefined ? dv.getInt32(tables.post + 4) / 65536 : 0;
  const advances = new Uint16Array(numGlyphs);
  for (let g = 0; g < numGlyphs; g++) advances[g] = u16(tables.hmtx + 4 * Math.min(g, numberOfHMetrics - 1));

  // cmap: prefer format 12 (full Unicode), else format 4 (BMP)
  const map = new Map<number, number>();
  const cmap = tables.cmap;
  const subs: { pid: number; eid: number; off: number }[] = [];
  for (let i = 0; i < u16(cmap + 2); i++) subs.push({ pid: u16(cmap + 4 + i * 8), eid: u16(cmap + 6 + i * 8), off: cmap + u32(cmap + 8 + i * 8) });
  const f12 = subs.find((s) => u16(s.off) === 12 && (s.pid === 3 || s.pid === 0));
  const f4 = subs.find((s) => u16(s.off) === 4 && ((s.pid === 3 && s.eid === 1) || s.pid === 0));
  if (f12) {
    const groups = u32(f12.off + 12);
    for (let i = 0; i < groups; i++) {
      const r = f12.off + 16 + i * 12;
      const start = u32(r);
      const end = u32(r + 4);
      const g0 = u32(r + 8);
      for (let c = start; c <= end && c - start < 0x10000; c++) map.set(c, g0 + (c - start));
    }
  } else if (f4) {
    const o = f4.off;
    const segX2 = u16(o + 6);
    const ends = o + 14;
    const starts = ends + segX2 + 2;
    const deltas = starts + segX2;
    const ranges = deltas + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = u16(ends + s * 2);
      const start = u16(starts + s * 2);
      const delta = i16(deltas + s * 2);
      const ro = u16(ranges + s * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let g: number;
        if (ro === 0) g = (c + delta) & 0xffff;
        else {
          const gi = u16(ranges + s * 2 + ro + (c - start) * 2);
          g = gi === 0 ? 0 : (gi + delta) & 0xffff;
        }
        if (g) map.set(c, g);
      }
    }
  } else throw new Error(`Font ${name}: no Unicode cmap`);

  const scale = 1000 / unitsPerEm;
  return {
    name,
    file: file.bytes,
    deflated: file.deflated,
    length1: data.length,
    unitsPerEm,
    ascent: Math.round(ascent * scale),
    descent: Math.round(descent * scale),
    capHeight: Math.round(capHeight * scale),
    bbox: bbox.map((v) => Math.round(v * scale)) as [number, number, number, number],
    italicAngle,
    gid: (cp) => map.get(cp) ?? 0,
    width: (g) => Math.round((advances[g] ?? 0) * scale),
  };
}

/** Hex glyph ids for a line (NFC first: "ệ" is one precomposed glyph), and the used glyphs → code points for ToUnicode. */
export function glyphHex(line: string, f: UFont, used: Map<number, number>): string {
  let out = '';
  for (const ch of line.normalize('NFC')) {
    const cp = ch.codePointAt(0)!;
    let g = f.gid(cp);
    if (!g && cp >= 0x20) g = f.gid(0x3f); // "?" for a character the font lacks
    if (!used.has(g)) used.set(g, cp);
    out += g.toString(16).padStart(4, '0');
  }
  return out;
}

/** The PDF objects of an embedded font: Type0 dictionary and what it refers to. `add` appends an object and returns its number. */
export function fontObjects(f: UFont, used: Map<number, number>, add: (o: string | Uint8Array[]) => number, bytes: (s: string) => Uint8Array): number {
  const file = add([bytes(`<< /Length ${f.file.length} /Length1 ${f.length1}${f.deflated ? ' /Filter /FlateDecode' : ''} >>\nstream\n`), f.file, bytes('\nendstream')]);
  const desc = add(
    `<< /Type /FontDescriptor /FontName /${f.name} /Flags 32 /FontBBox [${f.bbox.join(' ')}] /ItalicAngle ${f.italicAngle} /Ascent ${f.ascent} /Descent ${f.descent} /CapHeight ${f.capHeight} /StemV 80 /FontFile2 ${file} 0 R >>`,
  );
  const gids = [...used.keys()].sort((a, b) => a - b);
  const w = gids.map((g) => `${g} [${f.width(g)}]`).join(' ');
  const cid = add(
    `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${f.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /DW 1000 /W [${w}] /CIDToGIDMap /Identity >>`,
  );
  // ToUnicode: copy and search in PDF viewers give the real text back
  const hex = (n: number) => n.toString(16).padStart(4, '0');
  const utf16 = (cp: number) => (cp > 0xffff ? hex(0xd800 + ((cp - 0x10000) >> 10)) + hex(0xdc00 + ((cp - 0x10000) & 0x3ff)) : hex(cp));
  let cmap = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
  for (let i = 0; i < gids.length; i += 100) {
    const chunk = gids.slice(i, i + 100);
    cmap += `${chunk.length} beginbfchar\n${chunk.map((g) => `<${hex(g)}> <${utf16(used.get(g)!)}>`).join('\n')}\nendbfchar\n`;
  }
  cmap += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
  const cmapBytes = bytes(cmap);
  const tu = add([bytes(`<< /Length ${cmapBytes.length} >>\nstream\n`), cmapBytes, bytes('\nendstream')]);
  return add(`<< /Type /Font /Subtype /Type0 /BaseFont /${f.name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${tu} 0 R >>`);
}
