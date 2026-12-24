/**
 * Weekend work: a standing switch per worker and day. A day is owed once, when it starts, or at once
 * if the worker is switched on during it. Payday pays what is owed.
 */
import { WEEKENDS } from '../../config/balance.ts';
import type { Command, CommandResult, Ctx } from '../../contracts/api.ts';
import type { GameState, Id, Worker } from '../../contracts/types.ts';
import { weekendDayCents } from '../../rules/money.ts';
import { dayOf, weekdayOf } from '../../rules/time.ts';
import { OK, rejected } from '../result.ts';

type WeekendDay = keyof Worker['weekend'];

const WEEKEND_DAYS = Object.keys(WEEKENDS.weekdays) as WeekendDay[];

/** The weekend day that `day` is, or undefined from Monday to Friday. */
function weekendDayOf(day: number): WeekendDay | undefined {
  const weekday = weekdayOf(day);
  return WEEKEND_DAYS.find((name) => WEEKENDS.weekdays[name] === weekday);
}

/** Owes today's pay if the worker is switched on for it. Call once per worker and day. */
export function chargeToday(state: GameState, worker: Worker): void {
  const today = weekendDayOf(dayOf(state.tick));
  if (today && worker.weekend[today]) state.overtimeCents += weekendDayCents(worker);
}

export function chargeWeekend(ctx: Ctx): void {
  for (const worker of ctx.state.workers) chargeToday(ctx.state, worker);
}

function callInWeekend(state: GameState, workerId: Id, day: WeekendDay, on: boolean): CommandResult {
  const worker = state.workers.find(({ id }) => id === workerId);
  if (!worker) return rejected('notFound');
  if (!WEEKEND_DAYS.includes(day)) return rejected('invalidValue');
  if (worker.weekend[day] === on) return OK;
  const underWay = weekendDayOf(dayOf(state.tick)) === day;
  if (underWay && !on) return rejected('notNow');
  worker.weekend[day] = on;
  if (underWay) chargeToday(state, worker);
  return OK;
}

export function weekendCommand({ state }: Ctx, command: Command): CommandResult | undefined {
  if (command.type !== 'callInWeekend') return undefined;
  return callInWeekend(state, command.workerId, command.day, command.on);
}
