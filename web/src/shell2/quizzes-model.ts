/**
 * Pure helpers of the Quiz screens of shell v2 (QuizzesHome, QuizBuilder, QuizReview): the question form and its server
 * shape (same API as pages/Quizzes.tsx), checks before saving, pass rate, the per-learner results and the score buckets.
 */

export type QKind = "single" | "multiple" | "truefalse" | "short";
export type QOption = { id?: string; text: string; correct: boolean };
export type QForm = {
  id?: string;
  kind: QKind;
  text: string;
  points: number;
  explanation: string;
  options: QOption[];
  accepted: string;
  review: "auto" | "manual";
  correct_value: boolean;
};

export const KINDS: [QKind, string][] = [
  ["single", "Một đáp án đúng"],
  ["multiple", "Nhiều đáp án đúng"],
  ["truefalse", "Đúng / sai"],
  ["short", "Trả lời ngắn"],
];
export const kindLabel = (k: string) => KINDS.find(([x]) => x === k)?.[1] ?? k;

export const SHOW: [string, string][] = [
  ["after_pass", "Sau khi đạt"],
  ["always", "Sau mỗi lượt"],
  ["never", "Không hiện"],
];

export const MAX_QUESTIONS = 100;
export const MAX_OPTIONS = 10;

export const blankQuestion = (kind: QKind = "single"): QForm => ({
  kind,
  text: "",
  points: 1,
  explanation: "",
  options: [
    { text: "", correct: true },
    { text: "", correct: false },
  ],
  accepted: "",
  review: "auto",
  correct_value: true,
});

export function fromServer(q: any): QForm {
  const choice = q.kind === "single" || q.kind === "multiple";
  return {
    id: q.id,
    kind: q.kind,
    text: q.text ?? "",
    points: q.points ?? 1,
    explanation: q.explanation ?? "",
    options: choice
      ? (q.options ?? []).map((o: any) => ({
          id: o.id,
          text: o.text,
          correct: !!o.correct,
        }))
      : [
          { text: "", correct: true },
          { text: "", correct: false },
        ],
    accepted: (q.accepted ?? []).join("\n"),
    review: q.review ?? "auto",
    correct_value:
      q.kind === "truefalse"
        ? !!(q.options ?? []).find((o: any) => o.id === "true")?.correct
        : true,
  };
}

export function toServer(q: QForm) {
  return {
    ...(q.id ? { id: q.id } : {}),
    kind: q.kind,
    text: q.text,
    points: q.points,
    explanation: q.explanation,
    ...(q.kind === "truefalse" ? { correct_value: q.correct_value } : {}),
    ...(q.kind === "short"
      ? { accepted: acceptedList(q.accepted), review: q.review }
      : {}),
    ...(q.kind === "single" || q.kind === "multiple"
      ? { options: q.options.filter((o) => o.text.trim()) }
      : {}),
  };
}

export const acceptedList = (s: string) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

/** A short answer is checked by hand when asked to or when no answer counts as right. */
export const isManual = (q: QForm) =>
  q.kind === "short" &&
  (q.review === "manual" || !acceptedList(q.accepted).length);

/** Switching the kind keeps the text and points; a single-choice question keeps only its first right answer. */
export function withKind(q: QForm, kind: QKind): QForm {
  if (kind === "single") {
    let seen = false;
    return {
      ...q,
      kind,
      options: q.options
        .map((o) =>
          o.correct && !seen ? ((seen = true), o) : { ...o, correct: false },
        )
        .map((o, i, all) =>
          !all.some((x) => x.correct) && i === 0 ? { ...o, correct: true } : o,
        ),
    };
  }
  return { ...q, kind };
}

/** Marking option k right: one right answer for single choice, a toggle for multiple. */
export function markOption(q: QForm, k: number, correct: boolean): QForm {
  return {
    ...q,
    options: q.options.map((o, j) =>
      j === k
        ? { ...o, correct }
        : q.kind === "single" && correct
          ? { ...o, correct: false }
          : o,
    ),
  };
}

export function moveItem<T>(list: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** What is wrong with one question, '' when it can be saved (the server checks the same: services/creator-quiz.ts). */
export function questionProblem(q: QForm): string {
  if (!q.text.trim()) return "Chưa có nội dung câu hỏi";
  if (q.kind === "single" || q.kind === "multiple") {
    const filled = q.options.filter((o) => o.text.trim());
    if (filled.length < 2) return "Cần ít nhất hai đáp án";
    const right = filled.filter((o) => o.correct).length;
    if (!right) return "Chưa đánh dấu đáp án đúng";
    if (q.kind === "single" && right !== 1)
      return 'Chỉ một đáp án đúng – hoặc đổi sang "Nhiều đáp án đúng"';
  }
  return "";
}

/** The first thing that keeps the quiz from being saved, '' when it can be. */
export function quizProblem(questions: QForm[], needsLesson: boolean): string {
  if (needsLesson) return "Chọn khóa học và bài học";
  if (!questions.length) return "Cần ít nhất một câu hỏi";
  const i = questions.findIndex((q) => questionProblem(q));
  return i >= 0 ? `Câu ${i + 1}: ${questionProblem(questions[i])}` : "";
}

export const totalPoints = (questions: QForm[]) =>
  questions.reduce((a, q) => a + (Number(q.points) || 0), 0);

/** Share of the people who tried and passed, whole per cent; null when nobody tried. */
export function passRate(
  stats: { people: number; passed: number } | undefined,
): number | null {
  if (!stats || !stats.people) return null;
  return Math.round(
    (Math.min(stats.passed, stats.people) / stats.people) * 100,
  );
}

export interface Attempt {
  id: string;
  contact: { id: string; name: string };
  attempt_no: number;
  status: "graded" | "pending";
  percent: number;
  score: number;
  max_score: number;
  passed: boolean;
  submitted_at: string;
}

export interface Learner {
  id: string;
  name: string;
  attempts: number;
  best: number;
  last: Attempt;
  state: "passed" | "pending" | "failed";
}

/** One row per learner: attempts, best result and where they stand (passed beats pending beats failed). */
export function learnersOf(attempts: Attempt[]): Learner[] {
  const by = new Map<string, Attempt[]>();
  for (const a of attempts)
    by.set(a.contact.id, [...(by.get(a.contact.id) ?? []), a]);
  return [...by.entries()]
    .map(([id, list]) => {
      const sorted = [...list].sort((a, b) =>
        b.submitted_at.localeCompare(a.submitted_at),
      );
      const graded = list.filter((a) => a.status === "graded");
      const state: Learner["state"] = list.some((a) => a.passed)
        ? "passed"
        : list.some((a) => a.status === "pending")
          ? "pending"
          : "failed";
      return {
        id,
        name: sorted[0].contact.name,
        attempts: list.length,
        best: graded.length ? Math.max(...graded.map((a) => a.percent)) : 0,
        last: sorted[0],
        state,
      };
    })
    .sort((a, b) => b.last.submitted_at.localeCompare(a.last.submitted_at));
}

export const BUCKETS = ["0–19%", "20–39%", "40–59%", "60–79%", "80–100%"];

/** How many learners' best graded result falls in each fifth. */
export function scoreBuckets(learners: Learner[]): number[] {
  const out = BUCKETS.map(() => 0);
  for (const l of learners)
    if (l.state !== "pending" || l.best)
      out[Math.min(4, Math.floor(Math.max(0, l.best) / 20))]++;
  return out;
}

export interface QuizKpis {
  attempts: number;
  people: number;
  passRate: number | null;
  average: number | null;
  pending: number;
}

export function kpisOf(attempts: Attempt[]): QuizKpis {
  const learners = learnersOf(attempts);
  const graded = attempts.filter((a) => a.status === "graded");
  const decided = learners.filter((l) => l.state !== "pending");
  return {
    attempts: attempts.length,
    people: learners.length,
    passRate: decided.length
      ? Math.round(
          (decided.filter((l) => l.state === "passed").length /
            decided.length) *
            100,
        )
      : null,
    average: graded.length
      ? Math.round(graded.reduce((s, a) => s + a.percent, 0) / graded.length)
      : null,
    pending: attempts.filter((a) => a.status === "pending").length,
  };
}

/** One thing to check in the "Chấm bài" queue: a quiz attempt with short answers or a hand-in of an assignment. */
export type ReviewItem =
  | { kind: "quiz"; key: string; at: string; a: any }
  | { kind: "assignment"; key: string; at: string; s: any };

/** Oldest first, quiz answers and hand-ins mixed. */
export function reviewQueue(
  data:
    | { quiz_attempts?: any[]; assignment_submissions?: any[] }
    | null
    | undefined,
): ReviewItem[] {
  const q: ReviewItem[] = (data?.quiz_attempts ?? []).map((a) => ({
    kind: "quiz",
    key: `q:${a.id}`,
    at: a.submitted_at,
    a,
  }));
  const s: ReviewItem[] = (data?.assignment_submissions ?? []).map((x) => ({
    kind: "assignment",
    key: `s:${x.id}`,
    at: x.submitted_at,
    s: x,
  }));
  return [...q, ...s].sort((x, y) => x.at.localeCompare(y.at));
}

/** The quiz screen's routes: quizzes, quizzes/<tab>, quizzes/new, quizzes/<id>[/<view>]. */
export const TABS = ["reviews", "assignments", "certificates"] as const;
export type QuizTab = "" | (typeof TABS)[number];
export function parseQuizRoute(
  parts: string[],
): { tab: QuizTab } | { quiz: string; view: string } {
  const [a, b] = parts;
  if (!a || a === "quizzes") return { tab: "" };
  if ((TABS as readonly string[]).includes(a)) return { tab: a as QuizTab };
  return { quiz: a, view: b ?? "" };
}
