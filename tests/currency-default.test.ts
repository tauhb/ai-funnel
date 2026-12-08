import { describe, expect, it } from 'vitest';
import { Db } from '../server/core/db';

/** Upstream tables declare `currency … DEFAULT 'EUR'`: a row written without a currency takes the instance currency instead. */
describe('instance currency for rows without one', () => {
  const db = new Db(':memory:');
  db.raw.exec(`CREATE TABLE gift_cards (id TEXT PRIMARY KEY, currency TEXT NOT NULL DEFAULT 'EUR');
    CREATE TABLE acc_entries (id TEXT PRIMARY KEY, currency TEXT NOT NULL DEFAULT 'EUR');
    CREATE TABLE notes (id TEXT PRIMARY KEY, body TEXT)`);
  db.defaultCurrency = () => 'VND';
  const cur = (t: string, id: string) => db.get<{ currency: string }>(`SELECT currency FROM ${t} WHERE id = ?`, id)?.currency;

  it('fills the instance currency, keeps an explicit one', () => {
    db.insert('gift_cards', { id: 'a' });
    db.insert('gift_cards', { id: 'b', currency: 'USD' });
    expect(cur('gift_cards', 'a')).toBe('VND');
    expect(cur('gift_cards', 'b')).toBe('USD');
  });
  it('leaves bookkeeping (EUR by design) and tables without a currency alone', () => {
    db.insert('acc_entries', { id: 'x' });
    expect(cur('acc_entries', 'x')).toBe('EUR');
    db.insert('notes', { id: 'n', body: 'hi' });
    expect(db.get('SELECT * FROM notes WHERE id = ?', 'n')).toEqual({ id: 'n', body: 'hi' });
  });
  it('changes nothing on a euro instance', () => {
    db.defaultCurrency = () => 'EUR';
    db.insert('gift_cards', { id: 'c' });
    expect(cur('gift_cards', 'c')).toBe('EUR');
  });
});
