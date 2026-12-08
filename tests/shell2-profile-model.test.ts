import { describe, expect, it } from 'vitest';
import { changed, dayYear, followText, initials, inDays, shortDate, subLine, when } from '../web/src/shell2/profile-model';

const NOW = new Date('2026-12-05T10:00:00');

describe('contact profile helpers (shell v2)', () => {
  it('dates read dd/mm, the year only when it differs', () => {
    expect(shortDate('2026-12-07', NOW)).toBe('07/12');
    expect(shortDate('2027-01-05', NOW)).toBe('05/01/27');
    expect(shortDate(null, NOW)).toBe('');
    expect(dayYear('2026-11-28T21:30:00')).toBe('28/11/26');
    expect(inDays(3, NOW)).toBe('2026-12-08');
    expect(inDays(30, NOW)).toBe('2027-01-04');
    expect(when('2026-12-05T09:12:00', NOW)).toBe('Hôm nay 09:12');
    expect(when('2026-12-03T16:40:00', NOW)).toBe('03/12 16:40');
  });

  it('follow-up strip says what is set', () => {
    expect(followText(null, NOW).on).toBe(false);
    expect(followText({ due_at: null }, NOW).title).toBe('Theo dõi lại');
    expect(followText({ due_at: '2026-12-12', note: '' }, NOW).title).toBe('Đã hoãn đến 12/12');
    expect(followText({ due_at: '2026-12-05', note: 'Gọi lại' }, NOW)).toEqual({ title: 'Theo dõi lại hôm nay', sub: 'Gọi lại', on: true });
    expect(followText({ due_at: '2026-12-01T00:00:00.000Z' }, NOW).title).toBe('Quá hạn theo dõi · 01/12');
  });

  it('the list line shows the chosen fields that hold something', () => {
    const c = { company: 'Spa Hoa Sen', phone: '0903418275', email: '', source: 'manuell', source_label: 'Nhập tay', tags: ['a', 'b'], created_at: '2026-11-28T10:00:00' };
    expect(subLine(c, ['company', 'phone'], NOW)).toBe('Spa Hoa Sen · 0903418275');
    expect(subLine(c, ['email', 'source', 'tags', 'created'], NOW)).toBe('Nhập tay · a, b · Tạo 28/11');
  });

  it('avatar letters are the last two words', () => {
    expect(initials('Phạm Ngọc Mai')).toBe('NM');
    expect(initials('Mai')).toBe('M');
    expect(initials('')).toBe('?');
  });

  it('an edit sends only what changed', () => {
    const before = { first_name: 'Mai', source: 'manuell', custom: { loai_da: 'Da khô' } };
    expect(changed(before, { first_name: 'Mai', source: 'manuell', custom: { loai_da: 'Da khô' } })).toEqual({});
    expect(changed(before, { first_name: 'Mây', source: 'manuell', custom: { loai_da: 'Da dầu', x: '' } })).toEqual({ first_name: 'Mây', custom: { loai_da: 'Da dầu' } });
  });
});
