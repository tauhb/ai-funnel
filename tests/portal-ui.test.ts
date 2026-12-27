import { describe, expect, it } from 'vitest';
import { brandCss, contrast, lessonStrip } from '../server/services/portal-ui.js';

/** The member area's colours follow the shop's brand colour and must stay readable with any of them. */
describe('member area look', () => {
  it('keeps text readable with a pale, a bright and a dark brand colour', () => {
    for (const brand of ['#2563eb', '#fde047', '#f97316', '#111827', '#ffffff', '#000000']) {
      const css = brandCss(brand);
      const [light, dark] = [...css.matchAll(/--soft:(#\w{6});--t2:#\w{6};--bi:(#\w{6})/g)];
      for (const [, soft, text] of [light, dark]) expect(contrast(text, soft), brand).toBeGreaterThanOrEqual(4.5);
      const on = css.match(/--on:(#\w+)/)![1];
      expect(contrast(on === '#fff' ? '#ffffff' : on, brand), brand).toBeGreaterThanOrEqual(3);
    }
  });

  it('draws one mark per lesson and a plain bar for a long course', () => {
    const strip = lessonStrip([['d', 'n'], [], ['l']], '1 von 3');
    expect(strip.match(/<i /g)).toHaveLength(3);
    expect(strip.match(/<span /g)).toHaveLength(2);
    expect(lessonStrip([[...Array(20).fill('d'), ...Array(30).fill('')]], 'x')).toContain('width:40%');
  });
});
