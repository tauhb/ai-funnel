/**
 * Pure helpers of the course builder (CourseBuilder.tsx): moving lessons and chapters (drag & drop and the ↑ ↓ buttons),
 * the kind of a lesson, the numbers on a course card. No React, so tests/course-builder.test.ts can check them.
 */

export type BLesson = { id: string; module_id: string; title: string; video_url: string; video_id?: string | null; duration_min: number; drip_days: number; published: number };
export type BModule<L extends BLesson = BLesson> = { id: string; title: string; drip_days: number; published: number; lessons: L[] };

const copy = <L extends BLesson>(mods: BModule<L>[]) => mods.map((m) => ({ ...m, lessons: [...m.lessons] }));

/** Puts a lesson into chapter `toModule` at `toIndex` (index in the list without the lesson). Unchanged when not found. */
export function moveLessonTo<L extends BLesson>(mods: BModule<L>[], lessonId: string, toModule: string, toIndex: number): BModule<L>[] {
  const a = copy(mods);
  const from = a.find((m) => m.lessons.some((l) => l.id === lessonId));
  const to = a.find((m) => m.id === toModule);
  if (!from || !to) return mods;
  const lesson = from.lessons.splice(
    from.lessons.findIndex((l) => l.id === lessonId),
    1,
  )[0];
  to.lessons.splice(Math.max(0, Math.min(toIndex, to.lessons.length)), 0, { ...lesson, module_id: to.id });
  return a;
}

/** Puts a chapter at `toIndex` (index in the list without it). */
export function moveModuleTo<L extends BLesson>(mods: BModule<L>[], moduleId: string, toIndex: number): BModule<L>[] {
  const i = mods.findIndex((m) => m.id === moduleId);
  if (i < 0) return mods;
  const a = [...mods];
  const [m] = a.splice(i, 1);
  a.splice(Math.max(0, Math.min(toIndex, a.length)), 0, m);
  return a;
}

/** One step up or down; at the edge of a chapter the lesson moves into the chapter next to it. */
export function stepLesson<L extends BLesson>(mods: BModule<L>[], lessonId: string, dir: -1 | 1): BModule<L>[] {
  const mi = mods.findIndex((m) => m.lessons.some((l) => l.id === lessonId));
  if (mi < 0) return mods;
  const li = mods[mi].lessons.findIndex((l) => l.id === lessonId);
  const n = mods[mi].lessons.length;
  if (li + dir >= 0 && li + dir < n) return moveLessonTo(mods, lessonId, mods[mi].id, li + dir);
  if (dir < 0 && mi > 0) return moveLessonTo(mods, lessonId, mods[mi - 1].id, mods[mi - 1].lessons.length);
  if (dir > 0 && mi < mods.length - 1) return moveLessonTo(mods, lessonId, mods[mi + 1].id, 0);
  return mods;
}

/** Can the lesson move one step in that direction? */
export function canStep(mods: BModule[], lessonId: string, dir: -1 | 1): boolean {
  return stepLesson(mods, lessonId, dir) !== mods;
}

export type LessonKind = 'video' | 'text' | 'quiz';
export const lessonKind = (l: Pick<BLesson, 'id' | 'video_url' | 'video_id'>, quizLessons: ReadonlySet<string>): LessonKind => (quizLessons.has(l.id) ? 'quiz' : l.video_url || l.video_id ? 'video' : 'text');

/** The body of POST /api/courses/:id/reorder. */
export const reorderBody = (mods: BModule[]) => ({ modules: mods.map((m) => ({ id: m.id, lessons: m.lessons.map((l) => l.id) })) });

/** "10 bài · 1 giờ 56 phút" */
export function courseMeta(lessons: number, minutes: number): string {
  const time = minutes >= 60 ? `${Math.floor(minutes / 60)} giờ${minutes % 60 ? ` ${minutes % 60} phút` : ''}` : minutes ? `${minutes} phút` : '';
  return [`${lessons} bài`, time].filter(Boolean).join(' · ');
}

/** "từ ngày 7" for a drip of 7 days, '' for at once. */
export const dripLabel = (days: number) => (days > 0 ? `từ ngày ${days}` : '');
