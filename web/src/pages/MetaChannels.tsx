import { useEffect, useState } from 'react';
import { Icon } from '../icons';
import { api, dt } from '../api';
import { Badge, CodeBox, Field, Input, MergeHint, Select, Spinner, Textarea, act, confirmAsk, useLoad } from '../ui';
import { ProOnly } from '../areas/fields';
import { TemplatePreview, TemplateSlots } from './MetaInbox';
import { SignupLink } from '../referrals';
import { RowWait, SetRow, SetRows, type RowState } from '../shell2/SetRow';

/** Einstellungen → Kanäle: WhatsApp Business, Facebook Messenger and Instagram Direct (Meta). */

type Result = { ok: boolean; info?: string; error?: string };
const EMPTY_FORM = { wa_phone_number_id: '', wa_business_account_id: '', wa_token: '', page_id: '', page_token: '', ig_account_id: '', app_secret: '', api_version: 'v21.0' };

function ResultLine({ r }: { r?: Result }) {
  if (!r) return null;
  return <div className={`meta-result ${r.ok ? 'ok' : 'err'}`}>{r.ok ? <><Icon name="ok" size={14} /> {r.info}</> : <><Icon name="fail" size={14} /> {r.error}</>}</div>;
}

/** Facebook + Instagram and WhatsApp as two rows (shell2/ChannelList.tsx puts them above the other channels). */
export function MetaSettings() {
  return (
    <div className="meta-settings">
      <SetRows>
        <MetaRows />
      </SetRows>
    </div>
  );
}

export function MetaRows() {
  const s = useLoad(() => api.get('/api/settings/meta'), []);
  const [f, setF] = useState(EMPTY_FORM);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [busy, setBusy] = useState('');
  useEffect(() => {
    const d = s.data;
    if (!d) return;
    setF({ ...EMPTY_FORM, wa_phone_number_id: d.whatsapp.phone_number_id, wa_business_account_id: d.whatsapp.business_account_id, page_id: d.messenger.page_id, ig_account_id: d.instagram.account_id, api_version: d.api_version });
  }, [s.data]);
  if (!s.data) return s.error ? <p className="muted">{s.error}</p> : <RowWait />;
  const d = s.data;
  const set = (patch: Partial<typeof EMPTY_FORM>) => setF({ ...f, ...patch });

  const save = async (extra: Record<string, any> = {}, ok = 'Gespeichert') => {
    // Empty secret fields keep what is stored.
    const body: Record<string, any> = { ...f, ...extra };
    for (const k of ['wa_token', 'page_token', 'app_secret']) if (body[k] === '') delete body[k];
    const r = await act(() => api.put('/api/settings/meta', body), ok);
    if (r) {
      s.setData(r);
      setF((cur) => ({ ...cur, wa_token: '', page_token: '', app_secret: '' }));
    }
    return r;
  };
  const run = async (what: 'test' | 'subscribe') => {
    setBusy(what);
    if (await save({}, '')) {
      const r = await act(() => api.post(`/api/settings/meta/${what}`));
      if (r) {
        setResults(r.results);
        if (r.settings) s.setData(r.settings);
      }
    }
    setBusy('');
  };
  const disconnect = async (which: 'whatsapp' | 'page') => {
    if (!confirmAsk(which === 'whatsapp' ? 'WhatsApp trennen? Bisherige Nachrichten bleiben erhalten.' : 'Messenger und Instagram trennen? Bisherige Nachrichten bleiben erhalten.')) return;
    const patch = which === 'whatsapp' ? { wa_phone_number_id: '', wa_business_account_id: '', wa_token: null } : { page_id: '', ig_account_id: '', page_token: null };
    const r = await act(() => api.put('/api/settings/meta', patch), 'Getrennt');
    if (r) (s.setData(r), setResults({}));
  };
  const state = (on: boolean): RowState => (on ? ['Đã nối', 'ok'] : ['Chưa nối']);
  // Both rows belong to one Meta app: the same webhook, app secret and buttons sit in each of them.
  const webhook = (
    <details className="st2-more" open={!d.last_webhook_at || !d.app_secret_set || !!d.last_error} data-tour="meta-webhook">
      <summary>Webhook in der Meta-App</summary>
      <p className="muted small">
        Trong ứng dụng ở developers.facebook.com, mở <b>WhatsApp → Cấu hình</b> hoặc <b>Messenger/Instagram → Webhooks</b>, dán hai giá trị này vào rồi đăng ký trường <code>messages</code>. Hướng dẫn từng bước: <code>docs/meta-channels.md</code>. <SignupLink id="meta" />
      </p>
              <div className="grid2">
        <Field label="Rückruf-URL (Callback URL)">
          <CodeBox text={d.webhook_url} />
        </Field>
        <Field label="Verify-Token">
          <CodeBox text={d.verify_token} />
        </Field>
      </div>
      <div className="grid2">
        <Field label="App-Secret" hint="Meta-App → Einstellungen → Allgemein. Damit wird jede eingehende Nachricht geprüft – ohne Secret wird nichts angenommen.">
          <Input type="password" autoComplete="new-password" value={f.app_secret} onChange={(v) => set({ app_secret: v })} placeholder={d.app_secret_set ? '•••••• gespeichert – leer lassen zum Behalten' : 'App-Secret einfügen'} />
        </Field>
        <div className="meta-hook-state">
          {d.last_webhook_at ? <Badge tone="green">Letzter Eingang {dt(d.last_webhook_at)}</Badge> : <Badge>Noch nichts empfangen</Badge>}
          {d.last_error && <div className="meta-result err">{d.last_error}</div>}
          <button className="btn small secondary" onClick={() => confirmAsk('Neuen Verify-Token erzeugen? Danach muss er in der Meta-App neu eingetragen werden.') && save({ regenerate_verify_token: true }, 'Neuer Verify-Token')}>
            Neuen Verify-Token erzeugen
          </button>
        </div>
      </div>
    </details>
  );
  const actions = (
    <div data-tour="meta-actions">
      <div className="actions" style={{ flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => save()}>
          Speichern
        </button>
        <button className="btn secondary" disabled={!!busy} onClick={() => run('test')}>
          {busy === 'test' ? 'Prüfe…' : 'Verbindung testen'}
        </button>
        <button className="btn secondary" disabled={!!busy} onClick={() => run('subscribe')} title="Abonniert die App für das WhatsApp-Konto (mit dieser Rückruf-URL) und für die Facebook-Seite">
          {busy === 'subscribe' ? 'Abonniere…' : 'Webhooks bei Meta abonnieren'}
        </button>
        <ProOnly>
          <label className="row" style={{ alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
            <span className="muted small">Graph-API</span>
            <span style={{ width: 90 }}>
              <Input value={f.api_version} onChange={(v) => set({ api_version: v })} />
            </span>
          </label>
        </ProOnly>
      </div>
      <ResultLine r={results.webhook} />
      <p className="muted small" style={{ marginBottom: 0 }}>
        <b>Kosten:</b> Antworten im 24-Stunden-Fenster sind kostenlos, WhatsApp-Vorlagen außerhalb kosten je Nachricht (Meta-Preisliste). Messenger und Instagram sind kostenlos.
      </p>
    </div>
  );
  const fbName = [d.messenger.page_name, d.instagram.username ? `@${d.instagram.username}` : ''].filter(Boolean).join(' · ');

  return (
    <>
      <SetRow icon="messenger" label="Facebook và Instagram" sub={fbName ? <span>{fbName}</span> : 'Tin nhắn trang và Instagram'} state={state(d.messenger.configured || d.instagram.configured)} tour="meta-messenger" holds="meta-webhook meta-actions">
        <Field label="Seiten-ID" hint="Facebook-Seite → Info → Seitentransparenz, oder Meta Business Suite">
          <Input value={f.page_id} onChange={(v) => set({ page_id: v })} placeholder="z. B. 112233445566778" inputMode="numeric" />
        </Field>
        <Field label="Seiten-Zugriffstoken" hint="Dauerhafter Token der Seite (System-Benutzer), Rechte pages_messaging (+ instagram_manage_messages für Instagram)">
          <Input type="password" autoComplete="new-password" value={f.page_token} onChange={(v) => set({ page_token: v })} placeholder={d.messenger.token_set ? '•••••• gespeichert – leer lassen zum Behalten' : 'EAAG…'} />
        </Field>
        <Field label="Instagram-Konto-ID (optional)" hint="ID des Instagram-Profi-Kontos, das mit der Seite verknüpft ist">
          <Input value={f.ig_account_id} onChange={(v) => set({ ig_account_id: v })} placeholder="z. B. 17841400000000000" inputMode="numeric" />
        </Field>
        <ResultLine r={results.messenger} />
        <ResultLine r={results.instagram} />
        {(d.messenger.configured || d.messenger.page_id) && (
          <button className="btn small secondary" onClick={() => disconnect('page')}>
            Messenger &amp; Instagram trennen
          </button>
        )}
        {webhook}
        {actions}
      </SetRow>
      <SetRow icon="whatsapp" label="WhatsApp Business" sub={d.whatsapp.display_phone ? <span>{d.whatsapp.display_phone}</span> : 'Số WhatsApp dùng để nhắn khách'} state={state(d.whatsapp.configured)} tour="meta-whatsapp">
        {d.whatsapp.verified_name && <p className="muted small">Anzeigename: {d.whatsapp.verified_name}</p>}
        <Field label="Telefonnummer-ID" hint="WhatsApp → API-Einrichtung: „Phone number ID“ (nicht die Telefonnummer selbst)">
          <Input value={f.wa_phone_number_id} onChange={(v) => set({ wa_phone_number_id: v })} placeholder="z. B. 106540352242922" inputMode="numeric" />
        </Field>
        <Field label="WhatsApp-Business-Konto-ID" hint="„WhatsApp Business Account ID“ – nötig für Vorlagen">
          <Input value={f.wa_business_account_id} onChange={(v) => set({ wa_business_account_id: v })} placeholder="z. B. 102290129340398" inputMode="numeric" />
        </Field>
        <Field label="Dauerhafter Zugriffstoken" hint="Von einem System-Benutzer im Business-Manager (läuft nicht ab), Rechte whatsapp_business_messaging + whatsapp_business_management">
          <Input type="password" autoComplete="new-password" value={f.wa_token} onChange={(v) => set({ wa_token: v })} placeholder={d.whatsapp.token_set ? '•••••• gespeichert – leer lassen zum Behalten' : 'EAAG…'} />
        </Field>
        <ResultLine r={results.whatsapp} />
        {(d.whatsapp.configured || d.whatsapp.phone_number_id) && (
          <button className="btn small secondary" onClick={() => disconnect('whatsapp')}>
            WhatsApp trennen
          </button>
        )}
        {webhook}
        {actions}
      </SetRow>
    </>
  );
}

/** Workflow step „WhatsApp senden“: text in the 24-hour window, otherwise (or always) a template. */
export function WhatsAppStep({ step, set }: { step: any; set: (p: any) => void }) {
  const mode = step.mode ?? 'auto';
  const tpls = useLoad(() => (mode === 'text' ? Promise.resolve([] as any[]) : api.get<any[]>('/api/messages/meta/templates')), [mode]);
  const chosen = (tpls.data ?? []).find((t) => t.name === step.template && (!step.language || t.language === step.language));
  return (
    <>
      <Field label="Senden als">
        <Select
          value={mode}
          onChange={(v) => set({ mode: v })}
          options={[
            ['auto', 'Text im 24-h-Fenster, sonst Vorlage'],
            ['text', 'Nur Text (klappt nur im 24-h-Fenster)'],
            ['template', 'Immer Vorlage'],
          ]}
        />
      </Field>
      {mode !== 'template' && (
        <Field label="Text">
          <Textarea value={step.body} onChange={(v) => set({ body: v })} rows={4} />
        </Field>
      )}
      {mode !== 'text' && (
        <>
          {tpls.loading && !tpls.data ? (
            <Spinner />
          ) : tpls.error ? (
            <p className="muted small">Vorlagen nicht geladen: {tpls.error}</p>
          ) : (
            <Field label={mode === 'auto' ? 'Vorlage (außerhalb des Fensters)' : 'Vorlage'}>
              <Select
                value={step.template ? `${step.template}|${step.language ?? ''}` : ''}
                onChange={(v) => {
                  const [name, language] = v.split('|');
                  set({ template: name || '', language: language || '', values: {} });
                }}
                placeholder="wählen…"
                options={(tpls.data ?? []).filter((t) => t.supported).map((t) => [`${t.name}|${t.language}`, `${t.name} (${t.language})`])}
              />
            </Field>
          )}
          {chosen && (
            <>
              <TemplatePreview t={chosen} values={step.values ?? {}} />
              <TemplateSlots t={chosen} values={step.values ?? {}} onChange={(values) => set({ values })} hint="Text oder {{contact.first_name}}" />
            </>
          )}
        </>
      )}
      <MergeHint />
    </>
  );
}
