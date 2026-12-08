import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { captionOf, clock, isUrl, limitOf, rangeText, stageText, stateOf, summary, tagsText, tomorrowTen } from '../web/src/shell2/video-model';

/** Video Studio of shell v2 (web/src/shell2/VideoHome.tsx): the pure parts and the route. */

describe('video studio v2 model', () => {
  it('folds the server states into đang xử lý / sẵn sàng / đã đăng', () => {
    expect(stateOf({ status: 'processing', planned_count: 0 })[0]).toBe('Đang xử lý');
    expect(stateOf({ status: 'uploading', planned_count: 0 })[0]).toBe('Đang xử lý');
    expect(stateOf({ status: 'completed', planned_count: 0 })).toEqual(['Sẵn sàng', 'ok']);
    expect(stateOf({ status: 'completed', planned_count: 2 })[0]).toBe('Đã đăng');
    expect(stateOf({ status: 'confirm', planned_count: 0 })[0]).toBe('Cần xác nhận');
    expect(stateOf({ status: 'failed', planned_count: 0 })[1]).toBe('bad');
  });

  it('shows the German stages of the server in Vietnamese', () => {
    expect(stageText('Clips werden geschnitten (2/4)')).toBe('Đang cắt clip (2/4)');
    expect(stageText('In der Warteschlange')).toBe('Trong hàng đợi');
    expect(stageText('KI sucht die besten Momente')).toBe('AI đang tìm khoảnh khắc hay nhất');
    expect(stageText('Fertig')).toBe('Xong');
    expect(stageText('etwas Neues')).toBe('etwas Neues');
  });

  it('writes the time range of a clip in the long video', () => {
    expect(clock(95)).toBe('01:35');
    expect(clock(3723)).toBe('1:02:03');
    expect(rangeText({ start_s: 95, end_s: 123, duration: 28 })).toBe('01:35 – 02:03 · 28 giây');
    expect(rangeText({ start_s: null, end_s: null, duration: 31.6 })).toBe('32 giây');
    expect(rangeText({ start_s: null, end_s: null, duration: null })).toBe('—');
  });

  it('builds the status line, the caption and the hashtags', () => {
    expect(summary([{ status: 'processing', clips_count: 0, planned_count: 0 }, { status: 'completed', clips_count: 4, planned_count: 1 }])).toBe('2 video · 1 đang xử lý · 3 clip chưa lên lịch');
    expect(summary([])).toBe('0 video');
    expect(captionOf({ description: 'Ba câu chốt đơn', title: 'T', hashtags: ['#webinar'] })).toBe('Ba câu chốt đơn\n\n#webinar');
    expect(captionOf({ description: '', title: 'Tiêu đề', hashtags: [] })).toBe('Tiêu đề');
    expect(tagsText('webinar, #chotdon  ##ban_hang')).toBe('#webinar #chotdon #ban_hang');
    expect(isUrl(' https://youtu.be/abc ')).toBe(true);
    expect(isUrl('youtu.be/abc')).toBe(false);
  });

  it('uses the strictest character limit of the chosen channels and tomorrow 10:00 by default', () => {
    expect(limitOf([{ limit: 2200, label: 'Instagram' }, { limit: 280, label: 'X' }, {}])).toEqual({ limit: 280, label: 'X' });
    expect(limitOf([]).limit).toBe(Infinity);
    expect(tomorrowTen(new Date(2026, 11, 7, 15, 30))).toBe('2026-12-08T10:00');
  });

  it('the route keeps the classic page under ?view=full and adds nothing static to main.tsx', () => {
    const main = readFileSync('web/src/main.tsx', 'utf8');
    expect(main).toContain("lazyPages(() => import('./shell2/VideoRoute'), 'VideoStudio')");
    expect(main).not.toContain("import('./pages/VideoStudio')");
    const route = readFileSync('web/src/shell2/VideoRoute.tsx', 'utf8');
    expect(route).toContain("get('view') !== 'full'");
    const home = readFileSync('web/src/shell2/VideoHome.tsx', 'utf8');
    expect(home).not.toMatch(/^import .* from '\.\.\/pages\//m);
  });
});
