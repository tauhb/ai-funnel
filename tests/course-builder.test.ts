import { describe, expect, it } from 'vitest';
import { canStep, courseMeta, dripLabel, lessonKind, moveLessonTo, moveModuleTo, reorderBody, stepLesson, type BModule } from '../web/src/shell2/course-builder-model';

const l = (id: string, module_id: string, extra: object = {}) => ({ id, module_id, title: id, video_url: '', duration_min: 0, drip_days: 0, published: 1, ...extra });
const mods = (): BModule[] => [
  { id: 'm1', title: 'Khởi động', drip_days: 0, published: 1, lessons: [l('a', 'm1'), l('b', 'm1')] },
  { id: 'm2', title: 'Trang bán', drip_days: 7, published: 1, lessons: [l('c', 'm2')] },
];
const ids = (m: BModule[]) => m.map((x) => `${x.id}:${x.lessons.map((y) => y.id).join('')}`).join(' ');

describe('course builder model', () => {
  it('drags a lesson into another chapter at a position', () => {
    const r = moveLessonTo(mods(), 'a', 'm2', 1);
    expect(ids(r)).toBe('m1:b m2:ca');
    expect(r[1].lessons[1].module_id).toBe('m2');
  });
  it('drags a lesson within its chapter and leaves the input alone', () => {
    const before = mods();
    expect(ids(moveLessonTo(before, 'b', 'm1', 0))).toBe('m1:ba m2:c');
    expect(ids(before)).toBe('m1:ab m2:c');
  });
  it('drags a chapter', () => expect(ids(moveModuleTo(mods(), 'm2', 0))).toBe('m2:c m1:ab'));
  it('steps across chapter borders, not past the ends', () => {
    expect(ids(stepLesson(mods(), 'b', 1))).toBe('m1:a m2:bc');
    expect(ids(stepLesson(mods(), 'c', -1))).toBe('m1:abc m2:');
    expect(canStep(mods(), 'a', -1)).toBe(false);
    expect(canStep(mods(), 'c', 1)).toBe(false);
  });
  it('tells the kind of a lesson', () => {
    expect(lessonKind(l('a', 'm1', { video_url: 'https://youtu.be/x' }), new Set())).toBe('video');
    expect(lessonKind(l('a', 'm1', { video_id: 'v1' }), new Set())).toBe('video');
    expect(lessonKind(l('a', 'm1'), new Set())).toBe('text');
    expect(lessonKind(l('a', 'm1', { video_url: 'x' }), new Set(['a']))).toBe('quiz');
  });
  it('builds the reorder body and short Vietnamese labels', () => {
    expect(reorderBody(mods())).toEqual({ modules: [{ id: 'm1', lessons: ['a', 'b'] }, { id: 'm2', lessons: ['c'] }] });
    expect(courseMeta(10, 116)).toBe('10 bài · 1 giờ 56 phút');
    expect(courseMeta(1, 0)).toBe('1 bài');
    expect(dripLabel(7)).toBe('từ ngày 7');
    expect(dripLabel(0)).toBe('');
  });
});
