/**
 * Money that moves by itself: major repair commissions when the task is done, and everything else at
 * the end of the week, with the reputation that calm buildings bring.
 */
import { REPUTATION, SELLING, SHOPS, TASKS } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { GameState, Task } from '../../contracts/types.ts';
import { weeklyWageCents } from '../../rules/money.ts';
import { stopActor } from '../helpers.ts';

/** Paid into cash at once, and counted in this week's profit. Nothing for a building that has gone. */
export function payCommission({ state }: Ctx, task: Task): void {
  if (task.kind !== 'majorRepair') return;
  const building = state.buildings.find(({ id }) => id === task.buildingId);
  if (!building) return;
  const cents = TASKS.majorRepair.commissionCents[building.size];
  state.cashCents += cents;
  state.weekCommissionCents += cents;
}

/** Workers are not owed once cash is negative: they all leave, with their upgrades. */
function quitIfBroke({ state, emit }: Ctx): void {
  const count = state.workers.length;
  if (state.cashCents >= 0 || count === 0) return;
  for (const worker of state.workers) stopActor(state, worker);
  state.workers = [];
  emit({ type: 'workersQuit', count });
}

/** What payday would settle now. The finances window shows the same sum ahead of Sunday. */
export function weekSums(state: GameState) {
  const fees = state.buildings.reduce((sum, building) => sum + building.weeklyFeeCents, 0);
  const wages = state.workers.reduce((sum, worker) => sum + weeklyWageCents(worker), 0);
  const rent = state.shops.length * SHOPS.weeklyRentCents;
  // Commissions are in cash already.
  const due = fees - wages - state.overtimeCents - rent;
  return { fees, wages, rent, due, profitCents: due + state.weekCommissionCents };
}

/**
 * Settles the week that has ended, in whole weeks: whatever is held, employed or rented now counts,
 * however long it has been.
 */
export function payday(ctx: Ctx): void {
  const { state } = ctx;
  const { due, profitCents } = weekSums(state);

  state.cashCents += due;
  state.weeklyProfitCents = [...state.weeklyProfitCents, profitCents].slice(-SELLING.averageWeeks);
  state.overtimeCents = 0;
  state.weekCommissionCents = 0;
  ctx.emit({ type: 'payday', profitCents });

  const calm = state.buildings.filter((building) => building.anger < REPUTATION.calmAngerBelow).length;
  state.reputation = Math.min(REPUTATION.max, state.reputation + calm * REPUTATION.gainPerCalmBuildingPerWeek);
  quitIfBroke(ctx);
}
