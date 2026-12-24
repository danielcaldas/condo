/** Promises made in a meeting: recording them, and what breaking one costs. */
import { MEETING, TASKS } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { Id, Task } from '../../contracts/types.ts';
import { dayOf, days } from '../../rules/time.ts';
import { addTask, removeTasks } from '../helpers.ts';
import { addAnger } from './anger.ts';

/**
 * A promise about an open task is to get it done. About a task that is gone it is to inspect the
 * building. A task has one promise at most, and promising it again wins no more time.
 */
export function makePromise(ctx: Ctx, buildingId: Id, taskId: Id): void {
  const { state } = ctx;
  const dueTick = state.tick + days(MEETING.promiseDueDays);
  if (!state.tasks.some(({ id }) => id === taskId)) {
    const inspection = addTask(ctx, { kind: 'inspection', buildingId, baseSeconds: TASKS.inspection.seconds, dueTick });
    state.promises.push({ buildingId, taskId: inspection.id, dueTick });
  } else if (!state.promises.some((promise) => promise.taskId === taskId)) {
    state.promises.push({ buildingId, taskId, dueTick });
  }
}

function breakPromise(ctx: Ctx, buildingId: Id, task: Task): void {
  const { state } = ctx;
  const building = state.buildings.find(({ id }) => id === buildingId)!;
  const { id: taskId, kind, issue } = task;
  // An inspection exists only for its promise, so it goes with it.
  if (kind === 'inspection') removeTasks(state, [taskId]);
  ctx.emit({ type: 'promiseBroken', buildingId });
  addAnger(ctx, building, { day: dayOf(state.tick), taskId, kind, issue, amount: MEETING.brokenPromiseAnger });
}

/**
 * For a tick, after core has had its chance to finish tasks in it. A promise whose task is gone is
 * kept, however the task went. One still waiting at its due tick is broken.
 */
export function settlePromises(ctx: Ctx): void {
  const { state } = ctx;
  for (const promise of state.promises) {
    const task = state.tasks.find(({ id }) => id === promise.taskId);
    if (task && state.tick < promise.dueTick) continue;
    state.promises = state.promises.filter((other) => other !== promise);
    if (task) breakPromise(ctx, promise.buildingId, task);
  }
}
