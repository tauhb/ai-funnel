import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../icons';
import { api, currentLocation, dt, name } from '../api';
import { act, ActionMenu, Check, CodeBox, confirmAsk, Empty, Field, Input, Link, Modal, navigate, Select, Spinner, TagInput, Textarea, useLoad } from '../ui';
import { useTags } from '../tags';
import { FormConsentSetting } from './FormConsent';
import { FormTicketSetting } from './HelpdeskSettings';
import { Later, PageSuspense, lazyPages } from '../lazy';
import { useT } from '../i18n';
import { MoreFields } from '../areas/fields';
import { loadPicker, withPicker } from './site/picker';
import './site/site.css';
import './FormBuilder.css';
import { useCalm } from '../shell2/useV2';
import { W2 } from '../shell2/words';

/**
 * The form builder as its own screen, in the frame of the page builder (site.css: .bld top bar, .se3 columns): the questions on
 * the left (or every field type to add), the live preview in the middle (click a question to edit it), the selected question on
 * the right. Design & flow, points & results, settings and results (analytics with the submissions) are the other tabs; sharing
 * and embedding is a dialog next to "Lưu".
 */

// Typeform depth (field options, jumps, design, scoring, analytics) loads when the editor needs it.
const { FieldOptions, JumpsEditor } = lazyPages(() => import('./FormFields'), 'FieldOptions', 'JumpsEditor');
// Company/deal/object mapping of a field ("Lưu thêm vào").
const { FormMapPicker } = lazyPages(() => import('./FormMapping'), 'FormMapPicker');
const { FlowPanel, ScoringPanel, DesignPanel, SecurityPanel, FormAnalytics, SubmissionExtras } = lazyPages(() => import('./FormDesign'), 'FlowPanel', 'ScoringPanel', 'DesignPanel', 'SecurityPanel', 'FormAnalytics', 'SubmissionExtras');

// German labels (message ids of the forms catalog), shown through t()
const TYPES: [string, string][] = [
  ['text', 'Text'],
  ['email', 'E-Mail'],
  ['phone', 'Telefon'],
  ['textarea', 'Mehrzeilig'],
  ['select', 'Auswahl (Dropdown)'],
  ['radio', 'Auswahl (Radio)'],
  ['checkbox', 'Checkbox(en)'],
  ['date', 'Datum'],
  ['number', 'Zahl'],
  ['consent', 'Einwilligung (DSGVO)'],
  ['file', 'Datei-Upload'],
  ['hidden', 'Verstecktes Feld'],
  ['heading', 'Überschrift'],
  ['page_break', '— Seitenumbruch (Umfrage) —'],
  ['rating', 'Bewertung (Sterne)'],
  ['nps', 'Weiterempfehlung (NPS 0–10)'],
  ['scale', 'Skala / Schieberegler'],
  ['picture_choice', 'Bildauswahl'],
  ['ranking', 'Rangfolge (sortieren)'],
  ['date_range', 'Zeitraum (von – bis)'],
  ['signature', 'Unterschrift'],
  ['payment', 'Zahlung (Stripe)'],
  ['calculator', 'Rechner (berechnetes Ergebnis)'],
];
/** "Thêm trường": every type, in four groups. */
const ADD_GROUPS: [string, string[]][] = [
  ['Grundlagen', ['text', 'email', 'phone', 'textarea', 'number', 'date']],
  ['Auswahl', ['select', 'radio', 'checkbox', 'picture_choice', 'ranking']],
  ['Umfrage', ['rating', 'nps', 'scale', 'date_range', 'page_break']],
  ['Erweitert', ['file', 'hidden', 'heading', 'signature', 'payment', 'calculator', 'consent']],
];
// Shorter names for the buttons of "Thêm trường" (the full name is their tooltip).
// German labels (message ids of the forms catalog), shown through t()
const SHORT: Record<string, string> = {
  select: 'Dropdown',
  radio: 'Radio-Buttons',
  checkbox: 'Checkboxen',
  ranking: 'Rangfolge',
  nps: 'NPS 0–10',
  scale: 'Skala',
  date_range: 'Zeitraum',
  page_break: 'Seitenumbruch',
  payment: 'Zahlung',
  calculator: 'Rechner',
};
const CHOICE = ['select', 'radio', 'checkbox', 'ranking', 'picture_choice'];
const ONLY_NAMED = ['rating', 'nps', 'scale', 'signature', 'date_range', 'ranking', 'picture_choice', 'payment', 'calculator'];
const NO_HINT = ['heading', 'page_break', 'hidden', 'calculator'];

const OPS: [string, string][] = [
  ['eq', 'ist'],
  ['neq', 'ist nicht'],
  ['contains', 'enthält'],
  ['gt', 'ist größer als'],
  ['gte', 'ist mindestens'],
  ['lt', 'ist kleiner als'],
  ['lte', 'ist höchstens'],
  ['filled', 'ist ausgefüllt'],
  ['empty', 'ist leer'],
];

const MAP: [string, string][] = [
  ['first_name', 'Kontakt: Vorname'],
  ['last_name', 'Kontakt: Nachname'],
  ['name', 'Kontakt: voller Name'],
  ['email', 'Kontakt: E-Mail'],
  ['phone', 'Kontakt: Telefon'],
  ['company', 'Kontakt: Firma'],
  ['address', 'Kontakt: Adresse'],
  ['city', 'Kontakt: Ort'],
  ['postal_code', 'Kontakt: PLZ'],
  ['website', 'Kontakt: Webseite'],
];

function Answer({ v }: { v: any }) {
  const t = useT('forms');
  const text = Array.isArray(v) ? v.join(', ') : String(v);
  if (!/\/api\/form-files\//.test(text)) return <>{text}</>;
  return (
    <>
      {text.split('\n').map((u, i) => (
        <a key={i} href={u} target="_blank" rel="noreferrer" className="fmb-file">
          <Icon name="file" size={13} /> {t('Datei')} {i + 1}
        </a>
      ))}
    </>
  );
}

function ShowIf({ field, fields, onChange }: { field: any; fields: any[]; onChange: (v: any) => void }) {
  const t = useT('forms');
  const c = field.show_if;
  const others = fields.filter((x) => x.id !== field.id && !['heading', 'page_break', 'file', 'signature', 'payment', 'calculator'].includes(x.type));
  const src = others.find((x) => x.name === c?.field);
  if (!c)
    return (
      <button className="btn secondary fmb-wide" disabled={!others.length} onClick={() => onChange({ field: others[0]?.name, op: 'eq', value: others[0]?.options?.[0] ?? '' })}>
        {t('+ Nur anzeigen, wenn…')}
      </button>
    );
  return (
    <Field label={t('Nur anzeigen, wenn')}>
      <div className="fmb-cond">
        <Select value={c.field} onChange={(v) => onChange({ ...c, field: v })} options={others.map((x) => [x.name, x.label || x.name])} />
        <Select value={c.op} onChange={(v) => onChange({ ...c, op: v })} options={OPS.map(([k, l]) => [k, t(l)] as [string, string])} />
        {!['filled', 'empty'].includes(c.op) &&
          (src?.options?.length ? (
            <Select value={c.value} onChange={(v) => onChange({ ...c, value: v })} options={src.options} />
          ) : (
            <Input value={c.value} onChange={(v) => onChange({ ...c, value: v })} placeholder={t('Wert')} />
          ))}
        <button className="btn ghost" onClick={() => onChange(null)} title={t('Bedingung entfernen')} aria-label={t('Bedingung entfernen')}>
          ✕
        </button>
      </div>
    </Field>
  );
}

/** A section of the inspector that opens on demand (open from the start when it holds something). */
function Fold({ title, sub, initial, children }: { title: string; sub: string; initial: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initial);
  return (
    <div className="fmb-fold">
      <button type="button" className="fmb-fold-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{title}</span>
        <small>{sub}</small>
        <Icon name="down" size={14} />
      </button>
      {open && <div className="fmb-fold-body">{children}</div>}
    </div>
  );
}

const snap = (f: any) => JSON.stringify({ name: f.name, fields: f.fields, settings: f.settings });
const hhmm = () => new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

export function FormEditor({ id }: { id: string }) {
  const form = useLoad(() => api.get(`/api/forms/${id}`), [id]);
  if (!form.data) return form.error ? <Empty>{String(form.error)}</Empty> : <Spinner />;
  return <Builder key={id} id={id} initial={form.data} />;
}

function Builder({ id, initial }: { id: string; initial: any }) {
  const t = useT('forms');
  const subs = useLoad(() => api.get<any[]>(`/api/forms/${id}/submissions`), [id]);
  const custom = useLoad(() => api.get<any[]>('/api/custom-fields'), []);
  const pipelines = useLoad(() => api.get<any[]>('/api/pipelines'), []);
  const tags = useTags();
  const [f, setF] = useState<any>(initial);
  const [base, setBase] = useState(() => snap(initial));
  const [savedAt, setSavedAt] = useState('');
  // `?tab=results` / `?share=1` (Khảo sát results page of shell v2): open on that tab / with the sharing dialog.
  const [tab, setTab] = useState(() => (['design', 'logic', 'settings', 'results'].includes(new URLSearchParams(location.search).get('tab') ?? '') ? new URLSearchParams(location.search).get('tab')! : 'fields'));
  const [sel, setSel] = useState(0);
  const [adding, setAdding] = useState(false);
  const [sharing, setSharing] = useState(() => new URLSearchParams(location.search).get('share') === '1');
  // A survey of shell v2 belongs to Khảo sát: back and delete go there.
  const home = useCalm() && f.kind === 'survey' ? `surveys/f/${id}` : 'forms';
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [previewKey, setPreviewKey] = useState(0);
  const dirty = snap(f) !== base;

  const set = (patch: any) => setF((x: any) => ({ ...x, ...patch }));
  const setFields = (fn: (a: any[]) => any[]) => setF((x: any) => ({ ...x, fields: fn(x.fields) }));
  const setField = (i: number, patch: any) => setFields((a) => a.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const s = f.settings ?? {};
  const setS = (patch: any) => setF((x: any) => ({ ...x, settings: { ...(x.settings ?? {}), ...patch } }));

  const save = async () => {
    const r = await act(() => api.patch(`/api/forms/${id}`, { name: f.name, fields: f.fields, settings: f.settings }), t('Gespeichert'));
    if (r) {
      setF(r);
      setBase(snap(r));
      setSavedAt(hhmm());
      setPreviewKey((k) => k + 1);
    }
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  // Ctrl/Cmd+S saves; leaving with unsaved changes asks first.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') (e.preventDefault(), dirtyRef.current && void saveRef.current());
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => (e.preventDefault(), (e.returnValue = ''));
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  // --- live preview: the unsaved form, a little after the last change; a click on a question selects it ----------------------
  const [html, setHtml] = useState('');
  useEffect(() => {
    if (tab !== 'fields') return;
    const timer = setTimeout(() => api.text('POST', `/api/forms/${id}/preview`, { fields: f.fields, settings: f.settings }).then(setHtml, () => undefined), 300);
    return () => clearTimeout(timer);
  }, [f.fields, f.settings, id, tab]);
  const frame = useRef<HTMLIFrameElement>(null);
  const scrollY = useRef(0);
  const fieldsRef = useRef(f.fields);
  fieldsRef.current = f.fields;
  useEffect(() => {
    const h = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const d = e.data;
      if (d?.pghl === 'scroll' && typeof d.y === 'number') scrollY.current = d.y;
      else if (d?.pghl === 'pick' && typeof d.id === 'string') {
        const i = fieldsRef.current.findIndex((x: any) => x.id === d.id);
        if (i >= 0) (setSel(i), setAdding(false));
      }
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
  }, []);
  const field = f.fields[sel];
  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ pghl: 'sel', id: field?.id ?? '', scroll: true }, '*');
  }, [field?.id]);
  const [picker, setPicker] = useState('');
  useEffect(() => void loadPicker().then(setPicker), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const srcDoc = useMemo(() => (html ? withPicker(html, picker, Math.round(scrollY.current), field?.id ?? '') : ''), [html, picker]);

  const typeLabel = (ty: string) => t(TYPES.find((x) => x[0] === ty)?.[1] ?? ty);
  const mapOptions: [string, string][] = [...MAP.map(([k, l]) => [k, t(l)] as [string, string]), ...(custom.data ?? []).map((c: any) => [`custom.${c.key}`, t('Eigenes Feld: {label}', { label: c.label })] as [string, string])];
  const mapped = (x: any) => mapOptions.some((m) => m[0] === x.name);
  const freeName = () => {
    const used = new Set(f.fields.map((x: any) => x.name));
    let n = f.fields.length + 1;
    while (used.has(`feld_${n}`)) n++;
    return `feld_${n}`;
  };
  const add = (type: string) => {
    const label = type === 'consent' ? t('Ich stimme zu, dass …') : type === 'heading' ? t('Überschrift') : type === 'page_break' ? '' : t('Neues Feld');
    const nf: any = { id: `f${Date.now()}`, type, label, name: freeName() };
    if (CHOICE.includes(type)) nf.options = [t('Option 1'), t('Option 2')];
    setFields((a) => [...a, nf]);
    setSel(f.fields.length);
    setAdding(false);
  };
  const move = (i: number, dir: number) => {
    setFields((a) => {
      const b = [...a];
      [b[i], b[i + dir]] = [b[i + dir], b[i]];
      return b;
    });
    setSel(i + dir);
  };
  const remove = () => {
    setFields((a) => a.filter((_, j) => j !== sel));
    setSel(Math.max(0, sel - 1));
  };
  const leave = (e: React.MouseEvent) => {
    if (dirty && !confirmAsk(t('Ungespeicherte Änderungen verwerfen?'))) e.preventDefault();
  };
  const duplicate = async () => {
    const r = await act(() => api.post('/api/forms', { name: t('{name} (Kopie)', { name: f.name }), kind: f.kind, fields: f.fields, settings: f.settings }), t('Formular dupliziert'));
    if (r) navigate(`forms/${r.id}`);
  };
  const del = async () => {
    if (confirmAsk(t('Formular löschen?')) && (await act(() => api.del(`/api/forms/${id}`)))) navigate(home === 'forms' ? 'forms' : 'surveys');
  };
  const pipe = pipelines.data?.find((p) => p.id === s.pipeline_id);
  const nSubs = subs.data?.length ?? 0;

  const tabs: [string, ReactNode][] = [
    ['fields', <>{t('Felder')}<small>{f.fields.length}</small></>],
    ['design', t('Design & Ablauf')],
    ['logic', t('Punkte & Ergebnis')],
    ['settings', t('Einstellungen')],
    ['results', <>{t('Ergebnisse')}<small>{t.plural(nSubs, { one: '{n} Einsendung', other: '{n} Einsendungen' })}</small></>],
  ];

  return (
    <div className="bld fmb">
      <header className="bld-top">
        <span onClickCapture={leave}>
          <Link to={home} className="icon-btn" label={home === 'forms' ? t('Zurück zu den Formularen') : W2.backToSurvey}>
            <Icon name="back" />
          </Link>
        </span>
        <div className="bld-name">
          <h1>{f.name}</h1>
          <a className="small" href={f.url} target="_blank" rel="noreferrer">
            {String(f.url ?? '').replace(/^https?:\/\//, '')}
          </a>
        </div>
        <nav className="bld-tabs fmb-tabs" aria-label={t('Bereiche')}>
          {tabs.map(([k, l]) => (
            <button key={k} className={k === tab ? 'on' : ''} aria-current={k === tab ? 'page' : undefined} onClick={() => setTab(k)} data-tour={`form-tab-${k}`}>
              {l}
            </button>
          ))}
        </nav>
        <div className="bld-tools">
          <span className="se3-stamp">{dirty ? t('Nicht gespeichert') : savedAt ? t('Gespeichert um {time}', { time: savedAt }) : t('Alles gespeichert')}</span>
          <button className="btn secondary fmb-share" onClick={() => setSharing(true)} data-tour="form-share" title={t('Teilen & einbetten')}>
            <Icon name="link" size={15} />
            <span>{t('Teilen & einbetten')}</span>
          </button>
          <button className="btn se3-save" data-tour="form-save" onClick={save} disabled={!dirty}>
            {t('Speichern')}
          </button>
          <ActionMenu tour="form-more">
            <a className="btn secondary" href={f.url} target="_blank" rel="noreferrer">
              {t('Formular ansehen')} <Icon name="external" size={13} />
            </a>
            <button className="btn secondary" onClick={duplicate}>
              {t('Formular duplizieren')}
            </button>
            <button className="btn secondary danger-text" onClick={del}>
              {t('Formular löschen')}
            </button>
          </ActionMenu>
        </div>
      </header>

      {tab === 'fields' ? (
        <div className="bld-work">
          <div className="site-editor se3 fmb-work">
            <aside className="se3-panel se3-left fmb-left" aria-label={adding ? t('Feld hinzufügen') : t('Felder')}>
              <div className="se3-scroll">
                {adding ? (
                  <>
                    <div className="fmb-addhead">
                      <b>{t('Feld hinzufügen')}</b>
                      <button className="btn ghost" onClick={() => setAdding(false)}>
                        {t('Fertig')}
                      </button>
                    </div>
                    {ADD_GROUPS.map(([g, types]) => (
                      <div key={g}>
                        <p className="pal-group small">{t(g)}</p>
                        <div className="pal-grid fmb-pal">
                          {types.map((ty) => (
                            <button key={ty} className="pal" onClick={() => add(ty)} title={typeLabel(ty)}>
                              <span>{SHORT[ty] ? t(SHORT[ty]) : typeLabel(ty)}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </>
                ) : (
                  <>
                    <div className="fmb-list" data-tour="form-fields">
                      {f.fields.map((x: any, i: number) => (
                        <div key={x.id + i} className={`fmb-item${i === sel ? ' on' : ''}`}>
                          <button className="fmb-pick" onClick={() => setSel(i)} aria-current={i === sel || undefined}>
                            <span>{x.type === 'page_break' ? t('— Seitenumbruch —') : x.label || x.name}</span>
                            <small>{x.type === 'page_break' ? '' : typeLabel(x.type)}</small>
                          </button>
                          {i === sel && (
                            <>
                              <button className="icon-btn" disabled={!i} onClick={() => move(i, -1)} aria-label={t('Hoch')} title={t('Hoch')}>
                                <Icon name="up" size={15} />
                              </button>
                              <button className="icon-btn" disabled={i === f.fields.length - 1} onClick={() => move(i, 1)} aria-label={t('Runter')} title={t('Runter')}>
                                <Icon name="down" size={15} />
                              </button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                    <button className="btn secondary fmb-wide fmb-add" data-tour="form-add-field" onClick={() => setAdding(true)}>
                      <Icon name="plus" size={15} /> {t('Feld hinzufügen')}
                    </button>
                  </>
                )}
              </div>
            </aside>

            <main className="se3-canvas">
              <div className="se3-strip">
                <span className="fmb-cap">{t('Live-Vorschau · Frage anklicken zum Bearbeiten')}</span>
                <span className="grow" />
                <div className="se3-seg" role="group" aria-label={t('Vorschau auf')}>
                  {(
                    [
                      ['desktop', t('Desktop'), 'monitor'],
                      ['phone', t('Handy'), 'mobile'],
                    ] as const
                  ).map(([k, l, ic]) => (
                    <button key={k} aria-pressed={device === k} onClick={() => setDevice(k)} aria-label={l} title={l}>
                      <Icon name={ic} />
                    </button>
                  ))}
                </div>
              </div>
              <div className="se3-stage">
                {srcDoc ? (
                  <iframe ref={frame} className={`preview-frame se3-frame fmb-frame ${device}`} data-tour="form-preview" srcDoc={srcDoc} title={t('Vorschau')} sandbox="allow-scripts" />
                ) : (
                  <Spinner />
                )}
              </div>
            </main>

            <aside className="se3-panel se3-right fmb-insp" aria-label={t('Frage')}>
              {field ? (
                <div className="fmb-insp-in" key={field.id}>
                  <div className="fmb-insp-head">
                    <b>{field.type === 'page_break' ? t('Seitenumbruch') : t('Frage')}</b>
                    <span>{field.type === 'page_break' ? '' : typeLabel(field.type)}</span>
                  </div>
                  {field.type !== 'page_break' && (
                    <Field label={field.type === 'heading' ? t('Text') : t('Beschriftung')}>
                      <Input value={field.label} onChange={(v) => setField(sel, { label: v })} />
                    </Field>
                  )}
                  <Field label={t('Typ')}>
                    <Select value={field.type} onChange={(v) => setField(sel, { type: v })} options={TYPES.map(([k, l]) => [k, t(l)] as [string, string])} />
                  </Field>
                  {!['page_break', 'heading'].includes(field.type) && (
                    <>
                      <Field label={t('Speichern in')} hint={t('Kontaktfeld, eigenes Feld – oder nur in der Einsendung')}>
                        <Select value={mapped(field) ? field.name : ''} onChange={(v) => setField(sel, { name: v || freeName() })} placeholder={t('Nur Einsendung')} options={mapOptions} />
                      </Field>
                      {CHOICE.includes(field.type) && (
                        <Field label={t('Optionen (eine pro Zeile)')}>
                          <Textarea value={(field.options ?? []).join('\n')} onChange={(v) => setField(sel, { options: v.split('\n') })} />
                        </Field>
                      )}
                      {field.type === 'hidden' && (
                        <Field label={t('Wert')}>
                          <Input value={field.value} onChange={(v) => setField(sel, { value: v })} />
                        </Field>
                      )}
                      {!['calculator', 'payment'].includes(field.type) && <Check checked={!!field.required} onChange={(v) => setField(sel, { required: v })} label={t('Pflichtfeld')} />}
                      <PageSuspense key={`o${field.id}`}>
                        <FieldOptions field={field} setField={(p) => setField(sel, p)} capabilities={f.capabilities} fields={f.fields} variables={s.variables} noHint />
                      </PageSuspense>
                    </>
                  )}
                  {field.type !== 'page_break' && field.type !== 'heading' && (
                    <Fold title={t('Weitere Optionen')} sub={t('Hinweis, Platzhalter, weitere Ziele')} initial={!!(field.hint || (field.type !== 'hidden' && field.placeholder) || s.mapping?.fields?.[field.id])}>
                      {!NO_HINT.includes(field.type) && (
                        <Field label={t('Hinweis unter der Frage (optional)')}>
                          <Input value={field.hint} onChange={(v) => setField(sel, { hint: v })} maxLength={300} />
                        </Field>
                      )}
                      {field.type !== 'hidden' && !ONLY_NAMED.includes(field.type) && (
                        <Field label={field.type === 'file' ? t('Erlaubte Dateitypen (leer = Bilder, PDF, Office, ZIP)') : t('Platzhalter')}>
                          <Input value={field.placeholder} onChange={(v) => setField(sel, { placeholder: v })} />
                        </Field>
                      )}
                      {!mapped(field) && (
                        <Field label={t('Feld-Schlüssel')}>
                          <Input value={field.name} onChange={(v) => setField(sel, { name: v })} />
                        </Field>
                      )}
                      <PageSuspense key={`m${field.id}`}>
                        <FormMapPicker formId={id} field={field} s={s} setS={setS} />
                      </PageSuspense>
                    </Fold>
                  )}
                  {field.type !== 'page_break' && (
                    <Fold title={t('Logik')} sub={t('Anzeigen wenn, Sprünge')} initial={!!(field.show_if || field.jumps?.length)}>
                      <ShowIf field={field} fields={f.fields} onChange={(show_if) => setField(sel, { show_if })} />
                      <PageSuspense key={`j${field.id}`}>
                        <JumpsEditor field={field} index={sel} fields={f.fields} mode={s.mode === 'typeform' ? 'typeform' : 'classic'} onChange={(jumps) => setField(sel, { jumps })} />
                      </PageSuspense>
                    </Fold>
                  )}
                  <button className="btn ghost danger-text fmb-del" onClick={remove}>
                    <Icon name="trash" size={14} /> {field.type === 'page_break' ? t('Seitenumbruch entfernen') : t('Frage entfernen')}
                  </button>
                </div>
              ) : (
                <div className="se3-none">
                  <p>{t('Noch keine Fragen.')}</p>
                  <button className="btn" onClick={() => setAdding(true)}>
                    {t('Feld hinzufügen')}
                  </button>
                </div>
              )}
            </aside>
          </div>
        </div>
      ) : (
        <div className="bld-sheet">
          <div className="bld-sheet-in fmb-sheet">
            {tab === 'design' && (
              <PageSuspense key="design">
                <div className="fmb-stack">
                  <FlowPanel s={s} setS={setS} />
                  <DesignPanel f={f} s={s} setS={setS} previewKey={previewKey} />
                </div>
              </PageSuspense>
            )}
            {tab === 'logic' && (
              <PageSuspense key="logic">
                <div className="fmb-narrow">
                  <ScoringPanel s={s} setS={setS} fields={f.fields} />
                </div>
              </PageSuspense>
            )}
            {tab === 'settings' && (
              <div className="fmb-narrow fmb-stack">
                <div className="card">
                  <Field label={t('Name (intern)')}>
                    <Input value={f.name} onChange={(v) => set({ name: v })} />
                  </Field>
                  <Field label={t('Überschrift (öffentlich)')}>
                    <Input value={s.title} onChange={(v) => setS({ title: v })} />
                  </Field>
                  <Field label={t('Danke-Text')}>
                    <Textarea value={s.thank_you} onChange={(v) => setS({ thank_you: v })} />
                  </Field>
                  <Field label={t('Tags für neue Leads')}>
                    <TagInput value={s.tags ?? []} onChange={(v) => setS({ tags: v })} suggestions={tags} />
                  </Field>
                  <Check checked={s.notify_team !== false} onChange={(v) => setS({ notify_team: v })} label={t('Team bei jeder Einsendung per E-Mail benachrichtigen')} />
                  <MoreFields id="form-settings" label={t('Weitere Einstellungen')} values={[s.description, s.submit_text !== 'Absenden' && s.submit_text, s.color, s.redirect_url, s.pipeline_id, s.notify_email, s.consent, s.create_ticket]}>
                    <Field label={t('Beschreibung')}>
                      <Textarea value={s.description} onChange={(v) => setS({ description: v })} />
                    </Field>
                    <div className="grid2">
                      <Field label={t('Button-Text')}>
                        <Input value={s.submit_text} onChange={(v) => setS({ submit_text: v })} />
                      </Field>
                      <Field label={t('Farbe')}>
                        <input type="color" value={s.color || f.theme?.color || '#2563eb'} onChange={(e) => setS({ color: e.target.value })} aria-label={t('Farbe')} />
                      </Field>
                    </div>
                    <Field label={t('…oder weiterleiten zu')}>
                      <Input value={s.redirect_url} onChange={(v) => setS({ redirect_url: v })} placeholder="https://…" />
                    </Field>
                    <div className="grid2">
                      <Field label={t('Opportunity anlegen in')}>
                        <Select value={s.pipeline_id} onChange={(v) => setS({ pipeline_id: v, stage_id: '' })} placeholder={t('– keine –')} options={(pipelines.data ?? []).map((p) => [p.id, p.name])} />
                      </Field>
                      {pipe && (
                        <Field label={t('Stufe')}>
                          <Select value={s.stage_id} onChange={(v) => setS({ stage_id: v })} options={pipe.stages.map((x: any) => [x.id, x.name])} />
                        </Field>
                      )}
                    </div>
                    {s.notify_team !== false && (
                      <Field label={t('Benachrichtigung an (leer = Firmen-E-Mail)')}>
                        <Input value={s.notify_email} onChange={(v) => setS({ notify_email: v })} />
                      </Field>
                    )}
                    <FormConsentSetting s={s} setS={setS} fields={f.fields} />
                    <FormTicketSetting s={s} setS={setS} />
                  </MoreFields>
                </div>
                <MoreFields id="form-security" label={t('Spam-Schutz')} values={[s.captcha?.enabled]}>
                  <PageSuspense key="security">
                    <SecurityPanel s={s} setS={setS} onKeys={() => void api.get(`/api/forms/${id}`).then((r: any) => set({ capabilities: r.capabilities }))} />
                  </PageSuspense>
                </MoreFields>
              </div>
            )}
            {tab === 'results' && (
              <PageSuspense key="results">
                <FormAnalytics
                  id={id}
                  middle={
                    <section className="fmb-subs">
                      <h2 className="fmb-h">
                        {t('Einsendungen')} <small>{nSubs}</small>
                      </h2>
                      <Submissions id={id} rows={subs.data} />
                    </section>
                  }
                />
              </PageSuspense>
            )}
          </div>
        </div>
      )}

      {sharing && (
        <Modal title={t('Teilen & einbetten')} onClose={() => setSharing(false)} wide>
          <Field label={t('Direkter Link')}>
            <CodeBox text={f.url} />
          </Field>
          <Field label={t('In jede Webseite einbetten (WordPress, Wix…)')} hint={t('Höhe passt sich automatisch an')}>
            <CodeBox text={f.embed} />
          </Field>
          <p className="muted small">{t('In eigenen Funnels: Block „Formular“ wählen. UTM-Parameter der Seite werden mitgespeichert.')}</p>
        </Modal>
      )}
    </div>
  );
}

function Submissions({ id, rows }: { id: string; rows: any[] | undefined }) {
  const t = useT('forms');
  if (!rows) return <Spinner />;
  if (!rows.length) return <Empty>{t('Noch keine Einsendungen.')}</Empty>;
  return (
    <div className="table-wrap">
      <table className="t">
        <thead>
          <tr>
            <th>{t('Datum')}</th>
            <th>{t('Kontakt')}</th>
            <th>{t('Antworten')}</th>
            <th>{t('Quelle')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.id}>
              <td className="muted">
                {dt(x.created_at)}
                <br />
                <a className="small" href={`/api/forms/${id}/submissions/${x.id}/pdf?locationId=${currentLocation()}`} target="_blank" rel="noreferrer">
                  {t('PDF')}
                </a>
              </td>
              <td>{x.contact_id ? <Link to={`contacts/${x.contact_id}`}>{x.contact_name ?? name(x)}</Link> : '–'}</td>
              <td className="small">
                {Object.entries(x.data).map(([k, v]) => (
                  <div key={k}>
                    <strong>{k}:</strong> <Answer v={v} />
                  </div>
                ))}
                <Later>
                  <SubmissionExtras meta={x.meta} />
                </Later>
              </td>
              <td className="muted small">{[x.meta.utm_source, x.meta.utm_campaign].filter(Boolean).join(' / ') || x.meta.page}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
