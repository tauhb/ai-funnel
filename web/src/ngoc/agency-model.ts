import { AGENCY_NAV2, agencySub, type Nav2Sub } from '../shell2/nav2';

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/** Every page of the agency, each once (an entry's first sub is the entry itself). */
export const agencyPages = (): Nav2Sub[] => AGENCY_NAV2.flatMap((n) => [{ route: n.route, label: n.label }, ...(n.subs?.slice(1) ?? [])]);

/** Every typed word (accents optional) in the label or the line under the title. */
export function searchAgency(q: string): Nav2Sub[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  return agencyPages().filter((p) => words.every((w) => fold(`${p.label} ${agencySub(p.route.split('/')[1])}`).includes(w)));
}
