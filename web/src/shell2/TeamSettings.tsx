import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, X } from 'lucide-react';
import { api } from '../api';
import { useSession } from '../session';
import { Check, Field, Input, Modal, Select, act, confirmAsk, navigate, pressable, useFocusLayer, useLoad } from '../ui';
import { agoLabel } from './customers-model';
import { Fold } from './Fold';
import { St } from './parts';
import { AREA_VI, CAPABILITY_VI, DEFAULT_AREAS, PRESET_VI, areaLabel, avatarLetter, roleLabel, staffStatus, toggleArea, type StaffUser } from './team-model';
import './team-settings.css';

/**
 * Cài đặt → Nhân viên và quyền of shell v2 (inside Settings2.tsx's frame). Two small tabs: the people (five columns: name, email,
 * role, status, last sign-in; one person opens in a side panel with the role and the areas as switches) and the role templates
 * (server/modules/role-templates.ts). Same API as the classic tab (pages/Settings.tsx Team, pages/RoleTemplates.tsx), which stays
 * under settings/team?view=full together with <Slot name="settings.team" />. On a phone the rows become cards, the panel full screen.
 * "Mời nhân viên" creates the login with a first password (POST /api/users) – no e-mail is sent from here.
 *
 * AI Funnel: a customer's own admin (not an agency admin) sees the same screen for their one sub-account – the logins come from
 * /api/location-team (server/modules/location-team.ts), there are no role templates, no agency role and no other sub-accounts,
 * and the areas offered are the ones this admin has.
 */

/** Agency admins manage every login (/api/users); a customer's admin only the logins of their sub-account. */
const teamBase = (role: string) => (role === 'admin' ? '/api/users' : '/api/location-team');

/** What a customer's admin may hand out: their own areas (all of them when they have every area). */
function scopedRoles(perms: string[] | null): RoleData {
  const keys = Object.keys(AREA_VI).filter((k) => perms === null || perms.includes(k) || (k === 'tasks' && perms.includes('contacts')));
  return { templates: [], presets: [], permissions: Object.fromEntries(keys.map((k) => [k, AREA_VI[k]])), assignments: {} };
}

interface Tpl {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  readonly: string[];
  users: number;
}
interface RoleData {
  templates: Tpl[];
  presets: { key: string; name: string; description: string; permissions: string[]; readonly: string[] }[];
  permissions: Record<string, string>;
  assignments: Record<string, string>;
}
type Draft = { id?: string; email: string; name: string; password: string; role: 'admin' | 'member'; locations: string[]; permissions: string[] | null; tpl: string };

function Panel({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useFocusLayer(box, onClose);
  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel tm-panel" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
        {children}
      </aside>
    </>
  );
}

function Close({ onClose }: { onClose: () => void }) {
  return (
    <button className="icon-btn tm-x" onClick={onClose} aria-label="Đóng">
      <X size={18} />
    </button>
  );
}

function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="tm-sw">
      <span>{label}</span>
      <button type="button" className="a2-switch" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} />
    </label>
  );
}

/** One person (or a new one): name, role, role template, areas, sub-accounts; password, 2FA reset, sign-out and delete below. */
function PersonPanel({ start, roles, onClose, onSaved }: { start: Draft; roles: RoleData; onClose: () => void; onSaved: () => void }) {
  const session = useSession();
  const [d, setD] = useState<Draft>(start);
  const [busy, setBusy] = useState(false);
  const isNew = !d.id;
  const me = d.id === session.user.id;
  const scoped = session.user.role !== 'admin';
  const base = teamBase(session.user.role);
  const totp = !!(start as Draft & { totp_enabled?: boolean }).totp_enabled;
  const tpl = roles.templates.find((t) => t.id === d.tpl);
  const set = (p: Partial<Draft>) => setD({ ...d, ...p });
  const areas = tpl ? tpl.permissions : d.permissions;
  const save = async () => {
    setBusy(true);
    const before = start.tpl;
    const body: Record<string, unknown> = scoped ? { name: d.name } : { name: d.name, role: d.role, locations: d.locations };
    if (d.password) body.password = d.password;
    // A role template sets the areas itself (assign below); by hand, the areas go with the person.
    if (d.role === 'member' && !d.tpl && !(scoped && me)) body.permissions = d.permissions;
    if (isNew) body.email = d.email;
    const r = await act(() => (isNew ? api.post<StaffUser>(base, body) : api.patch<StaffUser>(`${base}/${d.id}`, body)), isNew ? 'Đã thêm nhân viên' : 'Đã lưu');
    if (r && !scoped && before && (d.tpl !== before || d.role === 'admin')) await act(() => api.post('/api/role-templates/unassign', { user_id: r.id }));
    if (r && !scoped && d.role === 'member' && d.tpl && d.tpl !== before) await act(() => api.post(`/api/role-templates/${d.tpl}/assign`, { user_ids: [r.id] }));
    setBusy(false);
    if (r) (onSaved(), onClose());
  };
  const later = async (fn: () => Promise<unknown>, ok: string, ask: string) => {
    if (!confirmAsk(ask)) return;
    if (await act(fn, ok)) (onSaved(), onClose());
  };
  const tplOptions: [string, string][] = [['', 'Tự chọn khu vực'], ...roles.templates.map((t) => [t.id, t.name] as [string, string])];
  return (
    <Panel label={isNew ? 'Mời nhân viên' : d.name} onClose={onClose}>
      <header className="c2-ph">
        <span className="c2-av" aria-hidden="true">
          {avatarLetter(d.name, d.email)}
        </span>
        <div className="c2-who">
          <h2>{isNew ? 'Mời nhân viên' : d.name || d.email}</h2>
          {!isNew && <small>{d.email}</small>}
        </div>
        <Close onClose={onClose} />
      </header>

      <section className="tm-sec">
        {isNew && (
          <Field label="Email đăng nhập">
            <Input type="email" value={d.email} onChange={(v) => set({ email: v })} autoFocus placeholder="ten@congty.vn" />
          </Field>
        )}
        <Field label="Họ và tên">
          <Input value={d.name} onChange={(v) => set({ name: v })} placeholder="Nguyễn Thị Lan" />
        </Field>
        {isNew && (
          <Field label="Mật khẩu ban đầu" hint="Ít nhất 8 ký tự. Gửi riêng cho nhân viên, họ tự đổi sau khi đăng nhập.">
            <Input type="password" value={d.password} onChange={(v) => set({ password: v })} autoComplete="new-password" />
          </Field>
        )}
      </section>

      {!scoped && (
        <section className="tm-sec" data-tour="team-role">
          <h3>Vai trò</h3>
          <div className="tm-seg" role="radiogroup" aria-label="Vai trò">
            {(
              [
                ['member', 'Nhân viên'],
                ['admin', 'Quản trị (toàn quyền)'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={d.role === k} disabled={me && k === 'member'} onClick={() => set({ role: k })}>
                {l}
              </button>
            ))}
          </div>
          {d.role === 'member' && roles.templates.length > 0 && (
            <Field label="Vai trò mẫu">
              <Select value={d.tpl} onChange={(v) => set({ tpl: v })} options={tplOptions} aria="Vai trò mẫu" />
            </Field>
          )}
        </section>
      )}

      {d.role === 'member' && !(scoped && me) && (
        <section className="tm-sec" data-tour="team-areas">
          <h3>Được vào</h3>
          {tpl ? (
            <ul className="tm-areas">
              {tpl.permissions.map((k) => (
                <li key={k}>
                  {areaLabel(k, roles.permissions)}
                  <small>{tpl.readonly.includes(k) ? 'Chỉ xem' : 'Xem và sửa'}</small>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <Switch on={areas === null} label="Tất cả khu vực" onChange={(v) => set({ permissions: v ? null : DEFAULT_AREAS })} />
              {areas !== null && (
                <div className="tm-sws">
                  {Object.keys(roles.permissions).map((k) => (
                    <Switch key={k} on={areas!.includes(k)} label={areaLabel(k, roles.permissions)} onChange={(v) => set({ permissions: toggleArea(areas!, k, v) })} />
                  ))}
                </div>
              )}
              {areas !== null && !areas.includes('settings') && (
                <div className="tm-sws">
                  {Object.keys(CAPABILITY_VI).map((k) => (
                    <Switch key={k} on={areas.includes(k)} label={CAPABILITY_VI[k]} onChange={(v) => set({ permissions: toggleArea(areas, k, v) })} />
                  ))}
                </div>
              )}
            </>
          )}
          {!scoped && session.locations.length > 1 && (
            <Fold id="team-locations" label="Doanh nghiệp được vào" values={[]}>
              {session.locations.map((l) => (
                <Check key={l.id} checked={d.locations.includes(l.id)} onChange={(v) => set({ locations: v ? [...d.locations, l.id] : d.locations.filter((x) => x !== l.id) })} label={l.name} />
              ))}
            </Fold>
          )}
        </section>
      )}

      {!isNew && (
        <Fold id="team-person-more" label="Mật khẩu và bảo mật" values={[]}>
          {scoped && me ? (
            <p className="c2-muted">Đổi mật khẩu của bạn ở Cài đặt → Tài khoản của tôi.</p>
          ) : (
            <Field label="Mật khẩu mới" hint="Để trống thì giữ nguyên. Đặt mới sẽ đăng xuất người này khỏi các thiết bị khác.">
              <Input type="password" value={d.password} onChange={(v) => set({ password: v })} autoComplete="new-password" />
            </Field>
          )}
          {!me && (
            <div className="tm-danger">
              {totp && !scoped && (
                <button className="btn small secondary" onClick={() => void later(() => api.post(`/api/users/${d.id}/2fa/reset`), 'Đã đặt lại bảo mật 2 lớp', `Đặt lại bảo mật 2 lớp của ${d.name}? Dùng khi họ mất điện thoại.`)}>
                  Đặt lại bảo mật 2 lớp
                </button>
              )}
              <button className="btn small secondary" onClick={() => void later(() => api.post(`${base}/${d.id}/sessions/revoke`), 'Đã đăng xuất mọi thiết bị', `Đăng xuất ${d.name} khỏi mọi thiết bị?`)}>
                Đăng xuất mọi thiết bị
              </button>
              <button className="btn small danger" onClick={() => void later(() => api.del(`${base}/${d.id}`), 'Đã xóa nhân viên', `Xóa ${d.name}? Dữ liệu chung của đội vẫn giữ tên họ.`)}>
                Xóa nhân viên
              </button>
            </div>
          )}
        </Fold>
      )}

      <div className="tm-foot">
        <button className="btn secondary" onClick={onClose}>
          Hủy
        </button>
        <button className="btn" disabled={busy || (isNew && (!d.email.includes('@') || d.password.length < 8)) || (d.role === 'member' && !d.tpl && Array.isArray(d.permissions) && !d.permissions.length)} onClick={() => void save()}>
          {isNew ? 'Thêm nhân viên' : 'Lưu'}
        </button>
      </div>
    </Panel>
  );
}

/** A role template: name, areas as switches with "chỉ xem" next to each, a short description. */
function RolePanel({ start, perms, onClose, onSaved }: { start: { id?: string; name: string; description: string; permissions: string[]; readonly: string[] }; perms: Record<string, string>; onClose: () => void; onSaved: () => void }) {
  const [r, setR] = useState(start);
  const save = async () => {
    const res = await act(() => (r.id ? api.patch(`/api/role-templates/${r.id}`, r) : api.post('/api/role-templates', r)), 'Đã lưu vai trò');
    if (res) (onSaved(), onClose());
  };
  return (
    <Panel label={r.id ? r.name : 'Vai trò mới'} onClose={onClose}>
      <header className="c2-ph">
        <div className="c2-who">
          <h2>{r.id ? 'Sửa vai trò' : 'Vai trò mới'}</h2>
          <small>Đổi vai trò là áp dụng ngay cho mọi người có vai trò này.</small>
        </div>
        <Close onClose={onClose} />
      </header>
      <section className="tm-sec">
        <Field label="Tên vai trò">
          <Input value={r.name} onChange={(v) => setR({ ...r, name: v })} placeholder="Ví dụ: Kinh doanh" />
        </Field>
        <Field label="Mô tả">
          <Input value={r.description} onChange={(v) => setR({ ...r, description: v })} />
        </Field>
      </section>
      <section className="tm-sec">
        <h3>Được vào</h3>
        <div className="tm-sws">
          {Object.keys(perms).map((k) => {
            const on = r.permissions.includes(k);
            const ro = r.readonly.includes(k);
            return (
              <div key={k} className="tm-rrow">
                <Switch on={on} label={areaLabel(k, perms)} onChange={(v) => setR({ ...r, permissions: toggleArea(r.permissions, k, v), readonly: v ? r.readonly : r.readonly.filter((x) => x !== k) })} />
                {on && (
                  <button type="button" className={`tm-ro${ro ? ' on' : ''}`} aria-pressed={ro} onClick={() => setR({ ...r, readonly: toggleArea(r.readonly, k, !ro) })}>
                    Chỉ xem
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <div className="tm-foot">
        <button className="btn secondary" onClick={onClose}>
          Hủy
        </button>
        <button className="btn" disabled={!r.name.trim() || !r.permissions.length} onClick={() => void save()}>
          Lưu vai trò
        </button>
      </div>
    </Panel>
  );
}

function AssignModal({ tpl, members, assignments, onClose, onSaved }: { tpl: Tpl; members: StaffUser[]; assignments: Record<string, string>; onClose: () => void; onSaved: () => void }) {
  const [ids, setIds] = useState(() => members.filter((m) => assignments[m.id] === tpl.id).map((m) => m.id));
  const save = async () => {
    if (await act(() => api.post(`/api/role-templates/${tpl.id}/assign`, { user_ids: ids }), 'Đã gán vai trò')) (onSaved(), onClose());
  };
  return (
    <Modal
      title={`Gán vai trò ${tpl.name}`}
      onClose={onClose}
      footer={
        <button className="btn" disabled={!ids.length} onClick={() => void save()}>
          Gán
        </button>
      }
    >
      <p className="tm-muted">Khu vực của người được chọn sẽ thay bằng khu vực của vai trò. Quản trị luôn có toàn quyền.</p>
      {members.map((m) => (
        <Check key={m.id} checked={ids.includes(m.id)} onChange={(v) => setIds(v ? [...ids, m.id] : ids.filter((x) => x !== m.id))} label={`${m.name} (${m.email})`} />
      ))}
    </Modal>
  );
}

function Roles({ roles, users, reload }: { roles: RoleData; users: StaffUser[]; reload: () => void }) {
  const [edit, setEdit] = useState<Parameters<typeof RolePanel>[0]['start'] | null>(null);
  const [assign, setAssign] = useState<Tpl | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const members = users.filter((u) => u.role === 'member');
  const fromPreset = (key: string) => {
    const p = roles.presets.find((x) => x.key === key);
    if (p) setEdit({ name: PRESET_VI[p.key]?.name ?? p.name, description: PRESET_VI[p.key]?.description ?? p.description, permissions: p.permissions, readonly: p.readonly });
  };
  return (
    <div data-tour="role-templates">
      <div className="tm-bar">
        <div className="tm-preset">
          <Select value="" aria="Tạo từ mẫu có sẵn" onChange={fromPreset} options={[['', 'Từ mẫu có sẵn…'], ...roles.presets.map((p) => [p.key, PRESET_VI[p.key]?.name ?? p.name] as [string, string])]} />
        </div>
        <button className="btn" onClick={() => setEdit({ name: '', description: '', permissions: ['dashboard', 'contacts'], readonly: [] })}>
          + Vai trò mới
        </button>
      </div>
      {roles.templates.length ? (
        <ul className="tm-roles">
          {roles.templates.map((t) => (
            <li key={t.id} className="tm-role">
              <div className="tm-role-main" {...pressable(() => setEdit({ id: t.id, name: t.name, description: t.description, permissions: t.permissions, readonly: t.readonly }))}>
                <strong>{t.name}</strong>
                <small>{t.users ? `${t.users} người` : 'Chưa ai'}</small>
                {t.description && <p>{t.description}</p>}
                <div className="tm-chips">
                  {t.permissions.map((k) => (
                    <span key={k} className={t.readonly.includes(k) ? 'ro' : ''}>
                      {areaLabel(k, roles.permissions)}
                      {t.readonly.includes(k) ? ' · xem' : ''}
                    </span>
                  ))}
                </div>
              </div>
              <div className="tm-role-acts">
                <button className="btn small secondary" disabled={!members.length} onClick={() => setAssign(t)}>
                  Gán
                </button>
                <div className="tm-more">
                  <button className="icon-btn" aria-label={`Thêm thao tác cho ${t.name}`} aria-expanded={menu === t.id} onClick={() => setMenu(menu === t.id ? null : t.id)}>
                    <MoreHorizontal size={18} />
                  </button>
                  {menu === t.id && (
                    <div className="tm-menu" role="menu">
                      <button role="menuitem" onClick={() => (setMenu(null), setEdit({ id: t.id, name: t.name, description: t.description, permissions: t.permissions, readonly: t.readonly }))}>
                        Sửa vai trò
                      </button>
                      <button
                        role="menuitem"
                        className="tm-red"
                        onClick={async () => {
                          setMenu(null);
                          if (confirmAsk(`Xóa vai trò “${t.name}”? Mọi người giữ khu vực hiện có.`) && (await act(() => api.del(`/api/role-templates/${t.id}`), 'Đã xóa vai trò'))) reload();
                        }}
                      >
                        Xóa vai trò
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="t2-empty">Chưa có vai trò mẫu. Tạo một vai trò rồi gán cho nhiều người cùng lúc.</p>
      )}
      {edit && <RolePanel start={edit} perms={roles.permissions} onClose={() => setEdit(null)} onSaved={reload} />}
      {assign && <AssignModal tpl={assign} members={members} assignments={roles.assignments} onClose={() => setAssign(null)} onSaved={reload} />}
    </div>
  );
}

export function TeamSettings() {
  const session = useSession();
  const scoped = session.user.role !== 'admin';
  const users = useLoad(() => api.get<StaffUser[]>(teamBase(session.user.role)), []);
  const roles = useLoad(() => (scoped ? Promise.resolve(scopedRoles(session.user.permissions)) : api.get<RoleData>('/api/role-templates')), []);
  const [tab, setTab] = useState<'people' | 'roles'>('people');
  const [open, setOpen] = useState<Draft | null>(null);
  const [menu, setMenu] = useState(false);
  const menuBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const out = (e: MouseEvent) => !menuBox.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener('mousedown', out);
    return () => document.removeEventListener('mousedown', out);
  }, [menu]);
  const reload = () => (users.reload(), roles.reload());
  const list = users.data ?? [];
  const rd = roles.data;
  const draftOf = (u: StaffUser): Draft => ({ ...u, password: '', tpl: rd?.assignments[u.id] ?? '' });
  const invite = () => setOpen({ email: '', name: '', password: '', role: 'member', locations: [session.locationId], permissions: DEFAULT_AREAS, tpl: '' });
  return (
    <div className="tm">
      <div className="tm-top">
        <div className="c2-tabs" role="tablist" aria-label="Nhân viên và vai trò">
          <button role="tab" aria-selected={tab === 'people'} onClick={() => setTab('people')}>
            Nhân viên <span>{list.length || ''}</span>
          </button>
          {!scoped && (
            <button role="tab" aria-selected={tab === 'roles'} onClick={() => setTab('roles')}>
              Vai trò mẫu <span>{rd?.templates.length || ''}</span>
            </button>
          )}
        </div>
        <div className="tm-acts">
          {tab === 'people' && (
            <button className="btn" data-tour="team-new" onClick={invite}>
              Mời nhân viên
            </button>
          )}
          {!scoped && (
            <div className="tm-more" ref={menuBox}>
              <button className="icon-btn" aria-label="Thêm thao tác" aria-expanded={menu} onClick={() => setMenu(!menu)}>
                <MoreHorizontal size={18} />
              </button>
              {menu && (
                <div className="tm-menu" role="menu">
                  <button role="menuitem" onClick={() => (setMenu(false), navigate('agency/login'))}>
                    Cách đăng nhập và lời mời qua email
                  </button>
                  <button role="menuitem" onClick={() => (setMenu(false), navigate('settings/team?view=full'))}>
                    Màn cổ điển
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {tab === 'people' &&
        (!users.data || !rd ? (
          <div className="tm-wait" aria-busy="true" />
        ) : (
          <div className="tm-wrap" data-tour="team-list">
            <table className="tm-table">
              <thead>
                <tr>
                  <th>Tên</th>
                  <th>Email</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Lần cuối hoạt động</th>
                </tr>
              </thead>
              <tbody>
                {list.map((u) => (
                  <tr key={u.id} {...pressable(() => setOpen(draftOf(u)))} aria-label={`Mở ${u.name}`}>
                    <td className="tm-name">
                      <div className="tm-who">
                        <span className="tm-av" aria-hidden="true">
                          {avatarLetter(u.name, u.email)}
                        </span>
                        <span className="tm-nm">
                          <strong>{u.name || u.email}</strong>
                          {u.id === session.user.id && <small>Bạn</small>}
                        </span>
                      </div>
                    </td>
                    <td className="tm-mail">{u.email}</td>
                    <td data-label="Vai trò">
                      <span className={`tm-role-pill${u.role === 'admin' ? ' admin' : ''}`}>{roleLabel(u, rd.assignments, rd.templates)}</span>
                    </td>
                    <td data-label="Trạng thái">
                      <St s={staffStatus(u)} />
                    </td>
                    <td data-label="Lần cuối" className="tm-when">
                      {u.last_login ? agoLabel(u.last_login) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      {tab === 'roles' && (rd ? <Roles roles={rd} users={list} reload={reload} /> : <div className="tm-wait" aria-busy="true" />)}

      {open && rd && <PersonPanel key={open.id ?? 'new'} start={open} roles={rd} onClose={() => setOpen(null)} onSaved={reload} />}
    </div>
  );
}
