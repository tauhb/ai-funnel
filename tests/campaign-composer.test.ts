import { describe, expect, it } from 'vitest';
import { exclusionLine, fillSample, mergeToken, smsCount, tokenLabel, tokenize } from '../web/src/shell2/campaign-model';

describe('campaign composer: merge variables as chips', () => {
  it('splits text into pieces and variables and joins back to the stored text', () => {
    const text = 'Chào {{contact.first_name|bạn}},\n{{ location.name }} gửi {{contact.custom.hang}} {x}';
    const parts = tokenize(text);
    expect(parts.map((p) => ('text' in p ? p.text : p.token)).join('')).toBe(text);
    expect(parts.filter((p) => 'token' in p).map((p) => ('token' in p ? [p.path, p.fallback] : null))).toEqual([
      ['contact.first_name', 'bạn'],
      ['location.name', undefined],
      ['contact.custom.hang', undefined],
    ]);
  });

  it('labels chips in Vietnamese, custom fields by their label, unknown ones by their path', () => {
    expect(tokenLabel('contact.first_name', undefined)).toBe('Tên khách');
    expect(tokenLabel('contact.first_name', 'bạn')).toBe('Tên khách · bạn');
    expect(tokenLabel('contact.custom.hang', undefined, { hang: 'Hạng thành viên' })).toBe('Hạng thành viên');
    expect(tokenLabel('foo.bar', undefined)).toBe('foo.bar');
    expect(mergeToken('contact.first_name', 'bạn')).toBe('{{contact.first_name|bạn}}');
  });

  it('fills the sample person, falling back where a value is empty', () => {
    expect(fillSample('Chào {{contact.first_name|bạn}} – {{contact.custom.x|khách quý}} · {{location.name}}', { name: 'Hoa Sen' })).toBe('Chào Lan – khách quý · Hoa Sen');
    expect(fillSample('{{contact.name}}', undefined)).toBe('Nguyễn Thị Lan');
    expect(fillSample('{{location.name}}', { name: '<b>' }, { escape: true })).toBe('&lt;b&gt;');
  });
});

describe('campaign composer: SMS count', () => {
  it('counts GSM text 160 per message, then 153', () => {
    expect(smsCount('Hello')).toMatchObject({ chars: 5, segments: 1, unicode: false });
    expect(smsCount('a'.repeat(160)).segments).toBe(1);
    expect(smsCount('a'.repeat(161)).segments).toBe(2);
    expect(smsCount('€').chars).toBe(2);
  });

  it('counts Vietnamese with diacritics as Unicode: 70 per message, then 67', () => {
    expect(smsCount('Chào Lan').unicode).toBe(false); // à is in the GSM set
    const r = smsCount('Chúc mừng Lan');
    expect(r).toMatchObject({ unicode: true, segments: 1, perSegment: 70 });
    expect(smsCount('ạ'.repeat(70)).segments).toBe(1);
    expect(smsCount('ạ'.repeat(71))).toMatchObject({ segments: 2, perSegment: 67 });
    expect(smsCount('').segments).toBe(0);
  });
});

describe('campaign composer: who is left out', () => {
  it('explains exclusions in one line', () => {
    expect(exclusionLine({ total: 9, reachable: 6, no_consent: 1, bad_address: 1 }, 'email')).toBe('Trong 9 khách khớp bộ lọc, bỏ qua 1 chặn liên lạc hoặc thiếu email, 1 chưa đồng ý nhận, 1 địa chỉ không hợp lệ.');
    expect(exclusionLine({ total: 3, reachable: 3 }, 'sms')).toBe('Tất cả 3 khách khớp bộ lọc đều nhận được.');
    expect(exclusionLine({ total: 0, reachable: 0 }, 'sms')).toBe('Chưa có khách nào khớp bộ lọc.');
    expect(exclusionLine(undefined, 'sms')).toBe('');
  });
});
