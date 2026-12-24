/** What the end of the week will bring, at what the company holds today. */
import { SHOPS, WEEKENDS } from '../../config/balance.ts';
import type { GameState } from '../../contracts/types.ts';
import { weekendDayCents, weeklyWageCents } from '../../rules/money.ts';
import { dayOf, weekdayOf } from '../../rules/time.ts';

export function weekAhead(state: GameState) {
  const { buildings, workers, shops, weekCommissionCents: commissions, overtimeCents: owed, cashCents } = state;
  const fees = buildings.reduce((sum, { weeklyFeeCents }) => sum + weeklyFeeCents, 0);
  const wages = workers.reduce((sum, worker) => sum + weeklyWageCents(worker), 0);
  const rent = shops.length * SHOPS.weeklyRentCents;
  // A weekend day is owed once it starts. The days still to come are already decided by the switches.
  const today = weekdayOf(dayOf(state.tick));
  const planned = workers.reduce((sum, worker) => sum + weekendDayCents(worker)
    * Number(worker.weekend.sat && WEEKENDS.weekdays.sat > today)
    + weekendDayCents(worker) * Number(worker.weekend.sun && WEEKENDS.weekdays.sun > today), 0);
  const due = fees - wages - owed - planned - rent;
  return {
    fees, commissions, wages, owed, planned, rent,
    profit: due + commissions,
    // Commissions are in cash already.
    cashAfter: cashCents + due,
  };
}
