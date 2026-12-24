/** Supplies cut for unpaid bills. */
import { TASKS } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { IssueType, Task } from '../../contracts/types.ts';
import { days } from '../../rules/time.ts';
import { isIssueOpen, openIssue } from './issues.ts';

const OUTAGES: Record<NonNullable<Task['utility']>, IssueType> = {
  power: 'powerFailure',
  water: 'waterFailure',
};

/**
 * For the start of a day. An outage blocked by a bill cannot be fixed, so it stays open until the
 * bill is paid: that alone keeps it to one per bill. If the outage is open for another reason and
 * gets fixed, the supply is cut here the next day.
 */
export function cutUnpaidSupplies(ctx: Ctx): void {
  const { state } = ctx;
  const cutBefore = state.tick - days(TASKS.bill.cutAfterDaysOverdue);
  // Most overdue bills have cut their supply already; this spares them a search through every task.
  const openBefore = new Set(state.tasks.filter((task) => task.issue).map((task) => `${task.buildingId} ${task.issue}`));
  for (const bill of state.tasks.filter((task) => task.kind === 'bill' && task.dueTick <= cutBefore)) {
    const { utility, buildingId } = bill;
    if (!utility || openBefore.has(`${buildingId} ${OUTAGES[utility]}`)) continue;
    const building = state.buildings.find(({ id }) => id === buildingId);
    // Asked again, because this loop opens outages itself.
    if (!building || isIssueOpen(state, building.id, OUTAGES[utility])) continue;
    openIssue(ctx, building, OUTAGES[utility], bill.id);
    ctx.emit({ type: 'utilityCut', buildingId: building.id, utility });
  }
}
