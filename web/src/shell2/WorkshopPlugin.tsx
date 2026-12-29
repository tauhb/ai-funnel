import { useEffect, useState } from 'react';
import { api, ago, dt } from '../api';
import { Icon } from '../icons';
import { act, ActionMenu, confirmAsk, navigate, Spinner, useLoad, useRoute } from '../ui';
import type { WerkstattMe } from '../werkstatt/Build';
import { ChangeModal, KillModal, RollbackModal, UninstallModal, download, entrySummary, type PluginFull, type VersionBrief } from '../werkstatt/Plugins';
import { PluginFrame } from '../werkstatt/PluginFrame';
import { PublishModal, RatingCard } from '../werkstatt/Marktplatz';
import { CoreProposalModal } from '../werkstatt/Admin';
import { DiffList, ProMark, VersionBadges } from '../werkstatt/badges';
import { ConsentModal, ScopeList, scopeInfos } from '../werkstatt/scopes';
import { PluginIcon, refreshPlugins, useActivePlugins } from '../werkstatt/shared';
import { A, dayMonth, St } from './parts';
import { ORIGIN_VI, SCOPE_VI, SOURCE_VI, pluginStatus } from './workshop-model';
import './workshop.css';

/**
 * One plugin in the new frame: the name with its state and the two everyday actions (open, change) up top, the rare ones
 * behind ⋯; then small tabs – overview (preview, where it shows, permissions, who may use it, rating), versions, health
 * and installs. Every action of the classic page is here, mostly through its own dialogs.
 */

type Modal = 'change' | 'uninstall' | 'kill' | 'publish' | 'core' | 'rollback' | null;
const LADDER = ['private', 'location', 'agency', 'marketplace'] as const;

export function WorkshopPlugin({ id, me }: { id: string; me?: WerkstattMe }) {
  const r = useLoad(() => api.get<PluginFull>(`/api/plugins/${id}`), [id]);
  const [modal, setModal] = useState<Modal>(null);
  const [roll, setRoll] = useState<VersionBrief>();
  const [tab, setTab] = useState<'overview' | 'versions' | 'health' | 'installs'>('overview');
  // Deep link from the alarm (push button or email): ?action=rollback opens the confirmation – it never rolls back by itself.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('action') === 'rollback') {
      setModal('rollback');
      history.replaceState(history.state, '', location.pathname);
    }
  }, [id]);
  const p = r.data;
  if (!p)
    return r.loading ? (
      <div className="s2-today wk2" aria-busy="true" />
    ) : (
      <p className="wk2-none">
        {r.error || 'Không tìm thấy plugin này.'} <A to="werkstatt/plugins">Về danh sách plugin</A>
      </p>
    );
  const admin = !!me?.admin;
  const manage = p.can_manage;
  const done = async (fn: () => Promise<unknown>, ok: string) => {
    if ((await act(fn, ok)) !== undefined) (void refreshPlugins(), void r.reload());
  };
  const mf = p.manifest;
  const current = new Set(mf?.scopes ?? []);
  const activate = (v: VersionBrief) => done(() => api.post(`/api/plugins/${p.id}/versions/${v.id}/activate`, { consent: v.scopes }), `Phiên bản ${v.version} đang chạy`);
  const rollTo = (v: VersionBrief) => (v.scopes.some((s) => !current.has(s)) ? setRoll(v) : void activate(v));
  const checked = p.versions.filter((v) => v.status === 'checked');
  const canRollback = manage && checked.length > 1;
  const live = p.active_here && p.enabled_here && !!mf?.entries.page && p.status === 'active';
  const exportIt = async () => {
    const text = await act(() => api.text('GET', `/api/plugins/${p.id}/export`));
    if (text) download(`${p.slug}-${p.version}.gohigh-plugin.json`, text);
  };
  const h = p.health;
  const tabs = [['overview', 'Tổng quan'], ...(manage ? [['versions', 'Phiên bản']] : []), ...(manage && h ? [['health', 'Sức khoẻ']] : []), ...(manage && p.installs?.length ? [['installs', 'Lượt cài']] : [])] as [typeof tab, string][];
  const closeDone = () => (setModal(null), void refreshPlugins(), void r.reload());

  return (
    <div className="s2-today wk2 wk2-plugin">
      <A to="werkstatt/plugins" className="wk2-back">
        <Icon name="back" size={15} /> Plugin
      </A>
      <header className="t2-head wk2-phead">
        <div className="wk2-pname">
          <span className="wk2-ico plug lg" aria-hidden="true">
            <PluginIcon name={p.icon} size={22} />
          </span>
          <div>
            <h1>{p.name}</h1>
            <p>
              <St s={pluginStatus(p)} /> · v{p.version} · {SCOPE_VI[p.scope] ?? p.scope} · {ORIGIN_VI[p.origin] ?? p.origin}
              {p.owner ? ` · của ${p.owner.user}` : ''}
            </p>
          </div>
        </div>
        <div className="t2-acts">
          {p.active_here && (
            <button className="a2-switch" role="switch" aria-checked={p.enabled_here} aria-label={p.enabled_here ? 'Tắt plugin ở doanh nghiệp này' : 'Bật plugin ở doanh nghiệp này'} title={p.enabled_here ? 'Đang bật ở đây' : 'Đang tắt ở đây'} onClick={() => done(() => api.post(`/api/plugins/${p.id}/toggle`, { enabled: !p.enabled_here }), p.enabled_here ? 'Đã tắt' : 'Đã bật')} />
          )}
          {manage && p.status === 'active' && (
            <button className="btn secondary" data-tour="wk-change" onClick={() => setModal('change')}>
              <Icon name="hammer" size={15} /> Yêu cầu chỉnh sửa
            </button>
          )}
          {p.active_here && p.enabled_here && mf?.entries.page && (
            <A to={`plugin/${p.id}`} className="btn">
              <Icon name="play" size={15} /> Mở
            </A>
          )}
          <ActionMenu label={`Thêm thao tác với ${p.name}`}>
            <button type="button" onClick={() => void exportIt()}>
              Xuất JSON
            </button>
            {canRollback && (
              <button type="button" data-tour="wk-rollback" onClick={() => setModal('rollback')}>
                Quay về bản trước
              </button>
            )}
            {admin && p.scope !== 'marketplace' && p.status === 'active' && (
              <button type="button" data-tour="wk-publish" onClick={() => setModal('publish')}>
                Xuất bản lên Chợ ứng dụng {me && !me.license.pro && <ProMark />}
              </button>
            )}
            {p.scope === 'marketplace' && <A to={`marktplatz/${p.id}`}>Xem trong Chợ ứng dụng</A>}
            {admin && p.status !== 'in_core' && (
              <button type="button" data-tour="wk-core" onClick={() => setModal('core')}>
                Đề xuất thành tính năng lõi
              </button>
            )}
            {p.wish && <A to={`wishes/${p.wish.id}`}>Mong muốn: {p.wish.title}</A>}
            {p.active_here && (
              <button type="button" onClick={() => setModal('uninstall')}>
                Gỡ cài đặt
              </button>
            )}
            {admin && p.status === 'active' && (
              <button type="button" className="danger" onClick={() => setModal('kill')}>
                Công tắc khẩn cấp: tắt ngay
              </button>
            )}
            {manage && (
              <button type="button" className="danger" onClick={() => confirmAsk(`Xoá vĩnh viễn "${p.name}" cùng mọi phiên bản?`) && act(() => api.del(`/api/plugins/${p.id}`), 'Đã xoá').then((x) => x && (void refreshPlugins(), navigate('werkstatt/plugins')))}>
                Xoá plugin
              </button>
            )}
            <A to={`werkstatt/plugins/${p.id}?view=full`}>Trang đầy đủ</A>
          </ActionMenu>
        </div>
      </header>
      {p.description && <p className="wk2-desc">{p.description}</p>}

      {p.status === 'killed' && (
        <div className="wk2-alert" data-tour="wk-killed">
          <b>Bị tắt tự động.</b> {p.killed_reason}
          <span className="wk2-acts">
            {canRollback && (
              <button className="btn small" onClick={() => setModal('rollback')}>
                <Icon name="undo" size={14} /> Quay về bản trước
              </button>
            )}
            {admin && (
              <button className="btn secondary small" onClick={() => done(() => api.post(`/api/plugins/${p.id}/revive`), 'Đã bật lại')}>
                Bật lại
              </button>
            )}
          </span>
        </div>
      )}
      {p.status === 'in_core' && <div className="wk2-alert">Tính năng này đã có trong lõi (từ phiên bản {p.core_version}) – plugin đã được thay thế.</div>}

      <div className="c2-bar wk2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Plugin">
          {tabs.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} data-tour-holds={k === 'versions' && tab !== k ? 'wk-version-badges' : undefined} onClick={() => setTab(k)}>
              {l}
              {k === 'versions' && <span>{p.versions.length}</span>}
              {k === 'health' && h && h.errors_7d > 0 && <span className="wk2-warn">{h.errors_7d}</span>}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && (
        <div className="wk2-over">
          <div className="wk2-col">
            {live ? (
              <section className="wk2-card wk2-preview">
                <h2>Xem trước</h2>
                <PluginFrame pluginId={p.id} entry="page" title={p.name} height={320} />
              </section>
            ) : null}
            <section className="wk2-card">
              <h2>Xuất hiện ở đâu</h2>
              <ul className="wk2-where">
                {entrySummary(mf?.entries ?? p.entries).map((s) => (
                  <li key={s}>{s}</li>
                ))}
                {mf?.server && <li>Logic máy chủ: {mf.server.mode === 'script' ? 'script trong sandbox' : 'bước khai báo'}</li>}
              </ul>
            </section>
            {p.active_here && p.status === 'active' && <RatingCard pluginId={p.id} />}
          </div>
          <div className="wk2-col">
            <section className="wk2-card" data-tour="wk-rollout">
              <h2>Ai được dùng</h2>
              <ol className="wk2-ladder">
                {LADDER.map((s, i) => (
                  <li key={s} className={s === p.scope ? 'now' : LADDER.indexOf(p.scope) > i ? 'done' : ''}>
                    {SCOPE_VI[s]}
                  </li>
                ))}
              </ol>
              <p className="wk2-mut">Mỗi bậc cho nhiều người dùng hơn; plugin luôn chạy với quyền của người đang dùng.</p>
              <div className="wk2-acts">
                {manage && p.scope === 'private' && p.status === 'active' && (
                  <button className="btn secondary small" onClick={() => confirmAsk(`Chia sẻ "${p.name}" cho mọi người trong doanh nghiệp này?`) && done(() => api.post(`/api/plugins/${p.id}/scope`, { scope: 'location' }), 'Đã chia sẻ cho doanh nghiệp')}>
                    Chia sẻ cho doanh nghiệp
                  </button>
                )}
                {admin && p.scope === 'location' && p.status === 'active' && (
                  <button className="btn secondary small" onClick={() => confirmAsk(`Cho mọi doanh nghiệp trong agency dùng "${p.name}"?`) && done(() => api.post(`/api/plugins/${p.id}/scope`, { scope: 'agency' }), 'Đã mở cho toàn agency')}>
                    Mở cho toàn agency
                  </button>
                )}
                {manage && (p.scope === 'location' || (p.scope === 'agency' && admin)) && (
                  <button className="btn ghost small" onClick={() => done(() => api.post(`/api/plugins/${p.id}/scope`, { scope: 'private' }), 'Đã về riêng tư')}>
                    Về riêng tư
                  </button>
                )}
              </div>
            </section>
            <section className="wk2-card">
              <h2>Quyền</h2>
              <ScopeList scopes={p.scopes} />
            </section>
          </div>
        </div>
      )}

      {tab === 'versions' && (
        <section className="t2-sec" data-tour="wk-versions">
          <table className="t2-table wk2-table">
            <thead>
              <tr>
                <th>Phiên bản</th>
                <th>Thay đổi</th>
                <th>Nguồn</th>
                <th>Ngày</th>
                <th aria-label="Thao tác" />
              </tr>
            </thead>
            <tbody>
              {p.versions.map((v) => (
                <tr key={v.id}>
                  <td>
                    <b>{v.version}</b> {v.active && <St s={['đang chạy', 'ok']} />}
                  </td>
                  <td>
                    {v.changelog || '–'}
                    <DiffList d={v.diff} />
                    {v.status !== 'checked' && v.issues.length > 0 && <small className="wk2-sub wk2-warn">Kiểm tra không đạt: {v.issues[0]}</small>}
                    <VersionBadges b={v.badges} />
                  </td>
                  <td>{SOURCE_VI[v.source] ?? v.source}</td>
                  <td className="wk2-mut">{dayMonth(v.created_at)}</td>
                  <td>
                    {!v.active && v.status === 'checked' && p.status === 'active' && manage && (
                      <button className="btn secondary small" onClick={() => rollTo(v)}>
                        Dùng bản này
                      </button>
                    )}
                    {v.status !== 'checked' && <St s={['không đạt', 'bad']} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'health' && h && (
        <div data-tour="wk-health">
          <dl className="t2-kpis wk2-kpis">
            <div>
              <dt>Lượt cài</dt>
              <dd>{h.installs}</dd>
            </div>
            <div>
              <dt>Dùng 30 ngày</dt>
              <dd>{h.usage_30d}</dd>
              <small>{h.usage_7d} trong 7 ngày</small>
            </div>
            <div>
              <dt>Lỗi 7 ngày</dt>
              <dd className={h.errors_7d ? 'wk2-warn' : ''}>{h.errors_7d}</dd>
              <small>{h.errors_24h} trong 24 giờ</small>
            </div>
            <div>
              <dt>Phiếu bầu</dt>
              <dd>{h.votes}</dd>
              <small>{h.rating !== null ? `${h.rating}/5 (${h.reviews} đánh giá)` : 'chưa có đánh giá'}</small>
            </div>
            <div>
              <dt>Phản hồi 24 giờ</dt>
              <dd>{h.avg_ms_24h ? `${h.avg_ms_24h} ms` : '–'}</dd>
              <small>{h.error_rate_24h ? `${Math.round(h.error_rate_24h * 100)} % lỗi` : 'không lỗi'}</small>
            </div>
          </dl>
          {h.last_error && (
            <p className="wk2-alert">
              Lỗi gần nhất {ago(h.last_error_at)}: {h.last_error}
            </p>
          )}
          {p.runs && p.runs.length > 0 && (
            <section className="t2-sec">
              <h2>Lần chạy gần đây</h2>
              <table className="t2-table wk2-table">
                <tbody>
                  {p.runs.map((x, i) => (
                    <tr key={i}>
                      <td className="wk2-mut">{dt(x.created_at)}</td>
                      <td>
                        {x.kind === 'job' ? 'Job' : 'Hành động'} {x.entry_id}
                      </td>
                      <td>
                        <St s={x.status === 'ok' ? ['ổn', 'ok'] : ['lỗi', 'bad']} />
                      </td>
                      <td className="wk2-mut">{x.detail}</td>
                      <td className="wk2-mut">{x.ms} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <div className="wk2-acts">
            {canRollback && (
              <button className="btn secondary small" onClick={() => setModal('rollback')}>
                <Icon name="undo" size={14} /> Quay về bản trước
              </button>
            )}
            {admin && p.status === 'active' && (
              <button className="btn danger small" onClick={() => setModal('kill')}>
                Công tắc khẩn cấp: tắt ngay
              </button>
            )}
          </div>
        </div>
      )}

      {tab === 'installs' && p.installs && (
        <section className="t2-sec">
          <ul className="wk2-where">
            {p.installs.map((i) => (
              <li key={i.id}>
                {i.location} · {i.private ? 'chỉ người tạo' : 'cả doanh nghiệp'} {!i.enabled && <span className="wk2-mut">· đang tắt</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {modal === 'change' && <ChangeModal p={p} onClose={() => setModal(null)} />}
      {modal === 'uninstall' && <UninstallModal p={p} onClose={() => setModal(null)} onDone={closeDone} />}
      {modal === 'rollback' && <RollbackModal p={p} onClose={() => setModal(null)} onDone={closeDone} />}
      {modal === 'kill' && <KillModal p={p} onClose={() => setModal(null)} onDone={closeDone} />}
      {modal === 'publish' && <PublishModal plugin={{ id: p.id, name: p.name, version: p.version }} onClose={() => setModal(null)} onDone={() => (setModal(null), void r.reload())} />}
      {modal === 'core' && <CoreProposalModal plugin={{ id: p.id, name: p.name }} onClose={() => setModal(null)} onDone={() => (setModal(null), navigate('werkstatt/core'))} />}
      {roll && <ConsentModal title={`Chuyển sang phiên bản ${roll.version}`} intro="Phiên bản này xin thêm quyền." scopes={scopeInfos(roll.scopes)} confirm="Dùng phiên bản này" onConfirm={() => (void activate(roll), setRoll(undefined))} onClose={() => setRoll(undefined)} />}
    </div>
  );
}

/** Route plugin/<id>: the plugin's page with a header of the new frame (back, name, ⋯) around the frame. */
export function WorkshopPluginPage() {
  const id = useRoute()[1];
  const plugins = useActivePlugins();
  const [waited, setWaited] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 1200);
    return () => clearTimeout(t);
  }, []);
  const p = plugins.find((x) => x.id === id);
  if (!p)
    return waited ? (
      <div className="s2-today wk2">
        <p className="wk2-none">
          Plugin này không hoạt động ở doanh nghiệp này. <A to="marktplatz">Đến Chợ ứng dụng</A>
        </p>
      </div>
    ) : (
      <Spinner />
    );
  return (
    <div className="wk2-frame">
      <header className="wk2-fhead">
        <button type="button" className="btn ghost wk2-iconbtn" aria-label="Quay lại" title="Quay lại" onClick={() => (history.length > 1 ? history.back() : navigate('apps'))}>
          <Icon name="back" size={16} />
        </button>
        <span className="wk2-ico plug" aria-hidden="true">
          <PluginIcon name={p.page?.icon ?? p.icon} size={17} />
        </span>
        <span className="wk2-t">
          <b>{p.page?.title ?? p.name}</b>
          <small>
            {p.name} · v{p.version}
          </small>
        </span>
        <A to={`werkstatt/plugins/${p.id}`} className="btn secondary small wk2-manage">
          <Icon name="settings" size={14} /> Quản lý
        </A>
        <ActionMenu label={`Thêm thao tác với ${p.name}`}>
          <button type="button" onClick={() => setN(n + 1)}>
            Tải lại plugin
          </button>
          <A to={`werkstatt/plugins/${p.id}`}>Quản lý plugin</A>
          <A to="werkstatt">Mở Xưởng</A>
          <A to={`plugin/${p.id}?view=full`}>Trang đầy đủ</A>
        </ActionMenu>
      </header>
      <PluginFrame key={`${p.id}:${n}`} pluginId={p.id} entry="page" title={p.name} fill />
    </div>
  );
}
