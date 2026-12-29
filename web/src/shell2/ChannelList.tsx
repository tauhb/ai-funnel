import { useLoad } from '../ui';
import { api } from '../api';
import { MetaRows } from '../pages/MetaChannels';
import { MoreChannelRows } from '../pages/ChannelSettings';
import { Slot } from '../slots';
import { SetRow, SetRows, type RowState } from './SetRow';

/** Cài đặt → Kênh liên lạc: every channel on one page, each a row with its state; e-mail, phone and web chat lead to their own pages. */
export function ChannelList() {
  const loc = useLoad<any>(() => api.get('/api/location'), []);
  const tel = useLoad<any>(() => api.get('/api/telephony/settings').catch(() => null), []);
  const s = loc.data?.settings;
  const email = s?.email?.provider ?? 'log';
  const wait = (on: boolean, st: RowState): RowState | undefined => (on ? st : undefined);
  return (
    <div data-tour="more-channels">
      <SetRows title="Khách nhắn đến">
        <MetaRows />
        <Slot name="channels.meta" />
        <MoreChannelRows part="customers" />
        <SetRow icon="chat" label="Chat trên website" sub="Ô chat trên trang của bạn" state={wait(!!s, s?.chat?.enabled ? ['Đang bật', 'ok'] : ['Đang tắt'])} to="settings/chat" />
      </SetRows>
      <SetRows title="Gửi đi và gọi">
        <SetRow icon="email" label="Email và SMS" sub={s && email === 'log' ? 'Email đang ở chế độ thử, không gửi thật' : 'Địa chỉ và số gửi tin cho khách'} state={wait(!!s, email === 'log' ? ['Chế độ thử', 'wait'] : ['Đã thiết lập', 'ok'])} to="settings/messaging" />
        <SetRow icon="phone" label="Tổng đài" sub="Gọi và nghe trên trình duyệt" state={wait(!!tel.data, tel.data?.ready ? ['Sẵn sàng', 'ok'] : ['Chưa nối'])} to="settings/telephony" />
      </SetRows>
      <SetRows title="Nội bộ và thông báo">
        <MoreChannelRows part="team" />
      </SetRows>
    </div>
  );
}
