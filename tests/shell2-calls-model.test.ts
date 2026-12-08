import { describe, expect, it } from 'vitest';
import { duration, keepRow, lengthOf, listTime, perDay, rankBy, routeWord, statusWord, tabQuery, talkText, viewOf } from '../web/src/shell2/calls-model';

const NOW = new Date('2026-12-07T10:00:00');

describe('call log helpers (shell v2)', () => {
  it('addresses: log by default, small views and the tools behind them', () => {
    expect(viewOf(undefined)).toEqual({ view: 'log' });
    expect(viewOf('log')).toEqual({ view: 'log' });
    expect(viewOf('stats')).toEqual({ view: 'stats' });
    expect(viewOf('numbers')).toEqual({ view: 'setup', setup: 'numbers' });
    expect(viewOf('ivr')).toEqual({ view: 'setup', setup: 'ivr' });
    expect(viewOf('settings')).toEqual({ view: 'setup', setup: 'settings' });
    expect(viewOf('dialer')).toEqual({ view: 'dialer' });
    expect(viewOf('intel')).toEqual({ view: 'intel' });
  });

  it('tabs ask the classic API; "Có ghi âm" keeps only calls with a recording', () => {
    expect(tabQuery('missed')).toEqual({ status: 'missed,voicemail', direction: 'in' });
    expect(tabQuery('out')).toEqual({ direction: 'out' });
    expect(tabQuery('all')).toEqual({});
    expect(keepRow('recorded', { has_recording: false })).toBe(false);
    expect(keepRow('recorded', { has_recording: true })).toBe(true);
    expect(keepRow('all', {})).toBe(true);
  });

  it('words and lengths', () => {
    expect(statusWord('missed')).toEqual(['Gọi nhỡ', 'bad']);
    expect(statusWord('completed')[0]).toBe('Đã nghe');
    expect(statusWord('weird')).toEqual(['weird', 'off']);
    expect(duration(412)).toBe('6:52');
    expect(duration(3725)).toBe('1:02:05');
    expect(lengthOf({ answered: 1, status: 'completed', duration: 65 })).toBe('1:05');
    expect(lengthOf({ answered: 0, status: 'voicemail', recording_duration: 21 })).toBe('0:21');
    expect(lengthOf({ answered: 0, status: 'missed' })).toBe('');
    expect(routeWord({ route_kind: 'ai' })).toBe('Lễ tân AI');
    expect(routeWord({ route_kind: 'ivr', route_path: 'Menu chính › 1' })).toBe('Menu chính › 1');
    expect(routeWord({ route_kind: 'default' })).toBe('');
    expect(talkText(2580)).toBe('43 phút');
    expect(talkText(5400)).toBe('1:30 giờ');
  });

  it('list time: hh:mm today, "Hôm qua", else dd/mm', () => {
    expect(listTime('2026-12-07T09:59:00', NOW)).toBe('09:59');
    expect(listTime('2026-12-06T20:00:00', NOW)).toBe('Hôm qua');
    expect(listTime('2026-12-01T08:00:00', NOW)).toBe('01/12');
  });

  it('calls per day and rankings', () => {
    const calls = [
      { started_at: '2026-12-07T08:00:00', status: 'missed', attr_source: 'facebook' },
      { started_at: '2026-12-07T09:00:00', status: 'completed', attr_source: 'facebook' },
      { started_at: '2026-12-05T09:00:00', status: 'completed', attr_source: 'google' },
      { started_at: '2026-10-01T09:00:00', status: 'completed', attr_source: '' },
    ];
    const d = perDay(calls, 3, undefined, NOW);
    expect(d.keys).toEqual(['2026-12-05', '2026-12-06', '2026-12-07']);
    expect(d.values).toEqual([1, 0, 2]);
    expect(perDay(calls, 3, (c) => c.status === 'missed', NOW).values).toEqual([0, 0, 1]);
    expect(rankBy(calls, (c) => c.attr_source)).toEqual([
      { label: 'facebook', n: 2 },
      { label: 'google', n: 1 },
    ]);
  });
});
