// What free workers do by themselves: take the most urgent open task of their departments, or walk
// back to a shop. The player does neither.
import { ISSUES } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { GameState, Id, Task, Tile, Worker } from '../../contracts/types.ts';
import { isOnDuty } from '../../rules/work.ts';
import { roadDistance, roadPath } from '../../town/roads.ts';
import { lotById, stopActor } from '../helpers.ts';
import { startJob } from './jobs.ts';
import { nearestShopAccess, travelTicks } from './routes.ts';

const isSevere = (task: Task): boolean => task.issue !== null && ISSUES[task.issue].severity === 'severe';

/**
 * Severe issues first, then the earliest deadline, then the older task. A late task always has an
 * earlier deadline than one that is not late, so the deadline also puts late tasks first.
 */
function byUrgency(a: Task, b: Task): number {
  return Number(isSevere(b)) - Number(isSevere(a)) || a.dueTick - b.dueTick || a.createdTick - b.createdTick;
}

/** True when only the distance, or else age, tells which to take. */
const isTie = (a: Task, b: Task): boolean => a.dueTick === b.dueTick && isSevere(a) === isSevere(b);

const covers = (worker: Worker, task: Task): boolean =>
  task.department !== null && worker.departments.includes(task.department);

/** The road tile the worker is on. A walk in progress is left alone. */
function tileOf(state: GameState, worker: Worker): Tile {
  if (!worker.movement) return worker.pos;
  const stopped = { ...worker };
  stopActor(state, stopped);
  return stopped.pos;
}

/**
 * Road tiles from a tile to tasks, by the route routeTo would give a worker. What it looks up about
 * shops and buildings is kept, so make a new one each tick.
 */
function routeMeasure(state: GameState) {
  const { town } = state;
  const shops = state.shops.map((shop) => lotById(state, shop.lotId).access);
  const toShop = (tile: Tile) =>
    shops.reduce((nearest, shop) => Math.min(nearest, roadDistance(town, tile, shop)), Infinity);
  const sites = new Map<Id, { access: Tile; fromShop: number }>();

  function siteOf(buildingId: Id) {
    let site = sites.get(buildingId);
    if (!site) {
      const { lotId } = state.buildings.find(({ id }) => id === buildingId)!;
      const { access } = lotById(state, lotId);
      site = { access, fromShop: toShop(access) };
      sites.set(buildingId, site);
    }
    return site;
  }

  return (from: Tile) => {
    const toFirstShop = toShop(from);
    return (task: Task): number => {
      if (task.place === 'shop') return toFirstShop;
      const { access, fromShop } = siteOf(task.buildingId!);
      return Math.min(roadDistance(town, from, access), toFirstShop + fromShop);
    };
  };
}

/**
 * The position in `open`, which is sorted by urgency, of the task the worker takes: the first they
 * cover, unless an equally urgent one is nearer. -1 when they cover none.
 */
function choose(
  state: GameState, open: readonly Task[], worker: Worker, measure: ReturnType<typeof routeMeasure>,
): number {
  let best = open.findIndex((task) => covers(worker, task));
  if (best < 0) return best;
  const first = open[best]!;

  // Distances are only worked out when there is a tie.
  let distanceTo: ((task: Task) => number) | undefined;
  let shortest = 0;
  for (let i = best + 1; i < open.length && isTie(open[i]!, first); i += 1) {
    const task = open[i]!;
    if (!covers(worker, task)) continue;
    if (!distanceTo) {
      distanceTo = measure(tileOf(state, worker));
      shortest = distanceTo(first);
    }
    if (shortest === 0) break;
    const distance = distanceTo(task);
    if (distance < shortest) [best, shortest] = [i, distance];
  }
  return best;
}

/** Workers choose in list order, and what one takes is gone for the next. */
function assignTasks(ctx: Ctx): void {
  const { state } = ctx;
  const free = state.workers.filter((worker) => !worker.job && isOnDuty(worker, state.tick));
  if (free.length === 0) return;
  const wanted = new Set(free.flatMap((worker) => worker.departments));
  const open = state.tasks
    .filter((task) => task.assignee === null && task.blockedBy === null
      && task.department !== null && wanted.has(task.department))
    .sort(byUrgency);
  if (open.length === 0) return;

  const measure = routeMeasure(state);
  for (const worker of free) {
    const chosen = choose(state, open, worker, measure);
    if (chosen < 0) continue;
    const [task] = open.splice(chosen, 1);
    startJob(ctx, worker, task!);
  }
}

/** Sends everyone with nothing to do, on duty or not, walking to the nearest shop. */
function walkBack(state: GameState): void {
  const shops = state.shops.map((shop) => lotById(state, shop.lotId).access);
  for (const worker of state.workers) {
    if (worker.job || worker.movement) continue;
    const { pos } = worker;
    if (shops.some((shop) => shop.x === pos.x && shop.y === pos.y)) continue;
    const shop = nearestShopAccess(state, pos);
    if (!shop) continue;
    const path = roadPath(state.town, pos, shop)!;
    const distance = path.length - 1;
    const route = { path, teleportAfter: null, distance };
    worker.movement = { route, elapsedTicks: 0, totalTicks: travelTicks(state, distance) };
  }
}

/** Call it from lateTick. */
export function assignAndReturn(ctx: Ctx): void {
  const { state } = ctx;
  if (state.meeting || state.phase !== 'running') return;
  assignTasks(ctx);
  walkBack(state);
}
