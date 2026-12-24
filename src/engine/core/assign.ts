// What free workers do by themselves: the most urgent open tasks go to whoever would finish them
// soonest, and those left with nothing walk back to a shop. The player does neither.
import { ISSUES } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import type { GameState, Id, Task, Tile, Worker } from '../../contracts/types.ts';
import { isOnDuty, workTicks } from '../../rules/work.ts';
import { roadDistance, roadPath } from '../../town/roads.ts';
import { stopActor } from '../helpers.ts';
import { startJob } from './jobs.ts';
import { accessOf, nearestShopAccess, shopAccesses, travelTicks } from './routes.ts';

const isSevere = (task: Task): boolean => task.issue !== null && ISSUES[task.issue].severity === 'severe';

/**
 * Severe issues first, then the earliest deadline, then the older task. A late task always has an
 * earlier deadline than one that is not late, so the deadline also puts late tasks first.
 */
function byUrgency(a: Task, b: Task): number {
  return Number(isSevere(b)) - Number(isSevere(a)) || a.dueTick - b.dueTick || a.createdTick - b.createdTick;
}

/** Equally urgent: distance and time decide between them, and only then age. */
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
  const shops = shopAccesses(state);
  const toShop = (tile: Tile) =>
    shops.reduce((nearest, shop) => Math.min(nearest, roadDistance(town, tile, shop)), Infinity);
  const buildings = new Map(state.buildings.map((building) => [building.id, building]));
  const sites = new Map<Id, { access: Tile; fromShop: number }>();

  function siteOf(buildingId: Id) {
    let site = sites.get(buildingId);
    if (!site) {
      const access = accessOf(state, buildings.get(buildingId)!);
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

/** Road tiles from where one worker is to a task. */
type DistanceTo = (task: Task) => number;

/** For a worker with no rival: the nearest of equally urgent tasks, and the oldest of the nearest. */
function nearest(tasks: readonly Task[], worker: Worker, distanceOf: (worker: Worker) => DistanceTo): Task {
  let best = tasks[0]!;
  // Distances are only worked out when there is a choice.
  if (tasks.length === 1) return best;
  const distanceTo = distanceOf(worker);
  let shortest = distanceTo(best);
  for (let i = 1; i < tasks.length && shortest > 0; i += 1) {
    const distance = distanceTo(tasks[i]!);
    if (distance < shortest) [best, shortest] = [tasks[i]!, distance];
  }
  return best;
}

/**
 * Shares equally urgent tasks among rival workers: of all the pairs, the one that would be finished
 * first is matched, then the first among those left, and so on. Ties go to the task that comes first
 * in `tasks`, then to the worker that comes first in `workers`.
 */
function pairUp(
  state: GameState, tasks: readonly Task[], workers: readonly Worker[],
  distanceOf: (worker: Worker) => DistanceTo,
): [Worker, Task][] {
  // Each pair is one number that sorts by finishing time, task and worker, which is much quicker
  // to sort than objects.
  const keys = new Float64Array(tasks.length * workers.length);
  let count = 0;
  // Idle workers gather at the shops, so those on the same tile share their travel times.
  const travelsFrom = new Map<DistanceTo, number[]>();
  workers.forEach((worker, w) => {
    const distanceTo = distanceOf(worker);
    let travels = travelsFrom.get(distanceTo);
    if (!travels) travelsFrom.set(distanceTo, travels = tasks.map((task) => travelTicks(state, distanceTo(task))));
    tasks.forEach((task, t) => {
      if (!covers(worker, task)) return;
      const travel = travels[t]!;
      const finish = travel + workTicks(task, worker, state.tick + travel);
      keys[count] = (finish * tasks.length + t) * workers.length + w;
      count += 1;
    });
  });

  const pairs: [Worker, Task][] = [];
  const paired = new Set<Worker | Task>();
  const most = Math.min(tasks.length, workers.length);
  for (const key of keys.subarray(0, count).sort()) {
    if (pairs.length === most) break;
    const worker = workers[key % workers.length]!;
    const task = tasks[Math.floor(key / workers.length) % tasks.length]!;
    if (paired.has(worker) || paired.has(task)) continue;
    paired.add(worker).add(task);
    pairs.push([worker, task]);
  }
  return pairs;
}

/** Goes down the open tasks, one group of equal urgency at a time, while someone is free. */
function assignTasks(ctx: Ctx): void {
  const { state } = ctx;
  let free = state.workers.filter((worker) => !worker.job && isOnDuty(worker, state.tick));
  if (free.length === 0) return;
  const wanted = new Set(free.flatMap((worker) => worker.departments));
  const open = state.tasks
    .filter((task) => task.assignee === null && task.blockedBy === null
      && task.department !== null && wanted.has(task.department))
    .sort(byUrgency);
  if (open.length === 0) return;

  const measure = routeMeasure(state);
  const measured = new Map<string, DistanceTo>();
  const distanceOf = (worker: Worker): DistanceTo => {
    const tile = tileOf(state, worker);
    const at = `${tile.x},${tile.y}`;
    let distanceTo = measured.get(at);
    if (!distanceTo) measured.set(at, distanceTo = measure(tile));
    return distanceTo;
  };

  for (let start = 0, end = 0; start < open.length && free.length > 0; start = end) {
    end = start + 1;
    while (end < open.length && isTie(open[end]!, open[start]!)) end += 1;
    const tasks = open.slice(start, end);
    const able = free.filter((worker) => tasks.some((task) => covers(worker, task)));
    if (able.length === 0) continue;

    const [first] = able;
    const pairs: [Worker, Task][] = able.length === 1
      ? [[first!, nearest(tasks.filter((task) => covers(first!, task)), first!, distanceOf)]]
      : pairUp(state, tasks, able, distanceOf);
    for (const [worker, task] of pairs) startJob(ctx, worker, task);
    free = free.filter((worker) => !worker.job);
  }
}

/** Sends everyone with nothing to do, on duty or not, walking to the nearest shop. */
function walkBack(state: GameState): void {
  const shops = shopAccesses(state);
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
