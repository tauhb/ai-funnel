/**
 * The paid public holidays of Vietnam (Bộ luật Lao động 2019, Điều 112). The exact Tết days and compensatory days are announced
 * every year; this is the usual arrangement: the day before Tết and the first four days, 2 September with the day before.
 * The lunar dates follow Hồ Ngọc Đức's algorithm (time zone +7).
 */
const PI = Math.PI;
const int = Math.floor;
const TZ = 7;

const julian = (d: number, m: number, y: number) => {
  const a = int((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return d + int((153 * mm + 2) / 5) + 365 * yy + int(yy / 4) - int(yy / 100) + int(yy / 400) - 32045;
};
const fromJulian = (jd: number) => new Date((jd - 2440588) * 864e5).toISOString().slice(0, 10);

function newMoon(k: number): number {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  const jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3 + 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  const c =
    (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M) - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr) -
    0.0004 * Math.sin(dr * 3 * Mpr) + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr)) - 0.0074 * Math.sin(dr * (M - Mpr)) +
    0.0004 * Math.sin(dr * (2 * F + M)) - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr)) + 0.001 * Math.sin(dr * (2 * F - Mpr)) +
    0.0005 * Math.sin(dr * (2 * Mpr + M));
  const delta = -0.000278 + 0.000265 * T + 0.000262 * T2;
  return int(jd1 + c - delta + 0.5 + TZ / 24);
}
function sunLongitude(jdn: number): number {
  const T = (jdn - 0.5 - TZ / 24 - 2451545) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  const dl = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M) + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let l = (L0 + dl) * dr;
  l -= PI * 2 * int(l / (PI * 2));
  return int((l / PI) * 6);
}
const month11 = (y: number) => {
  const k = int((julian(31, 12, y) - 2415021) / 29.530588853);
  const nm = newMoon(k);
  return sunLongitude(nm) >= 9 ? newMoon(k - 1) : nm;
};
function leapOffset(a11: number): number {
  const k = int((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = sunLongitude(newMoon(k + i));
  do {
    last = arc;
    i++;
    arc = sunLongitude(newMoon(k + i));
  } while (arc !== last && i < 14);
  return i - 1;
}
/** Julian day of a lunar date in the lunar year `year` (regular months 1–10 only). */
function lunar(day: number, month: number, year: number): number {
  const a11 = month11(year - 1);
  const b11 = month11(year);
  const k = int(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = month + 1;
  if (b11 - a11 > 365 && off >= leapOffset(a11)) off += 1;
  return newMoon(k + off) + day - 1;
}

const cache = new Map<number, [string, string][]>();
/** [date, name] of a year, sorted. */
export function vnHolidays(year: number): [string, string][] {
  const hit = cache.get(year);
  if (hit) return hit;
  const tet = lunar(1, 1, year);
  const out = new Map<string, string>([
    [`${year}-01-01`, 'Tết Dương lịch'],
    [fromJulian(tet - 1), 'Giao thừa'],
    ...[0, 1, 2, 3].map((i) => [fromJulian(tet + i), `Tết Nguyên đán (mùng ${i + 1})`] as [string, string]),
    [`${year}-04-30`, 'Ngày Giải phóng miền Nam'],
    [`${year}-05-01`, 'Ngày Quốc tế Lao động'],
    [`${year}-09-01`, 'Nghỉ lễ Quốc khánh'],
    [`${year}-09-02`, 'Quốc khánh'],
  ]);
  const gio = fromJulian(lunar(10, 3, year));
  out.set(gio, out.has(gio) ? `${out.get(gio)} · Giỗ Tổ Hùng Vương` : 'Giỗ Tổ Hùng Vương');
  const list = [...out].sort();
  cache.set(year, list);
  return list;
}
