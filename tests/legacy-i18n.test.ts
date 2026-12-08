import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** AI Funnel: the legacy dictionaries (web/src/i18n/legacy.ts) – German → Vietnamese for screens not wrapped in t() yet. */
const tokens = (s: string) => [...s.matchAll(/\{\{[^}|]*(?:\|[^}]*)?\}\}|\{\w+\}/g)].map((m) => m[0].replace(/\|[^}]*/, "")).sort();
describe.each(['vi-web', 'vi-server'])('legacy dictionary %s', (name) => {
  const dict = JSON.parse(readFileSync(`web/src/i18n/legacy/${name}.json`, 'utf8')) as Record<string, string>;
  it('is a flat map of non-empty strings', () => {
    for (const [k, v] of Object.entries(dict)) expect(typeof v === 'string' && v.trim().length > 0, k).toBe(true);
  });
  it('keeps every placeholder of the German text', () => {
    const bad = Object.entries(dict).filter(([k, v]) => tokens(k).join(' ') !== tokens(v).join(' '));
    expect(bad.slice(0, 10)).toEqual([]);
  });
});
