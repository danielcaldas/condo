/** Returning issues: a badly done repair brings the issue back some days later. */
import { RELAPSE_DELAY_DAYS } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { Id, Task } from '../../contracts/types.ts';
import { randomInt } from '../../rules/random.ts';
import { isIssue } from '../../rules/tasks.ts';
import { days } from '../../rules/time.ts';
import { relapseChance } from '../../rules/work.ts';
import { isIssueOpen, openIssue } from './issues.ts';

/** For a finished task. Only the task somebody worked on gets here, not those removed with it. */
export function scheduleRelapse(ctx: Ctx, task: Task, actorId: Id): void {
  const { state } = ctx;
  if (!isIssue(task)) return;
  const { issue, buildingId } = task;
  if (!state.buildings.some(({ id }) => id === buildingId)) return;
  const who = state.workers.find(({ id }) => id === actorId) ?? state.player;
  if (ctx.random() >= relapseChance(issue, who, state.tick)) return;
  const wait = randomInt(ctx.random, RELAPSE_DELAY_DAYS.min, RELAPSE_DELAY_DAYS.max);
  state.relapses.push({ buildingId: buildingId!, issue, dueTick: state.tick + days(wait) });
}

/** A due relapse is used up, whether or not it can still happen. */
export function arriveRelapses(ctx: Ctx): void {
  const { state } = ctx;
  const due = state.relapses.filter((relapse) => relapse.dueTick <= state.tick);
  if (due.length === 0) return;
  state.relapses = state.relapses.filter((relapse) => relapse.dueTick > state.tick);
  for (const { buildingId, issue } of due) {
    const building = state.buildings.find(({ id }) => id === buildingId);
    if (building && !isIssueOpen(state, buildingId, issue)) openIssue(ctx, building, issue);
  }
}
