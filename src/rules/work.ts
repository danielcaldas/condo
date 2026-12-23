/** How people work on tasks. A null worker means the player. */
import {
  ISSUES, PLAYER, SPECIALIZATION, STARS, type StarCount, TASKS, TRAITS, UPGRADES, type UpgradeLevel,
  WEEKENDS,
} from '../config/balance.ts';
import type { IssueType, Task, Worker } from '../contracts/types.ts';
import { dayOf, isOverdue, isWeekend, toTicks, weekdayOf } from './time.ts';

export function isOnDuty(worker: Worker, tick: number): boolean {
  if (worker.absentToday) return false;
  const day = dayOf(tick);
  if (!isWeekend(day)) return true;
  return weekdayOf(day) === WEEKENDS.weekdays.sat ? worker.weekend.sat : worker.weekend.sun;
}

/** True at the weekend for everyone whose trait does not spare them the penalties. */
function isImpaired(worker: Worker, tick: number): boolean {
  if (!isWeekend(dayOf(tick))) return false;
  return !(worker.trait && TRAITS[worker.trait].noWeekendPenalty);
}

function isSpecialistFor(worker: Worker, issue: IssueType): boolean {
  return worker.specialty !== null && worker.specialty === ISSUES[issue].specialty;
}

export function workTicks(task: Task, worker: Worker | null, tick: number): number {
  const seconds = task.kind === 'bill' && isOverdue(task, tick) ? TASKS.bill.overdueSeconds : task.baseSeconds;
  const stars = task.department && (worker ? worker.stars[task.department] : PLAYER.stars);
  const starsFactor = stars === null ? 1 : STARS[stars as StarCount].timeFactor;
  if (!worker) return toTicks(seconds * starsFactor);

  const specialist = task.kind === 'issue' && task.issue !== null && isSpecialistFor(worker, task.issue);
  const speed = UPGRADES.speed[worker.speedLevel as UpgradeLevel].multiplier
    * (1 + (worker.trait ? TRAITS[worker.trait].speedBonus : 0))
    * (isImpaired(worker, tick) ? WEEKENDS.speedFactor : 1);
  return toTicks(seconds * starsFactor * (specialist ? SPECIALIZATION.timeFactor : 1) / speed);
}

/** Chance that a repaired issue comes back. */
export function relapseChance(issue: IssueType, worker: Worker | null, tick: number): number {
  if (!worker) return STARS[PLAYER.stars].returnChance;
  const impaired = isImpaired(worker, tick);
  if (!impaired && isSpecialistFor(worker, issue)) return SPECIALIZATION.returnChance;
  const stars = impaired
    ? Math.floor(worker.stars.maintenance * WEEKENDS.starsFactor)
    : worker.stars.maintenance;
  return STARS[stars as StarCount].returnChance;
}

/** Chance that a task succeeds first time. */
export function accuracyOf(worker: Worker | null): number {
  if (!worker) return PLAYER.accuracy;
  const bonus = worker.trait ? TRAITS[worker.trait].accuracyBonus : 0;
  return Math.min(1, UPGRADES.accuracy[worker.accuracyLevel as UpgradeLevel].chance + bonus);
}
