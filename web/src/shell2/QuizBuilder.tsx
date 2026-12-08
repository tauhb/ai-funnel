import { X } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "../icons";
import { api } from "../api";
import {
  act,
  ActionMenu,
  Check,
  confirmAsk,
  Field,
  Input,
  Link,
  navigate,
  pressable,
  Select,
  Spinner,
  Textarea,
  useLoad,
} from "../ui";
import { BuilderTop } from "../pages/BuilderTop";
import { dayMonth } from "./parts";
import { TrendChart } from "./ReportParts";
import {
  BUCKETS,
  KINDS,
  MAX_OPTIONS,
  MAX_QUESTIONS,
  SHOW,
  blankQuestion,
  fromServer,
  isManual,
  kindLabel,
  kpisOf,
  learnersOf,
  markOption,
  moveItem,
  questionProblem,
  quizProblem,
  scoreBuckets,
  toServer,
  totalPoints,
  withKind,
  type Attempt,
  type QForm,
  type QKind,
} from "./quizzes-model";
import "../pages/site/site.css";
import "./reports.css";
import "./quizzes.css";

/**
 * The quiz builder of shell v2 on the page builder's frame (BuilderTop): Câu hỏi – the question list on the left, the chosen
 * question in the middle, the quiz's rules on the right; Xem trước – the quiz as a learner sees it; Kết quả – KPI tiles,
 * the score distribution (ReportParts) and one row per learner with "Đặt lại". `id` '' makes a new quiz (course and lesson
 * are picked in the rules column). On a phone the list and the question are two stacked views.
 */

type View = "edit" | "preview" | "results";
type Settings = {
  title: string;
  intro: string;
  pass: string;
  attempts: string;
  gate: boolean;
  shuffle: boolean;
  show: string;
  course_id: string;
  lesson_id: string;
};

const KIND_ICON: Record<QKind, IconName> = {
  single: "check",
  multiple: "list",
  truefalse: "filter",
  short: "text",
};

export function QuizBuilder({
  id,
  view: initial,
}: {
  id: string;
  view: string;
}) {
  const quiz = useLoad(
    () => (id ? api.get<any>(`/api/quizzes/${id}`) : Promise.resolve(null)),
    [id],
  );
  if (id && !quiz.data)
    return quiz.error ? (
      <p className="t2-empty">Không tìm thấy quiz này.</p>
    ) : (
      <Spinner />
    );
  return (
    <Builder
      quiz={quiz.data}
      initial={
        initial === "results" && id
          ? "results"
          : initial === "preview"
            ? "preview"
            : "edit"
      }
      reload={() => void quiz.reload()}
    />
  );
}

function Builder({
  quiz,
  initial,
  reload,
}: {
  quiz: any;
  initial: View;
  reload: () => void;
}) {
  const [view, setView] = useState<View>(initial);
  const [qs, setQs] = useState<QForm[]>(() =>
    quiz ? quiz.questions.map(fromServer) : [blankQuestion()],
  );
  const [sel, setSel] = useState(0);
  const [phone, setPhone] = useState<"list" | "question">("list");
  const [s, setS] = useState<Settings>(() => ({
    title: quiz?.title ?? "",
    intro: quiz?.intro ?? "",
    pass: String(quiz?.pass_percent ?? 70),
    attempts: String(quiz?.max_attempts ?? 0),
    gate: quiz ? !!quiz.gate : true,
    shuffle: !!quiz?.shuffle,
    show: quiz?.show_answers ?? "after_pass",
    course_id: quiz?.course_id ?? "",
    lesson_id: quiz?.lesson_id ?? "",
  }));
  const [dirty, setDirty] = useState(!quiz);
  const [busy, setBusy] = useState(false);
  const setQ = (next: QForm[]) => (setQs(next), setDirty(true));
  const set = (p: Partial<Settings>) => (setS({ ...s, ...p }), setDirty(true));
  const cur = qs[Math.min(sel, qs.length - 1)];
  const upd = (q: QForm) => setQ(qs.map((x, i) => (i === sel ? q : x)));
  const problem = quizProblem(qs, !quiz && !s.lesson_id);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = async () => {
    setBusy(true);
    const body = {
      title: s.title,
      intro: s.intro,
      pass_percent: Number(s.pass),
      max_attempts: Number(s.attempts) || 0,
      gate: s.gate,
      shuffle: s.shuffle,
      show_answers: s.show,
      questions: qs.map(toServer),
      ...(quiz ? {} : { course_id: s.course_id, lesson_id: s.lesson_id }),
    };
    const r = await act(
      () =>
        quiz
          ? api.put<any>(`/api/quizzes/${quiz.id}`, body)
          : api.post<any>("/api/quizzes", body),
      "Đã lưu quiz",
    );
    setBusy(false);
    if (!r) return;
    setDirty(false);
    if (!quiz) navigate(`quizzes/${r.id}`);
    else reload();
  };
  const remove = async () => {
    if (
      !confirmAsk(
        `Xóa quiz „${quiz.title}“ cùng mọi lượt làm? Bài học sẽ để trống.`,
      )
    )
      return;
    if (await act(() => api.del(`/api/quizzes/${quiz.id}`), "Đã xóa quiz"))
      (setDirty(false), navigate("quizzes"));
  };
  const add = () => {
    if (qs.length >= MAX_QUESTIONS) return;
    setQ([...qs, blankQuestion()]);
    setSel(qs.length);
    setPhone("question");
  };
  const leave = (e: React.MouseEvent) => {
    if (dirty && !confirmAsk("Bỏ các thay đổi chưa lưu?")) e.preventDefault();
  };

  const tabs: [string, ReactNode][] = [
    [
      "edit",
      <>
        Câu hỏi<small>{qs.length}</small>
      </>,
    ],
    ["preview", "Xem trước"],
    ...(quiz
      ? ([
          [
            "results",
            <>
              Kết quả<small>{quiz.stats?.attempts ?? 0}</small>
            </>,
          ],
        ] as [string, ReactNode][])
      : []),
  ];

  return (
    <div className={`bld qzb qzb-on-${phone}`}>
      <BuilderTop
        className="qzb-top"
        back={
          <span onClickCapture={leave}>
            <Link to="quizzes" className="icon-btn" label="Về Quiz">
              <Icon name="back" />
            </Link>
          </span>
        }
        title={s.title || quiz?.lesson_title || "Quiz mới"}
        sub={
          <span className="bld-sub qzb-sub">
            {quiz ? `${quiz.course_title} › ${quiz.lesson_title}` : "Chưa lưu"}{" "}
            · {totalPoints(qs)} điểm
          </span>
        }
        tabs={tabs}
        tab={view}
        onTab={(v) => setView(v as View)}
        tabsLabel="Phần của quiz"
      >
        <span className="se3-stamp">{dirty ? "Chưa lưu" : "Đã lưu hết"}</span>
        <button
          className="btn"
          onClick={save}
          disabled={!dirty || !!problem || busy}
          title={problem}
          data-tour="quiz-save"
        >
          Lưu
        </button>
        {quiz && (
          <ActionMenu tour="quiz-builder-more">
            <Link to={`courses/${quiz.course_id}`} className="btn secondary">
              Mở khóa học
            </Link>
            <button className="btn secondary danger-text" onClick={remove}>
              Xóa quiz
            </button>
          </ActionMenu>
        )}
      </BuilderTop>

      {view === "results" && quiz ? (
        <div className="bld-sheet">
          <div className="bld-sheet-in">
            <Results quiz={quiz} onChanged={reload} />
          </div>
        </div>
      ) : view === "preview" ? (
        <div className="bld-sheet">
          <div className="bld-sheet-in qzb-preview-in">
            <Preview
              title={s.title || quiz?.lesson_title || "Quiz mới"}
              intro={s.intro}
              qs={qs}
              pass={s.pass}
            />
          </div>
        </div>
      ) : (
        <div className="bld-work">
          <div className="site-editor se3 qzb-work">
            <aside
              className="se3-panel se3-left qzb-list"
              aria-label="Danh sách câu hỏi"
              data-tour="quiz-question"
            >
              <div className="se3-scroll">
                <ol className="qzb-qs">
                  {qs.map((q, i) => {
                    const bad = questionProblem(q);
                    return (
                      <li
                        key={q.id ?? `n${i}`}
                        className={`qzb-row${i === sel ? " on" : ""}`}
                      >
                        <button
                          className="qzb-pick"
                          onClick={() => (setSel(i), setPhone("question"))}
                          aria-current={i === sel || undefined}
                        >
                          <span className="qzb-no num">{i + 1}</span>
                          <span className="qzb-qt">
                            <span className="qzb-qtext">
                              {q.text.trim() || <i>Câu hỏi mới</i>}
                            </span>
                            <small>
                              <Icon name={KIND_ICON[q.kind]} size={12} />{" "}
                              {kindLabel(q.kind)} · {q.points} điểm
                              {isManual(q) ? " · chấm tay" : ""}
                            </small>
                          </span>
                          {bad && (
                            <span
                              className="qzb-bad"
                              title={bad}
                              aria-label={bad}
                            />
                          )}
                        </button>
                        {i === sel && (
                          <span className="qzb-move">
                            <button
                              className="icon-btn"
                              disabled={!i}
                              onClick={() => (
                                setQ(moveItem(qs, i, -1)),
                                setSel(i - 1)
                              )}
                              aria-label="Câu lên"
                              title="Câu lên"
                            >
                              <Icon name="up" size={15} />
                            </button>
                            <button
                              className="icon-btn"
                              disabled={i === qs.length - 1}
                              onClick={() => (
                                setQ(moveItem(qs, i, 1)),
                                setSel(i + 1)
                              )}
                              aria-label="Câu xuống"
                              title="Câu xuống"
                            >
                              <Icon name="down" size={15} />
                            </button>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
                <button
                  className="qzb-add"
                  onClick={add}
                  disabled={qs.length >= MAX_QUESTIONS}
                  data-tour="quiz-add-question"
                >
                  <Icon name="plus" size={14} /> Câu hỏi
                </button>
              </div>
            </aside>

            <main className="se3-panel qzb-editor">
              <button
                className="btn ghost qzb-back"
                onClick={() => setPhone("list")}
              >
                <Icon name="back" size={14} /> Danh sách câu
              </button>
              {cur ? (
                <QuestionEditor
                  key={sel}
                  q={cur}
                  n={sel + 1}
                  set={upd}
                  remove={
                    qs.length > 1
                      ? () => {
                          setQ(qs.filter((_, j) => j !== sel));
                          setSel(Math.max(0, sel - 1));
                        }
                      : undefined
                  }
                />
              ) : (
                <div className="se3-none">
                  <p>Chưa có câu hỏi.</p>
                  <button className="btn" onClick={add}>
                    + Câu hỏi
                  </button>
                </div>
              )}
            </main>

            <aside
              className="se3-panel se3-right qzb-side"
              aria-label="Cài đặt quiz"
              data-tour="quiz-settings"
            >
              <Rules quiz={quiz} s={s} set={set} />
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}

/** One question: kind, text, answers, points and the explanation shown after an attempt. */
function QuestionEditor({
  q,
  n,
  set,
  remove,
}: {
  q: QForm;
  n: number;
  set: (q: QForm) => void;
  remove?: () => void;
}) {
  const choice = q.kind === "single" || q.kind === "multiple";
  return (
    <div className="qzb-main">
      <div className="qzb-qhead">
        <span className="qzb-kicker">Câu {n}</span>
        {remove && (
          <button className="btn ghost small danger-text" onClick={remove}>
            Xóa câu
          </button>
        )}
      </div>
      <div className="se3-seg qzb-kinds" role="group" aria-label="Loại câu hỏi">
        {KINDS.map(([k, lb]) => (
          <button
            key={k}
            aria-pressed={q.kind === k}
            onClick={() => set(withKind(q, k))}
          >
            <Icon name={KIND_ICON[k]} size={14} /> {lb}
          </button>
        ))}
      </div>
      <textarea
        className="qzb-text"
        value={q.text}
        onChange={(e) => set({ ...q, text: e.target.value })}
        rows={2}
        maxLength={1000}
        placeholder="Nhập câu hỏi…"
        aria-label="Nội dung câu hỏi"
      />

      {choice && (
        <div className="qzb-opts">
          {q.options.map((o, k) => (
            <div key={k} className={`qzb-opt${o.correct ? " right" : ""}`}>
              <label className="qzb-mark" title="Đáp án đúng">
                <input
                  type={q.kind === "single" ? "radio" : "checkbox"}
                  name={`q${n}`}
                  checked={o.correct}
                  onChange={(e) => set(markOption(q, k, e.target.checked))}
                  aria-label={`Đáp án ${k + 1} đúng`}
                />
              </label>
              <input
                className="qzb-otext"
                value={o.text}
                onChange={(e) =>
                  set({
                    ...q,
                    options: q.options.map((x, j) =>
                      j === k ? { ...x, text: e.target.value } : x,
                    ),
                  })
                }
                placeholder={`Đáp án ${k + 1}`}
                maxLength={300}
                aria-label={`Đáp án ${k + 1}`}
              />
              {q.options.length > 2 && (
                <button
                  className="icon-btn"
                  onClick={() =>
                    set({ ...q, options: q.options.filter((_, j) => j !== k) })
                  }
                  aria-label={`Xóa đáp án ${k + 1}`}
                >
                  <X size={14} aria-hidden />
                </button>
              )}
            </div>
          ))}
          {q.options.length < MAX_OPTIONS && (
            <button
              className="qzb-add"
              onClick={() =>
                set({
                  ...q,
                  options: [...q.options, { text: "", correct: false }],
                })
              }
            >
              <Icon name="plus" size={14} /> Đáp án
            </button>
          )}
        </div>
      )}

      {q.kind === "truefalse" && (
        <div
          className="se3-seg qzb-tf"
          role="radiogroup"
          aria-label="Mệnh đề này"
        >
          {(
            [
              [true, "Đúng"],
              [false, "Sai"],
            ] as const
          ).map(([v, lb]) => (
            <button
              key={lb}
              role="radio"
              aria-checked={q.correct_value === v}
              aria-pressed={q.correct_value === v}
              onClick={() => set({ ...q, correct_value: v })}
            >
              Mệnh đề {lb.toLowerCase()}
            </button>
          ))}
        </div>
      )}

      {q.kind === "short" && (
        <div className="qzb-short">
          <Field
            label="Đáp án được chấp nhận (mỗi dòng một)"
            hint="Không phân biệt hoa thường, dấu câu cuối, khoảng trắng. Để trống = chấm tay."
          >
            <Textarea
              value={q.accepted}
              onChange={(v) => set({ ...q, accepted: v })}
              rows={3}
            />
          </Field>
          <Check
            checked={isManual(q)}
            onChange={(v) => set({ ...q, review: v ? "manual" : "auto" })}
            label="Luôn chấm tay"
          />
        </div>
      )}

      <div className="qzb-pts">
        <Field label="Điểm">
          <Input
            type="number"
            min={1}
            max={100}
            value={q.points}
            onChange={(v) =>
              set({ ...q, points: Math.max(1, Math.min(100, Number(v) || 1)) })
            }
          />
        </Field>
        <Field label="Giải thích sau khi làm">
          <Input
            value={q.explanation}
            onChange={(v) => set({ ...q, explanation: v })}
            maxLength={1000}
            placeholder="Không bắt buộc"
          />
        </Field>
      </div>
    </div>
  );
}

/** The rules column: course and lesson for a new quiz, title, intro, pass mark, attempts, answers, gate, shuffle. */
function Rules({
  quiz,
  s,
  set,
}: {
  quiz: any;
  s: Settings;
  set: (p: Partial<Settings>) => void;
}) {
  const courses = useLoad(
    () => (quiz ? Promise.resolve([]) : api.get<any[]>("/api/courses")),
    [!!quiz],
  );
  const course = useLoad(
    () =>
      !quiz && s.course_id
        ? api.get<any>(`/api/courses/${s.course_id}`)
        : Promise.resolve(null),
    [s.course_id, !!quiz],
  );
  const taken = useLoad(
    () =>
      !quiz && s.course_id
        ? api.get<any[]>(`/api/quizzes?course_id=${s.course_id}`)
        : Promise.resolve([]),
    [s.course_id, !!quiz],
  );
  const tasks = useLoad(
    () =>
      !quiz && s.course_id
        ? api.get<any[]>("/api/assignments").catch(() => [])
        : Promise.resolve([]),
    [s.course_id, !!quiz],
  );
  // a lesson holds one quiz or one assignment
  const used = new Set(
    [...(taken.data ?? []), ...(tasks.data ?? [])].map((x) => x.lesson_id),
  );
  const lessons: [string, string][] = (course.data?.modules ?? []).flatMap(
    (m: any) =>
      (m.lessons ?? [])
        .filter((l: any) => !used.has(l.id))
        .map((l: any) => [l.id, `${m.title} › ${l.title}`] as [string, string]),
  );
  return (
    <div className="qzb-side-in">
      <b className="qzb-side-h">Cài đặt quiz</b>
      {!quiz && (
        <>
          <Field label="Khóa học *">
            <Select
              value={s.course_id}
              onChange={(v) => set({ course_id: v, lesson_id: "" })}
              options={(courses.data ?? []).map(
                (c) => [c.id, c.title] as [string, string],
              )}
              placeholder="Chọn khóa học…"
            />
          </Field>
          <Field label="Bài học *" hint="Quiz thay nội dung của bài này.">
            <Select
              value={s.lesson_id}
              onChange={(v) =>
                set({
                  lesson_id: v,
                  title:
                    s.title ||
                    (lessons.find((l) => l[0] === v)?.[1].split(" › ")[1] ??
                      ""),
                })
              }
              options={lessons}
              placeholder={
                s.course_id ? "Chọn bài học…" : "Chọn khóa học trước"
              }
            />
          </Field>
        </>
      )}
      <Field label="Tên quiz">
        <Input
          value={s.title}
          onChange={(v) => set({ title: v })}
          maxLength={160}
          placeholder="Kiểm tra cuối bài 1"
        />
      </Field>
      <Field label="Lời dẫn">
        <Textarea
          value={s.intro}
          onChange={(v) => set({ intro: v })}
          rows={2}
          maxLength={3000}
        />
      </Field>
      <div className="qzb-two">
        <Field label="Đạt từ (%)">
          <Input
            type="number"
            min={1}
            max={100}
            value={s.pass}
            onChange={(v) => set({ pass: v })}
          />
        </Field>
        <Field label="Số lượt" hint="0 = không giới hạn">
          <Input
            type="number"
            min={0}
            max={50}
            value={s.attempts}
            onChange={(v) => set({ attempts: v })}
          />
        </Field>
      </div>
      <Field label="Hiện đáp án">
        <Select
          value={s.show}
          onChange={(v) => set({ show: v })}
          options={SHOW}
        />
      </Field>
      <Check
        checked={s.gate}
        onChange={(v) => set({ gate: v })}
        label="Khóa bài sau đến khi đạt"
      />
      <Check
        checked={s.shuffle}
        onChange={(v) => set({ shuffle: v })}
        label="Xáo trộn câu hỏi và đáp án"
      />
    </div>
  );
}

/** The quiz as a learner sees it; answers can be tried, nothing is sent. */
function Preview({
  title,
  intro,
  qs,
  pass,
}: {
  title: string;
  intro: string;
  qs: QForm[];
  pass: string;
}) {
  const [picked, setPicked] = useState<Record<number, string[]>>({});
  const pick = (i: number, id: string, multi: boolean) =>
    setPicked({
      ...picked,
      [i]: multi
        ? (picked[i] ?? []).includes(id)
          ? (picked[i] ?? []).filter((x) => x !== id)
          : [...(picked[i] ?? []), id]
        : [id],
    });
  return (
    <div className="qzb-preview">
      <span className="qzb-kicker">Học viên sẽ thấy</span>
      <h2>{title}</h2>
      {intro && <p className="qzb-intro">{intro}</p>}
      <p className="qz-muted">
        {qs.length} câu · đạt từ {pass || 70}%
      </p>
      <ol className="qzb-pq">
        {qs.map((q, i) => (
          <li key={i}>
            <b>
              {q.text || <i className="qz-muted">Câu hỏi chưa có nội dung</i>}
            </b>
            {q.kind === "short" ? (
              <input
                className="qzb-otext"
                placeholder="Câu trả lời của bạn"
                aria-label={`Trả lời câu ${i + 1}`}
              />
            ) : (
              <div className="qzb-pchoices">
                {(q.kind === "truefalse"
                  ? [{ text: "Đúng" }, { text: "Sai" }]
                  : q.options.filter((o) => o.text.trim())
                ).map((o, k) => (
                  <label key={k} className="qzb-pchoice">
                    <input
                      type={q.kind === "multiple" ? "checkbox" : "radio"}
                      name={`p${i}`}
                      checked={(picked[i] ?? []).includes(String(k))}
                      onChange={() => pick(i, String(k), q.kind === "multiple")}
                    />{" "}
                    {o.text}
                  </label>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      <button className="btn" disabled>
        Nộp bài
      </button>
    </div>
  );
}

const STATE: Record<string, [string, string]> = {
  passed: ["Đạt", "ok"],
  pending: ["Chờ chấm", "wait"],
  failed: ["Chưa đạt", "bad"],
};

/** Results of one quiz: four tiles, the distribution of the learners' best scores and one row per learner. */
function Results({ quiz, onChanged }: { quiz: any; onChanged: () => void }) {
  const list = useLoad(
    () => api.get<Attempt[]>(`/api/quizzes/${quiz.id}/attempts?limit=500`),
    [quiz.id],
  );
  const [open, setOpen] = useState("");
  if (!list.data) return <Spinner />;
  const k = kpisOf(list.data);
  const learners = learnersOf(list.data);
  const reset = async (l: { id: string; name: string }) => {
    if (
      !confirmAsk(
        `Đặt lại mọi lượt làm của ${l.name}? Học viên có thể làm lại từ đầu.`,
      )
    )
      return;
    if (
      await act(
        () => api.post(`/api/quizzes/${quiz.id}/reset`, { contact_id: l.id }),
        "Đã đặt lại lượt làm",
      )
    )
      (list.reload(), onChanged());
  };
  const tiles: [string, string][] = [
    ["Lượt làm", String(k.attempts)],
    ["Học viên", String(k.people)],
    ["Tỉ lệ đạt", k.passRate === null ? "—" : `${k.passRate}%`],
    ["Điểm trung bình", k.average === null ? "—" : `${k.average}%`],
  ];
  return (
    <div className="qzr">
      <div className="r2-kpis qzr-kpis">
        {tiles.map(([l, v]) => (
          <div key={l} className="r2-kpi qzr-kpi">
            <span className="r2-kpi-l">{l}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
      {learners.length ? (
        <>
          <section className="qzr-chart">
            <h3>
              Phân bố điểm cao nhất{" "}
              <span className="qz-muted">
                ·{" "}
                {learners.filter((l) => l.state !== "pending" || l.best).length}{" "}
                học viên
              </span>
            </h3>
            <TrendChart
              keys={BUCKETS}
              values={scoreBuckets(learners)}
              fmt="number"
              label="Số học viên theo điểm"
            />
          </section>
          <table className="t2-table qzr-table">
            <thead>
              <tr>
                <th>Học viên</th>
                <th className="qz-n">Lượt</th>
                <th className="qz-n">Cao nhất</th>
                <th>Trạng thái</th>
                <th className="qz-d">Lần cuối</th>
                <th className="qz-menu">
                  <span className="qz-sr">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {learners.map((l) => (
                <Fragment key={l.id}>
                  <tr
                    className="qzr-row"
                    {...pressable(() => setOpen(open === l.id ? "" : l.id))}
                    aria-expanded={open === l.id}
                  >
                    <td>
                      <b>{l.name}</b>
                    </td>
                    <td className="qz-n num" data-label="Lượt">
                      {l.attempts}
                    </td>
                    <td className="qz-n num" data-label="Cao nhất">
                      {l.state === "pending" && !l.best ? "—" : `${l.best}%`}
                    </td>
                    <td>
                      <span className={`t2-st ${STATE[l.state][1]}`}>
                        {STATE[l.state][0]}
                      </span>
                    </td>
                    <td className="qz-d num qz-muted" data-label="Lần cuối">
                      {dayMonth(l.last.submitted_at)}
                    </td>
                    <td className="qz-menu">
                      <button
                        className="btn ghost small"
                        onClick={(e) => {
                          e.stopPropagation();
                          void reset(l);
                        }}
                      >
                        Đặt lại
                      </button>
                    </td>
                  </tr>
                  {open === l.id &&
                    list
                      .data!.filter((a) => a.contact.id === l.id)
                      .sort((a, b) => a.attempt_no - b.attempt_no)
                      .map((a) => (
                        <tr key={a.id} className="qzr-try">
                          <td>Lượt {a.attempt_no}</td>
                          <td className="qz-n num">
                            {a.score}/{a.max_score}
                          </td>
                          <td className="qz-n num">
                            {a.status === "pending" ? "—" : `${a.percent}%`}
                          </td>
                          <td>
                            <span
                              className={`t2-st ${a.status === "pending" ? "wait" : a.passed ? "ok" : "bad"}`}
                            >
                              {a.status === "pending"
                                ? "Chờ chấm"
                                : a.passed
                                  ? "Đạt"
                                  : "Chưa đạt"}
                            </span>
                          </td>
                          <td className="qz-d num qz-muted">
                            {dayMonth(a.submitted_at)}
                          </td>
                          <td />
                        </tr>
                      ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <p className="t2-empty">Chưa có ai làm quiz này.</p>
      )}
    </div>
  );
}
