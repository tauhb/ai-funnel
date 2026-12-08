import { W2 } from '../shell2/words';
import { useCalm } from '../shell2/useV2';
import { useState } from 'react';
import { api, dt } from '../api';
import { act, Empty, Field, Input, Modal, navigate, PageHead, pressable, Select, Spinner, useLoad } from '../ui';
import { PageSuspense, lazyPages } from '../lazy';
import { useT } from '../i18n';
import { WordPressPluginCard } from './WordPressPlugin';
import { useIntent } from '../onboarding/plan';

// The gallery of ready-made forms loads when it opens (the editor is pages/FormBuilder.tsx).
const { TemplateGallery } = lazyPages(() => import('./FormFields'), 'TemplateGallery');

export function Forms() {
  const v2 = useCalm();
  const t = useT('forms');
  const forms = useLoad(() => api.get<any[]>('/api/forms'), []);
  const [modal, setModal] = useState(false);
  // `?gallery=1` (welcome wizard, "Erste Schritte"): start from a template
  const galleryNow = useIntent('gallery');
  const [gallery, setGallery] = useState(galleryNow);
  const [n, setN] = useState('');
  const [kind, setKind] = useState('form');
  return (
    <>
      <PageHead title={t('Formulare & Umfragen')} sub={t('Leads landen direkt im CRM und starten Workflows')}>
        <button className="btn secondary" data-tour="forms-templates" onClick={() => setGallery(true)}>
          {t('Vorlagen')}
        </button>
        <button className="btn" data-tour="forms-new" onClick={() => setModal(true)}>
          {t('+ Formular')}
        </button>
      </PageHead>
      {forms.loading && !forms.data ? (
        <Spinner />
      ) : forms.data?.length ? (
        <div className="table-wrap" data-tour="forms-list">
          <table className="t">
            <thead>
              <tr>
                <th>Name</th>
                <th>{t('Typ')}</th>
                <th>{t('Felder')}</th>
                <th>{t('Einsendungen')}</th>
                <th>{t('Geändert')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {forms.data.map((f) => (
                <tr key={f.id} className="click" {...pressable(() => navigate(`forms/${f.id}`))}>
                  <td>
                    <strong>{f.name}</strong>
                  </td>
                  <td>{f.kind === 'survey' ? t('Umfrage') : t('Formular')}</td>
                  <td>{f.fields.length}</td>
                  <td>{f.submissions}</td>
                  <td className="muted">{dt(f.updated_at)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <a className="btn small secondary" href={f.url} target="_blank" rel="noreferrer">
                      {t('Öffnen ↗')}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty learn action={<><button className="btn" onClick={() => setGallery(true)}>{t('Aus Vorlage starten')}</button> <button className="btn secondary" onClick={() => setModal(true)}>{t('Leeres Formular')}</button></>}>{t('Noch keine Formulare. Es gibt über zwanzig fertige Vorlagen – vom Kontaktformular über NPS-Umfrage und Quiz bis zur Angebotsanfrage.')}</Empty>
      )}
      {gallery && (
        <PageSuspense>
          <TemplateGallery onClose={() => setGallery(false)} />
        </PageSuspense>
      )}
      {modal && (
        <Modal
          title={t('Neues Formular')}
          onClose={() => setModal(false)}
          footer={
            <button
              className="btn"
              onClick={async () => {
                const f = await act(() => api.post('/api/forms', { name: n || t('Kontaktformular'), kind }));
                if (f) navigate(`forms/${f.id}`);
              }}
            >
              {t('Anlegen')}
            </button>
          }
        >
          <Field label="Name" tour="form-name">
            <Input value={n} onChange={setN} placeholder={t('Kontaktformular')} autoFocus />
          </Field>
          <Field label={t('Typ')} tour="form-kind">
            <Select value={kind} onChange={setKind} options={[['form', t('Formular')], ['survey', t('Umfrage (mehrstufig)')]]} />
          </Field>
        </Modal>
      )}
      {v2 ? (
        <details className="st2-more fm2-wp">
          <summary>{W2.embedWp}</summary>
          <WordPressPluginCard />
        </details>
      ) : (
        <WordPressPluginCard />
      )}
    </>
  );
}
