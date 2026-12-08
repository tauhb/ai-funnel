import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { relabelCreatedActivities } from '../server/bootstrap';
import { sourceLabel } from '../server/services/source-label';
import type { App } from '../server/core/app';

/** AI Funnel: a contact's source reads the same in the profile's head, its info section and its history ("Nhập tay"). */
describe('contact source in Vietnamese', () => {
  const before = process.env.PGHL_SERVER_LANG;
  beforeAll(() => void (process.env.PGHL_SERVER_LANG = 'vi'));
  afterAll(() => void (before === undefined ? delete process.env.PGHL_SERVER_LANG : (process.env.PGHL_SERVER_LANG = before)));

  it('labels upstream markers', () => {
    expect(sourceLabel('manuell')).toBe('Nhập tay');
    expect(sourceLabel('Formular: Đăng ký webinar')).toBe('Form Đăng ký webinar');
    expect(sourceLabel('csv-import')).toBe('Nhập file');
  });

  it('rewrites old "contact created" lines once', () => {
    const rows = [
      { id: 'a', type: 'contact.created', summary: 'Đã tạo khách hàng (manuell)' },
      { id: 'b', type: 'contact.created', summary: 'Kontakt angelegt (manuell)' },
      { id: 'c', type: 'contact.created', summary: 'Đã tạo khách hàng (nhập tay)' },
      { id: 'd', type: 'contact.created', summary: 'Đã tạo khách hàng (Formular: Đăng ký webinar)' },
      { id: 'e', type: 'contact.created', summary: 'Đã tạo khách hàng (API)' },
      { id: 'f', type: 'note.added', summary: 'Ghi chú (manuell)' },
    ];
    const globs = (s: string) => [/^Kontakt angelegt \(/, /\(manuell\)$/, /\(nhập tay\)$/, /\(Formular:/, /\(import\)$/, /\(csv-import\)$/, /\(Opportunity\)$/, /\(live-chat\)$/, /\(livechat\)$/].some((r) => r.test(s));
    let updates = 0;
    const db = {
      all: () => rows.filter((r) => r.type === 'contact.created' && globs(r.summary)).map(({ id, summary }) => ({ id, summary })),
      run: (_sql: string, summary: string, id: string) => {
        updates++;
        rows.find((r) => r.id === id)!.summary = summary;
      },
    };
    relabelCreatedActivities({ db } as unknown as App);
    expect(rows.map((r) => r.summary)).toEqual([
      'Đã tạo khách hàng (Nhập tay)',
      'Đã tạo khách hàng (Nhập tay)',
      'Đã tạo khách hàng (Nhập tay)',
      'Đã tạo khách hàng (Form Đăng ký webinar)',
      'Đã tạo khách hàng (API)',
      'Ghi chú (manuell)',
    ]);
    updates = 0;
    relabelCreatedActivities({ db } as unknown as App);
    expect(updates).toBe(0);
  });
});
