// The tasks that appear by routine: bills, cleanings, emails and major repairs.
import { TASKS, TIME } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { Building, Id, Task } from '../../contracts/types.ts';
import { days, weekdayOf } from '../../rules/time.ts';
import { addTask } from '../helpers.ts';

type Routine = 'bill' | 'email' | 'cleaning' | 'majorRepair';

function add(
  ctx: Ctx, building: Building, kind: Routine, baseSeconds: number, utility: Task['utility'] = null,
): void {
  const dueTick = ctx.state.tick + days(TASKS[kind].dueDays);
  addTask(ctx, { kind, baseSeconds, dueTick, buildingId: building.id, utility });
}

/** The number at the end of an id, which spreads the buildings over the days of a period. */
const numberOf = (id: Id): number => Number(id.slice(id.lastIndexOf('-') + 1));

/** What this day brings to every building. Call it from dayStart. */
export function dailyTasks(ctx: Ctx, day: number): void {
  const { bill, cleaning, majorRepair } = TASKS;
  const weekday = weekdayOf(day);
  const billDay = weekday === bill.weekday;
  const cleaningDay = (cleaning.weekdays as readonly number[]).includes(weekday);

  for (const building of ctx.state.buildings) {
    if (billDay) {
      for (let i = 0; i < bill.perWeek[building.size]; i += 1) {
        add(ctx, building, 'bill', bill.seconds, bill.utilities[i] ?? null);
      }
    }
    if (cleaningDay) add(ctx, building, 'cleaning', cleaning.seconds[building.size]);
    const drawDay = day % majorRepair.periodDays === numberOf(building.id) % majorRepair.periodDays;
    if (drawDay && ctx.random() < majorRepair.chancePerPeriod) {
      add(ctx, building, 'majorRepair', majorRepair.seconds);
    }
  }
}

/** One tick of emails: each building has its own chance, so that a week brings its average. */
export function emailArrivals(ctx: Ctx): void {
  const ticksPerWeek = TIME.ticksPerDay * TIME.daysPerWeek;
  for (const building of ctx.state.buildings) {
    if (ctx.random() < TASKS.email.perWeek[building.size] / ticksPerWeek) {
      add(ctx, building, 'email', TASKS.email.seconds);
    }
  }
}
