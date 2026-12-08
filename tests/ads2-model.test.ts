import { describe, expect, it } from 'vitest';
import { everyDay, parseVnd, pickQuery, pickRows, previousDays, rangeDays, sortRows, sumRows, type CampaignRow } from '../web/src/shell2/ads-model';

/** Quảng cáo of shell v2 (web/src/shell2/AdsHome.tsx): ranges, the period before, the picker and typed budgets. */

const row = (key: string, platform: 'meta' | 'google', status: string, spend: number | null, leads = 0): CampaignRow => ({
  key,
  id: null,
  remote_id: key.split(':')[1] ?? null,
  platform,
  name: key,
  kind: null,
  goal: '',
  status,
  managed: false,
  budget_cents: null,
  budget_type: null,
  currency: 'VND',
  last_error: null,
  metrics: spend === null ? null : { spend_cents: spend, impressions: 1000, clicks: 50, ctr: 5, platform_leads: leads, crm_leads: leads, cpl_cents: leads ? Math.round(spend / leads) : null, revenue_cents: 0, roas: 0, currency: 'VND' },
});

describe('ads model', () => {
  it('turns presets into whole days and finds the period before', () => {
    const now = new Date('2026-12-06T10:00:00');
    expect(rangeDays('last_7_days', now)).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(rangeDays('last_30_days', now)).toEqual({ from: '2026-11-07', to: '2026-12-06' });
    expect(rangeDays('this_month', now)).toEqual({ from: '2026-12-01', to: '2026-12-06' });
    expect(rangeDays({ from: '2026-10-01', to: '2026-10-31' }, now)).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(previousDays({ from: '2026-11-07', to: '2026-12-06' })).toEqual({ from: '2026-10-08', to: '2026-11-06' });
    expect(everyDay({ from: '2026-11-29', to: '2026-12-02' })).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
  });

  it('reads budgets typed in VND', () => {
    expect(parseVnd('1.500.000')).toBe(150_000_000);
    expect(parseVnd('750000 ₫')).toBe(75_000_000);
    expect(parseVnd('1,5tr')).toBe(150_000_000);
    expect(parseVnd('500k')).toBe(50_000_000);
    expect(parseVnd('abc')).toBe(0);
  });

  it('narrows, sums and orders the campaigns', () => {
    const rows = [row('meta:1', 'meta', 'paused', 100_00, 1), row('google:2', 'google', 'active', 300_00, 3), row('meta:3', 'meta', 'active', 500_00, 5), row('x', 'meta', 'draft', null)];
    expect(pickRows(rows, 'p:meta').map((r) => r.key)).toEqual(['meta:1', 'meta:3', 'x']);
    expect(pickRows(rows, 'google:2').map((r) => r.key)).toEqual(['google:2']);
    expect(pickQuery(rows, 'p:google')).toBe('&platform=google');
    expect(pickQuery(rows, 'meta:3')).toBe('&platform=meta&campaign=3');
    const t = sumRows(rows);
    expect(t.spend_cents).toBe(900_00);
    expect(t.crm_leads).toBe(9);
    expect(t.cpl_cents).toBe(100_00);
    expect(sortRows(rows).map((r) => r.key)).toEqual(['meta:3', 'google:2', 'meta:1', 'x']);
  });
});
