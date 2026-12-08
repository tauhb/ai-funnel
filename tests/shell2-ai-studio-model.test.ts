import { describe, expect, it } from 'vitest';
import { EXAMPLES, nameFromPrompt, took, usd, when } from '../web/src/shell2/ai-studio-model';

/** AI Studio in shell v2 (web/src/shell2/AiStudioHome.tsx): the pure helpers of the home and the chat. */
describe('ai-studio model', () => {
  it('names a project from its prompt', () => {
    expect(nameFromPrompt('Làm landing page cho khóa học yoga: có lịch học')).toBe('Landing page cho khóa học yoga');
    expect(nameFromPrompt('tạo cho em một trang đặt lịch spa. Có giá')).toBe('Trang đặt lịch spa');
    expect(nameFromPrompt('   ')).toBe('Dự án mới');
    const long = nameFromPrompt('Làm trang giới thiệu sự kiện offline thật dài với rất nhiều chữ để thử cắt tên cho gọn gàng hơn nữa');
    expect(long.length).toBeLessThanOrEqual(61);
    expect(long.endsWith('…')).toBe(true);
    for (const e of EXAMPLES) expect(nameFromPrompt(e.prompt).length).toBeGreaterThan(3);
  });
  it('formats cost, time and dates', () => {
    expect(usd(0.0929)).toBe('$0,09');
    expect(usd(0.0045)).toBe('$0,0045');
    expect(usd(20)).toBe('$20,00');
    expect(took(11000)).toBe('11 giây');
    expect(took(125000)).toBe('2 phút 5 giây');
    const now = new Date(2026, 11, 6, 15, 0);
    expect(when(new Date(2026, 11, 6, 9, 5).toISOString(), now)).toBe('Hôm nay 09:05');
    expect(when(new Date(2026, 11, 5, 20, 0).toISOString(), now)).toBe('Hôm qua 20:00');
    expect(when(new Date(2026, 10, 30, 8, 0).toISOString(), now)).toBe('30/11');
  });
});
