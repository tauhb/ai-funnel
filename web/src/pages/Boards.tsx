import { BoardList } from '../boards/BoardList';
import { BoardView } from '../boards/BoardView';
import '../shell2/reports.css';
import '../shell2/dashboards.css';
import '../boards/boards.css';

/**
 * Living Boards ("Bảng làm việc"): workspaces composed from widgets by dragging or by telling the board what you want.
 * Routes: `boards` (list), `boards/vorlagen` (templates), `boards/<id>` (a board). Docs: docs/living-boards.md.
 * `v2`: shell v2 without `?view=full` – the head, the cards and the widgets take the look of Bảng tổng hợp (shell2/DashboardBoard.tsx).
 */
export function Boards({ id, v2 }: { id?: string; v2?: boolean }) {
  if (id && id !== 'vorlagen') return <BoardView key={id} id={id} v2={v2} />;
  return <BoardList tab={id === 'vorlagen' ? 'vorlagen' : 'boards'} v2={v2} />;
}
