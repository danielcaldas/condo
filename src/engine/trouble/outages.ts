/** Supplies that are off: cut for unpaid bills, or water that has no power to pump it. */
import { TASKS } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { IssueType, Task } from '../../contracts/types.ts';
import { isIssue } from '../../rules/tasks.ts';
import { days } from '../../rules/time.ts';
import { addIssue, openIssue } from './issues.ts';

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
  const key = (task: Task) => `${task.buildingId} ${task.issue}`;
  const open = new Set(state.tasks.filter(isIssue).map(key));
  for (const bill of state.tasks.filter((task) => task.kind === 'bill' && task.dueTick <= cutBefore)) {
    const { utility, buildingId } = bill;
    if (!utility || open.has(`${buildingId} ${OUTAGES[utility]}`)) continue;
    const building = state.buildings.find(({ id }) => id === buildingId);
    if (!building) continue;
    for (const added of openIssue(ctx, building, OUTAGES[utility], bill.id)) open.add(key(added));
    ctx.emit({ type: 'utilityCut', buildingId: building.id, utility });
  }
}

/**
 * For the start of a day, after the bill cuts. With a pump there is no water without power, but the
 * water may be back: repaired during the power cut, or its own bill paid. It goes off again until
 * the power failure is gone. No utilityCut, as no bill of its own is behind it.
 */
export function cutWaterWherePowerIsOff(ctx: Ctx): void {
  const issues = ctx.state.tasks.filter(isIssue);
  const dry = new Set(issues.filter((task) => task.issue === 'waterFailure').map((task) => task.buildingId));
  for (const power of issues) {
    if (power.issue !== 'powerFailure' || dry.has(power.buildingId)) continue;
    const building = ctx.state.buildings.find(({ id }) => id === power.buildingId);
    if (building?.features.includes('pump')) addIssue(ctx, building, 'waterFailure', power.id);
  }
}
