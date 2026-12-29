import { useState } from "react";
import { Icon } from "../icons";
import { api } from "../api";
import {
  act,
  ActionMenu,
  confirmAsk,
  navigate,
  pressable,
  Spinner,
  useLoad,
} from "../ui";
import { PageSuspense, lazyPages } from "../lazy";
import { A, dayMonth } from "./parts";
import {
  passRate,
  parseQuizRoute,
  reviewQueue,
  type QuizTab,
} from "./quizzes-model";
import { QuizBuilder } from "./QuizBuilder";
import { QuizReview } from "./QuizReview";
import "./quizzes.css";

/**
 * Quiz & chứng chỉ of shell v2 (route quizzes[/<tab>], quizzes/new, quizzes/<id>[/results]). The list: a title line with
 * "+ Quiz", the tabs Quiz · Chờ chấm · Bài tập · Chứng chỉ and a five-column table (cards on a phone). A quiz opens in the
 * builder (QuizBuilder.tsx), "Chờ chấm" is one answer at a time (QuizReview.tsx). Assignments and certificates keep the
 * classic panels (pages/QuizReviews.tsx, pages/Certificates.tsx), loaded on demand. Same API as pages/Quizzes.tsx.
 */

const { AssignmentsTab } = lazyPages(
  () => import("../pages/QuizReviews"),
  "AssignmentsTab",
);
const { CertificatesTab } = lazyPages(
  () => import("../pages/Certificates"),
  "CertificatesTab",
);

export function QuizzesHome({ path }: { path: string[] }) {
  const r = parseQuizRoute(path);
  if ("quiz" in r)
    return (
      <QuizBuilder
        key={r.quiz}
        id={r.quiz === "new" ? "" : r.quiz}
        view={r.view}
      />
    );
  return <QuizList tab={r.tab} />;
}

const pct = (n: number | null) => (n === null ? "—" : `${n}%`);

function QuizList({ tab }: { tab: QuizTab }) {
  const list = useLoad(() => api.get<any[]>("/api/quizzes"), []);
  const reviews = useLoad(() => api.get<any>("/api/quizzes/reviews"), []);
  const [busy, setBusy] = useState(false);
  const queue = reviewQueue(reviews.data);
  const go = (t: QuizTab) => navigate(t ? `quizzes/${t}` : "quizzes");
  const remove = async (q: any) => {
    if (
      !confirmAsk(
        `Xóa quiz “${q.title}” cùng mọi lượt làm? Bài học sẽ để trống.`,
      )
    )
      return;
    setBusy(true);
    if (await act(() => api.del(`/api/quizzes/${q.id}`), "Đã xóa quiz"))
      list.reload();
    setBusy(false);
  };
  const quizzes = list.data ?? [];
  const sub = list.data
    ? quizzes.length
      ? `${quizzes.length} quiz trong ${new Set(quizzes.map((q) => q.course_id)).size} khóa học`
      : "Bài kiểm tra tự chấm điểm trong khóa học của bạn"
    : "";

  return (
    <div className="s2-today qz" data-tour="quiz-list">
      <header className="t2-head">
        <div>
          <h1>Quiz & chứng chỉ</h1>
          <p>{sub}</p>
        </div>
        <div className="t2-acts qz-acts">
          <ActionMenu tour="quiz-more">
            <A to="courses" className="btn secondary">
              <Icon name="courses" size={15} /> Về Khóa học
            </A>
            <A to="quizzes?view=full" className="btn secondary">
              Bản đầy đủ
            </A>
          </ActionMenu>
          <button
            className="btn"
            data-tour="quiz-new"
            onClick={() => navigate("quizzes/new")}
          >
            + Quiz
          </button>
        </div>
      </header>

      <div className="c2-bar qz-bar">
        <div
          className="c2-tabs"
          role="tablist"
          aria-label="Phần của Quiz & chứng chỉ"
        >
          <button role="tab" aria-selected={tab === ""} onClick={() => go("")}>
            Quiz <span className="num">{list.data ? quizzes.length : ""}</span>
          </button>
          <button
            role="tab"
            aria-selected={tab === "reviews"}
            onClick={() => go("reviews")}
            data-tour="quiz-pending tab-reviews"
          >
            Chờ chấm{" "}
            {queue.length > 0 ? (
              <span className="qz-count num">{queue.length}</span>
            ) : (
              <span className="num">0</span>
            )}
          </button>
          <button
            role="tab"
            aria-selected={tab === "assignments"}
            onClick={() => go("assignments")}
            data-tour="tab-assignments"
          >
            Bài tập
          </button>
          <button
            role="tab"
            aria-selected={tab === "certificates"}
            onClick={() => go("certificates")}
            data-tour="tab-certificates"
          >
            Chứng chỉ
          </button>
        </div>
      </div>

      {tab === "" &&
        (!list.data ? (
          <Spinner />
        ) : quizzes.length ? (
          <table className="t2-table qz-table">
            <thead>
              <tr>
                <th>Tên</th>
                <th className="qz-hm">Khóa học</th>
                <th className="qz-n">Lượt làm</th>
                <th className="qz-n">Tỉ lệ đạt</th>
                <th className="qz-d">Cập nhật</th>
                <th className="qz-menu">
                  <span className="qz-sr">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {quizzes.map((q) => (
                <tr
                  key={q.id}
                  {...pressable(() => navigate(`quizzes/${q.id}`))}
                  aria-label={q.title}
                >
                  <td className="qz-name">
                    <b>{q.title}</b>
                    <small>
                      {q.question_count} câu · đạt từ {q.pass_percent}%
                      {q.stats.pending > 0 && (
                        <>
                          {" · "}
                          <span className="qz-wait">
                            {q.stats.pending} chờ chấm
                          </span>
                        </>
                      )}
                    </small>
                    <small className="qz-only-phone">{q.course_title}</small>
                  </td>
                  <td className="qz-hm qz-muted">{q.course_title}</td>
                  <td className="qz-n num" data-label="Lượt làm">
                    {q.stats.attempts}
                  </td>
                  <td className="qz-n num" data-label="Tỉ lệ đạt">
                    {pct(passRate(q.stats))}
                  </td>
                  <td className="qz-d num qz-muted" data-label="Cập nhật">
                    {dayMonth(q.updated_at)}
                  </td>
                  <td
                    className="qz-menu"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <ActionMenu label={`Thao tác cho ${q.title}`}>
                      <button
                        className="btn secondary"
                        onClick={() => navigate(`quizzes/${q.id}`)}
                      >
                        Sửa câu hỏi
                      </button>
                      <button
                        className="btn secondary"
                        onClick={() => navigate(`quizzes/${q.id}/results`)}
                      >
                        Kết quả & lượt làm
                      </button>
                      <A
                        to={`courses/${q.course_id}`}
                        className="btn secondary"
                      >
                        Mở khóa học
                      </A>
                      <button
                        className="btn secondary danger-text"
                        disabled={busy}
                        onClick={() => void remove(q)}
                      >
                        Xóa quiz
                      </button>
                    </ActionMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="qz-empty">
            <Icon name="award" size={28} />
            <p>
              Chưa có quiz nào. Quiz là một bài học có câu hỏi, tự chấm điểm.
            </p>
            <button className="btn" onClick={() => navigate("quizzes/new")}>
              Tạo quiz đầu tiên
            </button>
          </div>
        ))}

      {tab === "reviews" &&
        (reviews.data ? (
          <QuizReview
            queue={queue}
            reload={() => (reviews.reload(), list.reload())}
          />
        ) : (
          <Spinner />
        ))}
      {tab === "assignments" && (
        <div className="qz-classic">
          <PageSuspense>
            <AssignmentsTab />
          </PageSuspense>
        </div>
      )}
      {tab === "certificates" && (
        <div className="qz-classic">
          <PageSuspense>
            <CertificatesTab />
          </PageSuspense>
        </div>
      )}
    </div>
  );
}
