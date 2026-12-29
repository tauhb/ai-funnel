import { useState } from 'react';
import { api } from '../api';
import { fmtMoney } from '../i18n';
import { lazyPages, PageSuspense } from '../lazy';
import { SnapshotTemplates } from '../pages/SnapshotTemplates';
import { useSession } from '../session';
import { act, Check, confirmAsk, Field, Input, Modal, Select, useLoad } from '../ui';
import { A, dayMonth, Head, St } from './parts';
import { contentsLine } from './selling-model';

/**
 * Agency pages of shell v2: Gói & doanh thu (what my customers pay me each month; plans and who has which) and Mẫu dựng sẵn
 * (business templates – snapshots – to copy into a new customer). Everything else of the plans (Stripe, sign-up page, rebilling):
 * agency/saas?view=full.
 */

const { PlanEditor, AccountEditor } = lazyPages(() => import('../pages/Saas'), 'PlanEditor', 'AccountEditor');
const money = (c: number, cur: string) => fmtMoney(c, cur, cur === 'VND' ? { maximumFractionDigits: 0 } : {});

const STATUS: Record<string, readonly [string, string]> = {
  active: ['Đang trả', 'ok'],
  trialing: ['Dùng thử', 'wait'],
  past_due: ['Chưa trả tiền', 'bad'],
  paused: ['Tạm dừng', 'bad'],
  canceled: ['Đã dừng', ''],
};

export function AgencyPlans() {
  const o = useLoad<any>(() => api.get('/api/saas/overview'), []);
  const plans = useLoad<any[]>(() => api.get('/api/saas/plans'), []);
  const rows = useLoad<any[]>(() => api.get('/api/saas/locations'), []);
  const settings = useLoad<any>(() => api.get('/api/saas/settings'), []);
  const [plan, setPlan] = useState<any>(null);
  const [account, setAccount] = useState<any>(null);
  const [tab, setTab] = useState<'accounts' | 'plans'>('accounts');
  if (!o.data || !plans.data || !rows.data || !settings.data) return <div className="s2-today" aria-busy="true" />;
  const x = o.data;
  const late = x.counts.past_due + x.counts.paused;
  const none = plans.data.length === 0;
  const again = () => void Promise.all([o.reload(), plans.reload(), rows.reload()]);
  const price = (p: any) => (p.free ? 'Miễn phí' : p.price_month_cents ? `${money(p.price_month_cents, p.currency)} / tháng` : `${money(p.price_year_cents, p.currency)} / năm`);
  return (
    <div className="s2-today">
      <Head
        title="Gói & doanh thu"
        actions={
          <>
            <A to="agency/saas?view=full" className="btn secondary" tour="tab-settings">
              Thanh toán & đăng ký
            </A>
            <button className="btn" onClick={() => setPlan({})}>
              Tạo gói
            </button>
          </>
        }
      >
        {none ? (
          'Tạo gói đầu tiên để thu tiền khách hằng tháng.'
        ) : late ? (
          <>
            <b>{late} doanh nghiệp chưa trả tiền gói.</b>
          </>
        ) : (
          `${plans.data.length} gói, không ai chậm trả.`
        )}
      </Head>
      <dl className="t2-kpis" data-tour="tab-overview">
        <div>
          <dt>Thu mỗi tháng</dt>
          <dd className="num">{money(x.mrr_cents, x.currency)}</dd>
        </div>
        <div>
          <dt>Đang trả tiền</dt>
          <dd className="num">{x.counts.active}</dd>
          <small className="t2-sub">{x.counts.trialing ? `${x.counts.trialing} đang dùng thử` : `trên ${rows.data.length} doanh nghiệp`}</small>
        </div>
        <div>
          <dt>Chưa trả</dt>
          <dd className={`num${late ? ' t2-bad' : ''}`}>{late}</dd>
          <small className="t2-sub">{x.counts.paused ? `${x.counts.paused} đã tạm dừng` : 'gói quá hạn hoặc tạm dừng'}</small>
        </div>
      </dl>
      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Gói và doanh thu" data-tour="saas-tabs">
          <button role="tab" aria-selected={tab === 'accounts'} data-tour="tab-accounts" onClick={() => setTab('accounts')}>
            Doanh nghiệp <span className="num">{rows.data.length}</span>
          </button>
          <button role="tab" aria-selected={tab === 'plans'} data-tour="tab-plans" onClick={() => setTab('plans')}>
            Gói <span className="num">{plans.data.length}</span>
          </button>
        </div>
      </div>
      {tab === 'accounts' ? (
        <table className="t2-table sl-table">
          <thead>
            <tr>
              <th>Doanh nghiệp</th>
              <th className="t2-hm">Gói</th>
              <th className="t2-hm">Hết hạn</th>
              <th>Tình trạng</th>
              <th>
                <span className="sr-only">Việc cần làm</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.data.map((r) => (
              <tr key={r.location_id}>
                <td>
                  <b className="sl-name">{r.name}</b>
                </td>
                <td className="t2-hm">{r.plan?.name ?? <span className="c2-muted">—</span>}</td>
                <td className="t2-hm c2-muted">{dayMonth(r.subscription?.current_period_end)}</td>
                <td>{r.subscription ? <St s={STATUS[r.subscription.status] ?? [r.subscription.status, '']} /> : <span className="c2-muted">Chưa có gói</span>}</td>
                <td className="b2-act">
                  {/* AI Funnel: paid by hand – one more term from the current end, active again right away. */}
                  {r.subscription?.billing === 'manual' && r.subscription.current_period_end && (
                    <button
                      className="btn small"
                      onClick={() => confirmAsk(`Gia hạn ${r.name} thêm ${r.subscription.interval === 'year' ? '1 năm' : '1 tháng'}?`) && void act(() => api.post(`/api/saas/locations/${r.location_id}/renew`, {}), 'Đã gia hạn').then(again)}
                    >
                      Gia hạn
                    </button>
                  )}
                  {none ? null : (
                    <button className="btn secondary small" onClick={() => setAccount(r)}>
                      {r.plan ? 'Đổi gói' : 'Gán gói'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : none ? (
        <p className="t2-empty">Chưa có gói nào.</p>
      ) : (
        <ul className="t2-rows">
          {plans.data.map((p) => (
            <li key={p.id} className="t2-row">
              <span className="t2-t">
                <button className="sl-open" onClick={() => setPlan(p)}>
                  <b>{p.name}</b>
                </button>
                <small>
                  {p.subscribers} doanh nghiệp{p.trial_days ? ` · dùng thử ${p.trial_days} ngày` : ''}
                  {p.active ? '' : ' · đang ẩn'}
                </small>
              </span>
              <span className="num">{price(p)}</span>
              {!p.subscribers && (
                <button className="btn ghost small" onClick={() => confirmAsk(`Xóa gói “${p.name}”?`) && void act(() => api.del(`/api/saas/plans/${p.id}`), 'Đã xóa').then(again)}>
                  Xóa
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <PageSuspense>
        {plan && <PlanEditor plan={plan.id ? plan : undefined} settings={settings.data} onClose={() => setPlan(null)} onSaved={() => (setPlan(null), again())} />}
        {account && <AccountEditor row={account} plans={plans.data} onClose={() => setAccount(null)} onSaved={() => (setAccount(null), again())} />}
      </PageSuspense>
    </div>
  );
}

export function AgencyTemplates() {
  const session = useSession();
  const { data, reload } = useLoad<any[]>(() => api.get('/api/snapshots'), []);
  const [make, setMake] = useState<{ location_id: string; name: string; knowledge: boolean } | null>(null);
  const [use, setUse] = useState<{ s: any; target: string; activate: boolean } | null>(null);
  if (!data) return <div className="s2-today" aria-busy="true" />;
  const locs = session.locations.map((l) => [l.id, l.name] as [string, string]);
  const save = async () => {
    if (!make) return;
    if (await act(() => api.post('/api/snapshots', { location_id: make.location_id, name: make.name.trim(), include_knowledge: make.knowledge }), 'Đã tạo mẫu')) {
      setMake(null);
      void reload();
    }
  };
  const apply = async () => {
    if (!use) return;
    if (await act(() => api.post(`/api/snapshots/${use.s.id}/apply`, { location_id: use.target, activate_workflows: use.activate }), 'Đã chép mẫu vào doanh nghiệp')) setUse(null);
  };
  const importFile = async (file: File) => {
    const text = await file.text();
    if (await act(() => api.post('/api/snapshots/import', { name: file.name.replace(/\.json$/, ''), data: text }), 'Đã nhập mẫu')) void reload();
  };
  return (
    <div className="s2-today">
      <Head
        title="Mẫu dựng sẵn"
        actions={
          <>
            <label className="btn secondary">
              Nhập từ tệp
              <input type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])} />
            </label>
            <button className="btn" data-tour="snapshots-create" onClick={() => setMake({ location_id: session.locationId, name: '', knowledge: false })}>
              Tạo mẫu
            </button>
          </>
        }
      >
        Dựng một doanh nghiệp thật tốt, lưu thành mẫu, rồi chép cho khách mới.
      </Head>
      <section className="t2-sec">
        {data.length ? (
          <ul className="t2-rows">
            {data.map((s) => (
              <li key={s.id} className="t2-row">
                <span className="t2-t">
                  <b>{s.name}</b>
                  <small>{contentsLine(s.summary)}</small>
                </span>
                <a className="btn ghost small t2-hm" href={`/api/snapshots/${s.id}/download`}>
                  Tải về
                </a>
                <button className="btn ghost small t2-hm" onClick={() => confirmAsk(`Xóa mẫu “${s.name}”? Doanh nghiệp đã chép không đổi.`) && void act(() => api.del(`/api/snapshots/${s.id}`), 'Đã xóa').then(reload)}>
                  Xóa
                </button>
                <button className="btn secondary small" onClick={() => setUse({ s, target: '', activate: false })}>
                  Dùng mẫu
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="t2-empty">Chưa có mẫu nào.</p>
        )}
      </section>
      <details className="st2-more ag2-body st2-body ag2-ready">
        <summary>Mẫu đi kèm ứng dụng</summary>
        <SnapshotTemplates />
      </details>
      {make && (
        <Modal
          title="Tạo mẫu"
          onClose={() => setMake(null)}
          footer={
            <button className="btn" disabled={!make.name.trim()} onClick={() => void save()}>
              Tạo mẫu
            </button>
          }
        >
          <Field label="Lấy từ doanh nghiệp">
            <Select value={make.location_id} onChange={(location_id) => setMake({ ...make, location_id })} options={locs} />
          </Field>
          <Field label="Tên mẫu">
            <Input value={make.name} onChange={(name) => setMake({ ...make, name })} placeholder="Ví dụ: Spa cơ bản" autoFocus />
          </Field>
          <p className="muted small">Mẫu gồm website, phễu, form, lịch, quy trình và khóa học. Không có khách hàng.</p>
          <Check checked={make.knowledge} onChange={(knowledge) => setMake({ ...make, knowledge })} label="Kèm nhân viên AI và tài liệu nội bộ" />
        </Modal>
      )}
      {use && (
        <Modal
          title={`Dùng mẫu “${use.s.name}”`}
          onClose={() => setUse(null)}
          footer={
            <button className="btn" disabled={!use.target} onClick={() => void apply()}>
              Chép vào
            </button>
          }
        >
          <Field label="Chép vào doanh nghiệp">
            <Select value={use.target} onChange={(target) => setUse({ ...use, target })} placeholder="Chọn doanh nghiệp" options={locs} />
          </Field>
          <Check checked={use.activate} onChange={(activate) => setUse({ ...use, activate })} label="Bật luôn các quy trình" />
          <p className="muted small">Những gì doanh nghiệp đang có được giữ nguyên.</p>
        </Modal>
      )}
    </div>
  );
}
