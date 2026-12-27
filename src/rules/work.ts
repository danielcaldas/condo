/** How people work on tasks: the player by their skills, a worker by their stars, levels and trait. */
import {
  ISSUES, PLAYER, SKILLS, SPECIALIZATION, STARS, type StarCount, TASKS, TRAITS, UPGRADES, type UpgradeLevel,
  WEEKENDS,
} from '../config/balance.ts';
import type { IssueType, Player, Task, Worker } from '../contracts/types.ts';
import { skillLevel } from './skills.ts';
import { dayOf, isOverdue, isWeekend, toTicks, weekdayOf } from './time.ts';

export type Doer = Worker | Player;

const isPlayer = (who: Doer): who is Player => 'skills' in who;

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

export function workTicks(task: Task, who: Doer, tick: number): number {
  const seconds = task.kind === 'bill' && isOverdue(task, tick) ? TASKS.bill.overdueSeconds : task.baseSeconds;
  const { department } = task;
  if (isPlayer(who)) {
    const factor = department ? SKILLS.levels[skillLevel(who.skills[department])].timeFactor : 1;
    return toTicks(seconds * factor);
  }

  const starsFactor = department ? STARS[who.stars[department] as StarCount].timeFactor : 1;
  const specialist = task.kind === 'issue' && task.issue !== null && isSpecialistFor(who, task.issue);
  const speed = UPGRADES.speed[who.speedLevel as UpgradeLevel].multiplier
    * (1 + (who.trait ? TRAITS[who.trait].speedBonus : 0))
    * (isImpaired(who, tick) ? WEEKENDS.speedFactor : 1);
  return toTicks(seconds * starsFactor * (specialist ? SPECIALIZATION.timeFactor : 1) / speed);
}

/** Chance that a repaired issue comes back. */
export function relapseChance(issue: IssueType, who: Doer, tick: number): number {
  if (isPlayer(who)) return SKILLS.levels[skillLevel(who.skills.maintenance)].returnChance;
  const impaired = isImpaired(who, tick);
  if (!impaired && isSpecialistFor(who, issue)) return SPECIALIZATION.returnChance;
  const stars = impaired ? Math.floor(who.stars.maintenance * WEEKENDS.starsFactor) : who.stars.maintenance;
  return STARS[stars as StarCount].returnChance;
}

/** Chance that a task succeeds first time. */
export function accuracyOf(who: Doer): number {
  if (isPlayer(who)) return PLAYER.accuracy;
  const bonus = who.trait ? TRAITS[who.trait].accuracyBonus : 0;
  return Math.min(1, UPGRADES.accuracy[who.accuracyLevel as UpgradeLevel].chance + bonus);
}
