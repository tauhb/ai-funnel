import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SET_GROUPS, findSetting, searchSettings2, settingsMenu } from '../web/src/shell2/settings-model';

/** Cài đặt of shell v2: every section has its place in the six groups. */
const src = readFileSync(join(__dirname, '../web/src/pages/Settings.tsx'), 'utf8');
const TABS = [...src.slice(src.indexOf('const tabs: [string, string][]')).matchAll(/\['([a-z-]+)', (?:t\(|cloud)/g)].map((m) => m[1]).concat('ai-knowledge', 'ai-bot', 'ai-usage', 'ai-intro', 'ai-models'); // the tabs only shell v2 has (AI_TABS)

describe('settings menu', () => {
  it('holds every section once', () => {
    const keys = SET_GROUPS.flatMap((g) => g.items.flatMap((i) => [...(i.tabs?.map((t) => t.key) ?? [i.key]), ...(i.also ?? [])]));
    expect(SET_GROUPS).toHaveLength(6);
    expect(new Set(keys).size).toBe(keys.length);
    expect(TABS.length).toBeGreaterThan(25);
    expect(TABS.filter((k) => !keys.includes(k))).toEqual([]);
    expect(keys.filter((k) => !TABS.includes(k))).toEqual(['trash']);
  });
  it('shows what the login has', () => {
    const menu = settingsMenu(['company', 'account']);
    expect(menu.map((g) => g.key)).toEqual(['business', 'team']);
    expect(findSetting(menu, 'account')?.group.key).toBe('team');
    expect(findSetting(menu, 'team')).toBeNull();
    expect(settingsMenu([], ['trash'])[0].items[0].key).toBe('trash');
  });
  it('keeps the merged AI sections reachable under their old addresses', () => {
    const menu = settingsMenu(TABS);
    expect(menu.find((g) => g.key === 'ai')!.items.map((i) => i.label)).toEqual(['Trợ lý AI', 'Kết nối AI', 'Công cụ AI']);
    for (const [k, item] of [['memory', 'ai'], ['ai-consent', 'ai'], ['voice', 'ai-providers']]) expect(findSetting(menu, k)?.item.key).toBe(item);
    for (const i of menu.flatMap((g) => g.items)) if (i.tabs) expect(i.tabs[0].key).toBe(i.key);
    expect(searchSettings2(menu, 'giong noi').map((i) => i.key)).toContain('voice');
  });
  it('finds with and without accents', () => {
    const menu = settingsMenu(TABS);
    expect(searchSettings2(menu, 'vietqr').map((i) => i.key)).toEqual(['stripe']);
    expect(searchSettings2(menu, 'ma so thue').map((i) => i.key)).toEqual(['billing']);
    expect(searchSettings2(menu, 'đánh').map((i) => i.key)).toContain('reviews');
    expect(searchSettings2(menu, '  ')).toEqual([]);
  });
});
