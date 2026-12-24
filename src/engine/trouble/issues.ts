/** Issues: creating them, and their random arrival. */
import { ISSUES, SEVERITIES, TASKS, TIME } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { Building, GameState, Id, IssueType } from '../../contracts/types.ts';
import { issueWeights } from '../../rules/money.ts';
import { pickWeighted } from '../../rules/random.ts';
import { days } from '../../rules/time.ts';
import { addTask, districtTypeOfLot } from '../helpers.ts';

export function isIssueOpen(state: GameState, buildingId: Id, issue: IssueType): boolean {
  return state.tasks.some((task) => task.buildingId === buildingId && task.issue === issue);
}

/** Adds the issue's task. The caller checks that this type is not open in the building already. */
export function openIssue(ctx: Ctx, building: Building, issue: IssueType): void {
  const { severity, seconds } = ISSUES[issue];
  addTask(ctx, {
    kind: 'issue',
    buildingId: building.id,
    issue,
    baseSeconds: seconds,
    dueTick: ctx.state.tick + days(SEVERITIES[severity].dueDays),
  });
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
