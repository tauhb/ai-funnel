import { useState } from 'react';
import { api } from '../api';
import { NewClient } from '../pages/Agency';
import { PermissionPicker } from '../pages/PermissionPicker';
import { useSession } from '../session';
import { act, Check, confirmAsk, Field, Input, Modal, Select, useLoad } from '../ui';
import { healthOf, Mark, type Business } from './AgencyHome';
import { Head, St } from './parts';

export { AgencyMore } from './AgencyRoute';

/**
 * Agency pages of shell v2 (research/revamp/aifunnel-prototype.html a-clients, a-team): Doanh nghiệp – every business with its plan,
 * state and new customers; Đội ngũ – who works here and which businesses they may enter.
 * The wide table (websites, logins, own branding per business): agency/clients?view=full.
 */

interface Home {
  total: number;
  mrr: { currency: string; cents: number } | null;
  businesses: (Business & { plan: string; contacts7: number })[];
}

export function AgencyBusinesses() {
  const session = useSession();
  const { data, reload } = useLoad<Home>(() => api.get('/api/agency/home'), []);
  const snapshots = useLoad<any[]>(() => api.get('/api/snapshots'), []);
  const [add, setAdd] = useState(() => new URLSearchParams(location.search).get('new') === '1');
  const [done, setDone] = useState<any>(null);
  const [q, setQ] = useState('');
  if (!data) return <div className="s2-today" aria-busy="true" />;
  const order = new Map(data.businesses.map((b, i) => [b.id, i]));
  const plans = data.businesses.some((b) => b.plan);
  const list = data.businesses.filter((b) => `${b.name} ${b.line}`.toLowerCase().includes(q.trim().toLowerCase()));
  const need = data.businesses.filter((b) => b.issue).length;
  const template = async (b: Business) => {
    if (await act(() => api.post('/api/snapshots', { location_id: b.id, name: `${b.name} (mẫu)` }), `Đã lưu mẫu từ ${b.name}`)) void snapshots.reload();
  };
  return (
    <div className="s2-today">
      <Head
        title="Doanh nghiệp"
        actions={
          <button className="btn" data-tour="clients-new" onClick={() => setAdd(true)}>
            Thêm doanh nghiệp
          </button>
        }
      >
        {data.total} doanh nghiệp{need ? `, ${need} cần chú ý` : ''}.
      </Head>
      <section className="t2-sec">
        {data.total > 8 && (
          <label className="c2-search sl-search">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm doanh nghiệp" aria-label="Tìm doanh nghiệp" />
          </label>
        )}
        {list.length ? (
          <table className="t2-table sl-table" data-tour="clients-list">
            <thead>
              <tr>
                <th>Doanh nghiệp</th>
                {plans && <th className="t2-hm">Gói</th>}
                <th className="t2-hm">Tình trạng</th>
                <th className="num t2-hm">Khách mới, 7 ngày</th>
                <th>
                  <span className="sr-only">Việc cần làm</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((b) => (
                <tr key={b.id}>
                  <td>
                    <span className="ag2-biz">
                      <Mark name={b.name} i={order.get(b.id)!} />
                      <span className="b2-who">
                        <b>{b.name}</b>
                        {b.line && <small>{b.line}</small>}
                      </span>
                    </span>
                  </td>
                  {plans && <td className="t2-hm">{b.plan || <span className="c2-muted">Chưa có gói</span>}</td>}
                  <td className="t2-hm">
                    <St s={healthOf(b)} />
                  </td>
                  <td className="num t2-hm">{b.contacts7 ? b.contacts7 : <span className="c2-muted">0</span>}</td>
                  <td className="b2-act">
                    <button className="btn secondary small" onClick={() => session.switchLocation(b.id, 'dashboard')}>
                      Vào làm việc
                    </button>
                    <button className="btn ghost small t2-hm ag2-tpl" onClick={() => void template(b)} aria-label={`Lưu ${b.name} thành mẫu dựng sẵn`}>
                      Lưu thành mẫu
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="t2-empty">{data.total ? 'Không tìm thấy.' : 'Chưa có doanh nghiệp nào.'}</p>
        )}
      </section>
      {add && (
        <NewClient
          title="Thêm doanh nghiệp"
          snapshots={snapshots.data ?? []}
          onClose={() => setAdd(false)}
          onDone={(r) => {
            setAdd(false);
            setDone(r);
            void reload();
            session.reload();
          }}
        />
      )}
      {done && (
        <Modal
          title={`Đã tạo ${done.location.name}`}
          onClose={() => setDone(null)}
          footer={
            <button className="btn" onClick={() => session.switchLocation(done.location.id, 'dashboard')}>
              Vào làm việc
            </button>
          }
        >
          {done.user ? (
            <>
              <p>Gửi khách thông tin đăng nhập này. Mật khẩu chỉ hiện một lần.</p>
              <div className="code">{`${location.origin}/app · ${done.user.email} · ${done.password}`}</div>
            </>
          ) : (
            <p>Doanh nghiệp đã sẵn sàng. Muốn khách tự đăng nhập, thêm người ở mục Đội ngũ.</p>
          )}
        </Modal>
      )}
    </div>
  );
}

interface Person {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  locations: string[];
  permissions: string[] | null;
  totp_enabled: boolean;
}
interface Draft {
  id?: string;
  email: string;
  name: string;
  password: string;
  role: 'admin' | 'member';
  locations: string[];
  permissions: string[] | null;
}

export function AgencyTeam() {
  const session = useSession();
  const { data, reload } = useLoad<Person[]>(() => api.get('/api/users'), []);
  const [edit, setEdit] = useState<Draft | null>(null);
  if (!data) return <div className="s2-today" aria-busy="true" />;
  const names = new Map(session.locations.map((l) => [l.id, l.name]));
  const where = (p: Person) => {
    if (p.role === 'admin') return 'Mọi doanh nghiệp';
    const list = p.locations.filter((l) => names.has(l));
    return list.length === 1 ? names.get(list[0])! : list.length ? `${list.length} doanh nghiệp` : 'Chưa vào được đâu';
  };
  const admins = data.filter((p) => p.role === 'admin');
  const open2fa = admins.filter((p) => !p.totp_enabled).length;
  const save = async () => {
    if (!edit) return;
    const body = { ...edit, password: edit.password || undefined };
    if (await act(() => (edit.id ? api.patch(`/api/users/${edit.id}`, body) : api.post('/api/users', body)), 'Đã lưu')) {
      setEdit(null);
      void reload();
    }
  };
  const remove = async () => {
    if (!edit?.id || !confirmAsk(`Xóa tài khoản của ${edit.name}? Người này sẽ không đăng nhập được nữa.`)) return;
    if (await act(() => api.del(`/api/users/${edit.id}`), 'Đã xóa')) {
      setEdit(null);
      void reload();
    }
  };
  const ok = !!edit && (!!edit.id ? !edit.password || edit.password.length >= 8 : /.+@.+/.test(edit.email) && edit.password.length >= 8);
  return (
    <div className="s2-today">
      <Head
        title="Đội ngũ"
        actions={
          <button className="btn" onClick={() => setEdit({ email: '', name: '', password: '', role: 'member', locations: [], permissions: null })}>
            Thêm người
          </button>
        }
      >
        {data.length} người, {admins.length} quản trị.{open2fa ? ` ${open2fa} quản trị chưa bật xác thực 2 bước.` : ''}
      </Head>
      <section className="t2-sec">
        <table className="t2-table sl-table">
          <thead>
            <tr>
              <th>Người</th>
              <th className="t2-hm">Vai trò</th>
              <th>Vào được</th>
              <th className="t2-hm">Xác thực 2 bước</th>
            </tr>
          </thead>
          <tbody>
            {data.map((p) => (
              <tr key={p.id}>
                <td>
                  <button className="sl-open b2-who" onClick={() => setEdit({ id: p.id, email: p.email, name: p.name, password: '', role: p.role, locations: p.locations, permissions: p.permissions })}>
                    <b>{p.name || p.email}</b>
                    <small>{p.email}</small>
                  </button>
                </td>
                <td className="t2-hm">{p.role === 'admin' ? 'Quản trị' : p.permissions ? 'Nhân viên, giới hạn' : 'Nhân viên'}</td>
                <td>{where(p)}</td>
                <td className="t2-hm">
                  <St s={p.totp_enabled ? ['Đã bật', 'ok'] : ['Chưa bật', '']} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {edit && (
        <Modal
          title={edit.id ? edit.name || edit.email : 'Thêm người'}
          onClose={() => setEdit(null)}
          footer={
            <>
              {edit.id && edit.id !== session.user.id && (
                <button className="btn ghost" onClick={() => void remove()}>
                  Xóa tài khoản
                </button>
              )}
              <button className="btn" disabled={!ok} onClick={() => void save()}>
                Lưu
              </button>
            </>
          }
        >
          <div className="grid2">
            <Field label="Họ tên">
              <Input value={edit.name} onChange={(name) => setEdit({ ...edit, name })} />
            </Field>
            {!edit.id && (
              <Field label="Email đăng nhập">
                <Input value={edit.email} onChange={(email) => setEdit({ ...edit, email })} type="email" />
              </Field>
            )}
          </div>
          <div className="grid2">
            <Field label={edit.id ? 'Mật khẩu mới (để trống nếu giữ nguyên)' : 'Mật khẩu, ít nhất 8 ký tự'}>
              <Input type="password" value={edit.password} onChange={(password) => setEdit({ ...edit, password })} autoComplete="new-password" />
            </Field>
            <Field label="Vai trò">
              <Select value={edit.role} onChange={(v) => setEdit({ ...edit, role: v as Draft['role'] })} options={[['member', 'Nhân viên'], ['admin', 'Quản trị, làm được mọi việc']]} />
            </Field>
          </div>
          {edit.role === 'member' && (
            <>
              <Field label="Doanh nghiệp được vào">
                {session.locations.map((l) => (
                  <Check key={l.id} checked={edit.locations.includes(l.id)} onChange={(v) => setEdit({ ...edit, locations: v ? [...edit.locations, l.id] : edit.locations.filter((x) => x !== l.id) })} label={l.name} />
                ))}
              </Field>
              <details className="st2-more">
                <summary>Giới hạn phần được xem</summary>
                <PermissionPicker value={edit.permissions} onChange={(permissions: any) => setEdit({ ...edit, permissions })} />
              </details>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
