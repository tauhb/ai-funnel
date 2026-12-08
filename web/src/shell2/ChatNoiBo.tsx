import { lazyPages } from '../lazy';
import './chat-noi-bo.css';

/**
 * Chat nội bộ of shell v2: the team chat (pages/TeamChat.tsx) in the look of the inbox – the list of channels and direct
 * messages as calm rows with the last message, the conversation filling the screen. Realtime, threads, the composer with
 * files and mentions, pins and every dialog are the classic page's own; only the look differs (chat-noi-bo.css).
 */
const { TeamChat } = lazyPages(() => import('../pages/TeamChat'), 'TeamChat');

export function ChatNoiBo({ id }: { id?: string }) {
  return <TeamChat id={id} look="v2" />;
}
