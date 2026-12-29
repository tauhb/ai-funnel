import { lazy, Suspense, useEffect, useState } from 'react';
import { api } from '../api';
import { Icon } from '../icons';
import { defaultTaxRate } from '../i18n/regional';
import { useSession } from '../session';
import { Field, Input, Spinner, Textarea, act, BASE, navigate, useLoad } from '../ui';
import { StripeSettings } from '../pages/Stripe';
import { InvoiceSettings } from '../pages/InvoiceSettings';
import { openWelcome } from './welcome-store';
import { SYSTEM_GROUP, singleBusiness } from '../single-business';
import { findSetting, searchSettings2, settingsMenu, systemMenu, type SetItem } from './settings-model';

/**
 * Cài đặt of shell v2 (research/revamp/aifunnel-prototype.html vSettings): a menu of six groups on the left, one page on the right.
 * Only the group that is open shows its pages; the search runs over all of them. On a phone the menu is its own screen.
 * The pages the owner opens first are written for Vietnam (company, money, invoices); the others are the ones of pages/Settings.tsx.
 */

const VietQrCard = lazy(() => import('../pages/VietQrCard').then((m) => ({ default: m.VietQrCard })));
const PayProviders = lazy(() => import('../pages/PayProviders').then((m) => ({ default: m.PayProviders })));

function Item({ item, on }: { item: SetItem; on: boolean }) {
  const to = item.route ?? `settings/${item.key}`;
  return (
    <a
      href={`${BASE}/${to}`}
      aria-current={on ? 'page' : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
    >
      {item.label}
    </a>
  );
}

export function SettingsFrame({ keys, tab, home, children }: { keys: string[]; tab: string; home: boolean; children: React.ReactNode }) {
  const single = singleBusiness();
  const session = useSession();
  const system = single && session.user.role === 'admin' ? SYSTEM_GROUP.items.flatMap((i) => i.route ?? []) : [];
  const menu = settingsMenu(keys, ['trash', ...system], single ? systemMenu() : undefined);
  const here = findSetting(menu, tab);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    setOpen(here?.group.key ?? null);
    setQ('');
    document.querySelector('.s2-sheet')?.scrollTo(0, 0);
    document.querySelector('.st2-tabs [aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  const hits = q.trim() ? searchSettings2(menu, q) : null;
  return (
    <div className={`s2-today st2${home ? ' st2-home' : ''}`}>
      <h1 className="st2-h1">Cài đặt</h1>
      <div className="st2-grid">
        <nav className="st2-nav" aria-label="Cài đặt">
          <label className="c2-search">
            <Icon name="search" size={16} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm cài đặt" aria-label="Tìm cài đặt" />
          </label>
          {hits ? (
            hits.length ? (
              <div className="st2-items">
                {hits.map((i) => (
                  <Item key={i.key} item={i} on={i.key === tab} />
                ))}
              </div>
            ) : (
              <p className="t2-empty">Không tìm thấy.</p>
            )
          ) : (
            menu.map((g) => (
              <div key={g.key} className="st2-group">
                <button type="button" aria-expanded={open === g.key} onClick={() => setOpen(open === g.key ? null : g.key)}>
                  {g.label}
                  <Icon name="down" size={14} />
                </button>
                {open === g.key ? (
                  <div className="st2-items">
                    {g.items.map((i) => (
                      <Item key={i.key} item={i} on={i.key === here?.item.key} />
                    ))}
                  </div>
                ) : null}
              </div>
            ))
          )}
        </nav>
        <div className="st2-body">
          <a
            className="st2-back"
            href={`${BASE}/settings`}
            onClick={(e) => {
              e.preventDefault();
              navigate('settings');
            }}
          >
            ← Cài đặt
          </a>
          {here ? (
            <header className="st2-head" data-tour={here.item.tabs ? undefined : `tab-${here.item.key}`}>
              <h2>{here.item.label}</h2>
              <p>{here.item.sub}</p>
              {here.item.tabs && (
                <div className="c2-tabs st2-tabs" role="tablist" aria-label={here.item.label}>
                  {here.item.tabs.map((x) => (
                    <button key={x.key} role="tab" aria-selected={x.key === tab} data-tour={`tab-${x.key.replace(/^ai-/, '')}`} onClick={() => navigate(`settings/${x.key}`)}>
                      {x.label}
                    </button>
                  ))}
                </div>
              )}
            </header>
          ) : null}
          {children}
        </div>
      </div>
    </div>
  );
}

/** Fields that few people ever change. */
function More({ label, holds, children }: { label: string; holds?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="st2-more" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary data-tour-holds={open ? undefined : holds}>{label}</summary>
      {open ? <Suspense fallback={<Spinner />}>{children}</Suspense> : null}
    </details>
  );
}

export function Company2() {
  const session = useSession();
  const loc = useLoad<any>(() => api.get('/api/location'), []);
  const [l, setL] = useState<any>();
  useEffect(() => setL(loc.data), [loc.data]);
  if (!l) return <Spinner />;
  const set = (k: string) => (v: string) => setL({ ...l, [k]: v });
  const save = async () => {
    const { name, timezone, email, phone, website, logo_url, address } = l;
    const r = await act(() => api.patch('/api/location', { name, timezone, email, phone, website, logo_url, address }), 'Đã lưu');
    if (r) (loc.setData(r), session.reload());
  };
  return (
    <div className="st2-form" data-tour="settings-company">
      <Field label="Tên doanh nghiệp">
        <Input value={l.name} onChange={set('name')} />
      </Field>
      <div className="grid2">
        <Field label="Số điện thoại">
          <Input value={l.phone} onChange={set('phone')} type="tel" />
        </Field>
        <Field label="Email nhận thông báo">
          <Input value={l.email} onChange={set('email')} type="email" />
        </Field>
      </div>
      <Field label="Địa chỉ">
        <Textarea value={l.address} onChange={set('address')} rows={2} />
      </Field>
      <More label="Website, logo, múi giờ">
        <Field label="Website">
          <Input value={l.website} onChange={set('website')} />
        </Field>
        <div className="grid2">
          <Field label="Địa chỉ ảnh logo">
            <Input value={l.logo_url} onChange={set('logo_url')} placeholder="https://" />
          </Field>
          <Field label="Múi giờ">
            <Input value={l.timezone} onChange={set('timezone')} placeholder="Asia/Ho_Chi_Minh" />
          </Field>
        </div>
      </More>
      <div className="row">
        <button className="btn" onClick={() => void save()} disabled={!l.name?.trim()}>
          Lưu
        </button>
        <button className="btn ghost" onClick={openWelcome}>
          Đổi ngành kinh doanh
        </button>
      </div>
    </div>
  );
}

export function Payments2() {
  return (
    <div className="st2-form">
      <Suspense fallback={<Spinner />}>
        <VietQrCard plain />
      </Suspense>
      <More label="Thẻ quốc tế và ví khác" holds="stripe-settings stripe-key stripe-webhook">
        <StripeSettings />
        <PayProviders noVietQr />
      </More>
    </div>
  );
}

export function Invoices2() {
  const cfg = useLoad<any>(() => api.get('/api/invoice-settings'), []);
  const [s, setS] = useState<any>();
  const [full, setFull] = useState(false);
  useEffect(() => setS(cfg.data?.settings), [cfg.data]);
  if (full)
    return (
      <div className="st2-form">
        <button className="btn secondary small" onClick={() => (setFull(false), void cfg.reload())}>
          ← Bản gọn
        </button>
        <InvoiceSettings />
      </div>
    );
  if (!s) return <Spinner />;
  const set = (k: string) => (v: string | number) => setS({ ...s, [k]: v });
  const save = async () => {
    const r = await act(() => api.put<any>('/api/invoice-settings', { ...s, tax_rate: s.tax_rate ?? defaultTaxRate(), payment_terms_days: s.payment_terms_days ?? 14 }), 'Đã lưu');
    if (r) cfg.setData(r);
  };
  return (
    <div className="st2-form" data-tour="settings-billing">
      <Field label="Mã số thuế">
        <Input value={s.tax_number} onChange={set('tax_number')} inputMode="numeric" />
      </Field>
      <Field label="Địa chỉ trên hóa đơn">
        <Input value={s.street} onChange={set('street')} />
      </Field>
      <div className="grid2">
        <Field label="Tỉnh, thành phố">
          <Input value={s.city} onChange={set('city')} />
        </Field>
        <Field label="Người liên hệ">
          <Input value={s.contact_name} onChange={set('contact_name')} />
        </Field>
        <Field label="Thuế suất GTGT mặc định (%)">
          <Input type="number" min={0} max={100} value={s.tax_rate ?? defaultTaxRate()} onChange={(v) => set('tax_rate')(Number(v))} />
        </Field>
        <Field label="Hạn thanh toán (ngày)">
          <Input type="number" min={0} value={s.payment_terms_days ?? 14} onChange={(v) => set('payment_terms_days')(Number(v))} />
        </Field>
      </div>
      <div className="row">
        <button className="btn" onClick={() => void save()}>
          Lưu
        </button>
        <button className="btn ghost" data-tour-holds="settings-iban" onClick={() => setFull(true)}>
          Số hóa đơn và tùy chọn khác
        </button>
      </div>
    </div>
  );
}
