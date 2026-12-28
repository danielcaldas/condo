/** What the end of the week will bring, at what the company holds today. */
import { TIME, WEEKENDS } from '../../config/balance.ts';
import type { GameState } from '../../contracts/types.ts';
import { weekSums } from '../../engine/business/payday.ts';
import { weekendDayCents } from '../../rules/money.ts';
import { dayOf, weekdayOf } from '../../rules/time.ts';

/** The first week is 1. */
export const weekOf = (tick: number): number => Math.floor(dayOf(tick) / TIME.daysPerWeek) + 1;

export function weekAhead(state: GameState) {
  const { workers, weekCommissionCents: commissions, overtimeCents: owed, cashCents } = state;
  const { fees, wages, rent, due, profitCents } = weekSums(state);
  // A weekend day is owed once it starts. The days still to come are already decided by the switches.
  const today = weekdayOf(dayOf(state.tick));
  const planned = workers.reduce((sum, worker) => sum + weekendDayCents(worker)
    * Number(worker.weekend.sat && WEEKENDS.weekdays.sat > today)
    + weekendDayCents(worker) * Number(worker.weekend.sun && WEEKENDS.weekdays.sun > today), 0);
  return {
    fees, commissions, wages, owed, planned, rent,
    profit: profitCents - planned,
    cashAfter: cashCents + due - planned,
  };
}
