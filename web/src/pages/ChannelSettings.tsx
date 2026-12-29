import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../icons';
import { api, dt } from '../api';
import { Check, CodeBox, Field, Input, MergeHint, Spinner, Textarea, act, confirmAsk, useLoad } from '../ui';
import { SignupLink } from '../referrals';
import { MoreFields } from '../areas/fields';
import { RowWait, SetRow, SetRows, type RowState } from '../shell2/SetRow';

/**
 * Einstellungen → Weitere Kanäle: Telegram, Discord, Slack (Team) and browser push to contacts,
 * plus the workflow step editors of these channels.
 */

type Result = { ok: boolean; info?: string; error?: string } | undefined;
const KEEP = '•••••• gespeichert – leer lassen zum Behalten';
const INBOX_CHANNELS: [string, string][] = [['email', 'E-Mail'], ['sms', 'SMS'], ['chat', 'Website-Chat'], ['whatsapp', 'WhatsApp'], ['messenger', 'Messenger'], ['instagram', 'Instagram'], ['zalo', 'Zalo cá nhân'], ['zalo_oa', 'Zalo OA'], ['telegram', 'Telegram'], ['discord', 'Discord']];

function Line({ r }: { r: Result }) {
  if (!r) return null;
  return <div className={`meta-result ${r.ok ? 'ok' : 'err'}`}>{r.ok ? <><Icon name="ok" size={14} /> {r.info}</> : <><Icon name="fail" size={14} /> {r.error}</>}</div>;
}

/** One channel as a row of the list: its state stays visible, the form opens below. */
function Channel({ icon, title, sub, on, label, state, tour, holds, open, children }: { icon: IconName; title: string; sub: string; on: boolean; label?: string; state?: RowState; tour: string; holds?: string; open?: boolean; children: ReactNode }) {
  return (
    <SetRow icon={icon} label={title} sub={label ? <span>{label}</span> : sub} state={state ?? (on ? ['Đã nối', 'ok'] : ['Chưa nối'])} tour={tour} holds={holds} open={open}>
      {children}
    </SetRow>
  );
}

function Status({ at, error }: { at?: string | null; error?: string | null }) {
  if (!at && !error) return null;
  return (
    <p className="muted small">
      {at && <>Letzter Eingang: {dt(at)}. </>}
      {error && <span style={{ color: 'var(--red)' }}>{error}</span>}
    </p>
  );
}

/** Runs a settings call and shows its answer under the card instead of a toast. */
async function attempt(fn: () => Promise<any>, set: (r: Result) => void, ok: (r: any) => string) {
  try {
    const r = await fn();
    set({ ok: true, info: ok(r) });
    return r;
  } catch (e) {
    set({ ok: false, error: (e as Error).message });
    return undefined;
  }
}

/** The channels beyond Meta, as rows: `customers` = those customers write on, `team` = Slack, Discord and browser push. */
export function MoreChannelRows({ part }: { part: 'customers' | 'team' }) {
  return part === 'customers' ? (
    <>
      <ZaloOaCard />
      <ZaloCard />
      <TelegramCard />
    </>
  ) : (
    <>
      <DiscordCard />
      <SlackCard />
      <PushCard />
    </>
  );
}

export function MoreChannelSettings() {
  return (
    <div className="meta-settings" data-tour="more-channels">
      <p className="muted">
        Weitere Kanäle für den Posteingang. Tokens werden verschlüsselt gespeichert und nie wieder angezeigt. Anleitung mit Kosten und Webhook-Adressen: <code>docs/channels.md</code>.
      </p>
      <SetRows>
        <MoreChannelRows part="customers" />
        <MoreChannelRows part="team" />
      </SetRows>
    </div>
  );
}

/** AI Funnel: a personal Zalo account by QR code (unofficial – the risk is accepted before the code appears). */
function ZaloCard() {
  const s = useLoad(() => api.get('/api/settings/channels/zalo').catch(() => ({ off: true })), []);
  const [risk, setRisk] = useState(false);
  const [login, setLogin] = useState<any>(null);
  const [res, setRes] = useState<Result>();
  const polling = login && (login.status === 'waiting' || login.status === 'scanned' || login.status === 'starting');
  useEffect(() => {
    if (!polling) return;
    const t = setTimeout(async () => {
      const r = await api.get<any>('/api/settings/channels/zalo/login').catch(() => null);
      if (!r) return;
      if (r.status === 'done') (setLogin(null), setRes({ ok: true, info: `Đã kết nối Zalo ${r.account?.name ?? ''}` }), s.reload());
      else setLogin(r);
    }, 1500);
    return () => clearTimeout(t);
  }, [login]);
  if (!s.data) return <RowWait />;
  const d = s.data;
  if (d.off) return null;
  const start = async () => {
    setRes(undefined);
    const r = await attempt(() => api.post('/api/settings/channels/zalo/login', { accept_risk: true }), setRes, () => '');
    if (r) (setRes(undefined), setLogin({ status: 'starting' }));
  };
  const cancel = async () => (await api.del('/api/settings/channels/zalo/login').catch(() => null), setLogin(null), setRes(undefined));
  return (
    <Channel
      icon="chat"
      title="Zalo cá nhân"
      sub="Quét mã QR, có rủi ro bị khóa"
      on={d.configured}
      label={d.account?.name}
      state={d.configured ? (d.online ? ['Đang nhận tin', 'ok'] : ['Mất kết nối', 'wait']) : undefined}
      tour="channels-zalo"
    >
      {!d.configured && !login && (
        <>
          <p className="muted small">
            Quét mã QR bằng ứng dụng Zalo (như đăng nhập Zalo Web) để nhận và trả lời tin nhắn 1-1 ngay trong hộp tin nhắn. Tin nhóm không được đưa vào.
          </p>
          <div className="meta-result err" style={{ display: 'block' }}>
            <b>Rủi ro:</b> Zalo không có API chính thức cho tài khoản cá nhân. Cách này dùng thư viện không chính thức, trái điều khoản của Zalo – tài khoản có thể bị khóa. Mở Zalo Web ở nơi khác sẽ ngắt kết nối ở đây. Nên dùng một số Zalo bán hàng riêng, hoặc dùng <b>Zalo OA</b>.
          </div>
          <Check checked={risk} onChange={setRisk} label="Tôi hiểu rủi ro và tự chịu trách nhiệm với tài khoản Zalo này" />
          <div className="row">
            <button className="btn" disabled={!risk} onClick={start}>
              Hiện mã QR
            </button>
          </div>
        </>
      )}
      {login && (
        <div className="row" style={{ alignItems: 'center', gap: 20 }}>
          {login.qr ? <img src={login.qr} alt="Mã QR đăng nhập Zalo" width={200} height={200} style={{ borderRadius: 8, background: '#fff' }} /> : <Spinner />}
          <div>
            <p>
              {login.status === 'scanned' ? <>Đã quét bởi <b>{login.name}</b> – xác nhận đăng nhập trên điện thoại.</> : login.status === 'expired' ? 'Mã QR đã hết hạn.' : login.status === 'declined' ? 'Đăng nhập bị từ chối trên điện thoại.' : login.status === 'error' ? `Lỗi: ${login.error}` : 'Mở Zalo trên điện thoại → biểu tượng QR → quét mã này.'}
            </p>
            <div className="row">
              {['expired', 'declined', 'error'].includes(login.status) && (
                <button className="btn" onClick={start}>
                  Tạo mã mới
                </button>
              )}
              <button className="btn ghost" onClick={cancel}>
                Hủy
              </button>
            </div>
          </div>
        </div>
      )}
      {d.configured && (
        <div className="row">
          {!d.online && (
            <button className="btn" onClick={async () => (await attempt(() => api.post('/api/settings/channels/zalo/reconnect'), setRes, (r) => (r.online ? 'Đã kết nối lại' : r.last_error ?? 'Chưa kết nối được'))) && s.reload()}>
              Kết nối lại
            </button>
          )}
          <button className="btn ghost danger-text" onClick={async () => confirmAsk('Đăng xuất Zalo cá nhân? Tin nhắn cũ vẫn được giữ.') && (await act(() => api.del('/api/settings/channels/zalo'), 'Đã đăng xuất')) && s.reload()}>
            Đăng xuất
          </button>
        </div>
      )}
      <Line r={res} />
      {d.configured && <Status at={d.last_webhook_at} error={d.online ? null : d.last_error} />}
    </Channel>
  );
}

/** AI Funnel: Zalo Official Account through the official Open API (OAuth v4 + webhook). */
function ZaloOaCard() {
  const s = useLoad(() => api.get('/api/settings/channels/zalo-oa'), []);
  const [f, setF] = useState({ app_id: '', secret_key: '', oa_secret_key: '', access_token: '', refresh_token: '' });
  const [res, setRes] = useState<Result>(() => {
    const m = new URLSearchParams(location.search).get('zalo_oa');
    return m ? (m === 'ok' ? { ok: true, info: 'Đã kết nối Zalo OA' } : { ok: false, error: m }) : undefined;
  });
  useEffect(() => {
    if (s.data) setF((x) => ({ ...x, app_id: s.data.app_id ?? '' }));
  }, [s.data]);
  if (!s.data) return <RowWait />;
  const d = s.data;
  const keysSet = !!d.app_id && d.secrets?.secret_key;
  const save = async () => {
    const r = await act(() => api.put('/api/settings/channels/zalo-oa', { ...f, secret_key: f.secret_key || undefined, oa_secret_key: f.oa_secret_key || undefined, access_token: f.access_token || undefined, refresh_token: f.refresh_token || undefined }), 'Đã lưu');
    if (r) (s.setData(r), setF((x) => ({ ...x, secret_key: '', oa_secret_key: '', access_token: '', refresh_token: '' })));
  };
  const connect = async () => {
    const r = await attempt(() => api.post<{ url: string }>('/api/settings/channels/zalo-oa/authorize'), setRes, () => 'Đang mở trang cấp quyền của Zalo …');
    if (r?.url) window.location.href = r.url;
  };
  return (
    <Channel icon="chat" title="Zalo OA" sub="Tài khoản chính thức của doanh nghiệp" on={d.configured} label={d.oa?.name} open={!!res} tour="channels-zalo-oa">
      <p className="muted small">
        API chính thức của Zalo. Tạo ứng dụng ở <b>developers.zalo.me</b>, liên kết với OA, đặt <b>Callback URL</b> và <b>Webhook URL</b> như bên dưới, bật các sự kiện “người dùng gửi tin”. Chỉ trả lời được trong 7 ngày kể từ lần khách nhắn gần nhất (miễn phí trong 48 giờ).
      </p>
      <div className="grid2">
        <Field label="App ID">
          <Input value={f.app_id} onChange={(v) => setF({ ...f, app_id: v })} placeholder="1234567890123456789" />
        </Field>
        <Field label="Secret Key của ứng dụng">
          <Input type="password" autoComplete="new-password" value={f.secret_key} onChange={(v) => setF({ ...f, secret_key: v })} placeholder={d.secrets?.secret_key ? KEEP : ''} />
        </Field>
        <Field label="OA Secret Key (trang Webhook)" hint="Dùng để kiểm tra chữ ký sự kiện Zalo gửi về.">
          <Input type="password" autoComplete="new-password" value={f.oa_secret_key} onChange={(v) => setF({ ...f, oa_secret_key: v })} placeholder={d.secrets?.oa_secret_key ? KEEP : ''} />
        </Field>
      </div>
      <Field label="Callback URL và Webhook URL">
        <CodeBox text={d.callback_url} />
        <CodeBox text={d.webhook_url} />
      </Field>
      <MoreFields id="channels-zalo-oa" label="Dán token thủ công">
        <div className="grid2">
          <Field label="Access token" hint="Từ API Explorer của Zalo, nếu không dùng nút Kết nối OA.">
            <Input type="password" autoComplete="new-password" value={f.access_token} onChange={(v) => setF({ ...f, access_token: v })} />
          </Field>
          <Field label="Refresh token">
            <Input type="password" autoComplete="new-password" value={f.refresh_token} onChange={(v) => setF({ ...f, refresh_token: v })} />
          </Field>
        </div>
      </MoreFields>
      <div className="row">
        <button className="btn" onClick={save}>
          Lưu
        </button>
        <button className="btn secondary" disabled={!keysSet} onClick={connect}>
          {d.configured ? 'Kết nối lại OA' : 'Kết nối OA'}
        </button>
        {(d.configured || d.app_id) && (
          <button className="btn ghost danger-text" onClick={async () => confirmAsk('Ngắt kết nối Zalo OA? Tin nhắn cũ vẫn được giữ.') && (await act(() => api.del('/api/settings/channels/zalo-oa'), 'Đã ngắt')) && s.reload()}>
            Ngắt kết nối
          </button>
        )}
      </div>
      <Line r={res} />
      <Status at={d.last_webhook_at} error={d.last_error} />
    </Channel>
  );
}

function TelegramCard() {
  const s = useLoad(() => api.get('/api/settings/channels/telegram'), []);
  const [f, setF] = useState({ bot_token: '', welcome: '', start_tags: '' });
  const [campaign, setCampaign] = useState('');
  const [res, setRes] = useState<Result>();
  useEffect(() => {
    if (s.data) setF({ bot_token: '', welcome: s.data.welcome ?? '', start_tags: (s.data.start_tags ?? []).join(', ') });
  }, [s.data]);
  if (!s.data) return <RowWait />;
  const d = s.data;
  const save = async () => {
    const r = await act(() => api.put('/api/settings/channels/telegram', { ...f, bot_token: f.bot_token || undefined }), 'Gespeichert');
    if (r) (s.setData({ ...r, webhook_url: d.webhook_url }), setF((x) => ({ ...x, bot_token: '' })));
  };
  const link = d.bot ? `https://t.me/${d.bot.username}${/^[A-Za-z0-9_-]{1,64}$/.test(campaign) ? `?start=${campaign}` : ''}` : '';
  return (
    <Channel icon="telegram" title="Telegram" sub="Bot nhận tin nhắn riêng, miễn phí" on={d.configured} label={d.bot ? `@${d.bot.username}` : undefined} state={d.configured && !d.webhook_set ? ['Thiếu webhook', 'wait'] : undefined} tour="channels-telegram" holds="telegram-token telegram-deeplink telegram-actions">
      <SignupLink id="telegram" />
      <p className="muted small">
        Tạo bot với <b>@BotFather</b> (<code>/newbot</code>), dán token vào đây, bấm Lưu rồi bấm <b>Đặt webhook</b>. Miễn phí. Tin nhắn riêng sẽ vào hộp tin nhắn.
      </p>
      <Field label="Bot-Token" tour="telegram-token">
        <Input type="password" autoComplete="new-password" value={f.bot_token} onChange={(v) => setF({ ...f, bot_token: v })} placeholder={d.token_set ? KEEP : '123456789:AA…'} />
      </Field>
      {d.bot && (
        <div className="grid2" data-tour="telegram-deeplink">
          <Field label="Kampagnen-Link (Quelle für neue Leads)" hint="Wer den Link öffnet und „Start“ drückt, wird Kontakt mit Quelle telegram / bot / Kampagne – Auslöser „Telegram-Bot gestartet“.">
            <Input value={campaign} onChange={setCampaign} placeholder="z. B. messe-2026" maxLength={64} />
          </Field>
          <Field label="Link">
            <CodeBox text={link} />
          </Field>
        </div>
      )}
      <MoreFields id="channels-telegram" values={[d.start_tags, d.welcome]}>
        <Field label="Tags beim Start (Komma)">
          <Input value={f.start_tags} onChange={(v) => setF({ ...f, start_tags: v })} placeholder="telegram-lead" />
        </Field>
        <Field label="Begrüßung nach /start (optional)" hint={<MergeHint />}>
          <Textarea value={f.welcome} onChange={(v) => setF({ ...f, welcome: v })} rows={2} placeholder="Hallo {{contact.first_name|}}, danke für deine Nachricht! Wir melden uns gleich." />
        </Field>
        <Field label="Webhook-Adresse (setzt „Webhook setzen“ automatisch)">
          <CodeBox text={d.webhook_url} />
        </Field>
      </MoreFields>
      <div className="row" data-tour="telegram-actions">
        <button className="btn" onClick={save}>
          Speichern
        </button>
        <button className="btn secondary" disabled={!d.configured} onClick={async () => (await attempt(() => api.post('/api/settings/channels/telegram/webhook'), setRes, () => 'Webhook gesetzt – Nachrichten kommen jetzt an')) && s.reload()}>
          Webhook setzen
        </button>
        <button className="btn secondary" disabled={!d.configured} onClick={() => attempt(() => api.post('/api/settings/channels/telegram/test'), setRes, (r) => r.info)}>
          Verbindung testen
        </button>
        {d.token_set && (
          <button className="btn ghost danger-text" onClick={async () => confirmAsk('Telegram trennen? Bisherige Nachrichten bleiben erhalten.') && (await act(() => api.del('/api/settings/channels/telegram'), 'Getrennt')) && s.reload()}>
            Trennen
          </button>
        )}
      </div>
      <Line r={res} />
      <Status at={d.last_webhook_at} error={d.last_error} />
    </Channel>
  );
}

function DiscordCard() {
  const s = useLoad(() => api.get('/api/settings/channels/discord'), []);
  const [f, setF] = useState({ bot_token: '', channel_ids: '', reply_in_channel: false, command_reply: '' });
  const [res, setRes] = useState<Result>();
  useEffect(() => {
    if (s.data) setF({ bot_token: '', channel_ids: (s.data.channel_ids ?? []).join(', '), reply_in_channel: !!s.data.reply_in_channel, command_reply: s.data.command_reply ?? '' });
  }, [s.data]);
  if (!s.data) return <RowWait />;
  const d = s.data;
  const gw = d.gateway?.status;
  const save = async () => {
    const r = await act(() => api.put('/api/settings/channels/discord', { ...f, bot_token: f.bot_token || undefined }), 'Gespeichert');
    if (r) (s.setData(r), setF((x) => ({ ...x, bot_token: '' })));
  };
  return (
    <Channel
      icon="discord"
      title="Discord"
      sub="Tin nhắn riêng và kênh trên máy chủ của bạn"
      on={d.configured}
      label={d.bot?.name}
      state={d.configured ? (gw === 'ready' ? ['Đang nhận tin', 'ok'] : gw === 'error' ? ['Lỗi kết nối', 'bad'] : ['Đang nối …', 'wait']) : undefined}
      tour="channels-discord"
      holds="discord-token discord-actions"
    >
      <SignupLink id="discord" />
      <p className="muted small">
        Trong <b>Discord Developer Portal</b>, tạo một ứng dụng có bot, vào mục <b>Bot</b> bật <b>Message Content Intent</b> rồi sao chép token. Tin nhắn riêng gửi bot và tin trong các kênh đã chọn sẽ vào hộp tin nhắn. Miễn phí.
      </p>
      <div className="grid2">
        <Field label="Bot-Token" tour="discord-token">
          <Input type="password" autoComplete="new-password" value={f.bot_token} onChange={(v) => setF({ ...f, bot_token: v })} placeholder={d.token_set ? KEEP : 'MTIz…'} />
        </Field>
        <Field label="Kanal-IDs, die mitgelesen werden (Komma)" hint="Rechtsklick auf den Kanal → ID kopieren (Entwicklermodus). Leer = nur Direktnachrichten.">
          <Input value={f.channel_ids} onChange={(v) => setF({ ...f, channel_ids: v })} placeholder="1234567890123456789" />
        </Field>
      </div>
      {d.invite_url && (
        <p className="small">
          <a href={d.invite_url} target="_blank" rel="noreferrer">
            <Icon name="external" size={13} /> Bot auf deinen Server einladen
          </a>
        </p>
      )}
      <MoreFields id="channels-discord" values={[d.reply_in_channel, d.command_reply]}>
        <Check checked={f.reply_in_channel} onChange={(v) => setF({ ...f, reply_in_channel: v })} label="Auf Kanal-Nachrichten im Kanal antworten (sonst per Direktnachricht)" />
        <Field label="Antwort auf /support (nur für die Person sichtbar)">
          <Input value={f.command_reply} onChange={(v) => setF({ ...f, command_reply: v })} placeholder="Danke! Wir antworten dir per Direktnachricht." />
        </Field>
        <Field label="Interactions Endpoint URL (Developer Portal → General Information, für /support)">
          <CodeBox text={d.interactions_url} />
        </Field>
      </MoreFields>
      <div className="row" data-tour="discord-actions">
        <button className="btn" onClick={save}>
          Speichern
        </button>
        <button className="btn secondary" disabled={!d.configured} onClick={() => attempt(() => api.post('/api/settings/channels/discord/test'), setRes, (r) => r.info).then(() => s.reload())}>
          Verbindung testen
        </button>
        <button className="btn secondary" disabled={!d.configured} onClick={() => attempt(() => api.post('/api/settings/channels/discord/commands'), setRes, () => 'Befehl /support registriert (erscheint nach einigen Minuten)')}>
          /support registrieren
        </button>
        {d.token_set && (
          <button className="btn ghost danger-text" onClick={async () => confirmAsk('Discord trennen? Bisherige Nachrichten bleiben erhalten.') && (await act(() => api.del('/api/settings/channels/discord'), 'Getrennt')) && s.reload()}>
            Trennen
          </button>
        )}
      </div>
      <Line r={res} />
      <Status at={d.last_webhook_at} error={d.gateway?.error || d.last_error} />
    </Channel>
  );
}

function SlackCard() {
  const s = useLoad(() => api.get('/api/settings/channels/slack'), []);
  const [f, setF] = useState({ mode: 'bot', bot_token: '', signing_secret: '', channel: '', webhook_url: '', channels: [] as string[] });
  const [res, setRes] = useState<Result>();
  useEffect(() => {
    if (s.data) setF({ mode: s.data.mode, bot_token: '', signing_secret: '', webhook_url: '', channel: s.data.channel ?? '', channels: s.data.channels ?? [] });
  }, [s.data]);
  if (!s.data) return <RowWait />;
  const d = s.data;
  const save = async () => {
    const body: Record<string, any> = { mode: f.mode, channel: f.channel, channels: f.channels };
    for (const k of ['bot_token', 'signing_secret', 'webhook_url'] as const) if (f[k]) body[k] = f[k];
    const r = await act(() => api.put('/api/settings/channels/slack', body), 'Gespeichert');
    if (r) s.setData(r);
  };
  const toggle = (ch: string, on: boolean) => setF({ ...f, channels: on ? [...f.channels, ch] : f.channels.filter((x) => x !== ch) });
  return (
    <Channel icon="slack" title="Slack (Team)" sub="Báo tin khách cho nhân viên và trả lời ngay trong Slack" on={d.configured} label={d.team || (d.mode === 'webhook' ? 'Webhook' : undefined)} state={d.configured && d.mode === 'bot' && !d.replies ? ['Chỉ báo tin', 'wait'] : undefined} tour="channels-slack" holds="slack-token slack-actions">
      <SignupLink id="slack" />
      <p className="muted small">Neue Kundennachrichten erscheinen als Thread in einem Slack-Kanal. Wer im Thread antwortet, schreibt dem Kunden über seinen Kanal (E-Mail, SMS, WhatsApp, Telegram …). Nachrichten mit <code>//</code> am Anfang bleiben intern.</p>
      <div className="seg" role="group" aria-label="Art" style={{ marginBottom: 10 }}>
        <button type="button" className={f.mode === 'bot' ? 'on' : ''} onClick={() => setF({ ...f, mode: 'bot' })}>
          Slack-App (mit Antworten)
        </button>
        <button type="button" className={f.mode === 'webhook' ? 'on' : ''} onClick={() => setF({ ...f, mode: 'webhook' })}>
          Nur Incoming Webhook
        </button>
      </div>
      {f.mode === 'bot' ? (
        <>
          <div className="grid2">
            <Field label="Bot User OAuth Token" tour="slack-token">
              <Input type="password" autoComplete="new-password" value={f.bot_token} onChange={(v) => setF({ ...f, bot_token: v })} placeholder={d.bot_token_set ? KEEP : 'xoxb-…'} />
            </Field>
            <Field label="Kanal-ID" hint="Kanal → Details → ganz unten; Bot mit /invite in den Kanal holen">
              <Input value={f.channel} onChange={(v) => setF({ ...f, channel: v })} placeholder="C0123ABCD" />
            </Field>
          </div>
          <MoreFields id="channels-slack-replies" label="Antworten aus Slack" values={[d.signing_secret_set]}>
            <Field label="Signing Secret (für Antworten aus Slack)">
              <Input type="password" autoComplete="new-password" value={f.signing_secret} onChange={(v) => setF({ ...f, signing_secret: v })} placeholder={d.signing_secret_set ? KEEP : 'Basic Information → App Credentials'} />
            </Field>
            <Field label="Request URL für Event Subscriptions (Bot-Events message.channels, message.groups)">
              <CodeBox text={d.events_url} />
            </Field>
          </MoreFields>
        </>
      ) : (
        <Field label="Incoming-Webhook-Adresse">
          <Input type="password" autoComplete="new-password" value={f.webhook_url} onChange={(v) => setF({ ...f, webhook_url: v })} placeholder={d.webhook_url_set ? KEEP : 'https://hooks.slack.com/services/…'} />
        </Field>
      )}
      <MoreFields id="channels-slack-filter" values={[d.channels]}>
        <div className="field">
          <span>Welche Kanäle weiterleiten? (nichts gewählt = alle)</span>
          <div className="chan-checks">
            {INBOX_CHANNELS.map(([k, l]) => (
              <Check key={k} checked={f.channels.includes(k)} onChange={(v) => toggle(k, v)} label={l} />
            ))}
          </div>
        </div>
      </MoreFields>
      <div className="row" data-tour="slack-actions">
        <button className="btn" onClick={save}>
          Speichern
        </button>
        <button className="btn secondary" disabled={!d.configured} onClick={() => attempt(() => api.post('/api/settings/channels/slack/test'), setRes, (r) => r.info)}>
          Testnachricht
        </button>
        {d.configured && (
          <button className="btn ghost danger-text" onClick={async () => confirmAsk('Slack trennen?') && (await act(() => api.del('/api/settings/channels/slack'), 'Getrennt')) && s.reload()}>
            Trennen
          </button>
        )}
      </div>
      <Line r={res} />
      <Status at={d.last_webhook_at} error={d.last_error} />
    </Channel>
  );
}

function PushCard() {
  const s = useLoad(() => api.get('/api/settings/channels/push'), []);
  const [f, setF] = useState({ enabled: false, button: '', title: '', text: '' });
  useEffect(() => {
    if (s.data) setF({ enabled: s.data.enabled, button: s.data.button, title: s.data.title, text: s.data.text });
  }, [s.data]);
  if (!s.data) return <RowWait />;
  const d = s.data;
  return (
    <Channel icon="push" title="Push an Kontakte" sub="Chuông xin nhận thông báo trên phễu và website" on={d.enabled} label={d.enabled ? `${d.subscribers} người nhận` : undefined} tour="channels-push" holds="push-enabled">
      <p className="muted small">
        Besucher deiner Funnels und Websites können Browser-Benachrichtigungen erlauben (Glocke unten links). Sobald sie ein Formular ausfüllen, gehört die Anmeldung zum Kontakt – dann sendet die Workflow-Aktion <b>„Push an Kontakt“</b>. Kostenlos, ohne Fremddienst.
      </p>
      <Check checked={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} label="Glocke auf Funnels und Websites zeigen" tour="push-enabled" />
      <div className="grid2">
        <Field label="Text der Glocke">
          <Input value={f.button} onChange={(v) => setF({ ...f, button: v })} maxLength={40} />
        </Field>
        <Field label="Überschrift im Fenster">
          <Input value={f.title} onChange={(v) => setF({ ...f, title: v })} maxLength={80} />
        </Field>
      </div>
      <Field label="Erklärung im Fenster">
        <Textarea value={f.text} onChange={(v) => setF({ ...f, text: v })} rows={2} maxLength={400} />
      </Field>
      <Field label="Anmelde-Link (auch für E-Mails oder fremde Websites)" hint={`${d.linked} von ${d.subscribers} Anmeldungen gehören schon zu einem Kontakt.`}>
        <CodeBox text={d.subscribe_url} />
      </Field>
      <button className="btn" onClick={async () => { const r = await act(() => api.put('/api/settings/channels/push', f), 'Gespeichert'); if (r) s.setData(r); }}>
        Speichern
      </button>
    </Channel>
  );
}

// --- workflow steps -----------------------------------------------------------------------------

/** Workflow step: Zalo cá nhân or Zalo OA (only people who wrote to it; OA only within 7 days of their last message). */
export function ZaloStep({ step, set, oa }: { step: any; set: (p: any) => void; oa?: boolean }) {
  return (
    <>
      <Field label="Nội dung">
        <Textarea value={step.body} onChange={(v) => set({ body: v })} rows={4} />
      </Field>
      <Field label={oa ? 'Link ảnh (tùy chọn)' : 'Link tệp hoặc ảnh (tùy chọn)'} hint={oa ? 'Ảnh jpg/png tối đa 1 MB, link https.' : 'Link https, tối đa 20 MB.'}>
        <Input value={step.media_url} onChange={(v) => set({ media_url: v })} placeholder="https://…" />
      </Field>
      <MergeHint />
      <p className="muted small">{oa ? 'Chỉ gửi được cho khách đã nhắn OA trong 7 ngày qua.' : 'Chỉ gửi cho khách đã từng nhắn Zalo cá nhân của bạn. Gửi hàng loạt dễ bị Zalo khóa tài khoản.'}</p>
    </>
  );
}

export function TelegramStep({ step, set }: { step: any; set: (p: any) => void }) {
  return (
    <>
      <Field label="Text">
        <Textarea value={step.body} onChange={(v) => set({ body: v })} rows={4} />
      </Field>
      <Field label="Datei-Link (optional)" hint="https-Link zu Bild, PDF, Audio oder Video – der Text wird zur Bildunterschrift (max. 1024 Zeichen).">
        <Input value={step.media_url} onChange={(v) => set({ media_url: v })} placeholder="https://…" />
      </Field>
      <MergeHint />
      <p className="muted small">Geht nur an Kontakte, die den Telegram-Bot gestartet haben.</p>
    </>
  );
}

export function DiscordStep({ step, set }: { step: any; set: (p: any) => void }) {
  return (
    <>
      <Field label="Text (max. 2000 Zeichen)">
        <Textarea value={step.body} onChange={(v) => set({ body: v })} rows={4} />
      </Field>
      <MergeHint />
      <p className="muted small">Geht nur an Kontakte, die schon über Discord geschrieben haben (Direktnachricht).</p>
    </>
  );
}

export function PushStep({ step, set }: { step: any; set: (p: any) => void }) {
  return (
    <>
      <Field label="Titel (leer = Firmenname)">
        <Input value={step.title} onChange={(v) => set({ title: v })} />
      </Field>
      <Field label="Text (max. 300 Zeichen)">
        <Textarea value={step.body} onChange={(v) => set({ body: v })} rows={3} />
      </Field>
      <Field label="Link beim Antippen (optional)">
        <Input value={step.url} onChange={(v) => set({ url: v })} placeholder="https://…" />
      </Field>
      <MergeHint />
      <p className="muted small">Geht an alle Geräte, auf denen der Kontakt Benachrichtigungen erlaubt hat (Einstellungen → Weitere Kanäle → Push).</p>
    </>
  );
}

export function TelegramTriggerFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Nur Kampagne (leer = jede)" hint="Der Teil nach ?start= im Link t.me/<bot>?start=…">
      <Input value={value} onChange={onChange} placeholder="messe-2026" />
    </Field>
  );
}
