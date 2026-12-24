import { type CopyKey, nameAt, t } from '../copy/index.ts';
import { buildingNames } from '../copy/names.ts';
import type { Building, Task } from '../contracts/types.ts';
import { REPUTATION } from '../config/balance.ts';
import { dayOf, isOverdue, weekdayOf } from '../rules/time.ts';

const longDay = new Intl.DateTimeFormat('pt-PT', { weekday: 'long', timeZone: 'UTC' });
const narrowDay = new Intl.DateTimeFormat('pt-PT', { weekday: 'narrow', timeZone: 'UTC' });
/** 1 January 2024 was a Monday, like day 0 of the game. */
const dateOf = (day: number) => new Date(Date.UTC(2024, 0, 1 + weekdayOf(day)));

export const weekdayName = (day: number): string => longDay.format(dateOf(day));
export const weekdayLetter = (day: number): string => narrowDay.format(dateOf(day));

export const buildingName = (building: Pick<Building, 'nameIndex'>): string =>
  nameAt(buildingNames, building.nameIndex);

/** For a name that comes in the middle of a sentence. */
export const midSentence = (name: string): string => name.charAt(0).toLowerCase() + name.slice(1);

export function taskName(task: Pick<Task, 'kind' | 'issue'> & Partial<Pick<Task, 'utility'>>): string {
  if (task.kind === 'bill' && task.utility) return t(`ui.task.bill.${task.utility}`);
  const key: CopyKey = task.issue ? `ui.issue.${task.issue}` : `ui.task.${task.kind}`;
  return t(key);
}

export function dueText(task: Pick<Task, 'dueTick'>, tick: number): string {
  if (isOverdue(task, tick)) return t('ui.due.late');
  // Due at the very start of a day means the day before is the last one.
  const left = dayOf(task.dueTick - 1) - dayOf(tick);
  if (left === 0) return t('ui.due.today');
  return left === 1 ? t('ui.due.tomorrow') : t('ui.due.days', { days: left });
}

/** Calm below 30, as in the reputation rule; a meeting looms from 70. */
export function angerTone(anger: number): 'good' | 'warning' | 'bad' {
  if (anger < REPUTATION.calmAngerBelow) return 'good';
  return anger < 70 ? 'warning' : 'bad';
}
