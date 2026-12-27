import { HttpError } from '../core/http.js';
import { VN_PROVINCES, provinceName, wardsOf } from './vn-divisions.js';

/**
 * Giao Hàng Nhanh (developer.ghn.vn), without a database: the calls the store needs, what GHN's statuses mean for an order, and
 * finding a commune of the store's address form in GHN's own list. Amounts are whole đồng, weights gram, sizes cm.
 */

export type GhnMode = 'live' | 'test';
export interface GhnAccess {
  mode: GhnMode;
  token: string;
  shop_id: number;
}
export type GhnFetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>;

const HOST: Record<GhnMode, string> = { live: 'https://online-gateway.ghn.vn', test: 'https://dev-online-gateway.ghn.vn' };

/** GHN said no (`refused`), or nobody knows whether the call arrived (time-out, 5xx, no JSON). */
export class GhnError extends HttpError {
  constructor(message: string, public refused: boolean) {
    super(refused ? 409 : 502, message);
  }
}

export async function ghnCall(fetchImpl: GhnFetch, a: Pick<GhnAccess, 'mode' | 'token'> & { shop_id?: number }, method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
  let r: Awaited<ReturnType<GhnFetch>>;
  let j: any;
  try {
    r = await fetchImpl(`${HOST[a.mode]}/shiip/public-api/${path}`, {
      method,
      headers: { 'content-type': 'application/json', Token: a.token, ...(a.shop_id ? { ShopId: String(a.shop_id) } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(15_000),
    });
    j = JSON.parse(await r.text());
  } catch {
    throw new GhnError('Không liên lạc được với GHN. Thử lại sau ít phút.', false);
  }
  if (r.status >= 500) throw new GhnError('GHN đang gặp sự cố. Thử lại sau ít phút.', false);
  if (r.status === 401 || r.status === 403) throw new GhnError(`GHN không nhận token này: ${say(j)}`, true);
  if (r.status >= 400 || (j?.code && j.code !== 200)) throw new GhnError(`GHN báo: ${say(j)}`, true);
  return j?.data ?? null;
}
/** "Lỗi gọi API: corev2_… - Đơn hàng không tồn tại" → the part after the last " - ". */
const say = (j: any) => String(j?.message || j?.code_message_value || 'không rõ lý do').split(' - ').pop()!.trim().slice(0, 200);

export const labelUrl = (mode: GhnMode, token: string, size: string) => `${HOST[mode]}/a5/public-api/${LABEL_SIZES[size] ? size : 'printA5'}?token=${encodeURIComponent(token)}`;
export const LABEL_SIZES: Record<string, string> = { printA5: 'A5', print80x80: '80 × 80 mm', print52x70: '52 × 70 mm' };

export const REQUIRED_NOTES: Record<string, string> = { CHOXEMHANGKHONGTHU: 'Cho xem hàng, không cho thử', CHOTHUHANG: 'Cho xem và thử hàng', KHONGCHOXEMHANG: 'Không cho xem hàng' };

// --- statuses ------------------------------------------------------------------------------------------------------------------

/** waiting = still at the shop (can be cancelled), moving = GHN has it, trouble = a person has to decide. */
export type Phase = 'waiting' | 'moving' | 'back' | 'delivered' | 'returned' | 'cancelled' | 'trouble';
const STATUS: Record<string, [Phase, string]> = {
  ready_to_pick: ['waiting', 'Chờ lấy hàng'],
  picking: ['waiting', 'Đang đến lấy hàng'],
  money_collect_picking: ['waiting', 'Đang đến lấy hàng'],
  picked: ['moving', 'Đã lấy hàng'],
  storing: ['moving', 'Ở kho GHN'],
  sorting: ['moving', 'Đang phân loại'],
  transporting: ['moving', 'Đang trung chuyển'],
  delivering: ['moving', 'Đang giao'],
  money_collect_delivering: ['moving', 'Đang thu tiền'],
  delivery_fail: ['moving', 'Giao chưa được'],
  waiting_to_return: ['back', 'Chờ chuyển hoàn'],
  return: ['back', 'Đang chuyển hoàn'],
  return_transporting: ['back', 'Đang chuyển hoàn'],
  return_sorting: ['back', 'Đang chuyển hoàn'],
  returning: ['back', 'Đang trả hàng về shop'],
  return_fail: ['back', 'Trả hàng chưa được'],
  delivered: ['delivered', 'Đã giao'],
  returned: ['returned', 'Đã trả về shop'],
  cancel: ['cancelled', 'Đã hủy'],
  exception: ['trouble', 'GHN báo ngoại lệ'],
  lost: ['trouble', 'Thất lạc'],
  damage: ['trouble', 'Hư hỏng'],
  scrap: ['trouble', 'Đã tiêu hủy'],
};
export const phaseOf = (status: string): Phase => STATUS[status]?.[0] ?? 'moving';
export const statusLabel = (status: string): string => STATUS[status]?.[1] ?? status;

/** GHN's dates; null and Go's zero date ("0001-01-01…") mean "not yet". */
export const ghnDate = (v: unknown): string | null => {
  const t = Date.parse(String(v ?? ''));
  return Number.isFinite(t) && t > 0 ? new Date(t).toISOString() : null;
};

// --- addresses -------------------------------------------------------------------------------------------------------------------

export interface GhnArea {
  _id: number;
  name: string;
  extension_names?: string[] | null;
  status?: number;
}

/** Lower case, one space, and the tone mark at the end of its syllable: "Hoà" and "Hòa" are the same name, "Hoa" is another. */
const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’'`´]/g, "'")
    .replace(/[\s\-–]+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => {
      const d = w.normalize('NFD');
      return d.replace(/[\u0300\u0301\u0303\u0309\u0323]/g, '') + (d.match(/[\u0300\u0301\u0303\u0309\u0323]/g) ?? []).join('');
    })
    .join(' ');
const provinceKey = (s: string) => key(s.replace(/^\s*(tp\.?|thành phố|tỉnh)\s*/i, ''));

/** The one area with this name; the name first, then GHN's other spellings. Two matches count as none. */
export function findArea(list: GhnArea[], name: string, toKey: (s: string) => string = key): GhnArea | undefined {
  const k = toKey(name);
  const live = list.filter((a) => (a.status ?? 1) === 1);
  for (const names of [(a: GhnArea) => [a.name], (a: GhnArea) => a.extension_names ?? []]) {
    const hit = live.filter((a) => names(a).some((n) => toKey(n) === k));
    if (hit.length) return hit.length === 1 ? hit[0] : undefined;
  }
  return undefined;
}
export const findProvince = (list: GhnArea[], code: string) => findArea(list, provinceName(code), provinceKey);

/** Every commune of the store's address form that GHN's list does not know. */
export async function missingAreas(provinces: GhnArea[], wards: (provinceId: number) => Promise<GhnArea[]>): Promise<{ checked: number; missing: string[] }> {
  let checked = 0;
  const missing: string[] = [];
  for (const [code, name] of VN_PROVINCES) {
    const p = findProvince(provinces, code);
    const list = p ? await wards(p._id) : [];
    for (const w of wardsOf(code)) {
      checked++;
      if (!findArea(list, w)) missing.push(`${w}, ${name}`);
    }
  }
  return { checked, missing };
}
