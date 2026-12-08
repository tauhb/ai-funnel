import { describe, expect, it } from 'vitest';
import { vnHolidays } from '../server/services/vn-holidays.js';
import { accountOk } from '../server/services/german-law.js';

describe('Vietnamese holidays', () => {
  const day = (y: number, name: RegExp) => vnHolidays(y).find(([, n]) => name.test(n))?.[0];
  it('finds Tết and Giỗ Tổ from the lunar calendar', () => {
    expect([2024, 2025, 2026, 2027, 2030].map((y) => day(y, /mùng 1/))).toEqual(['2024-02-10', '2025-01-29', '2026-02-17', '2027-02-06', '2030-02-02']);
    expect([2024, 2025, 2026].map((y) => day(y, /Giỗ Tổ/))).toEqual(['2024-04-18', '2025-04-07', '2026-04-26']);
  });
});

it('German mode keeps the IBAN check', () => {
  expect(accountOk('0123456789', () => false)).toBe(false);
  expect(accountOk('DE89370400440532013000', () => true)).toBe(true);
});
