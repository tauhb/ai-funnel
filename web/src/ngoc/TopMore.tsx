import '../shell2/shell2.css';
import { Icon } from '../icons';
import { ActionMenu } from '../ui';
import { FeedbackButton } from '../pages/Feedback';
import { HelpButton } from '../tour/help';

/** The classic button itself (hidden): its window opens next to the "⋯". After the menu has closed, so that does not close it. */
const press = (selector: string) => setTimeout(() => document.querySelector<HTMLButtonElement>(`.ngoc-tools ${selector}`)?.click(), 30);

/** Top bar of shell v3: what is needed now and then, behind one "⋯". Nothing is removed – history, help, feedback, focus mode. */
export function TopMore({ focus }: { focus: () => void }) {
  return (
    <span className="ngoc-tools">
      <ActionMenu label="Công cụ khác" tour="top-more">
        <button type="button" className="btn secondary" onClick={() => window.dispatchEvent(new Event('pghl:verlauf'))}>
          <Icon name="history" size={16} /> Lịch sử thay đổi
        </button>
        <button type="button" className="btn secondary" onClick={focus}>
          <Icon name="sparkles" size={16} /> Chế độ tập trung
        </button>
        <button type="button" className="btn secondary" onClick={() => press('.help-btn')}>
          <Icon name="help" size={16} /> Hướng dẫn trang này
        </button>
        <button type="button" className="btn secondary" onClick={() => press('.fb-wrap > button, .fb-btn')}>
          <Icon name="conversations" size={16} /> Góp ý, báo lỗi
        </button>
      </ActionMenu>
      <HelpButton />
      <FeedbackButton />
    </span>
  );
}
