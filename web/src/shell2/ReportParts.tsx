import { useState } from 'react';
import { api } from '../api';
import { fmtMoney } from '../i18n';
import { useWidth } from '../charts/core';
import type { ReportResult } from '../charts/core';
import { QUICK_RANGES, bucketText, change, changeText, shortNum, ticks, type Fmt, type Range } from './reports-model';

/**
 * Pieces shared by the Báo cáo screens of shell v2 (ReportsHome, ReportDetail): the range chooser, the trend chart and
 * the number formats. Colours come from the theme only (reports.css); money in VND without decimals, days as dd/mm.
 */

const nf = (max: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: max });

/** A figure of the report engine (money in whole units) as text. */
export function fmtValue(v: number | null | undefined, fmt: Fmt): string {
  if (v == null || Number.isNaN(v)) return '—';
  if (fmt === 'money') return fmtMoney(Math.round(v * 100), 'VND', { maximumFractionDigits: 0 });
  if (fmt === 'percent') return `${nf(1).format(v)}%`;
  if (fmt === 'minutes') return `${nf(0).format(v)} phút`;
  return nf(Number.isInteger(v) ? 0 : 1).format(v);
}

/** The short form for an axis or a tile: "12,5 Tr ₫". */
export function shortValue(v: number, fmt: Fmt): string {
  if (fmt === 'money') return `${shortNum(Math.round(v))} ₫`;
  if (fmt === 'percent') return `${nf(0).format(v)}%`;
  return shortNum(Math.round(v));
}

export interface RunQuery {
  source: string;
  measures: string[];
  group_by: string[];
  filters: unknown[];
  date_field?: string;
  range: Range;
  compare?: boolean;
  limit?: number;
}

/** One run of the report engine. */
export const runReport = (query: RunQuery, scope = 'location') => api.post<ReportResult>('/api/reports/run', { query, scope });

/** The change against the period before as a small coloured figure (green = good news). */
export function Delta({ cur, prev, down, title }: { cur: number | null | undefined; prev: number | null | undefined; down?: boolean; title?: string }) {
  const c = change(cur, prev);
  if (c === null) return <span className="r2-delta">—</span>;
  const good = down ? c < 0 : c > 0;
  return (
    <span className={`r2-delta ${c === 0 ? '' : good ? 'up' : 'down'}`} title={title}>
      {changeText(c)}
    </span>
  );
}

/** 7 ngày / 30 ngày / Tháng này / Tùy chọn – with two date fields for the last. */
export function RangeChooser({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const custom = typeof value === 'object';
  const today = new Date().toISOString().slice(0, 10);
  const known = custom ? 'custom' : QUICK_RANGES.some(([k]) => k === value) ? value : '';
  return (
    <div className="r2-range">
      <div className="r2-seg" role="radiogroup" aria-label="Khoảng thời gian">
        {QUICK_RANGES.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={known === k}
            onClick={() => onChange(k === 'custom' ? (custom ? value : { from: new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10), to: today }) : k)}
          >
            {label}
          </button>
        ))}
      </div>
      {custom && (
        <div className="r2-dates">
          <input type="date" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} aria-label="Từ ngày" />
          <span aria-hidden="true">–</span>
          <input type="date" value={value.to} min={value.from} max={today} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} aria-label="Đến ngày" />
        </div>
      )}
    </div>
  );
}

const H = 240;
const PAD_T = 12;
const PAD_B = 28;

/**
 * Bars over time in the accent, the pointed one stronger; its figure shows in the caption. The SVG is drawn at its real
 * width, so the labels keep the chosen font size; how many day labels fit follows from that size.
 */
export function TrendChart({ keys, values, fmt, label, level }: { keys: string[]; values: (number | null)[]; fmt: Fmt; label: string; /** a level (e.g. a backlog), not a count: the caption shows the latest value, not the sum */ level?: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [on, setOn] = useState<number | null>(null);
  const fs = typeof document !== 'undefined' ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs')) || 14 : 14;
  const nums = values.map((v) => v ?? 0);
  const lines = ticks(Math.max(0, ...nums));
  const top = lines[lines.length - 1] || 1;
  const left = Math.max(...lines.map((v) => shortValue(v, fmt).length)) * fs * 0.55 + 10;
  const w = Math.max(width, 200);
  const step = (w - left) / Math.max(1, keys.length);
  const y = (v: number) => PAD_T + (1 - Math.max(0, v) / top) * (H - PAD_T - PAD_B);
  const every = Math.max(1, Math.ceil((fs * 3.6) / step));
  const shown = on ?? nums.length - 1;
  const total = nums.reduce((a, b) => a + b, 0);
  return (
    <figure className="r2-trend" ref={ref}>
      <figcaption>
        {on === null ? (level ? 'Hiện tại' : 'Cả kỳ') : bucketText(keys[shown])}: <b className="num">{fmtValue(on === null ? (level ? nums[nums.length - 1] : fmt === 'percent' ? null : total) : nums[shown], fmt)}</b>
      </figcaption>
      {width > 0 && (
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`${label}: ${keys.map((k, i) => `${bucketText(k)} ${fmtValue(nums[i], fmt)}`).join('; ')}`} onMouseLeave={() => setOn(null)}>
          {lines.map((v) => (
            <g key={v}>
              <line x1={left} x2={w} y1={y(v)} y2={y(v)} className={v ? 'r2-grid' : 'r2-base'} />
              <text x={left - 8} y={y(v)} dy="0.35em" textAnchor="end">
                {shortValue(v, fmt)}
              </text>
            </g>
          ))}
          {keys.map((k, i) => {
            const x = left + i * step;
            const v = nums[i];
            const bw = Math.max(2, Math.min(step * 0.66, fs * 2.6));
            return (
              <g key={k} onMouseEnter={() => setOn(i)} onClick={() => setOn(i)}>
                <rect x={x} y={0} width={step} height={H} fill="transparent" />
                {v > 0 && <rect x={x + (step - bw) / 2} y={Math.min(y(v), H - PAD_B - 2)} width={bw} height={Math.max(2, H - PAD_B - y(v))} rx={Math.min(4, bw / 3)} className="r2-bar" data-on={on === i || undefined} />}
                {(i % every === 0 || i === keys.length - 1) && (i === keys.length - 1 || keys.length - 1 - i >= every) ? (
                  <text x={i === keys.length - 1 ? Math.min(w, x + step) : x + step / 2} y={H - 8} textAnchor={i === keys.length - 1 ? 'end' : 'middle'}>
                    {bucketText(k)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      )}
    </figure>
  );
}

/** Rows with a bar of their share – a ranking (sources, payers). */
export function RankList({ rows, fmt, empty }: { rows: { label: string; n: number }[]; fmt: Fmt; empty: string }) {
  if (!rows.length) return <p className="t2-empty">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.n), 1);
  return (
    <ul className="r2-rank">
      {rows.map((r, i) => (
        <li key={`${i}-${r.label}`}>
          <div>
            <span>{r.label}</span>
            <span className="num">{fmtValue(r.n, fmt)}</span>
          </div>
          <i style={{ width: `${Math.max(1, (r.n / max) * 100)}%` }} />
        </li>
      ))}
    </ul>
  );
}
