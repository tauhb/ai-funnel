import { deflateSync } from 'node:zlib';
import { parseTtf, setUnicodeFonts } from '../services/pdf-ufont.js';
import { viActive } from './vi.js';

/**
 * AI Funnel: Vietnamese in PDFs (invoices, dunning letters, certificates, wiki, canvas). The PDF base fonts cannot print
 * ă, ơ, ệ …; for a Vietnamese instance the writer embeds Be Vietnam Pro (SIL OFL 1.1, server/services/pdf-fonts/) instead.
 * Loaded lazily the first time it is installed; `force` for tests.
 */
let done = false;
export async function installPdfFonts(force = false): Promise<void> {
  if (done || (!force && !viActive())) return;
  done = true;
  const [{ default: reg }, { default: bold }] = await Promise.all([import('../services/pdf-fonts/be-vietnam-pro-regular.js'), import('../services/pdf-fonts/be-vietnam-pro-bold.js')]);
  const load = (b64: string, name: string) => {
    const raw = Buffer.from(b64, 'base64');
    return parseTtf(new Uint8Array(raw.buffer, raw.byteOffset, raw.length), name, { bytes: deflateSync(raw), deflated: true });
  };
  setUnicodeFonts({ regular: load(reg, 'BeVietnamPro-Regular'), bold: load(bold, 'BeVietnamPro-Bold') });
}
