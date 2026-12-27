import { VN_PROVINCES, wardsOf } from '../server/services/vn-divisions.js';

/** GHN as its documentation describes it (developer.ghn.vn), in memory: shops, provinces and communes, parcels, labels. */
export interface FakeParcel {
  order_code: string;
  client_order_code: string;
  status: string;
  cod_amount: number;
  cod_transfer_date: string | null;
  is_cod_transferred: boolean;
  updated_date: string;
  leadtime: string;
  body: any;
  fee: number;
}
export function fakeGhn(token: string) {
  const parcels = new Map<string, FakeParcel>();
  const calls: { path: string; body: any; url: string }[] = [];
  const state = { down: false, loseAnswer: false, skipWard: '' };
  let n = 0;
  const answer = (status: number, body: unknown) => ({ status, text: async () => JSON.stringify(body) });
  const ok = (data: unknown) => answer(200, { code: 200, message: 'Success', data });
  const no = (message: string, status = 400) => answer(status, { code: status, message, data: null });
  const fetch = async (url: string, init: any) => {
    const u = new URL(url);
    const path = u.pathname.replace('/shiip/public-api/', '');
    const body = init.body ? JSON.parse(init.body) : {};
    calls.push({ path, body, url });
    if (state.down) throw new Error('ECONNREFUSED');
    if (init.headers.Token !== token) return no('Token is not valid!', 401);
    const view = (p: FakeParcel) => ok({ ...p, body: undefined, fee: undefined });
    switch (path) {
      case 'v2/shop/all':
        return ok({ last_offset: 0, shops: [{ _id: 77, name: 'Kho Hà Nội', address: '1 Hàng Bài', status: 1 }, { _id: 78, name: 'Kho cũ', status: 2 }] });
      case 'v3/master-data/province/all':
        return ok(VN_PROVINCES.map(([code, name]) => ({ _id: 1_000_000 + Number(code), name: name.replace('TP. ', ''), extension_names: [], status: 1 })));
      case 'v3/master-data/ward/all-by-province-id': {
        const pid = Number(u.searchParams.get('province_id')) - 1_000_000;
        return ok(wardsOf(String(pid).padStart(2, '0')).filter((w) => w !== state.skipWard).map((w, i) => ({ _id: pid * 1000 + i, name: w.replace('Hòa', 'Hoà'), extension_names: [w.toLowerCase()], status: 1 })));
      }
      case 'v2/shipping-order/fee':
        return ok({ total: 22_000, service_fee: 20_000, insurance_fee: 2_000 });
      case 'v2/shipping-order/create': {
        if (!/^0\d{9}$/.test(body.to_phone)) return no('Số điện thoại không hợp lệ');
        let p = [...parcels.values()].find((x) => x.client_order_code === body.client_order_code);
        if (!p) {
          p = { order_code: `LTEST${++n}`, client_order_code: body.client_order_code, status: 'ready_to_pick', cod_amount: body.cod_amount, cod_transfer_date: null, is_cod_transferred: false, updated_date: new Date().toISOString(), leadtime: new Date(Date.now() + 2 * 864e5).toISOString(), body, fee: 22_000 };
          parcels.set(p.order_code, p);
        }
        if (state.loseAnswer) throw new Error('socket hang up');
        return ok({ order_code: p.order_code, total_fee: p.fee, expected_delivery_time: p.leadtime });
      }
      case 'v2/shipping-order/detail': {
        const p = parcels.get(u.searchParams.get('order_code')!);
        return p ? view(p) : no('Lỗi gọi API: corev2_tenant_order_detail - Đơn hàng không tồn tại');
      }
      case 'v2/shipping-order/detail-by-client-code': {
        const p = [...parcels.values()].find((x) => x.client_order_code === u.searchParams.get('client_order_code'));
        return p ? view(p) : no('Đơn hàng không tồn tại');
      }
      case 'v2/shipping-order/soc': {
        const p = parcels.get(u.searchParams.get('order_code')!)!;
        return ok({ order_code: p.order_code, detail: { main_service: p.fee, total: p.fee } });
      }
      case 'v2/switch-status/cancel': {
        const p = parcels.get(body.order_codes[0])!;
        const can = ['ready_to_pick', 'picking', 'cancel'].includes(p.status);
        const message = can ? 'OK' : `Không được phép cập nhật ${p.status} => cancel`;
        if (can) p.status = 'cancel';
        return ok([{ order_code: p.order_code, result: can, message }]);
      }
      case 'v2/a5/gen-token':
        return ok({ token: 'in-1' });
      default:
        return no(`unknown ${path}`, 404);
    }
  };
  /** The parcel moves on at GHN. */
  const move = (code: string, patch: Partial<FakeParcel>) => Object.assign(parcels.get(code)!, { updated_date: new Date().toISOString(), ...patch });
  return { fetch, parcels, calls, state, move };
}
