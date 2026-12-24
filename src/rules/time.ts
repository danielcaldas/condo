/** Days are 0-based, and day 0 is a Monday. Only the UI shows it as day 1. */
import { TIME, WEEKENDS } from '../config/balance.ts';
import type { GameState, Task } from '../contracts/types.ts';

export function dayOf(tick: number): number {
  return Math.floor(tick / TIME.ticksPerDay);
}

/** 0 is Monday, 6 is Sunday. */
export function weekdayOf(day: number): number {
  return (day + TIME.firstWeekday) % TIME.daysPerWeek;
}

export function isWeekend(day: number): boolean {
  const weekday = weekdayOf(day);
  return weekday === WEEKENDS.weekdays.sat || weekday === WEEKENDS.weekdays.sun;
}

/** The length of this many days, in ticks. */
export function days(count: number): number {
  return count * TIME.ticksPerDay;
}

/** Whole ticks: at least 1 when there is any work. */
export function toTicks(seconds: number): number {
  if (seconds <= 0) return 0;
  return Math.max(1, Math.round(seconds * TIME.ticksPerSecond));
}

export function isOverdue(task: Pick<Task, 'dueTick'>, tick: number): boolean {
  return tick >= task.dueTick;
}

/** Not before the first shop, while paused, in a meeting or after the end. The player can only act while it runs. */
export function isClockRunning({ phase, paused, meeting }: Pick<GameState, 'phase' | 'paused' | 'meeting'>): boolean {
  return phase === 'running' && !paused && !meeting;
}
