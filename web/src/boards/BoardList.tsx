import { useEffect, useState } from "react";
import { api } from "../api";
import { Icon, type IconName } from "../icons";
import { useSession } from "../session";
import {
  ActionMenu,
  Check,
  Empty,
  Link,
  PageHead,
  Spinner,
  Tabs,
  navigate,
  useLoad,
} from "../ui";
import { Mini } from "./Mini";
import { EmbedHosts } from "./EmbedHosts";
import { Gallery, NewBoard, Starters } from "./Templates";
import { useCatalogue } from "./store";
import type { BoardItem } from "./types";
import { SortableGrid } from "../sortable/Sortable";
import { A, dayMonth } from "../shell2/parts";

type Cat = ReturnType<typeof useCatalogue>;

function Card({
  b,
  catalogue,
  first,
}: {
  b: BoardItem;
  catalogue: Cat;
  first?: boolean;
}) {
  return (
    <Link
      to={`boards/${b.id}`}
      className="bd-card-link"
      tour={first ? "board-card" : undefined}
    >
      <span
        className="bd-card-mini"
        style={
          b.accent
            ? ({ "--bd-accent": b.accent } as React.CSSProperties)
            : undefined
        }
      >
        {b.preview?.length ? (
          <Mini cells={b.preview} accent={b.accent} catalogue={catalogue} />
        ) : (
          <span className="bd-card-blank">Trống</span>
        )}
      </span>
      <span className="bd-card-info">
        <b>
          <Icon name={(b.icon || "boards") as IconName} size={15} /> {b.name}
        </b>
        <span className="bd-card-badges">
          {b.scope === "shared" ? (
            <span className="bd-badge tone-blue">Cả nhóm</span>
          ) : (
            <span className="bd-badge">Cá nhân</span>
          )}
          {b.home && (
            <span className="bd-badge tone-green">
              <Icon name="house" size={11} /> Trang chủ
            </span>
          )}
          {b.access === "view" && <span className="bd-badge">Chỉ xem</span>}
          {b.viewers.length > 0 && (
            <span className="bd-badge tone-purple">
              {b.viewers.length} đang xem
            </span>
          )}
        </span>
        <span className="muted small">
          {b.widgets} widget ·{" "}
          {b.mine ? "của bạn" : `của ${b.owner_name || "không rõ"}`} ·{" "}
          {dayMonth(b.updated_at)}
        </span>
      </span>
    </Link>
  );
}

/** "Bảng làm việc": your own boards and the team's, plus the template gallery ("Mẫu", route boards/vorlagen). */
export function BoardList({
  tab,
  v2,
}: {
  tab: "boards" | "vorlagen";
  v2?: boolean;
}) {
  const session = useSession();
  const admin = session.user.role === "admin";
  const [all, setAll] = useState(false);
  const catalogue = useCatalogue();
  const [creating, setCreating] = useState(false);
  const [hosts, setHosts] = useState(false);
  const { data, error, loading, reload } = useLoad(
    () => api.get<{ boards: BoardItem[] }>(`/api/boards${all ? "?all=1" : ""}`),
    [all, session.locationId],
  );
  useEffect(() => {
    window.dispatchEvent(new Event("pghl:boards"));
  }, [data]);
  const mine = data?.boards.filter((b) => b.mine) ?? [];
  const team =
    data?.boards.filter((b) => !b.mine && b.scope === "shared") ?? [];
  const others =
    data?.boards.filter((b) => !b.mine && b.scope !== "shared") ?? [];
  const none = data && !data.boards.length;
  const groups: [string, string, BoardItem[]][] = [
    ["mine", "Bảng của tôi", mine],
    ["team", "Chia sẻ trong nhóm", team],
    ["others", "Bảng cá nhân của người khác", others],
  ];
  const shown = groups.filter((g) => g[2].length);

  const body =
    tab === "vorlagen" ? (
      <Gallery catalogue={catalogue} />
    ) : (
      <>
        {error && <p className="bd-error">{error}</p>}
        {loading && !data && <Spinner />}
        {none && (
          <div className="bd-hero">
            <h2>Bảng đầu tiên của bạn</h2>
            <p className="muted">
              Bắt đầu từ một bảng có sẵn – sau đó kéo, thêm hoặc nói với bảng để
              đổi.
            </p>
            <Starters catalogue={catalogue} />
            <p>
              <button
                type="button"
                className="btn secondary"
                onClick={() => setCreating(true)}
              >
                Tạo bảng trống
              </button>
            </p>
          </div>
        )}
        {shown.map(([key, label, list], gi) => (
          <section key={key} className="bd-section">
            {(shown.length > 1 || !v2) && <h3>{label}</h3>}
            <SortableGrid id={`boards.${key}`} className="bd-cards">
              {list.map((b, i) => (
                <Card
                  key={b.id}
                  b={b}
                  catalogue={catalogue}
                  first={gi === 0 && i === 0}
                />
              ))}
            </SortableGrid>
          </section>
        ))}
        {data && data.boards.length > 0 && !shown.length && (
          <Empty>Không có bảng nào.</Empty>
        )}
        {admin && !v2 && (
          <div className="bd-admin-row">
            <Check
              checked={all}
              onChange={setAll}
              label="Hiện cả bảng cá nhân của người khác (admin)"
            />
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setHosts(true)}
            >
              <Icon name="monitor" size={14} /> Địa chỉ được phép nhúng
            </button>
          </div>
        )}
      </>
    );

  const tabs: [string, string][] = [
    ["boards", "Bảng"],
    ["vorlagen", "Mẫu"],
  ];
  const go = (v: string) => navigate(v === "boards" ? "boards" : `boards/${v}`);

  return (
    <div
      className={v2 ? "s2-today r2 db2 bd-v2 bd-list-page" : "bd-list-page"}
      data-tour="boards-page"
    >
      {v2 ? (
        <>
          <A to="reports" className="r2-back">
            <Icon name="back" size={15} /> Báo cáo
          </A>
          <header className="t2-head r2-head">
            <div>
              <h1>Bảng làm việc</h1>
              <p>{data ? `${data.boards.length} bảng` : " "}</p>
            </div>
            <div className="t2-acts r2-acts">
              {admin && (
                <ActionMenu label="Thêm thao tác">
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => setAll(!all)}
                  >
                    <Icon name={all ? "eyeOff" : "eye"} size={15} />{" "}
                    {all
                      ? "Ẩn bảng cá nhân của người khác"
                      : "Hiện cả bảng cá nhân của người khác"}
                  </button>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => setHosts(true)}
                  >
                    <Icon name="monitor" size={15} /> Địa chỉ được phép nhúng
                  </button>
                </ActionMenu>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => setCreating(true)}
                data-tour="board-new"
              >
                <Icon name="plus" size={15} /> Bảng mới
              </button>
            </div>
          </header>
          <div className="c2-bar">
            <div className="c2-tabs" role="tablist" aria-label="Bảng làm việc">
              {tabs.map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={tab === k}
                  data-tour={`tab-${k}`}
                  onClick={() => go(k)}
                >
                  {l}
                  {k === "boards" && data ? (
                    <span className="num">{data.boards.length}</span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          <PageHead
            title="Bảng làm việc"
            sub="Tự ghép bảng của bạn từ các khối – kéo thả hoặc nói với bảng."
          >
            <button
              type="button"
              className="btn"
              onClick={() => setCreating(true)}
              data-tour="board-new"
            >
              <Icon name="plus" size={15} /> Bảng mới
            </button>
          </PageHead>
          <Tabs tabs={tabs} value={tab} onChange={go} />
        </>
      )}
      {body}
      {hosts && <EmbedHosts onClose={() => setHosts(false)} />}
      {creating && (
        <NewBoard
          catalogue={catalogue}
          onClose={() => (setCreating(false), reload())}
        />
      )}
    </div>
  );
}
