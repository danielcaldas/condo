import { describe, expect, it } from 'vitest';
import { dayOf, days, isClockRunning, isOverdue, isWeekend, toTicks, weekdayOf } from './time.ts';

describe('dayOf', () => {
  it('counts 0-based days of 300 ticks', () => {
    expect([0, 299, 300, 599, 600, 2100].map(dayOf)).toEqual([0, 0, 1, 1, 2, 7]);
  });
});

describe('weekdayOf', () => {
  it('starts on a Monday (0) and repeats every 7 days', () => {
    expect([0, 1, 4, 5, 6, 7, 13, 14].map(weekdayOf)).toEqual([0, 1, 4, 5, 6, 0, 6, 0]);
  });
});

describe('isWeekend', () => {
  it('is true on Saturdays and Sundays only', () => {
    const weekend = Array.from({ length: 15 }, (_, day) => day).filter(isWeekend);
    expect(weekend).toEqual([5, 6, 12, 13]);
  });
});

describe('days', () => {
  it('gives the length of a number of days in ticks', () => {
    expect(days(0)).toBe(0);
    expect(days(1)).toBe(300);
    expect(days(7)).toBe(2100);
  });
});

describe('toTicks', () => {
  it('runs 10 ticks per second', () => {
    expect(toTicks(5)).toBe(50);
    expect(toTicks(30)).toBe(300);
  });

  it('rounds to the nearest whole tick', () => {
    expect(toTicks(5.12)).toBe(51);
    expect(toTicks(7.27)).toBe(73);
  });

  it('takes at least 1 tick when there is any work', () => {
    expect(toTicks(0.01)).toBe(1);
  });

  it('takes no time when there is no work', () => {
    expect(toTicks(0)).toBe(0);
  });
});

describe('isOverdue', () => {
  it('is overdue from the due tick on', () => {
    const task = { dueTick: 600 };
    expect(isOverdue(task, 599)).toBe(false);
    expect(isOverdue(task, 600)).toBe(true);
    expect(isOverdue(task, 601)).toBe(true);
  });
});

describe('isClockRunning', () => {
  const running = { phase: 'running', paused: false, meeting: null } as const;
  const meeting = { buildingId: 'building-1', complaints: [], current: 0, score: 0 };

  it('is true in a running game', () => {
    expect(isClockRunning(running)).toBe(true);
  });

  it.each([
    ['before the first shop', { phase: 'choosingShop' }],
    ['after the end', { phase: 'gameOver' }],
    ['while paused', { paused: true }],
    ['in a meeting', { meeting }],
  ] as const)('is false %s', (_, change) => {
    expect(isClockRunning({ ...running, ...change })).toBe(false);
  });
});
