import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { id as newId } from '../server/core/util.js';
import { fillTemplate, filterFeed, googleToFeed, itemsToFeed, mergeFeed, NO_FILTER, oneDec, ownToFeed, skipWord, sourcesOf, summarize, templateText } from '../web/src/shell2/reviews-model';

/** Đánh giá of shell v2: the feed model (shell2/reviews-model.ts) and the routes it added to modules/reputation.ts. */

const ago = (d: number) => new Date(Date.now() - d * 864e5).toISOString();

describe('review feed model', () => {
  const own = ownToFeed([
    { id: 'o1', rating: 5, comment: 'Tốt', contact_id: 'c1', name: 'Nguyễn Thị Lan', responded_at: ago(2), created_at: ago(3), public: 1, channel: 'sms', reply_text: '' },
    { id: 'o2', rating: null, contact_id: 'c2', name: 'Trần Minh Quân', created_at: ago(1) },
    { id: 'o3', rating: 2, comment: 'Chờ lâu', contact_id: null, name: '', responded_at: ago(40), created_at: ago(41), reply_text: 'Xin lỗi' },
  ]);
  const google = googleToFeed({
    business: { ready: true },
    reviews: [
      { id: 'g1', rating: 4, text: 'Ngon', author: 'Ngô Linh', contact_name: '', review_key: 'accounts/1/locations/2/reviews/3', published_at: ago(5), link: 'https://g' },
      { id: 'g2', rating: 1, text: 'Trễ', author: 'Lý Duyên', contact_id: 'c9', contact_name: 'Lý Mỹ Duyên', review_key: 'places/x', published_at: ago(45), reply_draft: 'Nháp', reply_draft_source: 'ai' },
    ],
  });
  const items = itemsToFeed([{ id: 'i1', source: 'facebook', platform: 'Facebook', rating: null, recommend: true, text: 'Đề xuất', author: 'Châu Trâm', can_reply: false, reply_link: 'https://fb', published_at: ago(10) }]);
  const all = mergeFeed(own, google, items);

  it('turns the three stores into one feed, newest first, pending requests left out', () => {
    expect(all.map((r) => r.key)).toEqual(['own:o1', 'google:g1', 'item:i1', 'own:o3', 'google:g2']);
    expect(all.find((r) => r.key === 'item:i1')).toMatchObject({ rating: 5, direct: false, replyLink: 'https://fb', sourceLabel: 'Facebook' });
  });
  it('replies here only where it can: own with a customer, Google through the business profile, platforms with an API', () => {
    const by = Object.fromEntries(all.map((r) => [r.key, r.direct]));
    expect(by).toMatchObject({ 'own:o1': true, 'own:o3': false, 'google:g1': true, 'google:g2': false, 'item:i1': false });
  });
  it('shows the linked customer read by contactName, else the author', () => {
    expect(all.find((r) => r.key === 'google:g2')!.author).toBe('Lý Mỹ Duyên');
    expect(all.find((r) => r.key === 'google:g1')!.author).toBe('Ngô Linh');
  });
  it('filters by source, stars and "chưa trả lời"', () => {
    expect(filterFeed(all, { ...NO_FILTER, source: 'google' }).map((r) => r.id)).toEqual(['g1', 'g2']);
    expect(filterFeed(all, { ...NO_FILTER, stars: 5 }).map((r) => r.id)).toEqual(['o1', 'i1']);
    expect(filterFeed(all, { ...NO_FILTER, open: true }).map((r) => r.id)).not.toContain('o3');
    expect(sourcesOf(all).map((s) => [s.id, s.n])).toEqual([
      ['google', 2],
      ['facebook', 1],
      ['own', 2],
    ]);
  });
  it('sums up average, count, open and the 30-day trend', () => {
    const s = summarize(all);
    expect(s).toMatchObject({ count: 5, open: 4, average: 3.4 });
    // last 30 days: 5, 4, 5 → 4.67; the 30 before: 2, 1 → 1.5
    expect(s.trend).toBe(3.2);
    expect(oneDec(4.6)).toBe('4,6');
  });
  it('turns templates into reply text with the name filled in', () => {
    expect(templateText({ body: '<p>Cảm ơn {{contact.first_name|bạn}}!</p><p>Hẹn gặp lại</p>', is_html: 1 })).toBe('Cảm ơn {{contact.first_name|bạn}}!\nHẹn gặp lại');
    expect(fillTemplate('Cảm ơn {{contact.first_name|bạn}}!', '')).toBe('Cảm ơn bạn!');
    expect(fillTemplate('Cảm ơn {{ contact.name }}!', 'chị Lan')).toBe('Cảm ơn chị Lan!');
    expect(skipWord('Schon in den letzten 90 Tagen gefragt')).toBe('đã được hỏi trong 90 ngày qua');
  });
});

describe('own reviews: names, preview, draft and reply', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let loc = '';
  let cid = '';
  let rid = '';
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
    loc = t.api.location;
    cid = (await t.api.post('/api/contacts', { first_name: 'Thị Lan', last_name: 'Nguyễn', email: 'lan@example.com' })).data.id;
    rid = newId();
    t.app.db.insert('review_requests', { id: rid, location_id: loc, contact_id: cid, token: newId(), channel: 'email', rating: 2, comment: 'Chờ lâu', public: 0, created_at: ago(2), responded_at: ago(1) });
  });
  afterAll(async () => t.close());

  it('lists the customer with the server-side name', async () => {
    const r = (await t.api.get('/api/reviews')).data;
    expect(r.requests.find((x: any) => x.id === rid).name).toBeTruthy();
  });
  it('previews the request text without storing a request', async () => {
    const before = t.app.db.get<{ n: number }>('SELECT COUNT(*) n FROM review_requests')!.n;
    const r = await t.api.post('/api/reviews/preview', { contact_id: cid });
    expect(r.status).toBe(200);
    expect(r.data.body).toContain('/r/');
    expect(t.app.db.get<{ n: number }>('SELECT COUNT(*) n FROM review_requests')!.n).toBe(before);
  });
  it('keeps a draft and sends the reply to the customer', async () => {
    expect((await t.api.patch(`/api/reviews/${rid}`, { reply_draft: 'Nháp' })).data.reply_draft).toBe('Nháp');
    const r = await t.api.post(`/api/reviews/${rid}/reply`, { text: 'Xin lỗi chị vì để chị chờ lâu.' });
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ reply_text: 'Xin lỗi chị vì để chị chờ lâu.', reply_draft: '' });
    const m = t.app.db.get<any>('SELECT * FROM messages WHERE contact_id = ? ORDER BY created_at DESC LIMIT 1', cid);
    expect(m.body).toContain('Xin lỗi chị');
  });
  it('refuses replies to requests not answered yet', async () => {
    const pending = newId();
    t.app.db.insert('review_requests', { id: pending, location_id: loc, contact_id: cid, token: newId(), channel: 'email', rating: null, comment: '', public: 0, created_at: ago(0) });
    expect((await t.api.post(`/api/reviews/${pending}/reply`, { text: 'x' })).status).toBe(404);
  });
});
