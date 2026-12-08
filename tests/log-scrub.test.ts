import { afterEach, describe, expect, it, vi } from 'vitest';
import { logError, scrub, scrubError } from '../server/core/log-scrub.js';

/** AI Funnel #16: error logs carry no e-mails, VN phone numbers, tokens/keys or passwords. */
describe('log scrubber', () => {
  afterEach(() => vi.restoreAllMocks());

  it('redacts personal data and secrets', () => {
    const s = scrub(
      'send to anna.nguyen@example.vn failed; phone 0912 345 678, +84 912345678, 84987654321; ' +
        'Authorization: Bearer abcdefghijklmnopqrstuvwxyz123456; password=hunter2!; {"api_key":"k-123456"}; ' +
        'stripe sk_' + 'live_51HxYzAbCdEfGh; openai sk-proj_ABCDEFGHIJKLMNOPQRST; jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig_nature-1',
    );
    for (const leak of ['anna.nguyen', '0912 345 678', '912345678', '84987654321', 'abcdefghijklmnopqrstuvwxyz123456', 'hunter2', 'k-123456', 'sk_live_51', 'sk-proj_', 'eyJhbGci']) expect(s, leak).not.toContain(leak);
    expect(s).toContain('[email]');
    expect(s).toContain('[sđt]');
  });

  it('keeps stack traces, dates and ordinary numbers readable', () => {
    const text = 'Error: boom\n    at handle (/srv/app/server/core/app.ts:546:13)\n    at 2026-12-08T10:11:12.000Z, status 500, 3 rows, id lUenyTumxXUdcxSl';
    expect(scrub(text)).toBe(text);
  });

  it('scrubs whole errors and console output', () => {
    const e = new Error('SMTP 550 for bao@cong-ty.vn (token=abc123secret)');
    expect(scrubError(e)).not.toMatch(/bao@|abc123secret/);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    logError('[request x]', e);
    expect(spy.mock.calls[0].join(' ')).not.toMatch(/bao@cong-ty|abc123secret/);
    expect(spy.mock.calls[0][0]).toBe('[request x]');
  });
});
