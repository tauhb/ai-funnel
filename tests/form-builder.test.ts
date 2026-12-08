import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { translateGermanDefaults } from '../server/modules/forms.js';
import { personName, splitPersonName } from '../server/services/person-name.js';

/** The form builder (web/src/pages/FormBuilder.tsx): its live preview, and old forms that still carry German default labels. */
let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
}, 60_000);
afterAll(async () => {
  await t.close();
});

describe('live preview of the unsaved form', () => {
  it('renders the fields it is sent, every screen, questions marked for the picker and no scripts', async () => {
    const f = (await t.api.post('/api/forms', { name: 'Vorschau', fields: [{ id: 'a1', type: 'text', label: 'Gespeichert', name: 'first_name' }] })).data;
    const fields = [
      { id: 'q1', type: 'text', label: 'Ungespeicherte Frage', name: 'first_name', required: true },
      { id: 'pb', type: 'page_break', label: '', name: 'pb' },
      { id: 'q2', type: 'rating', label: 'Wie viele Sterne?', name: 'sterne', max: 5 },
    ];
    const r = await t.api.post(`/api/forms/${f.id}/preview`, { fields, settings: { title: 'Neuer Titel' } });
    expect(r.status).toBe(200);
    const html = String(r.data);
    expect(html).toContain('Ungespeicherte Frage');
    expect(html).toContain('Neuer Titel');
    expect(html).not.toContain('>Gespeichert<');
    expect(html).toContain('data-bid="q1"');
    expect(html).toContain('data-bid="q2"');
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('.pghl-step{grid-area:auto!important;display:block!important');
    // nothing was saved
    expect((await t.api.get(`/api/forms/${f.id}`)).data.fields[0].label).toBe('Gespeichert');
    // a half-edited jump to a question that is gone still previews
    const broken = [{ id: 'x1', type: 'radio', label: 'Frage', name: 'f1', options: ['A'], jumps: [{ op: 'eq', value: 'A', to: 'weg' }] }];
    expect((await t.api.post(`/api/forms/${f.id}/preview`, { fields: broken })).status).toBe(200);
    // other sub-accounts' forms are not previewed
    expect((await t.api.post('/api/forms/gibtsnicht/preview', { fields })).status).toBe(404);
  });
});

describe('Vietnamese', () => {
  const before = process.env.PGHL_SERVER_LANG;
  afterAll(() => {
    process.env.PGHL_SERVER_LANG = before;
  });

  it('translates German default labels of stored forms once, and leaves typed ones', async () => {
    const f = (
      await t.api.post('/api/forms', {
        name: 'Alt',
        fields: [
          { id: 'f1', type: 'text', label: 'Vorname', name: 'first_name' },
          { id: 'f2', type: 'email', label: 'E-Mail', name: 'email' },
          { id: 'f3', type: 'phone', label: 'Telefon', name: 'phone' },
          { id: 'f4', type: 'text', label: 'Vorname của bé', name: 'ten_be' },
        ],
        settings: { submit_text: 'Absenden' },
      })
    ).data;
    process.env.PGHL_SERVER_LANG = 'vi';
    expect(translateGermanDefaults(t.app)).toBeGreaterThanOrEqual(1);
    const after = (await t.api.get(`/api/forms/${f.id}`)).data;
    expect(after.fields.map((x: any) => x.label)).toEqual(['Tên', 'Email', 'Điện thoại', 'Vorname của bé']);
    expect(after.settings.submit_text).toBe('Gửi');
    // a second start changes nothing
    expect(translateGermanDefaults(t.app)).toBe(0);
  });

  it('splits a full name with the family name first', () => {
    process.env.PGHL_SERVER_LANG = 'vi';
    expect(splitPersonName('Võ Thu Hà')).toEqual({ first_name: 'Hà', last_name: 'Võ Thu' });
    expect(personName(splitPersonName('Võ Thu Hà'))).toBe('Võ Thu Hà');
    process.env.PGHL_SERVER_LANG = 'de';
    expect(splitPersonName('Max Muster')).toEqual({ first_name: 'Max', last_name: 'Muster' });
  });
});
