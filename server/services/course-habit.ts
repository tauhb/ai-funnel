import type { App } from '../core/app.js';
import { bad } from '../core/http.js';
import { addDaysYmd, weekdayKey, ymdInTz } from '../core/time.js';
import { id, now } from '../core/util.js';

/**
 * What keeps a member learning: the to-do list of a lesson (course_lessons.tasks, ticks per enrollment) and the days on which they
 * finished a lesson (course_learning_days → the streak, the week, the milestones). Days are calendar days of the sub-account's zone.
 */

// --- to-dos of a lesson --------------------------------------------------------------------------------------------------------
export interface LessonTask {
  id: string;
  title: string;
  /** The lesson can only be finished once this is ticked. */
  required: boolean;
}
export const TASKS_MAX = 20;

export function cleanTasks(input: unknown): LessonTask[] {
  if (!Array.isArray(input)) throw bad('Aufgabenliste: Liste erwartet');
  const seen = new Set<string>();
  return input
    .slice(0, TASKS_MAX)
    .map((x: any) => ({ id: /^[\w-]{4,40}$/.test(String(x?.id ?? '')) ? String(x.id) : id(10), title: String(x?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200), required: x?.required !== false }))
    .filter((x) => x.title && !seen.has(x.id) && seen.add(x.id));
}

export const tickedTasks = (app: App, enrollmentId: string, lessonId: string): Set<string> =>
  new Set(app.db.all<{ task_id: string }>('SELECT task_id FROM course_task_ticks WHERE enrollment_id = ? AND lesson_id = ?', enrollmentId, lessonId).map((r) => r.task_id));

export function tickTask(app: App, enrollmentId: string, lessonId: string, taskId: string, on: boolean): void {
  if (on) app.db.run('INSERT OR IGNORE INTO course_task_ticks (enrollment_id, lesson_id, task_id, done_at) VALUES (?, ?, ?, ?)', enrollmentId, lessonId, taskId, now());
  else app.db.run('DELETE FROM course_task_ticks WHERE enrollment_id = ? AND lesson_id = ? AND task_id = ?', enrollmentId, lessonId, taskId);
}

// --- learning days ---------------------------------------------------------------------------------------------------------------
const tzOf = (app: App, locationId: string) => app.location(locationId)?.timezone || 'UTC';

/** Called when a lesson is finished: today counts. Kept apart from the progress rows, so taking a lesson back or deleting it does not break a streak. */
export function recordLearningDay(app: App, locationId: string, contactId: string, at = new Date()): void {
  app.db.run('INSERT OR IGNORE INTO course_learning_days (location_id, contact_id, day) VALUES (?, ?, ?)', locationId, contactId, ymdInTz(at, tzOf(app, locationId)));
}

/** All days with a finished lesson, oldest first (progress from before this table existed counts too). */
export function learningDays(app: App, locationId: string, contactId: string): string[] {
  const tz = tzOf(app, locationId);
  const days = new Set(app.db.all<{ day: string }>('SELECT day FROM course_learning_days WHERE location_id = ? AND contact_id = ?', locationId, contactId).map((r) => r.day));
  for (const r of app.db.all<{ at: string }>(
    'SELECT cp.completed_at AS at FROM course_progress cp JOIN course_enrollments e ON e.id = cp.enrollment_id WHERE e.location_id = ? AND e.contact_id = ? AND cp.completed_at IS NOT NULL',
    locationId,
    contactId,
  ))
    days.add(ymdInTz(new Date(r.at), tz));
  return [...days].sort();
}

/** Days in a row up to today. A day that is still running does not break the streak: it counts from yesterday until midnight. */
export function streakOf(days: string[], today: string): { days: number; today: boolean } {
  const set = new Set(days);
  let d = set.has(today) ? today : addDaysYmd(today, -1);
  let n = 0;
  for (; set.has(d); d = addDaysYmd(d, -1)) n++;
  return { days: n, today: set.has(today) };
}

/** The day on which `length` days in a row were first reached, and the longest run so far. */
export function firstRun(days: string[], length: number): { on?: string; best: number } {
  let run = 0;
  let best = 0;
  let on: string | undefined;
  days.forEach((d, i) => {
    run = i && addDaysYmd(days[i - 1], 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    if (run === length) on ??= d;
  });
  return { on, best };
}

/** Monday of the week `day` lies in. */
export const mondayOf = (day: string): string => addDaysYmd(day, -['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(weekdayKey(day)));
export const todayIn = (app: App, locationId: string, at = new Date()): string => ymdInTz(at, tzOf(app, locationId));
