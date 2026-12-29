import { useState } from "react";
import { Icon } from "../icons";
import { api, currentLocation } from "../api";
import { act, Textarea, toastError } from "../ui";
import { dayMonth } from "./parts";
import type { ReviewItem } from "./quizzes-model";

/**
 * Chấm bài of shell v2: one thing at a time, oldest first – a quiz attempt whose short answers wait for a person (Đúng / Sai
 * per answer, a comment, "Lưu & tiếp") or a hand-in of an assignment (text, file, feedback, Đạt / Cần sửa lại / Không đạt).
 * "Bỏ qua" moves on without deciding. The rest of the queue is a short list beside it (hidden on a phone).
 * Same API as pages/QuizReviews.tsx.
 */

async function download(path: string, name: string) {
  try {
    const r = await fetch(path, {
      headers: { "x-pghl": "1", "x-location-id": currentLocation() },
    });
    if (!r.ok)
      throw new Error(
        ((await r.json().catch(() => null)) as any)?.error ?? `Lỗi ${r.status}`,
      );
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
  } catch (e) {
    toastError(e);
  }
}

const what = (it: ReviewItem) =>
  it.kind === "quiz" ? it.a.quiz_title : it.s.assignment_title;
const who = (it: ReviewItem) =>
  it.kind === "quiz" ? it.a.contact.name : it.s.contact.name;

export function QuizReview({
  queue,
  reload,
}: {
  queue: ReviewItem[];
  reload: () => void;
}) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [pick, setPick] = useState("");
  // skipped ones go to the back of the line
  const order = [
    ...queue.filter((x) => !skipped.includes(x.key)),
    ...queue.filter((x) => skipped.includes(x.key)),
  ];
  const cur = order.find((x) => x.key === pick) ?? order[0];
  if (!cur)
    return (
      <div className="qz-empty qzq-done" data-tour="reviews">
        <Icon name="ok" size={28} />
        <p>Đã chấm hết. Có bài mới, bạn sẽ nhận thông báo.</p>
      </div>
    );
  const pos = order.indexOf(cur);
  const next = () => {
    setSkipped([...skipped.filter((k) => k !== cur.key), cur.key]);
    setPick(order[(pos + 1) % order.length]?.key ?? "");
  };
  const done = () => {
    setPick(order[pos + 1]?.key ?? "");
    reload();
  };
  return (
    <div className="qzq" data-tour="reviews">
      <section className="qzq-card" aria-label="Bài đang chấm">
        <div className="qzq-top">
          <span className="qzq-pos num">
            {pos + 1} / {order.length}
          </span>
          <button
            className="btn ghost small"
            onClick={next}
            disabled={order.length < 2}
          >
            Bỏ qua <Icon name="down" size={13} />
          </button>
        </div>
        {cur.kind === "quiz" ? (
          <QuizAnswers key={cur.key} a={cur.a} onDone={done} />
        ) : (
          <HandIn key={cur.key} s={cur.s} onDone={done} />
        )}
      </section>
      {order.length > 1 && (
        <aside className="qzq-rest" aria-label="Hàng chờ">
          <b>Hàng chờ</b>
          <ol>
            {order.map((x) => (
              <li key={x.key}>
                <button
                  aria-current={x.key === cur.key || undefined}
                  onClick={() => setPick(x.key)}
                >
                  <span>{who(x)}</span>
                  <small>
                    {x.kind === "quiz" ? "Quiz" : "Bài tập"} · {what(x)} ·{" "}
                    {dayMonth(x.at)}
                  </small>
                </button>
              </li>
            ))}
          </ol>
        </aside>
      )}
    </div>
  );
}

function Who({
  name,
  title,
  sub,
}: {
  name: string;
  title: string;
  sub: string;
}) {
  return (
    <header className="qzq-who">
      <span className="qzq-av" aria-hidden>
        {name.trim().split(/\s+/).at(-1)?.[0]?.toUpperCase() ?? "?"}
      </span>
      <div>
        <b>{name}</b>
        <small>
          {title} · {sub}
        </small>
      </div>
    </header>
  );
}

/** A quiz attempt: every short answer gets Đúng or Sai; the result is final once all are marked. */
function QuizAnswers({ a, onDone }: { a: any; onDone: () => void }) {
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = a.questions.every((q: any) => typeof marks[q.id] === "boolean");
  const send = async () => {
    setBusy(true);
    const answers = Object.fromEntries(
      a.questions.map((q: any) => [
        q.id,
        { correct: marks[q.id], comment: "" },
      ]),
    );
    const r = await act(
      () =>
        api.post(`/api/quizzes/attempts/${a.id}/review`, { answers, comment }),
      "Đã lưu điểm",
    );
    setBusy(false);
    if (r) onDone();
  };
  return (
    <>
      <Who
        name={a.contact.name}
        title={a.quiz_title}
        sub={`${a.course_title} · lượt ${a.attempt_no} · ${dayMonth(a.submitted_at)}`}
      />
      {a.questions.map((q: any) => (
        <div key={q.id} className="qzq-q">
          <p className="qzq-qt">
            {q.text} <small className="num">{q.points} điểm</small>
          </p>
          <blockquote className="qzq-ans">
            {q.answer || <i>(không trả lời)</i>}
          </blockquote>
          {(q.accepted?.length > 0 || q.explanation) && (
            <p className="qzq-hint">
              {q.accepted?.length > 0
                ? `Mong đợi: ${q.accepted.join(" / ")}`
                : `Gợi ý: ${q.explanation}`}
            </p>
          )}
          <div className="qzq-mark" role="group" aria-label="Chấm câu này">
            <button
              className={`btn${marks[q.id] === true ? "" : " secondary"}`}
              aria-pressed={marks[q.id] === true}
              onClick={() => setMarks({ ...marks, [q.id]: true })}
            >
              <Icon name="check" size={14} /> Đúng
            </button>
            <button
              className={`btn${marks[q.id] === false ? " danger" : " secondary"}`}
              aria-pressed={marks[q.id] === false}
              onClick={() => setMarks({ ...marks, [q.id]: false })}
            >
              Sai
            </button>
          </div>
        </div>
      ))}
      <label className="qzq-cm">
        <span>Nhận xét cho học viên</span>
        <Textarea
          value={comment}
          onChange={setComment}
          rows={2}
          maxLength={1000}
        />
      </label>
      <div className="qzq-foot">
        <button className="btn" disabled={!ready || busy} onClick={send}>
          Lưu & tiếp
        </button>
      </div>
    </>
  );
}

const RESULT: [string, string, string][] = [
  ["passed", "Đạt", ""],
  ["revision", "Cần sửa lại", " secondary"],
  ["failed", "Không đạt", " danger"],
];

/** A hand-in of an assignment: read it, write feedback, decide. */
function HandIn({ s, onDone }: { s: any; onDone: () => void }) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const decide = async (status: string) => {
    setBusy(true);
    const r = await act(
      () =>
        api.post(`/api/assignments/submissions/${s.id}/review`, {
          status,
          feedback,
        }),
      "Đã gửi nhận xét",
    );
    setBusy(false);
    if (r) onDone();
  };
  return (
    <>
      <Who
        name={s.contact.name}
        title={s.assignment_title}
        sub={`${s.course_title} · bài nộp ${s.attempt_no} · ${dayMonth(s.submitted_at)}`}
      />
      {s.text && <blockquote className="qzq-ans qzq-pre">{s.text}</blockquote>}
      {s.file_name && (
        <button
          className="btn secondary qzq-file"
          onClick={() =>
            void download(
              `/api/assignments/submissions/${s.id}/file`,
              s.file_name,
            )
          }
        >
          <Icon name="download" size={14} /> {s.file_name}
        </button>
      )}
      <label className="qzq-cm">
        <span>Nhận xét cho học viên</span>
        <Textarea
          value={feedback}
          onChange={setFeedback}
          rows={3}
          maxLength={5000}
        />
      </label>
      <div className="qzq-foot">
        {RESULT.map(([k, label, cls]) => (
          <button
            key={k}
            className={`btn${cls}`}
            disabled={busy}
            onClick={() => void decide(k)}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
