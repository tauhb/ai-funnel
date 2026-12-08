import { describe, expect, it } from 'vitest';
import { assigneeMark, filterCount, listTime, nextAppointment, openDeal, sourceText, type InboxFilterState } from '../web/src/shell2/inbox-model';

const NOW = new Date('2026-12-06T10:00:00');
const BASE: InboxFilterState = { view: 'open', filter: 'all', channel: '', mailbox: '', tag: '', pipeline_id: '', stage_id: '', owner: '' };

describe('inbox helpers (shell v2)', () => {
  it('list time: hh:mm today, "Hôm qua", else dd/mm', () => {
    expect(listTime('2026-12-06T09:12:00', NOW)).toBe('09:12');
    expect(listTime('2026-12-05T22:40:00', NOW)).toBe('Hôm qua');
    expect(listTime('2026-11-28T08:00:00', NOW)).toBe('28/11');
    expect(listTime(null, NOW)).toBe('');
  });

  it('the "Lọc" button counts what narrows the list, not the default view', () => {
    expect(filterCount(BASE, 'open')).toBe(0);
    expect(filterCount({ ...BASE, view: 'mine' }, 'open')).toBe(1);
    expect(filterCount({ ...BASE, filter: 'unread', channel: 'sms', tag: 'vip' }, 'open')).toBe(3);
    // the stage only refines the pipeline
    expect(filterCount({ ...BASE, pipeline_id: 'p', stage_id: 's' }, 'open')).toBe(1);
  });

  it('message sources read in Vietnamese, the obvious ones not at all', () => {
    expect(sourceText('eingehend')).toBe('');
    expect(sourceText('manuell')).toBe('');
    expect(sourceText('Terminbestätigung')).toBe('Xác nhận lịch hẹn');
    expect(sourceText('Terminerinnerung')).toBe('Nhắc lịch hẹn');
    expect(sourceText('Zapier')).toBe('Zapier');
  });

  it('customer panel: next appointment and the biggest open deal', () => {
    const appts = [
      { start_at: '2026-12-05T09:00:00', status: 'confirmed' },
      { start_at: '2026-12-09T09:00:00', status: 'confirmed' },
      { start_at: '2026-12-07T09:00:00', status: 'cancelled' },
      { start_at: '2026-12-08T15:00:00', status: 'confirmed' },
    ];
    expect(nextAppointment(appts, NOW)?.start_at).toBe('2026-12-08T15:00:00');
    expect(nextAppointment([], NOW)).toBeNull();
    expect(openDeal([{ status: 'won', value: 9 }, { status: 'open', value: 2 }, { status: 'open', value: 5 }])?.value).toBe(5);
    expect(openDeal(undefined)).toBeNull();
  });

  it('assignee mark is the given name, which Vietnamese names put last', () => {
    expect(assigneeMark('Nguyễn Thu Hà')).toBe('H');
    expect(assigneeMark('Lê Hoàng Nam')).toBe('N');
    expect(assigneeMark('')).toBe('');
  });
});
