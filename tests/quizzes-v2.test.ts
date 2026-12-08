import { describe, expect, it } from "vitest";
import {
  blankQuestion,
  fromServer,
  isManual,
  kpisOf,
  learnersOf,
  markOption,
  moveItem,
  parseQuizRoute,
  passRate,
  questionProblem,
  quizProblem,
  reviewQueue,
  scoreBuckets,
  toServer,
  withKind,
  type Attempt,
} from "../web/src/shell2/quizzes-model";

/** Quiz of shell v2: the model behind shell2/QuizzesHome.tsx, QuizBuilder.tsx and QuizReview.tsx. */

const att = (
  who: string,
  no: number,
  percent: number,
  passed: boolean,
  day: number,
  status: "graded" | "pending" = "graded",
): Attempt => ({
  id: `${who}${no}`,
  contact: { id: who, name: who === "a" ? "Nguyễn Thị Lan" : "Trần Văn Hùng" },
  attempt_no: no,
  status,
  percent,
  score: percent,
  max_score: 100,
  passed,
  submitted_at: `2026-11-${String(day).padStart(2, "0")}T10:00:00.000Z`,
});

describe("quiz questions", () => {
  it("round-trips the server shape", () => {
    const tf = fromServer({
      id: "q1",
      kind: "truefalse",
      text: "Đúng?",
      points: 2,
      options: [
        { id: "true", correct: false },
        { id: "false", correct: true },
      ],
    });
    expect(tf.correct_value).toBe(false);
    expect(toServer(tf)).toEqual({
      id: "q1",
      kind: "truefalse",
      text: "Đúng?",
      points: 2,
      explanation: "",
      correct_value: false,
    });
    const short = fromServer({
      id: "q2",
      kind: "short",
      text: "Gì?",
      points: 1,
      accepted: ["a", "b"],
      review: "auto",
    });
    expect(toServer(short)).toMatchObject({
      accepted: ["a", "b"],
      review: "auto",
    });
    const multi = {
      ...blankQuestion("multiple"),
      text: "Chọn",
      options: [
        { text: "x", correct: true },
        { text: " ", correct: false },
        { text: "y", correct: true },
      ],
    };
    expect(toServer(multi).options).toHaveLength(2);
  });

  it("checks a question before saving", () => {
    expect(questionProblem(blankQuestion())).toMatch(/nội dung/);
    const q = {
      ...blankQuestion(),
      text: "Hỏi",
      options: [
        { text: "a", correct: false },
        { text: "b", correct: false },
      ],
    };
    expect(questionProblem(q)).toMatch(/đáp án đúng/);
    expect(questionProblem(markOption(q, 1, true))).toBe("");
    expect(quizProblem([q], true)).toMatch(/bài học/);
    expect(quizProblem([], false)).toMatch(/ít nhất/);
    expect(
      quizProblem([markOption(q, 0, true), blankQuestion()], false),
    ).toMatch(/^Câu 2/);
  });

  it("keeps one right answer for single choice", () => {
    const q = {
      ...blankQuestion("multiple"),
      options: [
        { text: "a", correct: true },
        { text: "b", correct: true },
      ],
    };
    expect(withKind(q, "single").options.map((o) => o.correct)).toEqual([
      true,
      false,
    ]);
    const s = markOption(withKind(q, "single"), 1, true);
    expect(s.options.map((o) => o.correct)).toEqual([false, true]);
  });

  it("knows short answers checked by hand and moves questions", () => {
    expect(isManual({ ...blankQuestion("short"), accepted: "" })).toBe(true);
    expect(isManual({ ...blankQuestion("short"), accepted: "ok" })).toBe(false);
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
  });
});

describe("quiz results", () => {
  const list = [
    att("a", 1, 40, false, 1),
    att("a", 2, 90, true, 3),
    att("b", 1, 0, false, 4, "pending"),
  ];

  it("rows per learner, best result and state", () => {
    const l = learnersOf(list);
    expect(l.map((x) => [x.name, x.attempts, x.best, x.state])).toEqual([
      ["Trần Văn Hùng", 1, 0, "pending"],
      ["Nguyễn Thị Lan", 2, 90, "passed"],
    ]);
    expect(scoreBuckets(l)).toEqual([0, 0, 0, 0, 1]);
  });

  it("tiles", () => {
    expect(kpisOf(list)).toEqual({
      attempts: 3,
      people: 2,
      passRate: 100,
      average: 65,
      pending: 1,
    });
    expect(kpisOf([])).toMatchObject({ passRate: null, average: null });
    expect(passRate({ people: 4, passed: 3 })).toBe(75);
    expect(passRate({ people: 0, passed: 0 })).toBeNull();
  });
});

describe("review queue and routes", () => {
  it("mixes quiz answers and hand-ins, oldest first", () => {
    const q = reviewQueue({
      quiz_attempts: [{ id: "x", submitted_at: "2026-11-03" }],
      assignment_submissions: [{ id: "y", submitted_at: "2026-11-01" }],
    });
    expect(q.map((i) => i.key)).toEqual(["s:y", "q:x"]);
    expect(reviewQueue(null)).toEqual([]);
  });

  it("reads the route", () => {
    expect(parseQuizRoute([])).toEqual({ tab: "" });
    expect(parseQuizRoute(["reviews"])).toEqual({ tab: "reviews" });
    expect(parseQuizRoute(["certificates"])).toEqual({ tab: "certificates" });
    expect(parseQuizRoute(["new"])).toEqual({ quiz: "new", view: "" });
    expect(parseQuizRoute(["abc123", "results"])).toEqual({
      quiz: "abc123",
      view: "results",
    });
  });
});
