import { describe, expect, it } from 'vitest';
import { DEFAULT_SCHEDULE } from '../server/services/webinar-schedule';
import { defaultSettings, publishProblems } from '../server/services/webinar-model';
import { STEPS, checklist, isStep, missing, publishReason, stepDone } from '../web/src/shell2/webinar-steps-model';

/** The webinar editor as steps (web/src/shell2/WebinarSteps.tsx): what the "Để xuất bản" panel and the step check marks say. */

const blank = () => ({ title: 'Bí quyết chốt đơn', description: '', video: { type: 'none' }, duration_s: 0, schedule: structuredClone(DEFAULT_SCHEDULE), settings: defaultSettings() });

describe('webinar steps', () => {
  it('lists what blocks publishing, exactly where the server would refuse', () => {
    const f: any = blank();
    expect(missing(f).map((i) => i.key)).toEqual(['video', 'duration', 'schedule']);
    expect(missing(f).length).toBe(publishProblems(f).length);
    f.video = { type: 'youtube', id: 'abc' };
    f.duration_s = 2700;
    expect(missing(f).map((i) => i.key)).toEqual(['schedule']);
    expect(publishReason(f)).toBe('Còn thiếu: ít nhất một lịch chiếu');
    f.schedule.ondemand.enabled = true;
    expect(missing(f)).toEqual([]);
    expect(publishProblems(f)).toEqual([]);
    expect(publishReason(f)).toBe('');
  });

  it('every item points at a step of the bar', () => {
    const f: any = blank();
    f.settings.offer.enabled = true;
    for (const i of checklist(f)) expect(STEPS.some((s) => s.key === i.step)).toBe(true);
    expect(checklist(f).find((i) => i.key === 'offer-target')?.ok).toBe(false);
    f.settings.offer.target = { type: 'product', product_id: 'p1' };
    expect(checklist(f).find((i) => i.key === 'offer-target')?.ok).toBe(true);
  });

  it('a step is done when all its items are', () => {
    const f: any = blank();
    expect(stepDone(f, 'basics')).toBe(false);
    expect(stepDone(f, 'schedule')).toBe(false);
    f.video = { type: 'url', url: 'https://x.test/a.mp4' };
    f.duration_s = 60;
    f.schedule.dates = ['2027-01-10T19:00'];
    expect(stepDone(f, 'basics')).toBe(true);
    expect(stepDone(f, 'schedule')).toBe(true);
    expect(stepDone(f, 'registration')).toBe(false); // no description yet
    f.description = 'Buổi chia sẻ 45 phút';
    expect(stepDone(f, 'registration')).toBe(true);
    f.settings.reminders.items = f.settings.reminders.items.map((r: any) => ({ ...r, email: false, sms: false }));
    expect(stepDone(f, 'reminders')).toBe(false);
  });

  it('old tab links stay valid', () => {
    for (const k of ['basics', 'schedule', 'registration', 'room', 'reminders', 'stats']) expect(isStep(k)).toBe(true);
    expect(isStep('nope')).toBe(false);
    expect(isStep(undefined)).toBe(false);
  });
});
