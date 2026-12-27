/** The language of the server's texts, apart from the dictionaries: core/time.ts is also part of the web bundle (no `process` there). */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;
export const serverLang = (): string => ((env?.VITEST ? env.PGHL_SERVER_LANG : '') || 'vi').trim().toLowerCase();
export const viActive = () => serverLang() === 'vi';
