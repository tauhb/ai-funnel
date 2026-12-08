import { describe, expect, it } from 'vitest';
import { accessShort, authorOf, channelGroups, feedQuery, homeSummary, NO_FEED_FILTER, plain, since } from '../web/src/shell2/community-model';

describe('Cộng đồng v2 – model', () => {
  it('groups channels by category, the unnamed one first', () => {
    const g = channelGroups([
      { id: 'a', name: 'Hỏi đáp', category: 'Học tập' },
      { id: 'b', name: 'Chung', category: '' },
      { id: 'c', name: 'Khoe kết quả', category: 'Học tập' },
    ]);
    expect(g.map((x) => x.category)).toEqual(['', 'Học tập']);
    expect(g[1].channels.map((c) => c.id)).toEqual(['a', 'c']);
  });

  it('builds the feed query; reported posts are filtered in the browser', () => {
    expect(feedQuery(NO_FEED_FILTER)).toBe('limit=100');
    expect(feedQuery({ channel: 'x', view: 'hidden', q: ' zalo ' })).toBe('channel_id=x&status=hidden&q=zalo&limit=100');
    expect(feedQuery({ channel: '', view: 'reported', q: '' })).toBe('limit=100');
  });

  it('reads markdown as plain text', () => {
    expect(plain('**Zalo OA** và [ZNS](https://x.vn)\n\n# Hết')).toBe('Zalo OA và ZNS Hết');
  });

  it('names the author: the contact name, or the team', () => {
    expect(authorOf({ by_team: true, author_name: 'Thầy Đức' })).toBe('Thầy Đức');
    expect(authorOf({ contact: { name: 'Nguyễn Thị Lan' }, author_name: 'Lan' })).toBe('Nguyễn Thị Lan');
    expect(authorOf({ author_name: '' })).toBe('Thành viên');
  });

  it('says how long ago in Vietnamese', () => {
    const now = new Date('2026-12-06T12:00:00Z').getTime();
    expect(since('2026-12-06T11:59:40Z', now)).toBe('vừa xong');
    expect(since('2026-12-06T11:15:00Z', now)).toBe('45 phút');
    expect(since('2026-12-06T07:00:00Z', now)).toBe('5 giờ');
    expect(since('2026-12-05T10:00:00Z', now)).toBe('hôm qua');
    expect(since('2026-12-02T10:00:00Z', now)).toBe('4 ngày');
    expect(since(null, now)).toBe('—');
  });

  it('sums active groups for the home line and words the access', () => {
    expect(homeSummary([])).toBe('Chưa có nhóm nào');
    expect(homeSummary([{ members: 17, posts_week: 9, status: 'active' }, { members: 5, posts_week: 3, status: 'archived' }])).toBe('2 nhóm · 17 thành viên · 9 bài trong 7 ngày');
    expect(accessShort({ mode: 'courses', course_ids: ['k1'] }, () => 'Bán hàng qua Zalo')).toBe('Học viên: Bán hàng qua Zalo');
    expect(accessShort({ mode: 'join' }, () => undefined)).toBe('Tham gia qua trang cộng đồng');
  });
});
