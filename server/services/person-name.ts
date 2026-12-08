import { viActive } from '../i18n/vi.js';

type Named = { first_name?: string | null; last_name?: string | null; email?: string | null; phone?: string | null };

/**
 * A contact's name as people read it. In Vietnamese the family name comes first ("Nguyễn Thị Lan": last_name "Nguyễn Thị",
 * first_name "Lan", the split of web/src/shell2/customers-model.ts splitVietName); elsewhere the given name does.
 * Every place that shows a contact's name goes through this (or contactName in services/contacts.ts, which calls it).
 */
export function personName(c: Named | undefined | null, unnamed = viActive() ? 'Chưa có tên' : 'Unbekannt'): string {
  if (!c) return '';
  const parts = viActive() ? [c.last_name, c.first_name] : [c.first_name, c.last_name];
  return parts.filter(Boolean).join(' ') || c.email || c.phone || unnamed;
}

/**
 * A full name typed in one box (a form's "Họ và tên", an import's "name") split into the two fields. In Vietnamese the last word
 * is the given name ("Võ Thu Hà": first_name "Hà", last_name "Võ Thu", as splitVietName in web/src/shell2/customers-model.ts);
 * elsewhere the first word is.
 */
export function splitPersonName(full: string): { first_name: string; last_name: string } {
  const w = String(full ?? '').trim().split(/\s+/).filter(Boolean);
  if (w.length <= 1) return { first_name: w[0] ?? '', last_name: '' };
  return viActive() ? { first_name: w[w.length - 1], last_name: w.slice(0, -1).join(' ') } : { first_name: w[0], last_name: w.slice(1).join(' ') };
}
