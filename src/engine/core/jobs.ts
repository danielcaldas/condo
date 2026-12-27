// Doing a task: going to its place, working on it and finishing it.
import type { Ctx } from '../../contracts/api.ts';
import type { Actor, GameState, Job, Task, Tile } from '../../contracts/types.ts';
import { accuracyOf, workTicks } from '../../rules/work.ts';
import { lotById, stopActor } from '../helpers.ts';
import { nearestShopAccess, routeTo, travelTicks } from './routes.ts';

/** The worker behind this actor, or undefined for the player. */
function workerOf(state: GameState, actor: Actor) {
  return state.workers.find(({ id }) => id === actor.id);
}

/** Paperwork is done at the nearest shop, everything else at the building. */
function placeOf(state: GameState, actor: Actor, task: Task): Tile {
  if (task.place === 'shop') return nearestShopAccess(state, actor.pos)!;
  const building = state.buildings.find(({ id }) => id === task.buildingId)!;
  return lotById(state, building.lotId).access;
}

/** `now` is the time work starts, which fixes how long it takes. */
function startWork(ctx: Ctx, actor: Actor, task: Task, now: number): void {
  const totalTicks = workTicks(task, workerOf(ctx.state, actor) ?? ctx.state.player, now);
  actor.job = { taskId: task.id, phase: 'work', elapsedTicks: 0, totalTicks, attempt: 1 };
  // Nothing to do there (a meeting): arriving completes it.
  if (totalTicks === 0) ctx.completeTask(task, actor.id);
}

/**
 * Drops whatever the actor is doing and sends them to the task, which must be free for them to take.
 * Call it from a command or from lateTick, where `state.tick` is the present.
 */
export function startJob(ctx: Ctx, actor: Actor, task: Task): void {
  const { state } = ctx;
  stopActor(state, actor);
  task.assignee = actor.id;

  const route = routeTo(state, actor, placeOf(state, actor, task));
  const totalTicks = travelTicks(state, route.distance);
  if (totalTicks === 0) {
    actor.pos = { ...route.path.at(-1)! };
    startWork(ctx, actor, task, state.tick);
    return;
  }
  actor.movement = { route, elapsedTicks: 0, totalTicks };
  actor.job = { taskId: task.id, phase: 'travel', elapsedTicks: 0, totalTicks, attempt: 1 };
}

/** One tick of work is over and the attempt with it. */
function endAttempt(ctx: Ctx, actor: Actor, job: Job): void {
  const task = ctx.state.tasks.find(({ id }) => id === job.taskId)!;
  const worker = workerOf(ctx.state, actor);
  if (worker && job.attempt === 1 && ctx.random() >= accuracyOf(worker)) {
    ctx.emit({ type: 'taskFailed', taskId: task.id, actorId: actor.id });
    job.attempt = 2;
    job.elapsedTicks = 0;
    return;
  }
  ctx.completeTask(task, actor.id);
}

/** One tick of a person's time: it goes on walking or on working, never both. */
export function advanceActor(ctx: Ctx, actor: Actor): void {
  const { movement, job } = actor;
  if (movement) {
    movement.elapsedTicks += 1;
    if (job) job.elapsedTicks = movement.elapsedTicks;
    if (movement.elapsedTicks < movement.totalTicks) return;
    actor.pos = { ...movement.route.path.at(-1)! };
    actor.movement = null;
    // Work starts when this tick is over.
    if (job) startWork(ctx, actor, ctx.state.tasks.find(({ id }) => id === job.taskId)!, ctx.state.tick + 1);
  } else if (job) {
    job.elapsedTicks += 1;
    if (job.elapsedTicks >= job.totalTicks) endAttempt(ctx, actor, job);
  }
}
