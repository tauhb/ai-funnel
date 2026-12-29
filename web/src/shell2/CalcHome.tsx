import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, MoreHorizontal, Pencil, X } from 'lucide-react';
import { legacyText } from '../i18n/legacy';
import { localizeWith } from '../../../server/i18n/content-core';
import { saveBlob } from '../ios/share';
import { DISCLAIMER_VI, METRICS, csvDe, defaultInput, exportRows, metricValue, normalizeInput, run, waterfall, type CalcInput, type MetricKey, type RunResult } from '../../../server/services/calc-engine';
import { PRESETS, VN_PRESETS, presetInput, type CalcPreset } from '../../../server/services/calc-presets';
import { KPI_ROWS, type Comparison, type Kpis } from '../../../server/services/calc-summary';
import { api, currentLocation } from '../api';
import { germanLaw } from '../german-law';
import { useWidth } from '../charts/core';
import { Modal, act, confirmAsk, navigate, pressable, toast, toastError, useLoad } from '../ui';
import { lazyPages } from '../lazy';
import { Pop } from './DealTable';
import { A, dayMonth } from './parts';
import {
  AGENT_QUESTIONS,
  KPI_VI,
  METRIC_VI,
  answerVi,
  breakevenText,
  columnText,
  csvName,
  feeOf,
  fieldText,
  fixedOf,
  kpiText,
  leverText,
  num,
  oneOff,
  parseVn,
  pct,
  presetVi,
  priceOf,
  setFee,
  setFixed,
  setPrice,
  setVariable,
  short,
  stepText,
  variableOf,
  vnd,
  warningsVi,
} from './calc-model';
import './deals.css';
import './projects.css';
import './reports.css';
import './calc2.css';
// Every input group of the former page, loaded when "Nâng cao" opens.
const { CalcAdvanced } = lazyPages(() => import('./CalcAdvanced'), 'CalcAdvanced');

/**
 * Máy tính lợi nhuận of shell v2 (`calc[/<id>]`, an `also` of Bán hàng): "what do I earn at which price and how many
 * customers, after all costs, fees and taxes?" Left the six main inputs (giá bán, số khách, chi phí cố định, chi phí biến
 * đổi, phí cổng thanh toán, VAT) with presets for Vietnam and a collapsible "Nâng cao" holding every input of the former
 * page; right the answer (lợi nhuận/tháng, biên, hòa vốn) and one chart, with the matrix giá × số khách, the projection,
 * the levers and the per-customer figures in tabs. Saved scenarios sit in a dropdown, comparison behind it; CSV, JSON, the
 * original presets, the agent questions and reset in ⋯. The same pure engine as the API and MCP runs in the browser;
 * only scenarios talk to the server (/api/calc/scenarios, /api/calc/compare). The former page stays under ?view=full.
 */

interface ScenarioItem {
  id: string;
  name: string;
  note: string;
  preset: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  summary: Kpis | null;
}
interface Current {
  id: string;
  name: string;
  note: string;
}
type Period = 'month' | 'year';
type Tab = 'overview' | 'matrix' | 'projection' | 'levers' | 'unit' | 'tax';
type Cell = { row: number; col: number } | null;
/** The data-tour keys on each tab – a guided tour opens the tab of its target (tour/engine.tsx). */
const TAB_HOLDS: Partial<Record<Tab, string>> = { overview: 'calc-waterfall', matrix: 'calc-matrix calc-metric', levers: 'calc-tornado' };

const draftKey = () => `pghl.calc.draft.${currentLocation()}`;
const readDraft = (): CalcInput | null => {
  try {
    const raw = localStorage.getItem(draftKey());
    return raw ? normalizeInput(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
};
const writeDraft = (input: CalcInput) => {
  try {
    localStorage.setItem(draftKey(), JSON.stringify(input));
  } catch {
    /* storage blocked: the draft is just not kept */
  }
};
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const neg = (v: number | null | undefined) => (typeof v === 'number' && v < 0 ? ' cx-neg' : '');
/** The presets offered as chips and the rest (⋯): Vietnamese ones first outside Germany. */
const presetLists = (): [CalcPreset[], CalcPreset[]] => (germanLaw() ? [PRESETS, VN_PRESETS] : [VN_PRESETS, PRESETS]);
const presetName = (p: CalcPreset) => (germanLaw() ? p.name : presetVi(p.key, legacyText(p.name)));
/** Where a new calculation starts: the defaults in Germany, the first Vietnamese preset (in đồng) elsewhere. */
const startInput = (): CalcInput => (germanLaw() ? defaultInput() : (presetInput(VN_PRESETS[0].key) ?? defaultInput()));

export function CalcHome({ id }: { id?: string }) {
  const [input, setInput] = useState<CalcInput>(() => (id ? startInput() : (readDraft() ?? startInput())));
  const [current, setCurrent] = useState<Current | null>(null);
  const [baseline, setBaseline] = useState('');
  const [presetKey, setPresetKey] = useState<string | null>(() => (!id && !readDraft() && !germanLaw() ? VN_PRESETS[0].key : null));
  const [metric, setMetric] = useState<MetricKey>('net_profit');
  const [period, setPeriod] = useState<Period>('month');
  const [cell, setCell] = useState<Cell>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [modal, setModal] = useState<null | 'save' | 'manage'>(null);
  const [menu, setMenu] = useState<null | 'more' | 'scenarios'>(null);
  const [adv, setAdv] = useState(false);
  const list = useLoad<ScenarioItem[]>(() => api.get('/api/calc/scenarios'), []);

  const set = useCallback(
    (path: string, value: unknown) =>
      setInput((cur) => {
        const copy: any = clone(cur);
        const parts = path.split('.');
        let o = copy;
        for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
        o[parts[parts.length - 1]] = value;
        return copy;
      }),
    [],
  );
  const update = useCallback(
    (fn: (d: CalcInput) => void) =>
      setInput((cur) => {
        const copy = clone(cur);
        fn(copy);
        return copy;
      }),
    [],
  );

  // calc/<id> opens that scenario, calc?preset=<key> that preset.
  const loaded = useRef('');
  const openScenario = useCallback(
    (sid: string) => {
      loaded.current = `s:${sid}`;
      api
        .get<any>(`/api/calc/scenarios/${encodeURIComponent(sid)}`)
        .then((s) => {
          setInput(s.input);
          setBaseline(JSON.stringify(s.input));
          setCurrent({ id: s.id, name: s.name, note: s.note });
          setPresetKey(s.preset);
          setCell(null);
        })
        .catch((e) => {
          toastError(e);
          loaded.current = '';
          navigate('calc');
        });
      if (id !== sid) navigate(`calc/${sid}`);
    },
    [id],
  );
  useEffect(() => {
    const preset = new URLSearchParams(location.search).get('preset');
    const want = id ? `s:${id}` : preset ? `p:${preset}` : '';
    if (!want || loaded.current === want) return;
    if (id) openScenario(id);
    else if (preset && presetInput(preset)) {
      loaded.current = want;
      setInput(localizeWith(presetInput(preset)!, legacyText));
      setPresetKey(preset);
      setCurrent(null);
      setBaseline('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // The unsaved work survives a reload (per browser and sub-account; shared with the former page).
  useEffect(() => {
    const t = setTimeout(() => writeDraft(input), 400);
    return () => clearTimeout(t);
  }, [input]);

  const deferred = useDeferredValue(input);
  const last = useRef<{ input: CalcInput; res: RunResult } | null>(null);
  const calc = useMemo(() => {
    try {
      const n = normalizeInput(deferred);
      const rows = n.matrix.customers;
      const cols = n.matrix.columns === 'plan' ? n.pricing.plans.length : n.matrix.columns === 'factor' ? n.matrix.factors.length : n.matrix.prices.length;
      const c = cell && cell.row < rows.length && cell.col < cols ? cell : null;
      const res = run(n, { customers: c ? rows[c.row] : n.customers.count, column: c ? c.col : -1, sensitivity: true });
      last.current = { input: n, res };
      return { ok: true as const, input: n, res, cell: c, error: '' };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message, input: last.current?.input, res: last.current?.res, cell: null };
    }
  }, [deferred, cell]);

  const dirty = current ? JSON.stringify(input) !== baseline : false;
  const [chips, others] = presetLists();

  const loadPreset = (p: CalcPreset) => {
    const v = presetInput(p.key);
    if (!v) return;
    setInput(localizeWith(v, legacyText));
    setPresetKey(p.key);
    setCell(null);
    setMenu(null);
    toast(`Đã nạp mẫu “${presetName(p)}”`);
  };
  const reset = () => {
    setMenu(null);
    if (!confirmAsk('Đặt lại mọi đầu vào về giá trị mặc định?')) return;
    setInput(startInput());
    setPresetKey(germanLaw() ? null : VN_PRESETS[0].key);
    setCurrent(null);
    setBaseline('');
    setCell(null);
    loaded.current = '';
    if (id) navigate('calc');
  };
  const exportCsv = () => {
    setMenu(null);
    if (!calc.res) return;
    const name = current?.name ?? [...chips, ...others].find((p) => p.key === presetKey)?.name ?? '';
    void saveBlob(new Blob([csvDe(exportRows(calc.res, 'vi'))], { type: 'text/csv;charset=utf-8' }), csvName(name));
  };
  const copyJson = async () => {
    setMenu(null);
    try {
      await navigator.clipboard.writeText(JSON.stringify(input, null, 2));
      toast('Đã chép đầu vào dạng JSON – dùng cho API hoặc AI Agent');
    } catch (e) {
      toastError(e);
    }
  };
  const ask = (q: string) => {
    setMenu(null);
    window.dispatchEvent(new CustomEvent('pghl:agent', { detail: { prompt: q } }));
  };

  const res = calc.res;
  const inp = calc.input;
  const items = list.data ?? [];

  const more = (
    <span className="ct-rel">
      <button className="btn secondary dl-ico" data-tour-holds={menu === 'more' ? undefined : 'calc-agent'} aria-label="Thêm thao tác máy tính lợi nhuận" aria-expanded={menu === 'more'} onClick={() => setMenu(menu === 'more' ? null : 'more')}>
        <MoreHorizontal size={16} />
      </button>
      {menu === 'more' && (
        <Pop right className="cx-pop" onClose={() => setMenu(null)}>
          <button role="menuitem" className="dl-mi" onClick={exportCsv} disabled={!res}>
            Tải CSV (bảng giá × khách)
          </button>
          <button role="menuitem" className="dl-mi" onClick={copyJson}>
            Chép JSON cho API / AI Agent
          </button>
          <div className="pj-sep" role="separator" />
          <p className="cx-mh">Mẫu khác</p>
          {others.map((p) => (
            <button key={p.key} role="menuitem" className="dl-mi" title={legacyText(p.description)} aria-pressed={presetKey === p.key} onClick={() => loadPreset(p)}>
              {presetName(p)}
            </button>
          ))}
          <div className="pj-sep" role="separator" />
          <p className="cx-mh">Hỏi AI Agent</p>
          {AGENT_QUESTIONS.map((q, i) => (
            <button key={q} role="menuitem" data-tour={i === 0 ? 'calc-agent' : undefined} className="dl-mi cx-q" onClick={() => ask(q)}>
              {q}
            </button>
          ))}
          <div className="pj-sep" role="separator" />
          <button role="menuitem" className="dl-mi" onClick={reset}>
            Đặt lại về mặc định
          </button>
          <A to={id ? `calc/${id}?view=full` : 'calc?view=full'} className="dl-mi">
            Trang đầy đủ
          </A>
        </Pop>
      )}
    </span>
  );

  const scenarios = (
    <span className="ct-rel">
      <button className="btn secondary cx-scn-btn" aria-expanded={menu === 'scenarios'} aria-haspopup="menu" onClick={() => setMenu(menu === 'scenarios' ? null : 'scenarios')}>
        Kịch bản{items.length ? ` (${items.length})` : ''} <ChevronDown size={14} aria-hidden="true" />
      </button>
      {menu === 'scenarios' && (
        <Pop right className="cx-pop cx-scn-pop" onClose={() => setMenu(null)}>
          {!items.length ? (
            <p className="cx-mh">{list.loading ? 'Đang tải…' : 'Chưa có kịch bản nào'}</p>
          ) : (
            items.slice(0, 8).map((s) => (
              <button key={s.id} role="menuitem" className={`dl-mi cx-scn-mi${s.id === current?.id ? ' on' : ''}`} onClick={() => (setMenu(null), openScenario(s.id))}>
                <span>{s.name}</span>
                <small className={`num${neg(s.summary?.net_profit_month)}`}>{s.summary ? vnd(s.summary.net_profit_month) : '–'}</small>
              </button>
            ))
          )}
          <div className="pj-sep" role="separator" />
          <button role="menuitem" className="dl-mi" onClick={() => (setMenu(null), setModal('manage'))}>
            {items.length > 1 ? 'Quản lý & so sánh…' : 'Quản lý…'}
          </button>
        </Pop>
      )}
    </span>
  );

  return (
    <div className="s2-today cx-page">
      <header className="t2-head" data-tour="nav-calc">
        <div>
          <h1>Máy tính lợi nhuận</h1>
          <p>
            {current ? (
              <>
                <b>{current.name}</b>
                {dirty ? <span className="cx-dirty"> · có thay đổi chưa lưu</span> : null}
              </>
            ) : (
              'Bao nhiêu khách, giá nào thì lãi – sau mọi chi phí, phí và thuế.'
            )}
          </p>
        </div>
        <div className="t2-acts">
          {scenarios}
          <button className="btn" data-tour="calc-save" onClick={() => setModal('save')}>
            {current ? (dirty ? 'Lưu *' : 'Lưu') : 'Lưu kịch bản'}
          </button>
          {more}
        </div>
      </header>

      <div className="cx-grid">
        <section className="cx-in" aria-label="Đầu vào">
          <div className="cx-chips" role="group" aria-label="Mẫu" data-tour="calc-presets">
            {chips.map((p) => (
              <button key={p.key} type="button" className="cx-chip" aria-pressed={presetKey === p.key} title={legacyText(p.description)} onClick={() => loadPreset(p)}>
                {presetName(p)}
              </button>
            ))}
          </div>
          <MainFields input={input} update={update} set={set} />
          <details className="cx-more" open={adv} onToggle={(e) => setAdv((e.currentTarget as HTMLDetailsElement).open)}>
            <summary data-tour-holds={adv ? undefined : 'calc-pricing calc-customers calc-costs calc-tax'}>Nâng cao</summary>
            {adv && <CalcAdvanced input={input} set={set} update={update} />}
          </details>
        </section>

        <section className="cx-out" aria-label="Kết quả">
          {!calc.ok && (
            <p className="cx-warn" role="alert">
              Kiểm tra đầu vào: {legacyText(calc.error)}
            </p>
          )}
          {res && inp ? (
            <>
              <Headline input={inp} res={res} isCell={!!calc.cell} onBack={() => setCell(null)} />
              <div className="cx-panel">
                <div className="cx-tabbar">
                  <div className="cx-tabs" role="tablist" aria-label="Chi tiết">
                    {(
                      [
                        ['overview', 'Dòng tiền'],
                        ['matrix', 'Giá × khách'],
                        ['projection', 'Dự báo'],
                        ['levers', 'Đòn bẩy'],
                        ['unit', 'Mỗi khách'],
                        ...(germanLaw() ? [['tax', 'Thuế'] as [Tab, string]] : []),
                      ] as [Tab, string][]
                    ).map(([k, l]) => (
                      <button key={k} role="tab" data-tour={`tab-${k}`} data-tour-holds={tab === k ? undefined : TAB_HOLDS[k]} aria-selected={tab === k} onClick={() => setTab(k)}>
                        {l}
                      </button>
                    ))}
                  </div>
                  {(tab === 'overview' || (tab === 'matrix' && metric !== 'margin')) && (
                    <div className="ct-seg" role="group" aria-label="Kỳ">
                      <button aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>
                        Tháng
                      </button>
                      <button aria-pressed={period === 'year'} onClick={() => setPeriod('year')}>
                        Năm
                      </button>
                    </div>
                  )}
                </div>
                <div role="tabpanel" className="cx-tabpanel">
                  {tab === 'overview' && <Flow res={res} period={period} />}
                  {tab === 'matrix' && <MatrixTab input={inp} res={res} metric={metric} setMetric={setMetric} period={period} cell={calc.cell} setCell={setCell} />}
                  {tab === 'projection' && <ProjectionTab input={inp} res={res} />}
                  {tab === 'levers' && <LeversTab res={res} />}
                  {tab === 'unit' && <UnitTab input={inp} res={res} />}
                  {tab === 'tax' && <TaxTab input={inp} res={res} />}
                </div>
              </div>
              <p className="cx-note" role="note">
                <b>{DISCLAIMER_VI}.</b> Con số là công cụ tính toán với giả định đơn giản hóa.
              </p>
            </>
          ) : (
            <div className="ct-wait" aria-busy="true" />
          )}
        </section>
      </div>

      {modal === 'save' && (
        <SaveModal
          input={input}
          presetKey={presetKey}
          current={current}
          onClose={() => setModal(null)}
          onSaved={(s) => {
            setCurrent({ id: s.id, name: s.name, note: s.note });
            setBaseline(JSON.stringify(s.input));
            loaded.current = `s:${s.id}`;
            list.reload();
            setModal(null);
            if (id !== s.id) navigate(`calc/${s.id}`);
          }}
        />
      )}
      {modal === 'manage' && (
        <ManageModal
          items={items}
          loading={list.loading}
          currentId={current?.id}
          onClose={() => setModal(null)}
          onChanged={(sid, name) => {
            list.reload();
            if (current && sid === current.id && name) setCurrent({ ...current, name });
          }}
          onOpen={(sid) => {
            setModal(null);
            openScenario(sid);
          }}
          onDeleted={(sid) => {
            if (current?.id === sid) {
              setCurrent(null);
              setBaseline('');
              loaded.current = '';
              if (id) navigate('calc');
            }
          }}
        />
      )}
    </div>
  );
}

// --- inputs -------------------------------------------------------------------------------------------------------------------

/** A number field in Vietnamese notation ("1.990.000"); the typed text stays while focused, valid numbers apply at once. */
function NumField({ label, value, onValue, unit, hint, max }: { label: string; value: number; onValue: (v: number) => void; unit: string; hint?: string; max?: number }) {
  const [text, setText] = useState(fieldText(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fieldText(value));
  }, [value]);
  return (
    <label className="cx-f">
      <span>{label}</span>
      <span className="cx-box">
        <input
          inputMode="decimal"
          value={text}
          aria-label={label}
          onFocus={() => (focused.current = true)}
          onChange={(e) => {
            setText(e.target.value);
            const v = parseVn(e.target.value);
            if (v !== null) onValue(Math.max(0, max === undefined ? v : Math.min(max, v)));
          }}
          onBlur={() => {
            focused.current = false;
            setText(fieldText(value));
          }}
        />
        <i>{unit}</i>
      </span>
      {hint && <small>{hint}</small>}
    </label>
  );
}

function MainFields({ input, update, set }: { input: CalcInput; update: (fn: (d: CalcInput) => void) => void; set: (path: string, value: unknown) => void }) {
  const once = oneOff(input);
  const plans = input.pricing.plans;
  const variable = variableOf(input);
  const rates = germanLaw() ? [19, 7, 0] : [10, 8, 5, 0];
  const rate = input.vat.rate;
  return (
    <div className="cx-fields">
      <NumField
        label={once ? 'Giá bán mỗi đơn' : plans.length > 1 ? `Giá gói “${plans[Math.min(input.matrix.plan_index, plans.length - 1)].name}”` : 'Giá bán / tháng'}
        value={priceOf(input)}
        unit="₫"
        hint={plans.length > 1 ? `+${plans.length - 1} gói khác trong Nâng cao` : undefined}
        onValue={(v) => update((d) => setPrice(d, v))}
      />
      <NumField label={once ? 'Số đơn / tháng' : 'Số khách / tháng'} value={input.customers.count} unit={once ? 'đơn' : 'khách'} max={100_000_000} onValue={(v) => set('customers.count', Math.round(v))} />
      <NumField label="Chi phí cố định / tháng" value={fixedOf(input)} unit="₫" hint="lương, mặt bằng, marketing, công cụ" onValue={(v) => update((d) => setFixed(d, v))} />
      <NumField label={once ? 'Chi phí biến đổi / đơn' : 'Chi phí biến đổi / khách'} value={Math.round(variable * 100) / 100} unit="₫" hint="nguyên liệu, giờ làm, hosting, tin nhắn" onValue={(v) => update((d) => setVariable(d, v))} />
      <NumField label="Phí cổng thanh toán" value={Math.round(feeOf(input) * 100) / 100} unit="%" max={100} hint={input.costs.variable.payment.methods.length > 1 ? `trung bình ${input.costs.variable.payment.methods.length} cách trả` : undefined} onValue={(v) => update((d) => setFee(d, v))} />
      <label className="cx-f">
        <span>Thuế VAT</span>
        <span className="cx-box">
          <select value={String(rate)} aria-label="Thuế VAT" onChange={(e) => set('vat.rate', Number(e.target.value))}>
            {(rates.includes(rate) ? rates : [...rates, rate]).map((r) => (
              <option key={r} value={r}>
                {r} %
              </option>
            ))}
          </select>
        </span>
        <span className="cx-check">
          <input type="checkbox" checked={input.pricing.price_basis === 'gross'} onChange={(e) => set('pricing.price_basis', e.target.checked ? 'gross' : 'net')} aria-label="Giá đã gồm VAT" />
          <small>Giá đã gồm VAT</small>
        </span>
      </label>
    </div>
  );
}

// --- results ----------------------------------------------------------------------------------------------------------------

function Headline({ input, res, isCell, onBack }: { input: CalcInput; res: RunResult; isCell: boolean; onBack: () => void }) {
  const f = res.focus;
  const c = f.cell;
  const be = f.unit.breakeven;
  const once = oneOff(input);
  const at = isCell ? columnText(input, f.column) : input.pricing.plans.length === 1 ? vnd(priceOf(input)) : '';
  const warnings = warningsVi(input, res.warnings);
  return (
    <div className="cx-head" data-tour="calc-headline">
      <div className="cx-kpis" role="list" aria-label="Số liệu chính">
        <div className="cx-kpi main" role="listitem">
          <span>Lợi nhuận ròng / tháng</span>
          <b className={`num${neg(c.m.net_profit)}`}>{vnd(c.m.net_profit)}</b>
          <small>{vnd(c.y.net_profit)} / năm</small>
        </div>
        <div className="cx-kpi" role="listitem">
          <span>Biên lợi nhuận</span>
          <b className={`num${neg(c.margin)}`}>{pct(c.margin)}</b>
          <small>trên doanh thu {vnd(c.m.revenue_net)}</small>
        </div>
        <div className="cx-kpi" role="listitem">
          <span>Điểm hòa vốn</span>
          <b className="num">{be.customers == null ? 'Chưa' : be.customers === 0 ? 'Ngay' : `${num(be.customers)} ${once ? 'đơn' : 'khách'}`}</b>
          <small>{be.customers_net != null && be.customers_net !== be.customers ? `sau thuế từ ${num(be.customers_net)}` : be.customers == null ? 'ở mức giá này' : 'trước thuế'}</small>
        </div>
      </div>
      <p className="cx-answer">
        {answerVi(input, res, at)}
        {isCell && (
          <button type="button" className="cx-link" onClick={onBack}>
            Quay lại phép tính của tôi
          </button>
        )}
      </p>
      {warnings.map((w) => (
        <p className="cx-warn" key={w} role="note">
          {legacyText(w)}
        </p>
      ))}
    </div>
  );
}

/** From what customers pay to the net profit, one bar per step (costs in red), at the chosen period. */
function Flow({ res, period }: { res: RunResult; period: Period }) {
  const steps = waterfall(res.focus.cell, period);
  const top = Math.max(1, ...steps.map((s) => Math.abs(s.value)));
  return (
    <figure className="cx-flow" data-tour="calc-waterfall">
      <figcaption>
        Từ tiền khách trả đến lợi nhuận ròng · {period === 'year' ? 'mỗi năm' : 'mỗi tháng'}
      </figcaption>
      <ul aria-label="Dòng tiền">
        {steps.map((s) => (
          <li key={s.key} className={`cx-step ${s.kind}${s.value < 0 && s.kind !== 'delta' ? ' below' : ''}`}>
            <span className="cx-step-l">{stepText(s)}</span>
            <span className="cx-step-bar" aria-hidden="true">
              <i style={{ width: `${Math.max(0.6, (Math.abs(s.value) / top) * 100)}%` }} />
            </span>
            <span className={`cx-step-v num${neg(s.value)}`}>{s.kind === 'delta' ? `−${vnd(Math.abs(s.value))}` : vnd(s.value)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function heat(v: number | null, max: number, diverging: boolean): string | undefined {
  if (v === null || !Number.isFinite(v) || max <= 0) return undefined;
  const t = Math.min(1, Math.abs(v) / max);
  if (!diverging) return `color-mix(in srgb, var(--brand) ${Math.round(t * 38)}%, var(--panel))`;
  return `color-mix(in srgb, var(${v >= 0 ? '--green' : '--red'}) ${Math.round(t * 40)}%, var(--panel))`;
}

function MatrixTab({ input, res, metric, setMetric, period, cell, setCell }: { input: CalcInput; res: RunResult; metric: MetricKey; setMetric: (m: MetricKey) => void; period: Period; cell: Cell; setCell: (c: Cell) => void }) {
  const meta = METRICS.find((m) => m.key === metric)!;
  const values = res.matrix.map((row) => row.map((c) => metricValue(c, metric, period)));
  const max = Math.max(0, ...values.flat().filter((v): v is number => v !== null && Number.isFinite(v)).map(Math.abs));
  const diverging = metric !== 'revenue_gross' && metric !== 'revenue_net';
  const show = (v: number | null) => (v === null ? '–' : meta.unit === 'pct' ? pct(v) : short(v));
  const unit = meta.unit === 'pct' ? '' : period === 'year' ? ' / năm' : ' / tháng';
  const who = oneOff(input) ? 'Đơn' : 'Khách';
  return (
    <div className="cx-matrix" data-tour="calc-matrix">
      <div className="cx-mtools">
        <label className="cx-f inline" data-tour="calc-metric">
          <span>Chỉ số</span>
          <span className="cx-box">
            <select value={metric} onChange={(e) => setMetric(e.target.value as MetricKey)} aria-label="Chỉ số của bảng">
              {METRICS.map((m) => (
                <option key={m.key} value={m.key}>
                  {METRIC_VI[m.key]}
                </option>
              ))}
            </select>
          </span>
        </label>
        <small>Bấm một ô để xem phép tính của ô đó.</small>
      </div>
      <div className="cx-heat-wrap">
        <table className="cx-heat">
          <caption className="sr-only">
            {METRIC_VI[metric]}
            {unit} theo số khách (dòng) và mức giá (cột)
          </caption>
          <thead>
            <tr>
              <th scope="col">{who}</th>
              {res.columns.map((c) => (
                <th scope="col" key={c.key}>
                  {columnText(input, c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {res.rows.map((n, ri) => (
              <tr key={n}>
                <th scope="row">{num(n)}</th>
                {values[ri].map((v, ci) => {
                  const on = cell?.row === ri && cell?.col === ci;
                  return (
                    <td key={ci} style={{ background: heat(v, max, diverging) }} className={on ? 'on' : ''}>
                      <button type="button" aria-pressed={on} aria-label={`${num(n)} ${who.toLowerCase()}, ${columnText(input, res.columns[ci])}: ${METRIC_VI[metric]}${unit} ${meta.unit === 'pct' ? pct(v) : vnd(v)}`} onClick={() => setCell(on ? null : { row: ri, col: ci })}>
                        {show(v)}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Hòa vốn</th>
              {res.unit.map((u, i) => (
                <td key={i}>{u.breakeven.customers == null ? 'chưa' : `từ ${num(u.breakeven.customers)}`}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">LTV / CAC</th>
              {res.unit.map((u, i) => (
                <td key={i}>{u.ltv_cac == null ? '–' : `${num(u.ltv_cac, 1)}×`}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/** Net profit per month over the projection: bars above (green) or below (red) zero, drawn at the real width. */
function ProjectionTab({ input, res }: { input: CalcInput; res: RunResult }) {
  const p = res.focus.projection;
  const [ref, width] = useWidth<HTMLDivElement>();
  const [on, setOn] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const fs = typeof document !== 'undefined' ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs')) || 14 : 14;
  const vals = p.months.map((m) => m.net_profit);
  const hi = Math.max(0, ...vals);
  const lo = Math.min(0, ...vals);
  const H = 220;
  const padT = 10;
  const padB = 24;
  const left = Math.max(short(hi).length, short(lo).length) * fs * 0.55 + 10;
  const w = Math.max(width, 200);
  const step = (w - left) / Math.max(1, vals.length);
  const span = hi - lo || 1;
  const y = (v: number) => padT + ((hi - v) / span) * (H - padT - padB);
  const shown = on ?? vals.length - 1;
  const every = Math.max(1, Math.ceil((fs * 3.2) / step));
  const g = input.customers.growth;
  return (
    <div className="cx-proj">
      <figure className="r2-trend" ref={ref}>
        <figcaption>
          Lợi nhuận ròng tháng {p.months[shown]?.t ?? ''}: <b className={`num${neg(vals[shown])}`}>{vnd(vals[shown])}</b>
          {' · '}
          {p.breakeven_month ? `có lãi lũy kế từ tháng ${p.breakeven_month}` : 'chưa có lãi lũy kế trong kỳ dự báo'}
        </figcaption>
        {width > 0 && (
          <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`Lợi nhuận ròng theo tháng: ${p.months.map((m) => `tháng ${m.t} ${vnd(m.net_profit)}`).join('; ')}`} onMouseLeave={() => setOn(null)}>
            {[hi, 0, lo].filter((v, i, a) => a.indexOf(v) === i).map((v) => (
              <g key={v}>
                <line x1={left} x2={w} y1={y(v)} y2={y(v)} className={v ? 'r2-grid' : 'r2-base'} />
                <text x={left - 8} y={y(v)} dy="0.35em" textAnchor="end">
                  {short(v)}
                </text>
              </g>
            ))}
            {p.months.map((m, i) => {
              const x = left + i * step;
              const v = m.net_profit;
              const bw = Math.max(2, Math.min(step * 0.7, fs * 2));
              const top = Math.min(y(v), y(0));
              return (
                <g key={m.t} onMouseEnter={() => setOn(i)} onClick={() => setOn(i)}>
                  <rect x={x} y={0} width={step} height={H} fill="transparent" />
                  <rect x={x + (step - bw) / 2} y={top} width={bw} height={Math.max(1, Math.abs(y(v) - y(0)))} rx={Math.min(3, bw / 3)} className={`cx-pbar${v < 0 ? ' neg' : ''}`} data-on={on === i || undefined} />
                  {(i % every === 0 || i === vals.length - 1) && (i === vals.length - 1 || vals.length - 1 - i >= every) ? (
                    <text x={x + step / 2} y={H - 6} textAnchor="middle">
                      {m.t}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        )}
      </figure>
      <div className="cx-table-wrap">
        <table className="cx-table">
          <thead>
            <tr>
              <th scope="col">Sau</th>
              <th scope="col" className="r">
                Khách
              </th>
              <th scope="col" className="r">
                Doanh thu định kỳ
              </th>
              {all && (
                <>
                  <th scope="col" className="r">
                    Doanh thu năm (ARR)
                  </th>
                  <th scope="col" className="r">
                    EBIT
                  </th>
                  <th scope="col" className="r">
                    Thuế
                  </th>
                </>
              )}
              <th scope="col" className="r">
                Doanh thu ròng
              </th>
              <th scope="col" className="r">
                Lợi nhuận ròng
              </th>
            </tr>
          </thead>
          <tbody>
            {p.horizons.map((h) => (
              <tr key={h.months}>
                <td>{h.months} tháng</td>
                <td className="r num">{num(h.customers)}</td>
                <td className="r num">{vnd(h.mrr)}</td>
                {all && (
                  <>
                    <td className="r num">{vnd(h.arr)}</td>
                    <td className={`r num${neg(h.ebit)}`}>{vnd(h.ebit)}</td>
                    <td className="r num">{vnd(h.tax)}</td>
                  </>
                )}
                <td className="r num">{vnd(h.revenue_net)}</td>
                <td className={`r num${neg(h.net_profit)}`}>{vnd(h.net_profit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="cx-foot">
        Tổng của 12, 24, 36 tháng đầu (khách và doanh thu định kỳ: tại cuối kỳ). Mỗi tháng thêm {num(g.monthly_new)} khách mới
        {g.monthly_new_growth ? ` (${g.monthly_new_growth > 0 ? '+' : ''}${num(g.monthly_new_growth, 1)} %/tháng)` : ''}, rời bỏ {num(input.customers.churn, 1)} %.{' '}
        <button type="button" className="cx-link" onClick={() => setAll(!all)}>
          {all ? 'Ẩn bớt cột' : 'Thêm cột'}
        </button>
      </p>
    </div>
  );
}

/** Which input moves the yearly net profit most: each row spans the profit with the input −x % and +x %. */
function LeversTab({ res }: { res: RunResult }) {
  const t = res.focus.sensitivity;
  if (!t || !t.bars.length) return <p className="t2-empty">Không có yếu tố nào làm lợi nhuận thay đổi.</p>;
  const bars = t.bars.slice(0, 10);
  const reach = Math.max(1, ...bars.map((b) => Math.max(Math.abs(b.low - t.base), Math.abs(b.high - t.base))));
  return (
    <figure className="cx-levers" data-tour="calc-tornado">
      <figcaption>
        Lợi nhuận ròng/năm khi một yếu tố giảm hoặc tăng {num(t.pct)} % · gốc <b className="num">{vnd(t.base)}</b>
      </figcaption>
      <ul>
        {bars.map((b) => {
          const worse = Math.min(b.low, b.high);
          const better = Math.max(b.low, b.high);
          return (
            <li key={b.key}>
              <span className="cx-lv-l">{leverText(b.key, b.label)}</span>
              <span className="cx-lv-bar" aria-hidden="true">
                <i className="down" style={{ width: `${(Math.max(0, t.base - worse) / reach) * 50}%` }} />
                <i className="up" style={{ width: `${(Math.max(0, better - t.base) / reach) * 50}%` }} />
              </span>
              <span className="cx-lv-v num">
                <span className="cx-neg">{short(worse - t.base)}</span> / +{short(better - t.base)}
              </span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

function UnitTab({ input, res }: { input: CalcInput; res: RunResult }) {
  const f = res.focus;
  const u = f.unit;
  const c = f.cell;
  const mrr = f.customers * u.arpu_net;
  // Sold once: what one order brings and leaves (the set-up fee), not a monthly figure.
  const once = oneOff(input);
  const rev = (x: typeof u) => (once ? x.revenue_per_customer : x.arpu_net);
  const left = (x: typeof u) => (once ? x.ltv : x.contribution);
  const tiles: [string, ReactNode, string][] = [
    [once ? 'Doanh thu mỗi đơn' : 'Doanh thu mỗi khách/tháng', vnd(rev(u)), once ? 'chưa gồm VAT' : `gồm VAT ${vnd(u.arpu_gross)}`],
    [once ? 'Còn lại mỗi đơn' : 'Còn lại mỗi khách/tháng', <span className={neg(left(u))}>{vnd(left(u))}</span>, once ? 'sau phí và chi phí biến đổi' : `sau phí và chi phí biến đổi · ${pct(c.contribution_margin)}`],
    ['Giá trị vòng đời (LTV)', vnd(u.ltv), `thời gian TB ${num(u.lifetime_months, 1)} tháng`],
    ['LTV / CAC', u.ltv_cac == null ? '–' : `${num(u.ltv_cac, 1)}×`, u.ltv_cac == null ? 'chưa có chi phí có khách' : u.ltv_cac >= 3 ? `khỏe (từ 3×) · CAC ${vnd(u.cac)}` : `dưới 3× – hơi mỏng · CAC ${vnd(u.cac)}`],
    ['Hoàn vốn mỗi khách', u.payback_months == null ? 'không' : `${num(u.payback_months, 1)} tháng`, 'đến khi khách mới bù chi phí có khách'],
    once ? ['Doanh thu ròng / tháng', vnd(c.m.revenue_net), `${vnd(c.y.revenue_net)} / năm`] : ['Doanh thu định kỳ (MRR)', vnd(mrr), `ARR ${vnd(mrr * 12)}`],
    ['EBIT / tháng', <span className={neg(c.m.ebit)}>{vnd(c.m.ebit)}</span>, `sau chi phí cố định ${vnd(c.m.fixed)}`],
    ['Giá tối thiểu', f.min_price == null ? '–' : vnd(f.min_price), `để EBIT = 0 với ${num(f.customers)} khách`],
  ];
  return (
    <div className="cx-unit">
      <dl className="cx-tiles">
        {tiles.map(([l, v, s]) => (
          <div key={l}>
            <dt>{l}</dt>
            <dd className="num">{v}</dd>
            <small>{s}</small>
          </div>
        ))}
      </dl>
      <p className="cx-foot">
        Đơn vị / người dùng TB mỗi khách: {num(u.units, 1)} / {num(u.users, 1)}.
      </p>
      <div className="cx-table-wrap">
        <table className="cx-table">
          <thead>
            <tr>
              <th scope="col">Mức giá</th>
              <th scope="col" className="r">
                {once ? 'Doanh thu/đơn' : 'Doanh thu/khách'}
              </th>
              <th scope="col" className="r">
                {once ? 'Còn lại/đơn' : 'Còn lại/khách'}
              </th>
              <th scope="col" className="r">
                Hoàn vốn
              </th>
              <th scope="col" className="r">
                Hòa vốn
              </th>
            </tr>
          </thead>
          <tbody>
            {res.columns.map((col, i) => {
              const x = res.unit[i];
              return (
                <tr key={col.key} title={x.ltv_cac == null ? undefined : `LTV / CAC ${num(x.ltv_cac, 1)}×`}>
                  <td>{columnText(input, col)}</td>
                  <td className="r num">{vnd(rev(x))}</td>
                  <td className={`r num${neg(left(x))}`}>{vnd(left(x))}</td>
                  <td className="r num">{x.payback_months == null ? 'không' : `${num(x.payback_months, 1)} th`}</td>
                  <td className="r num">{breakevenText(x.breakeven.customers)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** German income/trade/corporate tax of the year (only where the German rules are on). */
function TaxTab({ input, res }: { input: CalcInput; res: RunResult }) {
  const f = res.focus;
  const t = f.cell.tax;
  const form = input.tax.legal_form;
  const rows: [string, number][] = [
    ['EBIT (lợi nhuận trước thuế)', f.cell.y.ebit],
    ...(form === 'einzelunternehmen'
      ? ([
          ['Thu nhập chịu thuế', t.zve],
          ['Thuế thu nhập (ESt)', t.est],
          ['Thuế đoàn kết (Soli)', t.soli],
          ['Thuế nhà thờ', t.church],
        ] as [string, number][])
      : []),
    ...(form === 'kapitalgesellschaft'
      ? ([
          ['Thuế doanh nghiệp (KSt)', t.kst],
          ['Thuế đoàn kết (Soli)', t.soli],
          ['Thuế cổ tức', t.dividend_tax],
        ] as [string, number][])
      : []),
    ...(form !== 'keine' ? ([['Thuế kinh doanh (GewSt)', t.gewst]] as [string, number][]) : []),
    ['Tổng thuế', t.total],
    ['Bảo hiểm y tế, hưu trí', f.cell.y.vorsorge],
    ['Lợi nhuận ròng', f.cell.y.net_profit],
  ];
  return (
    <div className="cx-tax">
      <div className="cx-table-wrap">
        <table className="cx-table">
          <thead>
            <tr>
              <th scope="col">Năm (quy từ một tháng)</th>
              <th scope="col" className="r">
                Số tiền
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([l, v]) => (
              <tr key={l}>
                <td>{l}</td>
                <td className={`r num${neg(v)}`}>{vnd(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="cx-foot">Thuế suất bình quân {pct(t.rate_pct)} trên lợi nhuận. Ước tính, không phải tư vấn thuế.</p>
    </div>
  );
}

// --- save ------------------------------------------------------------------------------------------------------------------------

function SaveModal({ input, presetKey, current, onClose, onSaved }: { input: CalcInput; presetKey: string | null; current: Current | null; onClose: () => void; onSaved: (s: any) => void }) {
  const [mode, setMode] = useState<'update' | 'new'>(current ? 'update' : 'new');
  const [name, setName] = useState(current?.name ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  const [busy, setBusy] = useState(false);
  const upd = mode === 'update' && !!current;
  const save = async () => {
    setBusy(true);
    const s = await act(
      () => (upd ? api.patch(`/api/calc/scenarios/${current!.id}`, { name, note, input }) : api.post('/api/calc/scenarios', { name, note, preset: presetKey ?? undefined, input })),
      upd ? 'Đã cập nhật kịch bản' : 'Đã lưu kịch bản',
    );
    setBusy(false);
    if (s) onSaved(s);
  };
  return (
    <Modal
      title="Lưu kịch bản"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" onClick={save} disabled={busy || !name.trim()}>
            {upd ? 'Cập nhật' : 'Lưu'}
          </button>
        </>
      }
    >
      <div className="cx-form">
        {current && (
          <div className="ct-seg" role="group" aria-label="Lưu thành">
            <button aria-pressed={mode === 'update'} onClick={() => (setMode('update'), setName(current.name), setNote(current.note))}>
              Ghi đè “{current.name}”
            </button>
            <button aria-pressed={mode === 'new'} onClick={() => (setMode('new'), setName(`${current.name} (bản sao)`))}>
              Kịch bản mới
            </button>
          </div>
        )}
        <label className="cx-f">
          <span>Tên</span>
          <input className="cx-text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="vd. Khóa học 1,99 triệu – 60 đơn" autoFocus />
        </label>
        <label className="cx-f">
          <span>Ghi chú (không bắt buộc)</span>
          <textarea className="cx-text" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} />
        </label>
        <small className="cx-foot">Lưu toàn bộ đầu vào cho tài khoản con này. AI Agent và API tìm kịch bản theo tên.</small>
      </div>
    </Modal>
  );
}

// --- scenarios, comparison ------------------------------------------------------------------------------------------------------

function ManageModal({ items, loading, currentId, onClose, onChanged, onOpen, onDeleted }: { items: ScenarioItem[]; loading: boolean; currentId?: string; onClose: () => void; onChanged: (id?: string, name?: string) => void; onOpen: (id: string) => void; onDeleted: (id: string) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [cmp, setCmp] = useState<Comparison | null>(null);
  const [rename, setRename] = useState<{ id: string; name: string } | null>(null);
  const toggle = (sid: string) => setPicked((p) => (p.includes(sid) ? p.filter((x) => x !== sid) : p.length >= 6 ? p : [...p, sid]));
  const compare = async () => {
    const r = await act(() => api.post<Comparison>('/api/calc/compare', { ids: picked }));
    if (r) setCmp(r);
  };
  const remove = async (s: ScenarioItem) => {
    if (!confirmAsk(`Xoá kịch bản “${s.name}”?`)) return;
    if (await act(() => api.del(`/api/calc/scenarios/${s.id}`), 'Đã xoá kịch bản')) {
      setPicked((p) => p.filter((x) => x !== s.id));
      onDeleted(s.id);
      onChanged();
    }
  };
  const saveName = async () => {
    if (!rename || !rename.name.trim()) return;
    if (await act(() => api.patch(`/api/calc/scenarios/${rename.id}`, { name: rename.name.trim() }), 'Đã đổi tên')) {
      onChanged(rename.id, rename.name.trim());
      setRename(null);
    }
  };
  return (
    <Modal
      title={cmp ? 'So sánh kịch bản' : 'Kịch bản đã lưu'}
      onClose={onClose}
      wide
      footer={
        cmp ? (
          <button className="btn secondary" onClick={() => setCmp(null)}>
            Quay lại danh sách
          </button>
        ) : items.length > 1 ? (
          <>
            <small className="cx-foot">Chọn 2–6 kịch bản.</small>
            <button className="btn" onClick={compare} disabled={picked.length < 2}>
              So sánh{picked.length ? ` (${picked.length})` : ''}
            </button>
          </>
        ) : undefined
      }
    >
      {cmp ? (
        <CompareTable cmp={cmp} />
      ) : loading && !items.length ? (
        <div className="ct-wait" aria-busy="true" />
      ) : !items.length ? (
        <p className="t2-empty">Chưa có kịch bản nào. Nhập giá và chi phí rồi bấm “Lưu kịch bản”.</p>
      ) : (
        <ul className="cx-scn">
          {items.map((s) => (
            <li key={s.id} className={s.id === currentId ? 'on' : ''}>
              <input type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} aria-label={`Chọn “${s.name}” để so sánh`} />
              <div className="cx-scn-name">
                {rename?.id === s.id ? (
                  <input
                    className="cx-text"
                    value={rename.name}
                    maxLength={80}
                    autoFocus
                    aria-label="Tên mới"
                    onChange={(e) => setRename({ id: s.id, name: e.target.value })}
                    onKeyDown={(e) => (e.key === 'Enter' ? void saveName() : e.key === 'Escape' ? (e.stopPropagation(), setRename(null)) : undefined)}
                    onBlur={() => void saveName()}
                  />
                ) : (
                  <b {...pressable(() => onOpen(s.id))}>{s.name}</b>
                )}
                <small>
                  {s.note ? `${s.note} · ` : ''}
                  {dayMonth(s.updated_at)}
                  {s.created_by ? ` · ${s.created_by}` : ''}
                </small>
              </div>
              <span className="cx-scn-fig">
                <b className={`num${neg(s.summary?.net_profit_month)}`}>{s.summary ? vnd(s.summary.net_profit_month) : '–'}</b>
                <small>{s.summary ? `${num(s.summary.customers)} khách · hòa vốn ${breakevenText(s.summary.breakeven_customers)}` : ''}</small>
              </span>
              <span className="cx-scn-acts">
                <button className="btn secondary small" onClick={() => onOpen(s.id)}>
                  Mở
                </button>
                <button className="icon-btn" onClick={() => setRename({ id: s.id, name: s.name })} aria-label={`Đổi tên “${s.name}”`}>
                  <Pencil size={15} />
                </button>
                <button className="icon-btn" onClick={() => remove(s)} aria-label={`Xoá “${s.name}”`}>
                  <X size={16} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function CompareTable({ cmp }: { cmp: Comparison }) {
  const unit = (k: keyof Kpis) => KPI_ROWS.find((r) => r.key === k)!.unit;
  return (
    <>
      <div className="cx-table-wrap">
        <table className="cx-table cx-cmp">
          <thead>
            <tr>
              <th scope="col">Chỉ số</th>
              {cmp.scenarios.map((s) => (
                <th scope="col" key={s.id} className="r">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cmp.rows.map((r) => (
              <tr key={r.key}>
                <td>{KPI_VI[r.key] ?? r.label}</td>
                {r.values.map((v, i) => (
                  <td key={i} className={`r num${r.best === i ? ' best' : ''}${neg(v)}`}>
                    {kpiText(v, unit(r.key))}
                    {i > 0 && r.deltas[i] != null && r.deltas[i] !== 0 && (
                      <small>
                        {r.deltas[i]! > 0 ? '+' : '−'}
                        {kpiText(Math.abs(r.deltas[i]!), unit(r.key))}
                      </small>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="cx-foot">Chênh lệch so với kịch bản đầu; kết quả tốt nhất mỗi dòng được tô nổi. {DISCLAIMER_VI}.</p>
    </>
  );
}
