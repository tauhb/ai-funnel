/**
 * AI Funnel (#13, research/compliance/bao-cao-tuan-thu-vn.md): in production (cloud mode or PGHL_PRODUCTION=1) Cognee holds the
 * data of many customers. Without access control on the Cognee server (ENABLE_BACKEND_ACCESS_CONTROL=true) every dataset is
 * readable with the one agency login – tenant isolation would end at Cognee. So in production Cognee is only used when
 * - the operator confirms access control on the Cognee server: PGHL_COGNEE_ACCESS_CONTROL=1, or
 * - the sub-account has its own Cognee login (per-tenant credentials, cognee_accounts).
 */
export const isProduction = (env: NodeJS.ProcessEnv = process.env) => env.PGHL_CLOUD_MODE === '1' || env.PGHL_PRODUCTION === '1';

/** Null when Cognee may be used with the agency login; otherwise the reason (Vietnamese, for the log). */
export function cogneeGuard(env: NodeJS.ProcessEnv = process.env): string | null {
  if (!isProduction(env) || env.PGHL_COGNEE_ACCESS_CONTROL === '1') return null;
  return 'Cognee bị chặn trong production: chưa xác nhận kiểm soát truy cập. Bật ENABLE_BACKEND_ACCESS_CONTROL=true trên máy chủ Cognee rồi đặt PGHL_COGNEE_ACCESS_CONTROL=1, hoặc cấu hình tài khoản Cognee riêng cho từng sub-account.';
}

let logged = false;
/** Whether a sub-account may use Cognee; logs the reason once per process when it may not. */
export function cogneeAllowed(hasOwnLogin: boolean, env: NodeJS.ProcessEnv = process.env, log: (s: string) => void = (s) => console.warn(s)): boolean {
  if (hasOwnLogin) return true;
  const why = cogneeGuard(env);
  if (!why) return true;
  if (!logged) log(`[cognee] ${why}`);
  logged = true;
  return false;
}
