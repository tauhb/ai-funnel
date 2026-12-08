import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The new frame (web/src/shell2) takes its whole look from Cài đặt → Giao diện: theme, accent, light/dark, font size, typeface.
 * So no colour and no type size is written there as a fixed value – only the theme's variables (--panel, --text, --brand …)
 * and what is mixed from them (color-mix, oklch(from var(--brand) …)). A screen that needs a new shade derives it the same way.
 */
const DIR = join(__dirname, '../web/src/shell2');
const files = readdirSync(DIR).filter((f) => /\.(css|tsx?)$/.test(f));

const offences = (src: string, css: boolean) => {
  const out: string[] = [];
  src.split('\n').forEach((line, i) => {
    const code = line.replace(/\/\*.*?\*\/|^\s*(\*|\/\/).*$/g, '');
    if (/#[0-9a-f]{3,8}\b(?![-\w])/i.test(code) && (css || /['"`][^'"`]*#[0-9a-f]{3,8}\b/i.test(code))) out.push(`${i + 1}: colour ${code.trim()}`);
    if (/\b(rgba?|hsla?)\(/.test(code)) out.push(`${i + 1}: colour ${code.trim()}`);
    if (css && /font-size:\s*[\d.]+px/.test(code)) out.push(`${i + 1}: type size ${code.trim()}`);
    if (!css && /fontSize:\s*['"]?\d/.test(code)) out.push(`${i + 1}: type size ${code.trim()}`);
  });
  return out;
};

describe('shell v2 follows the chosen look', () => {
  it.each(files)('%s has no fixed colour or type size', (f) => {
    expect(offences(readFileSync(join(DIR, f), 'utf8'), f.endsWith('.css'))).toEqual([]);
  });
});
