import { defaultAllowed, vnCompliance } from './ai-transfer.js';
import { sourceUrl, companyName, COMPANY_PLACEHOLDER } from './license-info.js';
import { pushMode, relayUrl } from '../modules/app-push.js';
import { dataKeySource } from '../config.js';

/**
 * AI Funnel – startup check of a sellable instance (cloud mode, or PGHL_PRODUCTION=1): what is missing or wrong for selling in Vietnam
 * (research/compliance/bao-cao-tuan-thu-vn.md §4 Đợt 1). Pure: returns the problems; server/index.ts prints them loudly.
 */
export function sellableProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  const cloud = env.PGHL_CLOUD_MODE === '1';
  const production = cloud || env.PGHL_PRODUCTION === '1';
  if (!production) return [];
  const out: string[] = [];
  if (!cloud) out.push('PGHL_CLOUD_MODE=1 chưa bật: bản bán cho nhiều khách phải chạy chế độ cloud (cô lập tenant, admin cần khách cho phép mới vào được).');
  if (!sourceUrl(env)) out.push('PGHL_SOURCE_URL trống: AGPL-3.0 điều 13 bắt buộc đưa link mã nguồn đã sửa đổi cho người dùng (trang /license).');
  if (companyName(env) === COMPANY_PLACEHOLDER) out.push('PGHL_COMPANY_NAME trống: thông báo sửa đổi và bản quyền đang hiện "[TÊN CÔNG TY]".');
  const mode = pushMode(env);
  if (mode === 'relay' && /gohyperlevel\.com/i.test(relayUrl(env))) out.push('Push relay đang trỏ tới gohyperlevel.com (máy chủ nước ngoài của upstream): đặt PGHL_PUSH_MODE=off|own hoặc relay riêng.');
  if (defaultAllowed(env)) out.push('Đồng ý gửi dữ liệu cho AI nước ngoài đang MẶC ĐỊNH BẬT (PGHL_AI_CONSENT_DEFAULT=on?): bản bán phải mặc định tắt cho đến khi khách đồng ý.');
  const ks = dataKeySource(env);
  if (ks === 'data-dir') out.push('Khóa mã hóa dữ liệu (data.key) nằm trong thư mục dữ liệu cạnh pghl.db: ai lấy được thư mục data/ là giải mã được mọi bí mật. Đặt PGHL_DATA_KEY hoặc PGHL_DATA_KEY_FILE (ngoài data/) rồi xóa data/data.key.');
  if (ks === 'derived') out.push('Chưa có khóa mã hóa dữ liệu riêng (đang dẫn xuất từ data/secret): chạy `npm run rotate-secret` và đặt khóa qua PGHL_DATA_KEY hoặc PGHL_DATA_KEY_FILE (ngoài data/).');
  if (!vnCompliance(env)) out.push('Chế độ tuân thủ Việt Nam đang tắt (PGHL_VN_COMPLIANCE=0): bước đồng ý xử lý dữ liệu khi đăng ký không bắt buộc.');
  return out;
}

export function warnIfNotSellable(env: NodeJS.ProcessEnv = process.env, log: (s: string) => void = (s) => console.warn(s)) {
  const p = sellableProblems(env);
  if (!p.length) return;
  const bar = '!'.repeat(100);
  log(`${bar}\n[tuân thủ] Máy chủ chạy như bản bán nhưng còn ${p.length} vấn đề:\n${p.map((x) => `  - ${x}`).join('\n')}\n${bar}`);
}
