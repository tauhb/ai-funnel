import { describe, expect, it } from 'vitest';
import { byDay, needsImage, pctChange, previewKind, sendGroups, shiftAnchor, slotFor, stateCounts, textFor, tooLong, viewDays, viewTitle, weekStart, type Channel, type Post } from '../web/src/shell2/social-model';

const post = (id: string, at: string, state = 'QUEUE'): Post => ({ id, content: id, publishDate: at, state });

describe('social planner: calendar', () => {
  it('starts weeks on Monday and builds week, month and list views', () => {
    expect(weekStart(new Date(2026, 11, 6)).getDate()).toBe(30); // Sunday 6/12 → Monday 30/11
    const week = viewDays('week', new Date(2026, 11, 9));
    expect(week.map((d) => d.getDate())).toEqual([7, 8, 9, 10, 11, 12, 13]);
    const month = viewDays('month', new Date(2026, 11, 20));
    expect(month).toHaveLength(42);
    expect([month[0].getMonth(), month[0].getDate()]).toEqual([10, 30]);
    expect(viewDays('list', new Date(2026, 1, 3))).toHaveLength(28);
  });

  it('moves by a week or a month and names the period', () => {
    expect(shiftAnchor('week', new Date(2026, 11, 30), 1).getDate()).toBe(6);
    expect(shiftAnchor('month', new Date(2026, 11, 30), 1).getMonth()).toBe(0);
    expect(viewTitle('month', new Date(2026, 11, 1))).toBe('Tháng 12, 2026');
    expect(viewTitle('week', new Date(2026, 11, 9))).toBe('07 – 13/12/2026');
    expect(viewTitle('week', new Date(2026, 11, 31))).toBe('28/12 – 03/01/2027');
  });

  it('groups posts by day in time order and counts states', () => {
    const posts = [post('b', new Date(2026, 11, 8, 17).toISOString()), post('a', new Date(2026, 11, 8, 9).toISOString(), 'PUBLISHED'), post('c', new Date(2026, 11, 9, 9).toISOString(), 'ERROR')];
    const m = byDay(posts);
    expect(m.get('2026-12-08')!.map((p) => p.id)).toEqual(['a', 'b']);
    expect(stateCounts(posts)).toMatchObject({ QUEUE: 1, PUBLISHED: 1, ERROR: 1, DRAFT: 0 });
  });

  it('suggests 10:00 on a future day, an hour from now today, nothing in the past', () => {
    const now = new Date(2026, 11, 6, 14, 20);
    expect(slotFor(new Date(2026, 11, 5), now)).toBeNull();
    expect(slotFor(new Date(2026, 11, 8), now)!.getHours()).toBe(10);
    const today = slotFor(new Date(2026, 11, 6), now)!;
    expect([today.getHours(), today.getMinutes()]).toEqual([15, 0]);
  });
});

describe('social planner: composer', () => {
  const ch = (id: string, identifier: string, limit: number): Channel => ({ id, name: id, identifier, limit, supported: true });
  it('gives each channel its own text or the shared one and groups equal texts into one post', () => {
    const own = { ig: 'Riêng cho Instagram' };
    expect(textFor('fb', 'Chung', own)).toBe('Chung');
    expect(textFor('ig', 'Chung', own)).toBe('Riêng cho Instagram');
    expect(sendGroups(['fb', 'li', 'ig'], 'Chung', own)).toEqual([
      { content: 'Chung', integration_ids: ['fb', 'li'] },
      { content: 'Riêng cho Instagram', integration_ids: ['ig'] },
    ]);
    expect(sendGroups(['fb'], '  ', {})).toEqual([]);
  });

  it('checks the length per channel', () => {
    const long = 'x'.repeat(300);
    expect(tooLong([ch('x', 'x', 280), ch('fb', 'facebook', 63206)], long, {}).map(([c]) => c.id)).toEqual(['x']);
    expect(tooLong([ch('x', 'x', 280)], long, { x: 'ngắn' })).toEqual([]);
  });

  it('draws the right preview and knows Instagram needs a picture', () => {
    expect(previewKind('facebook')).toBe('feed');
    expect(previewKind('instagram-standalone')).toBe('photo');
    expect(previewKind('tiktok')).toBe('video');
    expect(previewKind('threads')).toBe('short');
    expect(needsImage('instagram')).toBe(true);
    expect(needsImage('facebook')).toBe(false);
    expect(pctChange(12.345)).toBe('+12,3%');
    expect(pctChange('x')).toBe('');
  });
});
