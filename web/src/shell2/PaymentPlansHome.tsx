import { useMemo, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { roundMoney } from '../i18n/regional';
import { act, confirmAsk, navigate, pressable, useLoad } from '../ui';
import { ComposerBody, ComposerHead, StepCard, TotalsCard } from './DocParts';
import { parsePrice, priceText } from './doc-model';
import { A, dayMonth } from './parts';
import { More, PayPair, SidePanel, St } from './PayPair';
import {
  ACCESS,
  dueSoon,
  everyText,
  FILTERS,
  initial,
  isOverdue,
  matches,
  money,
  nextDue,
  num,
  ON_DEFAULT,
  planProblem,
  REASON,
  scheduleOf,
  statusOf,
  termsText,
  totalOf,
  type Filter,
  type Plan,
  type Product,
  type Purchase,
  type PurchaseDetail,
} from './payment-plans-model';
import './doc-composer.css';
import './payment-plans.css';

/**
 * Trả góp of the new frame (Bán hàng → also route payment-plans[/plans|new|plan/<id>]): three blocks – the key numbers (đang trả
 * góp, sắp đến hạn 7 ngày, quá hạn), the purchases in five columns and, on a row, the side panel with the schedule as a
 * timeline (paid instalments with their invoices, the next one, the rest). "Gói" lists the plans per one-time product;
 * "+ Gói trả góp" is a short step flow like the invoice composer. Small tabs lead to Nhắc nợ (DunningHome.tsx).
 * Data: /api/payment-plans…, server/modules/creator-plans.ts. The classic page stays under payment-plans?view=full.
 */

const MIN_CENTS = 50;
const grossOf = (p: Product) => roundMoney(p.price_cents * (1 + (Number(p.tax_rate) || 0) / 100), p.currency);

export function PaymentPlansHome({ path }: { path: string[] }) {
  if (path[0] === 'new' || path[0] === 'plan') return <PlanComposer id={path[0] === 'plan' ? path[1] : undefined} productId={new URLSearchParams(location.search).get('product') ?? undefined} />;
  return <Home tab={path[0] === 'plans' ? 'plans' : 'list'} />;
}

function Home({ tab }: { tab: 'list' | 'plans' }) {
  const stripe = useLoad<{ connected?: boolean }>(() => api.get('/api/stripe'), []);
  const products = useLoad<Product[]>(() => api.get('/api/products'), []);
  const plans = useLoad<Plan[]>(() => api.get('/api/payment-plans'), []);
  const subs = useLoad<Purchase[]>(() => api.get('/api/payment-plans/subscriptions?limit=500'), []);
  const [open, setOpen] = useState<string | null>(null);
  const refresh = () => (plans.reload(), subs.reload());
  if (!subs.data || !plans.data || !products.data) return <div className="s2-today" aria-busy="true" />;
  const all = subs.data;
  const oneTime = products.data.filter((p) => !p.recurring);
  const running = all.filter((s) => s.status === 'active');
  const soon = all.filter((s) => dueSoon(s));
  const late = all.filter((s) => isOverdue(s));
  const sum = (l: Purchase[], f: (s: Purchase) => number) => l.reduce((a, s) => a + f(s), 0);
  const go = (t: 'list' | 'plans') => navigate(t === 'list' ? 'payment-plans' : 'payment-plans/plans');

  return (
    <div className="s2-today pp">
      <PayPair on="plans" />
      <header className="t2-head">
        <div>
          <h1>Trả góp</h1>
          <p>
            {running.length ? (
              <>
                <b>{num(running.length)} khách đang trả góp</b>
                {late.length ? `, ${num(late.length)} khoản quá hạn` : ''}.
              </>
            ) : (
              'Khách chia tiền mua sản phẩm thành nhiều kỳ, Stripe tự thu từng kỳ.'
            )}
          </p>
        </div>
        <div className="t2-acts dl-acts">
          <button className="btn" data-tour="plans-new" disabled={!oneTime.length} onClick={() => navigate('payment-plans/new')}>
            <Icon name="plus" size={15} /> Gói trả góp
          </button>
          <More label="Thêm thao tác trả góp">
            {(close) => (
              <>
                <button role="menuitem" onClick={() => (close(), go('plans'))}>
                  <b>Các gói theo sản phẩm</b>
                  <small>Sửa, bật/tắt, xóa gói</small>
                </button>
                <button role="menuitem" onClick={() => (close(), navigate('dunning'))}>
                  <b>Nhắc nợ</b>
                  <small>Thanh toán lỗi và hóa đơn quá hạn</small>
                </button>
                <button role="menuitem" onClick={() => (close(), navigate('settings/stripe'))}>
                  <b>Cài đặt Stripe</b>
                </button>
                <button role="menuitem" onClick={() => (close(), navigate('payment-plans?view=full'))}>
                  <b>Bản đầy đủ</b>
                  <small>Trang cũ</small>
                </button>
              </>
            )}
          </More>
        </div>
      </header>

      {stripe.data && !stripe.data.connected && (
        <p className="pp-warn" data-tour="plans-stripe">
          Chưa kết nối Stripe nên chưa thu được tiền trả góp. <A to="settings/stripe">Kết nối Stripe</A>
        </p>
      )}

      <dl className="t2-kpis pp-kpis" data-tour="plans-stats">
        <div>
          <dt>Đang trả góp</dt>
          <dd className="num">{num(running.length)}</dd>
          <small className="pp-sub">còn {money(sum(running, (s) => s.open_cents))} chưa thu</small>
        </div>
        <div>
          <dt>Sắp đến hạn · 7 ngày</dt>
          <dd className="num">{num(soon.length)}</dd>
          <small className="pp-sub">{soon.length ? `${money(sum(soon, (s) => nextDue(s)?.amount_cents ?? 0))} sẽ được thu` : 'không có kỳ nào'}</small>
        </div>
        <div>
          <dt>Quá hạn</dt>
          <dd className={`num${late.length ? ' pp-bad' : ''}`}>{num(late.length)}</dd>
          <small className="pp-sub">
            {late.length ? (
              <button className="pp-link" onClick={() => navigate('dunning')}>
                Xem bên Nhắc nợ
              </button>
            ) : (
              'mọi kỳ đều đúng hạn'
            )}
          </small>
        </div>
      </dl>

      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Trả góp">
          <button role="tab" data-tour="tab-purchases" aria-selected={tab === 'list'} onClick={() => go('list')}>
            Khách trả góp <span className="num">{num(all.length)}</span>
          </button>
          <button role="tab" data-tour="tab-plans" aria-selected={tab === 'plans'} onClick={() => go('plans')}>
            Gói <span className="num">{num(plans.data.length)}</span>
          </button>
        </div>
      </div>

      {tab === 'list' ? <PurchaseList all={all} canCreate={oneTime.length > 0} onOpen={setOpen} /> : <PlansTab products={oneTime} plans={plans.data} loading={products.loading} onChanged={refresh} />}

      {open && <PurchasePanel id={open} onClose={() => setOpen(null)} onChanged={refresh} />}
    </div>
  );
}

// --- the purchases ------------------------------------------------------------------------------------------------------

function PurchaseList({ all, canCreate, onOpen }: { all: Purchase[]; canCreate: boolean; onOpen: (id: string) => void }) {
  const [f, setF] = useState<Filter>('');
  const shown = all.filter((s) => matches(s, f));
  if (!all.length)
    return (
      <div className="pp-start" data-tour="plans-purchases">
        <p>Chưa có khách nào trả góp. Tạo một gói cho sản phẩm bán một lần – khách sẽ thấy lựa chọn trả góp trên trang mua.</p>
        {canCreate ? (
          <button className="btn" onClick={() => navigate('payment-plans/new')}>
            <Icon name="plus" size={15} /> Gói trả góp
          </button>
        ) : (
          <A to="products" className="btn">
            Đến Sản phẩm
          </A>
        )}
      </div>
    );
  const count = (k: Filter) => all.filter((s) => matches(s, k)).length;
  return (
    <div data-tour="plans-purchases">
      <div className="pp-chips" role="group" aria-label="Lọc theo trạng thái">
        {FILTERS.filter(([k]) => !k || count(k)).map(([k, l]) => (
          <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>
            {l} <span className="num">{num(k ? count(k) : all.length)}</span>
          </button>
        ))}
      </div>
      <table className="t2-table dl-table pp-table">
        <thead>
          <tr>
            <th>Khách</th>
            <th className="dl-hm">Gói</th>
            <th>Đã trả / tổng</th>
            <th>Kỳ tới</th>
            <th>Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((s) => {
            const n = nextDue(s);
            return (
              <tr key={s.id} {...pressable(() => onOpen(s.id))}>
                <td>
                  <div className="dl-who">
                    <b>{s.contact?.name || 'Chưa gắn khách'}</b>
                    <small>{s.product_name}</small>
                  </div>
                </td>
                <td className="dl-hm">
                  <div className="dl-who">
                    <span>{s.plan_name && !s.plan_name.includes('×') ? s.plan_name : `Trả góp ${s.installments} kỳ`}</span>
                    <small>{everyText(s.interval, s.interval_count)}</small>
                  </div>
                </td>
                <td>
                  <Paid s={s} />
                </td>
                <td className="pp-next">{n ? <span className={isOverdue(s) ? 'pp-bad' : undefined}>{dayMonth(n.at.toISOString())}</span> : <span className="pp-muted">—</span>}</td>
                <td>
                  <St s={statusOf(s)} />
                  {s.access !== 'active' && <small className="pp-acc">{s.access === 'paused' ? 'tạm khóa' : 'đã thu hồi'}</small>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className="pp-cards" aria-label="Khách trả góp">
        {shown.map((s) => {
          const n = nextDue(s);
          return (
            <li key={s.id} {...pressable(() => onOpen(s.id))}>
              <div className="pp-card-top">
                <div className="dl-who">
                  <b>{s.contact?.name || 'Chưa gắn khách'}</b>
                  <small>{s.product_name}</small>
                </div>
                <St s={statusOf(s)} />
              </div>
              <Paid s={s} />
              <small className="pp-sub">{n ? `Kỳ ${n.n} · ${dayMonth(n.at.toISOString())} · ${money(n.amount_cents, s.currency)}` : s.status === 'completed' ? 'Đã trả đủ' : 'Đã dừng'}</small>
            </li>
          );
        })}
      </ul>
      {!shown.length && <p className="t2-empty">Không có khoản nào trong mục này.</p>}
    </div>
  );
}

function Paid({ s }: { s: Purchase }) {
  return (
    <div className="pp-paid">
      <span className="num">
        {money(s.paid_cents, s.currency)} <span className="pp-muted">/ {money(s.total_cents, s.currency)}</span>
      </span>
      <span className="pp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={s.installments} aria-valuenow={s.paid_count} aria-label={`Đã trả ${s.paid_count} trên ${s.installments} kỳ`}>
        {Array.from({ length: s.installments }, (_, i) => (
          <i key={i} className={i < s.paid_count ? 'on' : ''} />
        ))}
      </span>
    </div>
  );
}

// --- the side panel: the schedule as a timeline ---------------------------------------------------------------------------

function PurchasePanel({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { data, reload } = useLoad<PurchaseDetail>(() => api.get(`/api/payment-plans/subscriptions/${id}`), [id]);
  if (!data) return <SidePanel label="Khoản trả góp" title="…" onClose={onClose}>{null}</SidePanel>;
  const s = data;
  const name = s.contact?.name || 'Chưa gắn khách';
  const ended = s.status === 'completed' || s.status === 'canceled';
  const changed = () => (reload(), onChanged());
  const access = async (on: boolean) => (await act(() => api.post(`/api/payment-plans/subscriptions/${id}/access`, { on }), on ? 'Đã mở lại quyền truy cập' : 'Đã tạm dừng quyền truy cập')) && changed();
  const cancel = async () => {
    if (!confirmAsk(`Dừng trả góp của ${name}? Stripe sẽ không thu thêm kỳ nào (đã trả ${s.paid_count}/${s.installments} kỳ).`)) return;
    if (await act(() => api.post(`/api/payment-plans/subscriptions/${id}/cancel`), 'Đã dừng trả góp')) changed();
  };
  const plan = scheduleOf(s, new Date(s.started_at));
  const next = nextDue(s);
  const late = isOverdue(s);
  const jobs = s.jobs.filter((j) => j.status !== 'done');

  return (
    <SidePanel
      label={`Trả góp của ${name}`}
      badge={
        <span className="c2-av" aria-hidden="true">
          {initial(name)}
        </span>
      }
      title={name}
      sub={
        <span className="pp-who-sub">
          <span>{s.product_name}</span>
          <St s={statusOf(s)} />
        </span>
      }
      onClose={onClose}
      menu={
        <More label="Thêm thao tác với khoản trả góp">
          {(close) => (
            <>
              {s.contact_id && (
                <button role="menuitem" onClick={() => (close(), navigate(`contacts/${s.contact_id}`))}>
                  <b>Mở hồ sơ khách</b>
                </button>
              )}
              {s.contact_id && s.access === 'active' && s.status !== 'completed' && (
                <button role="menuitem" onClick={() => (close(), void access(false))}>
                  <b>Tạm dừng quyền truy cập</b>
                  <small>Khách tạm không vào được sản phẩm</small>
                </button>
              )}
              {s.contact_id && s.access !== 'active' && (
                <button role="menuitem" onClick={() => (close(), void access(true))}>
                  <b>Mở lại quyền truy cập</b>
                </button>
              )}
              {!ended && (
                <button role="menuitem" onClick={() => (close(), void cancel())}>
                  <b>Dừng trả góp</b>
                  <small>Stripe ngừng thu các kỳ còn lại</small>
                </button>
              )}
            </>
          )}
        </More>
      }
    >
      <dl className="pp-mini">
        <div>
          <dt>Đã trả</dt>
          <dd className="num">{money(s.paid_cents, s.currency)}</dd>
        </div>
        <div>
          <dt>Còn lại</dt>
          <dd className={`num${late ? ' pp-bad' : ''}`}>{money(s.open_cents, s.currency)}</dd>
        </div>
        <div>
          <dt>Kỳ tới</dt>
          <dd className="num">{next ? dayMonth(next.at.toISOString()) : '—'}</dd>
        </div>
      </dl>

      {(s.status === 'defaulted' || s.failed_count > 0 || s.access !== 'active') && (
        <p className={`pp-note${s.status === 'defaulted' ? ' bad' : ''}`}>
          {s.status === 'defaulted' ? `${REASON[s.default_reason] ?? 'Ngừng trả'}${s.defaulted_at ? ` từ ${dayMonth(s.defaulted_at)}` : ''}. ` : ''}
          {s.failed_count ? `Thu lỗi ${num(s.failed_count)} lần${s.last_failed_at ? `, gần nhất ${dayMonth(s.last_failed_at)}` : ''}. ` : ''}
          {ACCESS[s.access]}.{' '}
          {(s.status === 'defaulted' || s.failed_count > 0) && (
            <button className="pp-link" onClick={() => navigate('dunning')}>
              Xem bên Nhắc nợ
            </button>
          )}
        </p>
      )}

      <section className="pp-time">
        <h3>Lịch thanh toán</h3>
        <p className="pp-sub">{termsText(s, s.currency)}</p>
        <ol>
          {plan.map((k) => {
            const pay = s.payments.find((p) => p.number === k.n);
            const isNext = next?.n === k.n;
            const state = pay ? 'paid' : isNext && late ? 'late' : isNext ? 'next' : s.status === 'canceled' || s.status === 'defaulted' ? 'off' : 'later';
            return (
              <li key={k.n} className={`pp-k ${state}`}>
                <span className="pp-dot" aria-hidden="true">
                  {pay ? <Icon name="ok" size={12} /> : null}
                </span>
                <div className="pp-k-main">
                  <b>
                    Kỳ {k.n}
                    {k.n === 1 && s.first_amount_cents && s.first_amount_cents !== s.amount_cents ? ' · đặt cọc' : ''}
                  </b>
                  <small>
                    {pay ? `Đã trả ${dayMonth(pay.paid_at)}` : state === 'late' ? `Quá hạn từ ${dayMonth(k.at.toISOString())}` : state === 'next' ? `Đến hạn ${dayMonth(k.at.toISOString())}` : state === 'off' ? `Không thu (${dayMonth(k.at.toISOString())})` : dayMonth(k.at.toISOString())}
                    {pay?.invoice_id && (
                      <>
                        {' · '}
                        <A to={`invoices/${pay.invoice_id}`}>Hóa đơn</A>
                      </>
                    )}
                  </small>
                </div>
                <span className="num pp-k-amt">{money(pay?.amount_cents ?? k.amount_cents, s.currency)}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <dl className="c2-kv pp-kv">
        <dt>Bắt đầu</dt>
        <dd>{dayMonth(s.started_at)}</dd>
        {s.completed_at && (
          <>
            <dt>Trả xong</dt>
            <dd>{dayMonth(s.completed_at)}</dd>
          </>
        )}
        <dt>Khi thu lỗi</dt>
        <dd>{ON_DEFAULT.find(([k]) => k === s.on_default)?.[1]}</dd>
      </dl>

      {jobs.length > 0 && (
        <p className="pp-note">
          Việc nền đang chờ:{' '}
          {jobs.map((j, i) => (
            <span key={i}>
              {j.kind === 'cancel_at' ? 'đặt ngày kết thúc trên Stripe' : j.kind} – lần thử {j.attempts}, lần tới {dayMonth(j.next_at)}
              {j.error ? ` (${j.error})` : ''}
            </span>
          ))}
        </p>
      )}
    </SidePanel>
  );
}

// --- the plans per product -----------------------------------------------------------------------------------------------

function PlansTab({ products, plans, loading, onChanged }: { products: Product[]; plans: Plan[]; loading: boolean; onChanged: () => void }) {
  const toggle = async (p: Plan) => (await act(() => api.patch(`/api/payment-plans/${p.id}`, { active: !p.active }), p.active ? 'Đã ẩn gói khỏi trang mua' : 'Đã hiện gói trên trang mua')) && onChanged();
  const remove = async (p: Plan) => {
    if (!confirmAsk(`Xóa gói “${p.name || termsText(p, p.currency)}”? Khách đã mua vẫn trả theo điều kiện cũ.`)) return;
    if (await act(() => api.del(`/api/payment-plans/${p.id}`), 'Đã xóa gói')) onChanged();
  };
  if (!products.length && !loading)
    return (
      <div className="pp-start">
        <p>Trả góp dành cho sản phẩm bán một lần. Hãy tạo một sản phẩm trước.</p>
        <A to="products" className="btn">
          Đến Sản phẩm
        </A>
      </div>
    );
  return (
    <ul className="pp-prods" data-tour="plans-list">
      {products.map((pr) => {
        const list = plans.filter((p) => p.product_id === pr.id);
        return (
          <li key={pr.id}>
            <div className="pp-prod-h">
              <div className="dl-who">
                <b>{pr.name}</b>
                <small>
                  Giá bán {money(grossOf(pr), pr.currency)}
                  {pr.tax_rate ? ` (gồm ${String(pr.tax_rate).replace('.', ',')}% thuế)` : ''}
                </small>
              </div>
              <button className="btn small secondary" onClick={() => navigate(`payment-plans/new?product=${pr.id}`)}>
                + Gói
              </button>
            </div>
            {list.length ? (
              <ul className="pp-plans">
                {list.map((p) => (
                  <li key={p.id}>
                    <div className="pp-plan-main" {...pressable(() => navigate(`payment-plans/plan/${p.id}`))}>
                      <b>{p.name || termsText(p, p.currency)}</b>
                      <small>
                        {p.name ? `${termsText(p, p.currency)} · ` : ''}tổng {money(p.total_cents, p.currency)} · {num(p.running)} đang trả · {num(p.completed)} đã xong{p.defaulted ? ` · ${num(p.defaulted)} ngừng trả` : ''}
                      </small>
                    </div>
                    <button className="a2-switch" role="switch" aria-checked={p.active} aria-label={`${p.active ? 'Ẩn' : 'Hiện'} gói trên trang mua`} title="Hiện trên trang mua" onClick={() => void toggle(p)} />
                    <More label="Thêm thao tác với gói">
                      {(close) => (
                        <>
                          <button role="menuitem" onClick={() => (close(), navigate(`payment-plans/plan/${p.id}`))}>
                            <b>Sửa gói</b>
                          </button>
                          <button role="menuitem" onClick={() => (close(), void remove(p))}>
                            <b>Xóa gói</b>
                            <small>Khách đã mua vẫn trả tiếp</small>
                          </button>
                        </>
                      )}
                    </More>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pp-sub pp-none">Chưa có gói – khách trả một lần.</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// --- the composer: + Gói trả góp in three steps -----------------------------------------------------------------------------

const STEPS = [
  ['product', 'Sản phẩm'],
  ['split', 'Chia kỳ'],
  ['rules', 'Khi trễ hạn & lưu'],
] as const;
type CStep = (typeof STEPS)[number][0];

function PlanComposer({ id, productId }: { id?: string; productId?: string }) {
  const products = useLoad<Product[]>(() => api.get('/api/products'), []);
  const plans = useLoad<Plan[]>(() => api.get('/api/payment-plans'), []);
  if (!products.data || !plans.data) return <div className="s2-today" aria-busy="true" />;
  const plan = id ? plans.data.find((p) => p.id === id) : undefined;
  if (id && !plan)
    return (
      <div className="s2-today pp">
        <p className="t2-empty">
          Không tìm thấy gói này. <A to="payment-plans/plans">Về danh sách gói</A>
        </p>
      </div>
    );
  return <PlanForm plan={plan} products={products.data.filter((p) => !p.recurring)} productId={productId} />;
}

function PlanForm({ plan, products, productId }: { plan?: Plan; products: Product[]; productId?: string }) {
  const first = products.find((p) => p.id === (plan?.product_id ?? productId)) ?? products[0];
  const cur0 = first?.currency ?? 'VND';
  const guess = first ? Math.ceil(grossOf(first) / 3 / (cur0 === 'VND' ? 100000 : 100)) * (cur0 === 'VND' ? 100000 : 100) : 0;
  const [step, setStep] = useState<CStep>(plan ? 'split' : 'product');
  const [f, setF] = useState({
    product_id: first?.id ?? '',
    name: plan?.name ?? '',
    installments: String(plan?.installments ?? 3),
    interval: (plan?.interval ?? 'month') as 'week' | 'month',
    interval_count: String(plan?.interval_count ?? 1),
    amount: plan ? priceText(plan.amount_cents, cur0) : guess ? priceText(guess, cur0) : '',
    first: plan?.first_amount_cents ? priceText(plan.first_amount_cents, cur0) : '',
    on_default: (plan?.on_default ?? 'pause') as Plan['on_default'],
    active: plan ? plan.active : true,
  });
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const prod = products.find((p) => p.id === f.product_id);
  const cur = prod?.currency ?? cur0;
  const amount = parsePrice(f.amount, cur);
  const firstC = f.first.trim() ? parsePrice(f.first, cur) : null;
  const n = Math.round(Number(f.installments));
  const count = Math.round(Number(f.interval_count));
  const problem = planProblem({ product: prod, installments: n, interval: f.interval, interval_count: count, amount, first: firstC, firstText: f.first }, MIN_CENTS);
  const terms = { installments: n >= 2 ? n : 2, interval: f.interval, interval_count: count >= 1 ? count : 1, amount_cents: amount ?? 0, first_amount_cents: firstC };
  const total = problem ? null : totalOf(terms);
  const price = prod ? grossOf(prod) : null;
  const sched = useMemo(() => (problem ? [] : scheduleOf(terms, new Date())), [problem, terms.installments, terms.interval, terms.interval_count, terms.amount_cents, terms.first_amount_cents]);
  const pickProduct = (p: Product) => {
    const g = Math.ceil(grossOf(p) / Math.max(2, n) / (p.currency === 'VND' ? 100000 : 100)) * (p.currency === 'VND' ? 100000 : 100);
    setF({ ...f, product_id: p.id, amount: plan ? f.amount : priceText(g, p.currency) });
  };
  const save = async () => {
    const body = { product_id: f.product_id, name: f.name.trim(), installments: n, interval: f.interval, interval_count: count, amount_cents: amount, first_amount_cents: firstC, on_default: f.on_default, active: f.active };
    const r = await act(() => (plan ? api.patch(`/api/payment-plans/${plan.id}`, body) : api.post('/api/payment-plans', body)), plan ? 'Đã lưu gói' : 'Đã tạo gói trả góp');
    if (r) navigate('payment-plans/plans');
  };
  const nextBtn = (to: CStep) => (
    <button className="btn" onClick={() => setStep(to)} disabled={to === 'rules' && !!problem}>
      Tiếp tục
    </button>
  );

  return (
    <div className="s2-today pp pp-comp">
      <ComposerHead<CStep>
        back="payment-plans/plans"
        backLabel="Về danh sách gói"
        title={plan ? 'Sửa gói trả góp' : 'Gói trả góp mới'}
        titleLabel="Gói trả góp"
        state={plan ? (plan.active ? ['Đang hiện', 'ok'] : ['Đang ẩn', '']) : ['Bản nháp', '']}
        step={step}
        onStep={setStep}
        steps={STEPS}
        actions={
          <button className="btn" disabled={!!problem} onClick={() => void save()} data-tour="plan-save">
            Lưu gói
          </button>
        }
      />
      <ComposerBody
        main={
          <>
            <StepCard<CStep> k="product" step={step} steps={STEPS} foot={nextBtn('split')}>
              {plan && <p className="dc-info">Khách đã mua giữ điều kiện cũ; thay đổi chỉ áp dụng cho lượt mua mới.</p>}
              <ul className="pp-pick" role="radiogroup" aria-label="Sản phẩm">
                {products.map((p) => (
                  <li key={p.id}>
                    <label>
                      <input type="radio" name="pp-product" checked={f.product_id === p.id} onChange={() => pickProduct(p)} />
                      <span className="dl-who">
                        <b>{p.name}</b>
                        <small>{money(grossOf(p), p.currency)}</small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {!products.length && (
                <p className="dc-info">
                  Chưa có sản phẩm bán một lần. <A to="products">Tạo sản phẩm</A>
                </p>
              )}
            </StepCard>
            <StepCard<CStep> k="split" step={step} steps={STEPS} foot={nextBtn('rules')}>
              <div className="dc-grid2">
                <label className="pp-f">
                  <span>Số kỳ</span>
                  <input className="input" type="number" min={2} max={60} value={f.installments} onChange={(e) => set({ installments: e.target.value })} />
                </label>
                <label className="pp-f">
                  <span>Mỗi kỳ ({cur === 'VND' ? 'đ' : cur})</span>
                  <input className="input" inputMode="decimal" value={f.amount} onChange={(e) => set({ amount: e.target.value })} placeholder={priceText(199900000, cur)} />
                </label>
                <label className="pp-f">
                  <span>Cách nhau</span>
                  <input className="input" type="number" min={1} max={f.interval === 'week' ? 52 : 12} value={f.interval_count} onChange={(e) => set({ interval_count: e.target.value })} />
                </label>
                <label className="pp-f">
                  <span>Đơn vị</span>
                  <select className="input" value={f.interval} onChange={(e) => set({ interval: e.target.value as 'week' | 'month' })}>
                    <option value="month">tháng</option>
                    <option value="week">tuần</option>
                  </select>
                </label>
              </div>
              <label className="pp-f">
                <span>Kỳ đầu khác (đặt cọc, tùy chọn)</span>
                <input className="input" inputMode="decimal" value={f.first} onChange={(e) => set({ first: e.target.value })} placeholder="Để trống = các kỳ bằng nhau" />
              </label>
              {problem && step !== 'product' && <p className="pp-err">{problem}</p>}
            </StepCard>
            <StepCard<CStep> k="rules" step={step} steps={STEPS} foot={<button className="btn" disabled={!!problem} onClick={() => void save()}>Lưu gói</button>}>
              <fieldset className="pp-radios">
                <legend>Khi không thu được một kỳ</legend>
                {ON_DEFAULT.map(([k, l, hint]) => (
                  <label key={k}>
                    <input type="radio" name="pp-default" checked={f.on_default === k} onChange={() => set({ on_default: k })} />
                    <span className="dl-who">
                      <b>{l}</b>
                      <small>{hint}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
              <label className="pp-f">
                <span>Tên trên trang mua (tùy chọn)</span>
                <input className="input" value={f.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} placeholder="Ví dụ: Học phí trả góp 3 kỳ" />
              </label>
              <label className="pp-row">
                <span>Hiện trên trang mua</span>
                <button type="button" className="a2-switch" role="switch" aria-checked={f.active} aria-label="Hiện trên trang mua" onClick={() => set({ active: !f.active })} />
              </label>
              {problem && <p className="pp-err">{problem}</p>}
            </StepCard>
          </>
        }
        totals={
          <TotalsCard
            rows={[
              ['Sản phẩm', prod?.name ?? '—'],
              ['Giá bán một lần', price !== null ? money(price, cur) : '—'],
              ['Chia', problem ? '—' : termsText(terms, cur)],
            ]}
            total={total !== null ? money(total, cur) : '—'}
            totalLabel="Khách trả tổng"
            after={
              total !== null && price !== null && total !== price ? (
                <p className="dc-totals-after">{total < price ? `Thấp hơn giá bán ${money(price - total, cur)}.` : `Cao hơn giá bán ${money(total - price, cur)} (phụ phí trả góp – cần ghi rõ trên trang mua).`}</p>
              ) : undefined
            }
          />
        }
        paper={
          <section className="cc-card pp-time pp-preview" aria-label="Lịch thanh toán nếu khách mua hôm nay">
            <h3>Nếu khách mua hôm nay</h3>
            {sched.length ? (
              <ol>
                {sched.map((k) => (
                  <li key={k.n} className={`pp-k ${k.n === 1 ? 'next' : 'later'}`}>
                    <span className="pp-dot" aria-hidden="true" />
                    <div className="pp-k-main">
                      <b>Kỳ {k.n}</b>
                      <small>{k.n === 1 ? 'Thu khi mua' : dayMonth(k.at.toISOString())}</small>
                    </div>
                    <span className="num pp-k-amt">{money(k.amount_cents, cur)}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="pp-sub">{problem}</p>
            )}
          </section>
        }
        total={total !== null ? money(total, cur) : '—'}
      />
    </div>
  );
}
