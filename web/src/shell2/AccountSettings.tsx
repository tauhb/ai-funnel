import { useState } from 'react';
import { api } from '../api';
import { LanguageField } from '../i18n/LanguageMenu';
import { useSession } from '../session';
import { CodeBox, Field, Input, Spinner, Tabs, act, confirmAsk, useLoad } from '../ui';
import { Fold } from './Fold';
import { avatarLetter } from './team-model';
import './team-settings.css';

/**
 * Cài đặt → Tài khoản của tôi of shell v2: four tabs (Đăng nhập, Thiết bị, Lịch, Thông báo và ngôn ngữ);
 * signing in with Google & passkeys folds away. The password and 2FA flows call the same
 * endpoints with the same inputs as the classic tab (pages/Settings.tsx Account/TwoFactor/Devices, still under ?view=full):
 * changing the password needs the current one, new backup codes need a current code, switching 2FA off needs a code and the password.
 */

/** The parts that live in the classic page's chunk (pages/Settings.tsx hands them in, so that page keeps its own chunk). */
export interface AccountParts {
  signIn: React.ReactNode;
  calendar: React.ReactNode;
  push: React.ReactNode;
  apps: React.ReactNode;
}

const ddmmyyyy = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

function Sec({ title, tour, children }: { title: string; tour?: string; children: React.ReactNode }) {
  return (
    <section className="ac-sec" data-tour={tour}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Profile() {
  const session = useSession();
  const u = session.user;
  const admin = u.role === 'admin';
  const [name, setName] = useState(u.name ?? '');
  const [edit, setEdit] = useState(false);
  const save = async () => {
    if (await act(() => api.patch(`/api/users/${u.id}`, { name }), 'Đã lưu')) (setEdit(false), session.reload());
  };
  return (
    <Sec title="Hồ sơ">
      <div className="ac-me">
        <span className="c2-av" aria-hidden="true">
          {avatarLetter(u.name ?? '', u.email ?? '')}
        </span>
        <div>
          <strong>{u.name || u.email}</strong>
          <small>
            {u.email} · {admin ? 'Quản trị' : 'Nhân viên'}
          </small>
        </div>
        {admin && !edit && (
          <button className="btn small secondary" onClick={() => setEdit(true)}>
            Đổi tên
          </button>
        )}
      </div>
      {edit && (
        <div className="ac-row ac-edit">
          <Input value={name} onChange={setName} aria-label="Họ và tên" autoFocus />
          <button className="btn" disabled={!name.trim()} onClick={() => void save()}>
            Lưu
          </button>
          <button className="btn ghost" onClick={() => (setEdit(false), setName(u.name ?? ''))}>
            Hủy
          </button>
        </div>
      )}
    </Sec>
  );
}

function Password({ signIn }: { signIn: React.ReactNode }) {
  const [p, setP] = useState({ current: '', next: '', again: '' });
  const [open, setOpen] = useState(false);
  const mismatch = !!p.again && p.again !== p.next;
  const save = async () => {
    const r = await act(() => api.post('/api/me/password', { current: p.current, next: p.next }), 'Đã đổi mật khẩu. Các thiết bị khác cần đăng nhập lại.');
    if (r) (setP({ current: '', next: '', again: '' }), setOpen(false));
  };
  return (
    <Sec title="Mật khẩu" tour="account-password">
      {open ? (
        <>
          <Field label="Mật khẩu hiện tại">
            <Input type="password" value={p.current} onChange={(v) => setP({ ...p, current: v })} autoComplete="current-password" autoFocus />
          </Field>
          <div className="ac-pw">
            <Field label="Mật khẩu mới" hint="Ít nhất 8 ký tự.">
              <Input type="password" value={p.next} onChange={(v) => setP({ ...p, next: v })} autoComplete="new-password" />
            </Field>
            <Field label="Nhập lại mật khẩu mới" hint={mismatch ? 'Hai mật khẩu chưa giống nhau.' : undefined}>
              <Input type="password" value={p.again} onChange={(v) => setP({ ...p, again: v })} autoComplete="new-password" />
            </Field>
          </div>
          <div className="ac-row">
            <button className="btn" disabled={!p.current || !p.next || p.next !== p.again} onClick={() => void save()}>
              Đổi mật khẩu
            </button>
            <button className="btn ghost" onClick={() => (setOpen(false), setP({ current: '', next: '', again: '' }))}>
              Hủy
            </button>
          </div>
        </>
      ) : (
        <div className="ac-row ac-between">
          <span className="tm-muted">Đổi mật khẩu sẽ đăng xuất các thiết bị khác.</span>
          <button className="btn small secondary" onClick={() => setOpen(true)}>
            Đổi mật khẩu
          </button>
        </div>
      )}
      <Fold id="account-signin" label="Đăng nhập bằng Google, Microsoft hoặc passkey">
        {signIn}
      </Fold>
    </Sec>
  );
}

/** Same flow and checks as pages/Settings.tsx TwoFactor: setup → QR → 6-digit code → backup codes; codes and switch-off need proof. */
function TwoFactor2() {
  const st = useLoad(() => api.get<{ enabled: boolean; backup_left: number }>('/api/me/2fa'), []);
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const on = !!st.data?.enabled;
  return (
    <Sec title="Bảo mật hai lớp" tour="account-2fa">
      {!st.data ? (
        <Spinner />
      ) : (
        <>
          <p className="ac-row">
            <span className={`t2-st ${on ? 'ok' : 'wait'}`}>{on ? 'Đang bật' : 'Đang tắt'}</span>
            {on && <span className="tm-muted">Còn {st.data.backup_left} mã dự phòng</span>}
          </p>
          {codes && (
            <div className="ac-codes">
              <strong>Mã dự phòng – cất ở nơi an toàn ngay bây giờ</strong>
              <p className="tm-muted">Mỗi mã dùng được một lần, khi bạn không có điện thoại bên cạnh.</p>
              <CodeBox text={codes.join('  ')} />
            </div>
          )}
          {!on && !setup && (
            <>
              <p className="tm-muted">Khi đăng nhập, nhập thêm mã 6 số từ ứng dụng xác thực (Google Authenticator, Authy, 1Password…).</p>
              <button className="btn" onClick={async () => setSetup((await act(() => api.post<{ qr: string; secret: string }>('/api/me/2fa/setup'))) ?? null)}>
                Bật bảo mật hai lớp
              </button>
            </>
          )}
          {!on && setup && (
            <>
              <div className="ac-qr">
                <img src={setup.qr} alt="Mã QR để quét bằng ứng dụng xác thực" width={180} height={180} />
                <ol>
                  <li>Mở ứng dụng xác thực và quét mã QR.</li>
                  <li>
                    Hoặc nhập tay khóa: <code>{setup.secret}</code>
                  </li>
                  <li>Nhập mã 6 số ứng dụng hiện ra.</li>
                </ol>
              </div>
              <Field label="Mã 6 số">
                <Input value={code} onChange={setCode} inputMode="numeric" autoComplete="one-time-code" />
              </Field>
              <div className="ac-row">
                <button
                  className="btn"
                  disabled={!code.trim()}
                  onClick={async () => {
                    const r = await act(() => api.post<{ backup_codes: string[] }>('/api/me/2fa/enable', { code }), 'Đã bật bảo mật hai lớp');
                    if (r) (setCodes(r.backup_codes), setSetup(null), setCode(''), st.reload());
                  }}
                >
                  Xác nhận và bật
                </button>
                <button className="btn ghost" onClick={() => (setSetup(null), setCode(''))}>
                  Hủy
                </button>
              </div>
            </>
          )}
          {on && (
            <Fold id="account-2fa-manage" label="Mã dự phòng mới hoặc tắt bảo mật hai lớp">
              <Field label="Mã hiện tại trong ứng dụng">
                <Input value={code} onChange={setCode} inputMode="numeric" autoComplete="one-time-code" />
              </Field>
              <Field label="Mật khẩu (chỉ cần khi tắt)">
                <Input type="password" value={pw} onChange={setPw} autoComplete="current-password" />
              </Field>
              <div className="ac-row">
                <button
                  className="btn secondary"
                  onClick={async () => {
                    const r = await act(() => api.post<{ backup_codes: string[] }>('/api/me/2fa/backup-codes', { code }));
                    if (r) (setCodes(r.backup_codes), setCode(''), st.reload());
                  }}
                >
                  Tạo mã dự phòng mới
                </button>
                <button
                  className="btn danger"
                  onClick={async () => {
                    if (!confirmAsk('Tắt bảo mật hai lớp thật không?')) return;
                    const r = await act(() => api.post('/api/me/2fa/disable', { code, password: pw }), 'Đã tắt bảo mật hai lớp');
                    if (r) (setCode(''), setPw(''), setCodes(null), st.reload());
                  }}
                >
                  Tắt bảo mật hai lớp
                </button>
              </div>
            </Fold>
          )}
        </>
      )}
    </Sec>
  );
}

const deviceLabel = (ua: string) => {
  if (!ua) return 'Thiết bị không rõ';
  const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'thiết bị';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Trình duyệt';
  return `${br} trên ${os}`;
};

const SHOWN = 5;

function Devices2() {
  const [all, setAll] = useState(false);
  const list = useLoad(() => api.get<{ id: string; created_at: string; ip: string; user_agent: string; current: boolean }[]>('/api/me/sessions'), []);
  return (
    <Sec title="Thiết bị đang đăng nhập" tour="account-devices">
      {!list.data ? (
        list.error ? (
          <p className="tm-muted">{list.error}</p>
        ) : (
          <Spinner />
        )
      ) : (
        <>
          <ul className="ac-dev">
            {(all ? list.data : [...list.data].sort((a, b) => Number(b.current) - Number(a.current)).slice(0, SHOWN)).map((s) => (
              <li key={s.id}>
                <div>
                  <span>
                    {deviceLabel(s.user_agent)}
                    {s.current && <span className="ac-this">· Thiết bị này</span>}
                  </span>
                  <small>
                    Từ {ddmmyyyy(s.created_at)}
                    {s.ip ? ` · ${s.ip}` : ''}
                  </small>
                </div>
                {!s.current && (
                  <button className="btn small ghost" onClick={async () => (await act(() => api.del(`/api/me/sessions/${s.id}`), 'Đã đăng xuất thiết bị')) && list.reload()}>
                    Đăng xuất
                  </button>
                )}
              </li>
            ))}
          </ul>
          {list.data.length > SHOWN && !all && (
            <button className="btn small ghost" onClick={() => setAll(true)}>
              Xem cả {list.data.length} thiết bị
            </button>
          )}
          {list.data.length > 1 && (
            <button className="btn small secondary" onClick={async () => (await act(() => api.post('/api/me/sessions/revoke-others'), 'Đã đăng xuất mọi thiết bị khác')) && list.reload()}>
              Đăng xuất mọi thiết bị khác
            </button>
          )}
        </>
      )}
    </Sec>
  );
}

const TABS: [string, string][] = [
  ['me', 'Đăng nhập'],
  ['devices', 'Thiết bị'],
  ['calendar', 'Lịch'],
  ['notify', 'Thông báo và ngôn ngữ'],
];
/** What a guided tour finds on each tab (tour/engine.tsx opens it). */
const HOLDS: Record<string, string> = {
  me: 'account-password account-2fa account-signin',
  devices: 'account-devices app-card app-devices ios-app',
  calendar: 'calendar-connections',
  notify: 'account-language account-push push-step push-enable',
};

export function AccountSettings({ signIn, calendar, push, apps }: AccountParts) {
  // Back from Google or Microsoft (?oauth=…): the calendar tab says how it went.
  const [tab, setTab] = useState(() => (new URLSearchParams(location.search).has('oauth') ? 'calendar' : 'me'));
  return (
    <div className="ac">
      <Tabs tabs={TABS} value={tab} onChange={setTab} holds={HOLDS} />
      {tab === 'me' && (
        <>
          <Profile />
          <Password signIn={signIn} />
          <TwoFactor2 />
        </>
      )}
      {tab === 'devices' && (
        <>
          <Devices2 />
          <Sec title="Ứng dụng điện thoại">{apps}</Sec>
        </>
      )}
      {tab === 'calendar' && (
        <Sec title="Lịch Google hoặc Outlook" tour="calendar-connections">
          <div className="ac-cal">{calendar}</div>
        </Sec>
      )}
      {tab === 'notify' && (
        <>
          <Sec title="Ngôn ngữ">
            <LanguageField />
          </Sec>
          <Sec title="Thông báo đẩy trên thiết bị này">{push}</Sec>
        </>
      )}
    </div>
  );
}
