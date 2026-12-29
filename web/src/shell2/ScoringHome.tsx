import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../api';
import { act, ActionMenu, confirmAsk, Input, navigate, pressable, Select, toast, useLoad } from '../ui';
import { A } from './parts';
import {
  ddmm,
  EVENTS,
  fieldOptions,
  hhmm,
  newRuleId,
  noValue,
  num,
  OPS,
  ruleLimits,
  ruleWhen,
  signed,
  STARTER,
  TAG_OPS,
  tiers,
  toneOf,
  vi,
  type Meta,
  type Model,
  type Rule,
  type Threshold,
} from './scoring-model';
import './scoring.css';

/**
 * Chấm điểm khách of shell v2 (route lead-scoring). Three blocks: how many customers are hot / warm / cold (the tiers come from the
 * model's thresholds, edited in the model panel), the rules as sentences with a switch each ("Mở email → +5 điểm"), and – in a
 * second tab – the customers with the highest score. A rule is made or changed in a side panel. Same API as the classic page
 * (pages/LeadScoring.tsx, still under ?view=full); every change is saved at once and the server recalculates the scores.
 */

type Tab = 'rules' | 'top';

export function ScoringHome() {
  const list = useLoad<Model[]>(() => api.get('/api/lead-scoring/models'), []);
  const meta = useLoad<Meta>(() => api.get('/api/lead-scoring/meta'), []);
  const [sel, setSel] = useState('');
  const [tab, setTab] = useState<Tab>('rules');
  const [edit, setEdit] = useState<Rule | null>(null);
  const [panel, setPanel] = useState(false);
  const models = list.data ?? [];
  const m = models.find((x) => x.id === sel) ?? models.find((x) => x.is_primary) ?? models[0];

  if (!list.data) return <div className="s2-today sc" aria-busy="true" />;

  const create = async (first: boolean) => {
    const r = await act(() => api.post<Model>('/api/lead-scoring/models', first ? STARTER : { name: `Mô hình ${models.length + 1}`, rules: [], thresholds: STARTER.thresholds, decay: STARTER.decay, max_score: STARTER.max_score }), 'Đã tạo mô hình');
    if (r) {
      await list.reload();
      setSel(r.id);
      if (!first) setPanel(true);
    }
  };
  /** Saves part of the model; the answer carries the recalculated stats. */
  const save = async (patch: Partial<Model>, ok = 'Đã lưu và tính lại điểm') => {
    if (!m) return false;
    const r = await act(() => api.patch<Model>(`/api/lead-scoring/models/${m.id}`, patch), ok);
    if (!r) return false;
    list.setData(models.map((x) => (x.id === r.id ? r : r.is_primary ? { ...x, is_primary: false } : x)));
    return true;
  };
  const recalc = async () => {
    if (!m) return;
    const r = await act(() => api.post<{ changed: number } & Model['stats']>(`/api/lead-scoring/models/${m.id}/recalculate`));
    if (r) {
      list.setData(models.map((x) => (x.id === m.id ? { ...x, stats: r, calculated_at: new Date().toISOString() } : x)));
      toast(r.changed ? `Đã tính lại · ${num(r.changed)} khách đổi điểm` : 'Đã tính lại · không khách nào đổi điểm');
    }
  };
  const remove = async () => {
    if (!m || !confirmAsk(`Xóa mô hình “${m.name}”? Mọi điểm và lịch sử điểm của mô hình này sẽ mất.`)) return;
    if (await act(() => api.del(`/api/lead-scoring/models/${m.id}`), 'Đã xóa mô hình')) {
      setSel('');
      void list.reload();
    }
  };

  const head = (
    <header className="t2-head">
      <div>
        <h1>Chấm điểm khách</h1>
        <p>
          {!m ? (
            'Cộng điểm cho khách quan tâm để biết ai sẵn sàng mua.'
          ) : !m.active ? (
            <>
              <b>{m.name}</b> đang tạm dừng.
            </>
          ) : (
            <>
              <b>{num(m.stats?.scored ?? 0)} khách</b> được chấm · trung bình {num(m.stats?.average ?? 0)} điểm
              {m.calculated_at ? ` · tính lúc ${hhmm(m.calculated_at)} ${ddmm(m.calculated_at)}` : ''}
            </>
          )}
        </p>
      </div>
      <div className="t2-acts">
        <ActionMenu tour="sc-more" label="Thêm thao tác" holds={m ? 'ls-model ls-save' : undefined}>
          {m && (
            <>
              <button className="btn secondary" data-tour="ls-model" onClick={() => setPanel(true)}>
                Cài đặt mô hình
              </button>
              <button className="btn secondary" data-tour="ls-save" disabled={!m.active} onClick={() => void recalc()}>
                Tính lại tất cả
              </button>
            </>
          )}
          {models.length < 10 && (
            <button className="btn secondary" onClick={() => void create(!m)}>
              Thêm mô hình
            </button>
          )}
          {m && (
            <button className="btn secondary danger-text" onClick={() => void remove()}>
              Xóa mô hình
            </button>
          )}
          <A to="lead-scoring?view=full" className="btn secondary">
            Bản đầy đủ
          </A>
        </ActionMenu>
        {m && (
          <button className="btn" data-tour="sc-new" onClick={() => setEdit({ id: '', kind: 'event', event: 'email.opened', points: 5 })}>
            + Quy tắc
          </button>
        )}
      </div>
    </header>
  );

  if (!m)
    return (
      <div className="s2-today sc">
        {head}
        <section className="sc-empty" data-tour="ls-empty" aria-label="Chưa có mô hình">
          <h2>Biết ngay khách nào đang “nóng”</h2>
          <p>Mỗi lần khách mở email, điền biểu mẫu hay đặt lịch đều được cộng điểm. Bắt đầu với mẫu có sẵn rồi chỉnh theo ý anh chị.</p>
          <button className="btn" onClick={() => void create(true)}>
            Tạo mô hình chấm điểm
          </button>
        </section>
      </div>
    );

  const ts = tiers(m);
  const scored = m.stats?.scored ?? 0;
  const events = m.rules.filter((r) => r.kind === 'event');
  const props = m.rules.filter((r) => r.kind === 'property');
  const top = m.stats?.top ?? [];
  const toggle = (r: Rule) => void save({ rules: m.rules.map((x) => (x.id === r.id ? { ...x, off: !r.off } : x)) }, r.off ? 'Đã bật quy tắc' : 'Đã tắt quy tắc');
  const delRule = (r: Rule) => confirmAsk(`Xóa quy tắc “${r.label || ruleWhen(r, meta.data)}”?`) && void save({ rules: m.rules.filter((x) => x.id !== r.id) }, 'Đã xóa quy tắc');
  const decayOn = m.decay.percent > 0;
  const lowest = m.thresholds.length ? Math.min(...m.thresholds.map((x) => x.min)) : 0;

  const row = (r: Rule) => (
    <li key={r.id} className={`t2-row${r.off ? ' sc-off' : ''}`}>
      <span className="sc-open" {...pressable(() => setEdit(r))}>
        <span className="sc-say">
          {r.label || ruleWhen(r, meta.data)} <span className="sc-arrow">→</span> <b className={r.points < 0 ? 'sc-neg' : 'sc-pos'}>{signed(r.points)} điểm</b>
        </span>
        <small>{r.label ? `${ruleWhen(r, meta.data)} · ${ruleLimits(r)}` : ruleLimits(r)}</small>
      </span>
      <button className="a2-switch" role="switch" aria-checked={!r.off} aria-label={`${r.off ? 'Bật' : 'Tắt'} quy tắc ${r.label || ruleWhen(r, meta.data)}`} onClick={() => toggle(r)} />
      <ActionMenu label={`Thao tác cho quy tắc ${r.label || ruleWhen(r, meta.data)}`}>
        <button className="btn secondary" onClick={() => setEdit(r)}>
          Sửa
        </button>
        <button className="btn secondary" onClick={() => setEdit({ ...r, id: '', off: false })}>
          Nhân bản
        </button>
        <button className="btn secondary danger-text" onClick={() => delRule(r)}>
          Xóa
        </button>
      </ActionMenu>
    </li>
  );

  return (
    <div className="s2-today sc">
      {head}

      {models.length > 1 && (
        <div className="sc-models" role="tablist" aria-label="Mô hình chấm điểm">
          {models.map((x) => (
            <button key={x.id} role="tab" aria-selected={x.id === m.id} onClick={() => setSel(x.id)}>
              {x.name}
              {x.is_primary && <small> · chính</small>}
              {!x.active && <small> · tạm dừng</small>}
            </button>
          ))}
        </div>
      )}

      {!m.active && (
        <p className="sc-note">
          Mô hình đang tạm dừng: điểm không được cập nhật.{' '}
          <button type="button" className="sc-link" onClick={() => void save({ active: true }, 'Đã bật lại mô hình')}>
            Bật lại
          </button>
        </p>
      )}

      <dl data-tour="ls-thresholds" className={`t2-kpis sc-kpis n${Math.min(ts.length, 4)}`} aria-label="Khách theo hạng">
        {ts.slice(0, 4).map((t) => (
          <div key={t.label} className={`sc-tier ${t.tone}`}>
            <dt>
              <i aria-hidden="true" /> {t.label}
            </dt>
            <dd>{num(t.count)}</dd>
            <small className="t2-sub">
              {t.min === null ? (lowest ? `dưới ${num(lowest)} điểm` : 'chưa có ngưỡng') : `từ ${num(t.min)} điểm`}
              {scored ? ` · ${Math.round((t.count / scored) * 100)} %` : ''}
            </small>
          </div>
        ))}
        <button type="button" className="sc-edit-th" onClick={() => setPanel(true)} aria-label="Sửa ngưỡng hạng">
          Sửa ngưỡng
        </button>
      </dl>

      <div className="c2-bar">
        <div className="c2-tabs" role="tablist" aria-label="Chấm điểm khách">
          <button role="tab" aria-selected={tab === 'rules'} data-tour-holds={tab === 'rules' ? undefined : 'ls-fit ls-engagement ls-decay'} onClick={() => setTab('rules')}>
            Quy tắc <span className="num">{m.rules.filter((r) => !r.off).length}</span>
          </button>
          <button role="tab" aria-selected={tab === 'top'} data-tour="ls-dist" onClick={() => setTab('top')}>
            Khách điểm cao nhất <span className="num">{top.length}</span>
          </button>
        </div>
      </div>

      {tab === 'rules' && (
        <div className="sc-rules">
          {!m.rules.length && (
            <p className="t2-empty">
              Chưa có quy tắc nào.{' '}
              <button type="button" className="sc-link" onClick={() => setEdit({ id: '', kind: 'event', event: 'email.opened', points: 5 })}>
                Thêm quy tắc đầu tiên
              </button>
              , ví dụ mở email → +5 điểm.
            </p>
          )}
          {events.length > 0 && (
            <>
              <h2 className="sc-group">Khi khách làm gì</h2>
              <ul className="t2-rows sc-list" data-tour="ls-engagement">{events.map(row)}</ul>
            </>
          )}
          {props.length > 0 && (
            <>
              <h2 className="sc-group">Khách là ai</h2>
              <ul className="t2-rows sc-list" data-tour="ls-fit">{props.map(row)}</ul>
            </>
          )}
          <h2 className="sc-group">Theo thời gian</h2>
          <ul className="t2-rows sc-list" data-tour="ls-decay">
            <li className={`t2-row${decayOn ? '' : ' sc-off'}`}>
              <span className="sc-open" {...pressable(() => setPanel(true))}>
                <span className="sc-say">
                  Không tương tác {num(m.decay.days)} ngày <span className="sc-arrow">→</span> <b className="sc-neg">−{num(decayOn ? m.decay.percent : 10)} % điểm</b>
                </span>
                <small>{m.max_score ? `Điểm không quá ${num(m.max_score)} · không dưới 0` : 'Không giới hạn điểm · không dưới 0'}</small>
              </span>
              <button
                className="a2-switch"
                role="switch"
                aria-checked={decayOn}
                aria-label={decayOn ? 'Tắt giảm điểm khi không tương tác' : 'Bật giảm điểm khi không tương tác'}
                onClick={() => void save({ decay: { ...m.decay, percent: decayOn ? 0 : 10 } }, decayOn ? 'Đã tắt giảm điểm' : 'Đã bật giảm điểm')}
              />
              <ActionMenu label="Thao tác cho giảm điểm khi không tương tác">
                <button className="btn secondary" onClick={() => setPanel(true)}>
                  Sửa
                </button>
              </ActionMenu>
            </li>
          </ul>
          <p className="sc-foot">Đạt một ngưỡng hạng sẽ kích hoạt workflow “Điểm khách đạt ngưỡng”. Điểm được tính lại ngay khi có hoạt động mới và mỗi đêm.</p>
        </div>
      )}

      {tab === 'top' &&
        (top.length ? (
          <table className="t2-table c2-table sc-top">
            <thead>
              <tr>
                <th>Khách</th>
                <th className="sc-n">Điểm</th>
                <th>Hạng</th>
                <th>Thay đổi gần nhất</th>
              </tr>
            </thead>
            <tbody>
              {top.map((c) => {
                const delta = c.previous === null || c.previous === undefined ? null : c.score - c.previous;
                const max = m.max_score || Math.max(100, top[0]?.score ?? 0);
                return (
                  <tr key={c.contact_id} {...pressable(() => navigate(`contacts/${c.contact_id}`))} aria-label={`Mở hồ sơ ${c.name}`}>
                    <td>
                      <span className="sc-who" translate="no">
                        {c.name || c.email || '—'}
                      </span>
                    </td>
                    <td className="sc-n">
                      <span className="sc-score">
                        <b>{num(c.score)}</b>
                        <i aria-hidden="true">
                          <span style={{ width: `${Math.min(100, (c.score / max) * 100)}%` }} />
                        </i>
                      </span>
                    </td>
                    <td>
                      <span className={`sc-pill ${toneOf(c.label, m.thresholds)}`}>{c.label || 'Lạnh'}</span>
                    </td>
                    <td className="sc-chg">
                      {delta !== null && delta !== 0 && <b className={delta < 0 ? 'sc-neg' : 'sc-pos'}>{delta > 0 ? `▲ ${num(delta)}` : `▼ ${num(-delta)}`}</b>}
                      <span>{[vi(c.reason), ddmm(c.changed_at ?? c.calculated_at)].filter(Boolean).join(' · ')}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="t2-empty">Chưa có khách nào có điểm.</p>
        ))}

      {edit && <RulePanel key={edit.id || 'new'} rule={edit} meta={meta.data} onClose={() => setEdit(null)} onSave={async (r) => (await save({ rules: edit.id ? m.rules.map((x) => (x.id === edit.id ? r : x)) : [...m.rules, r] }, edit.id ? 'Đã lưu quy tắc' : 'Đã thêm quy tắc')) && setEdit(null)} onDelete={edit.id ? () => (delRule(edit), setEdit(null)) : undefined} />}
      {panel && <ModelPanel model={m} onClose={() => setPanel(false)} onSave={async (p) => (await save(p, 'Đã lưu mô hình')) && setPanel(false)} />}
    </div>
  );
}

/** The side panel frame: scrim, focus in and back, Esc closes. */
function Panel({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .modal') && onClose();
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('keydown', key), back?.focus?.());
  }, [onClose]);
  return (
    <>
      <div className="c2-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="c2-panel sc-panel" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
        <header className="sc-ph">
          <h2>{label}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>
        {children}
      </aside>
    </>
  );
}

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <span className="sc-seg" role="radiogroup" aria-label={label}>
      {options.map(([k, t]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)}>
          {t}
        </button>
      ))}
    </span>
  );
}

function RulePanel({ rule, meta, onClose, onSave, onDelete }: { rule: Rule; meta?: Meta; onClose: () => void; onSave: (r: Rule) => void; onDelete?: () => void }) {
  const [r, setR] = useState<Rule>(rule);
  const [sign, setSign] = useState<'plus' | 'minus'>(rule.points < 0 ? 'minus' : 'plus');
  const [pts, setPts] = useState(String(Math.abs(rule.points || 5)));
  const fields = fieldOptions(meta);
  const tag = r.field === 'tag';
  const points = (sign === 'minus' ? -1 : 1) * Math.abs(Number(pts) || 0);
  const ready = points !== 0 && (r.kind === 'event' ? !!r.event : !!r.field && (noValue(r.op) || !!String(r.value ?? '').trim()));
  const preview: Rule = { ...r, points };
  const submit = () => {
    if (!ready) return;
    const out: Rule = { id: r.id || newRuleId(), kind: r.kind, points, label: (r.label ?? '').trim(), ...(r.off ? { off: true } : {}) };
    if (r.kind === 'event') Object.assign(out, { event: r.event, ...(Number(r.max_points) > 0 ? { max_points: Number(r.max_points) } : {}), ...(Number(r.within_days) > 0 ? { within_days: Number(r.within_days) } : {}) });
    else Object.assign(out, { field: r.field, op: r.op, value: noValue(r.op) ? '' : String(r.value ?? '').trim() });
    onSave(out);
  };
  return (
    <Panel label={rule.id ? 'Sửa quy tắc' : 'Quy tắc mới'} onClose={onClose}>
      <div className="sc-form">
        <div>
          <p className="sc-lbl">Cộng điểm khi</p>
          <Seg
            label="Loại quy tắc"
            value={r.kind}
            options={[
              ['event', 'Khách làm gì'],
              ['property', 'Khách là ai'],
            ]}
            onChange={(k) => setR(k === 'event' ? { ...r, kind: k, event: r.event || 'email.opened' } : { ...r, kind: k, field: r.field || 'source', op: r.op || 'equals', value: r.value ?? '' })}
          />
        </div>

        {r.kind === 'event' ? (
          <label className="sc-f">
            <span className="sc-lbl">Hoạt động</span>
            <Select value={r.event} onChange={(v) => setR({ ...r, event: v })} options={EVENTS} aria="Hoạt động" />
          </label>
        ) : (
          <div className="sc-cond">
            <label className="sc-f">
              <span className="sc-lbl">Thông tin</span>
              <Select value={r.field} onChange={(v) => setR({ ...r, field: v, op: v === 'tag' ? 'has' : r.op === 'has' || r.op === 'not_has' ? 'equals' : r.op })} options={fields} aria="Thông tin" />
            </label>
            <label className="sc-f">
              <span className="sc-lbl">Điều kiện</span>
              <Select value={r.op} onChange={(v) => setR({ ...r, op: v })} options={tag ? TAG_OPS : OPS} aria="Điều kiện" />
            </label>
            {!noValue(r.op) && (
              <label className="sc-f">
                <span className="sc-lbl">{tag ? 'Thẻ' : 'Giá trị'}</span>
                {tag ? <Select value={r.value} onChange={(v) => setR({ ...r, value: v })} placeholder="Chọn thẻ…" options={meta?.tags ?? []} aria="Thẻ" /> : <Input value={r.value ?? ''} onChange={(v) => setR({ ...r, value: v })} placeholder="Ví dụ: Facebook" aria-label="Giá trị" />}
              </label>
            )}
          </div>
        )}

        <div>
          <p className="sc-lbl">Điểm</p>
          <div className="sc-pts">
            <Seg
              label="Cộng hay trừ"
              value={sign}
              options={[
                ['plus', 'Cộng'],
                ['minus', 'Trừ'],
              ]}
              onChange={setSign}
            />
            <Input type="number" min={1} value={pts} onChange={setPts} aria-label="Số điểm" className="sc-num" />
            <span className="sc-unit">điểm{r.kind === 'event' ? ' mỗi lần' : ''}</span>
          </div>
        </div>

        {r.kind === 'event' && (
          <div className="sc-two">
            <label className="sc-f">
              <span className="sc-lbl">Tối đa</span>
              <Input type="number" min={1} value={r.max_points ?? ''} onChange={(v) => setR({ ...r, max_points: v === '' ? undefined : Number(v) })} placeholder="Không giới hạn" aria-label="Điểm tối đa của quy tắc" />
            </label>
            <label className="sc-f">
              <span className="sc-lbl">Chỉ tính trong (ngày)</span>
              <Input type="number" min={1} value={r.within_days ?? ''} onChange={(v) => setR({ ...r, within_days: v === '' ? undefined : Number(v) })} placeholder="Mọi lúc" aria-label="Chỉ tính trong số ngày gần đây" />
            </label>
          </div>
        )}

        <details className="sc-fold" open={!!rule.label}>
          <summary>Tên riêng</summary>
          <Input value={r.label ?? ''} onChange={(v) => setR({ ...r, label: v })} placeholder={ruleWhen(preview, meta)} aria-label="Tên riêng của quy tắc" maxLength={120} />
        </details>

        <p className="sc-sum" aria-live="polite">
          {preview.label?.trim() || ruleWhen(preview, meta)} <span className="sc-arrow">→</span> <b className={points < 0 ? 'sc-neg' : 'sc-pos'}>{signed(points)} điểm</b>
          <small>{ruleLimits(preview)}</small>
        </p>
      </div>
      <footer className="sc-pfoot">
        {onDelete && (
          <button className="btn secondary danger-text" onClick={onDelete}>
            Xóa
          </button>
        )}
        <span className="grow" />
        <button className="btn secondary" onClick={onClose}>
          Hủy
        </button>
        <button className="btn" disabled={!ready} onClick={submit}>
          {rule.id ? 'Lưu' : 'Thêm quy tắc'}
        </button>
      </footer>
    </Panel>
  );
}

function ModelPanel({ model, onClose, onSave }: { model: Model; onClose: () => void; onSave: (p: Partial<Model>) => void }) {
  const [name, setName] = useState(model.name);
  const [active, setActive] = useState(model.active);
  const [primary, setPrimary] = useState(model.is_primary);
  const [th, setTh] = useState<Threshold[]>([...model.thresholds].sort((a, b) => b.min - a.min));
  const [decay, setDecay] = useState({ percent: String(model.decay.percent ?? 0), days: String(model.decay.days ?? 30) });
  const [max, setMax] = useState(model.max_score ? String(model.max_score) : '');
  const setT = (i: number, p: Partial<Threshold>) => setTh(th.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const ok = name.trim() && th.every((t) => t.label.trim()) && new Set(th.map((t) => t.label.trim().toLowerCase())).size === th.length;
  return (
    <Panel label="Cài đặt mô hình" onClose={onClose}>
      <div className="sc-form">
        <label className="sc-f">
          <span className="sc-lbl">Tên mô hình</span>
          <Input value={name} onChange={setName} aria-label="Tên mô hình" maxLength={80} />
        </label>
        <div className="sc-checks">
          <label className="sc-sw">
            <button type="button" className="a2-switch" role="switch" aria-checked={active} aria-label="Mô hình đang chạy" onClick={() => setActive(!active)} />
            Đang chạy
          </label>
          <label className="sc-sw">
            <button type="button" className="a2-switch" role="switch" aria-checked={primary} disabled={model.is_primary} aria-label="Điểm chính cho danh sách khách hàng" onClick={() => setPrimary(!primary)} />
            Điểm chính (cột và bộ lọc ở danh sách khách)
          </label>
        </div>

        <div>
          <p className="sc-lbl">Hạng khách</p>
          <ul className="sc-ths">
            {th.map((t, i) => (
              <li key={i} className={`sc-tier ${i === 0 ? 'hot' : i === 1 ? 'warm' : 'mid'}`}>
                <i aria-hidden="true" />
                <Input value={t.label} onChange={(v) => setT(i, { label: v })} aria-label="Tên hạng" maxLength={40} />
                <span className="sc-unit">từ</span>
                <Input type="number" min={0} value={t.min} onChange={(v) => setT(i, { min: Number(v) || 0 })} aria-label={`Điểm tối thiểu của hạng ${t.label}`} className="sc-num" />
                <button type="button" className="icon-btn" aria-label={`Bỏ hạng ${t.label}`} onClick={() => setTh(th.filter((_, j) => j !== i))}>
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
          {th.length < 10 && (
            <button type="button" className="btn secondary small sc-add" onClick={() => setTh([...th, { label: '', min: 0 }])}>
              + Thêm hạng
            </button>
          )}
          <p className="sc-hint">Dưới mọi ngưỡng là “Lạnh”.</p>
        </div>

        <div>
          <p className="sc-lbl">Giảm điểm khi không tương tác</p>
          <div className="sc-pts">
            <span className="sc-unit">−</span>
            <Input type="number" min={0} max={100} value={decay.percent} onChange={(v) => setDecay({ ...decay, percent: v })} aria-label="Phần trăm giảm" className="sc-num" />
            <span className="sc-unit">% mỗi</span>
            <Input type="number" min={1} max={365} value={decay.days} onChange={(v) => setDecay({ ...decay, days: v })} aria-label="Số ngày" className="sc-num" />
            <span className="sc-unit">ngày</span>
          </div>
        </div>
        <label className="sc-f">
          <span className="sc-lbl">Điểm tối đa</span>
          <Input type="number" min={1} value={max} onChange={setMax} placeholder="Không giới hạn" aria-label="Điểm tối đa" className="sc-max" />
        </label>
      </div>
      <footer className="sc-pfoot">
        <span className="grow" />
        <button className="btn secondary" onClick={onClose}>
          Hủy
        </button>
        <button
          className="btn"
          disabled={!ok}
          onClick={() =>
            onSave({
              name: name.trim(),
              active,
              ...(primary && !model.is_primary ? { is_primary: true } : {}),
              thresholds: th.map((t) => ({ label: t.label.trim(), min: t.min })),
              decay: { percent: Number(decay.percent) || 0, days: Number(decay.days) || 30 },
              max_score: max === '' ? null : Number(max),
            })
          }
        >
          Lưu
        </button>
      </footer>
    </Panel>
  );
}
