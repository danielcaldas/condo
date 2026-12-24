/** Issues: creating them, and their random arrival. */
import { ISSUES, SEVERITIES, TASKS, TIME } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { Building, GameState, Id, IssueType, Task } from '../../contracts/types.ts';
import { issueWeights } from '../../rules/money.ts';
import { pickWeighted } from '../../rules/random.ts';
import { days } from '../../rules/time.ts';
import { addTask, districtTypeOfLot } from '../helpers.ts';

/** An inspection names an issue too, without being one. */
export function isIssue(task: Task): task is Task & { issue: IssueType } {
  return task.kind === 'issue' && task.issue !== null;
}

export function isIssueOpen(state: GameState, buildingId: Id, issue: IssueType): boolean {
  return state.tasks.some((task) => isIssue(task) && task.buildingId === buildingId && task.issue === issue);
}

/** Just the task: use openIssue unless the pump rule is already taken care of. */
export function addIssue(ctx: Ctx, building: Building, issue: IssueType, blockedBy: Id | null): Task {
  const { severity, seconds } = ISSUES[issue];
  return addTask(ctx, {
    kind: 'issue',
    buildingId: building.id,
    issue,
    baseSeconds: seconds,
    dueTick: ctx.state.tick + days(SEVERITIES[severity].dueDays),
    blockedBy,
  });
}

/**
 * Adds the issue's task. The caller checks that this type is not open in the building already.
 * With a pump, a power failure also cuts the water, unless that is off already. The water comes back
 * with whatever brings the power back: `blockedBy` if given, or else fixing the power.
 * Returns the tasks it added.
 */
export function openIssue(ctx: Ctx, building: Building, issue: IssueType, blockedBy: Id | null = null): Task[] {
  const task = addIssue(ctx, building, issue, blockedBy);
  if (issue !== 'powerFailure' || !building.features.includes('pump')) return [task];
  if (isIssueOpen(ctx.state, building.id, 'waterFailure')) return [task];
  return [task, addIssue(ctx, building, 'waterFailure', blockedBy ?? task.id)];
}

/** An independent chance per building and tick; what arrives is only worked out when it does. */
export function arriveIssues(ctx: Ctx): void {
  const { state } = ctx;
  const ticksPerWeek = TIME.daysPerWeek * TIME.ticksPerDay;
  for (const building of state.buildings) {
    if (ctx.random() >= TASKS.issue.perWeek[building.size] / ticksPerWeek) continue;
    const weights = issueWeights(building.features, districtTypeOfLot(state, building.lotId));
    const possible = (Object.entries(weights) as [IssueType, number][])
      .filter(([issue]) => !isIssueOpen(state, building.id, issue));
    if (possible.length === 0) continue;
    openIssue(ctx, building, pickWeighted(ctx.random, possible));
  }
}
