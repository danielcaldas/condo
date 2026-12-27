// Shared state changes, used by the engine shell and by every module.
//
// Removing something replaces its array (state.tasks, state.buildings and so on) instead of editing
// it in place, so a `for...of` over the old array skips nothing while the loop body removes.
import {
  DISTRICT_OPENING, PRICING, PROPOSALS, REPUTATION, SIZE_FEATURES, DISTRICTS, START, TASKS,
} from '../config/balance.ts';
import type { Ctx } from '../contracts/api.ts';
import type {
  Actor, Building, District, DistrictType, Feature, GameState, Id, Lot, Size, Task, Tile, Worker,
} from '../contracts/types.ts';
import { suggestedLines, totalOf } from '../rules/money.ts';
import { nextRandom, randomInt } from '../rules/random.ts';
import { generateDistrict } from '../town/generator.ts';
import { roadDistance } from '../town/roads.ts';

/** What a helper needs to change the state and announce it. Any Ctx will do. */
type Emitter = Pick<Ctx, 'state' | 'emit'>;

/** What the caller decides about a new task. Place and department follow from the kind. */
export type NewTask = Pick<Task, 'kind' | 'baseSeconds' | 'dueTick'>
  & Partial<Pick<Task, 'buildingId' | 'proposalId' | 'issue' | 'utility' | 'blockedBy'>>;

export type NewBuilding = Pick<Building, 'lotId' | 'size' | 'weeklyFeeCents'>
  & Partial<Pick<Building, 'features' | 'nameIndex'>>;

/** `<prefix>-<number>`, unique within one company (restart counts from the start again). */
export function newId(state: GameState, prefix: string): Id {
  const id = `${prefix}-${state.nextId}`;
  state.nextId += 1;
  return id;
}

/** The player (id 'player') or the worker with this id. */
export function actorById(state: GameState, id: Id): Actor | Worker | undefined {
  if (id === state.player.id) return state.player;
  return state.workers.find((worker) => worker.id === id);
}

/** The lot and its district, or undefined for a lot that is not in an open district. */
export function findLot({ town }: GameState, lotId: Id): { lot: Lot; district: District } | undefined {
  for (const district of town.districts) {
    const lot = district.lots.find(({ id }) => id === lotId);
    if (lot) return { lot, district };
  }
  return undefined;
}

function openLot(state: GameState, lotId: Id) {
  const found = findLot(state, lotId);
  if (!found) throw new Error(`No lot "${lotId}" in the town`);
  return found;
}

/** Throws for a lot that is not in an open district. */
export function lotById(state: GameState, lotId: Id): Lot {
  return openLot(state, lotId).lot;
}

/** Throws for a lot that is not in an open district. */
export function districtTypeOfLot(state: GameState, lotId: Id): DistrictType {
  return openLot(state, lotId).district.type;
}

/** The features of a building of this size in this district, as a new array. */
export function featuresFor(size: Size, districtType: DistrictType): Feature[] {
  const extra = DISTRICTS[districtType].extraFeatures[size] ?? [];
  return [...new Set([...SIZE_FEATURES[size], ...extra])];
}

/**
 * False when the lot has a building, a shop, or an open or sent proposal.
 * It does not check that the lot exists or what kind it is.
 */
export function isLotFree(state: GameState, lotId: Id): boolean {
  const onLot = (entry: { lotId: Id }) => entry.lotId === lotId;
  return !state.buildings.some(onLot) && !state.shops.some(onLot) && !state.proposals.some(onLot);
}

/**
 * Road tiles from a lot to the closest shop, without teleporting.
 * **Infinity when there are no shops**: check for that before using it in a price, because
 * `suggestedLines` would then give NaN, which the state must never hold.
 */
export function distanceToNearestShop(state: GameState, lotId: Id): number {
  const from = lotById(state, lotId).access;
  let nearest = Infinity;
  for (const shop of state.shops) {
    // The shop is `to`: there are few of them, so their road searches are shared between lots.
    nearest = Math.min(nearest, roadDistance(state.town, from, lotById(state, shop.lotId).access));
  }
  return nearest;
}

/** Adds an unassigned task created now, and emits taskCreated. */
export function addTask(ctx: Emitter, spec: NewTask): Task {
  const { state } = ctx;
  const { place, department } = TASKS[spec.kind];
  const task: Task = {
    id: newId(state, 'task'),
    kind: spec.kind,
    department,
    place,
    buildingId: spec.buildingId ?? null,
    proposalId: spec.proposalId ?? null,
    issue: spec.issue ?? null,
    utility: spec.utility ?? null,
    baseSeconds: spec.baseSeconds,
    createdTick: state.tick,
    dueTick: spec.dueTick,
    blockedBy: spec.blockedBy ?? null,
    assignee: null,
  };
  state.tasks.push(task);
  ctx.emit({ type: 'taskCreated', taskId: task.id, kind: task.kind, buildingId: task.buildingId });
  return task;
}

/** The lowest index no current building has, so names do not repeat before they must. */
function freeNameIndex(buildings: readonly Building[]): number {
  const used = new Set(buildings.map((building) => building.nameIndex));
  let index = 0;
  while (used.has(index)) index += 1;
  return index;
}

function makeBuilding(state: GameState, spec: NewBuilding): Building {
  return {
    id: newId(state, 'building'),
    nameIndex: spec.nameIndex ?? freeNameIndex(state.buildings),
    lotId: spec.lotId,
    size: spec.size,
    features: spec.features
      ? [...spec.features]
      : featuresFor(spec.size, districtTypeOfLot(state, spec.lotId)),
    weeklyFeeCents: spec.weeklyFeeCents,
    anger: 0,
    angerLog: [],
  };
}

/**
 * Adds a calm building and emits buildingGained. Features default to those of its size and district.
 * It does not check that the lot is free.
 */
export function addBuilding(ctx: Emitter, spec: NewBuilding): Building {
  const building = makeBuilding(ctx.state, spec);
  ctx.state.buildings.push(building);
  ctx.emit({ type: 'buildingGained', buildingId: building.id });
  return building;
}

/**
 * Ends a contract: removes the building with its tasks, promises and relapses, takes the reputation
 * loss and emits buildingLost. It leaves `state.meeting` alone: whoever loses the building of an
 * open meeting must close it. Does nothing if the building is already gone.
 */
export function loseBuilding(ctx: Emitter, buildingId: Id): void {
  const { state } = ctx;
  if (!state.buildings.some((building) => building.id === buildingId)) return;
  const elsewhere = (entry: { buildingId: Id | null }) => entry.buildingId !== buildingId;

  removeTasks(state, state.tasks.filter((task) => task.buildingId === buildingId).map((task) => task.id));
  state.buildings = state.buildings.filter((building) => building.id !== buildingId);
  state.promises = state.promises.filter(elsewhere);
  state.relapses = state.relapses.filter(elsewhere);
  state.reputation = Math.min(
    REPUTATION.max, Math.max(REPUTATION.min, state.reputation - REPUTATION.lossPerLostBuilding),
  );
  ctx.emit({ type: 'buildingLost', buildingId });
}

/**
 * Removes exactly these tasks (not the ones they block) and stops whoever was on one of them.
 * The removed task objects are left as they were.
 */
export function removeTasks(state: GameState, taskIds: readonly Id[]): void {
  state.tasks = state.tasks.filter((task) => !taskIds.includes(task.id));
  const stopIfRemoved = (actor: Actor) => {
    if (actor.job && taskIds.includes(actor.job.taskId)) stopActor(state, actor);
  };
  stopIfRemoved(state.player);
  state.workers.forEach(stopIfRemoved);
}

/**
 * The road tile a walker had reached. The path includes both ends of a teleport, which costs no
 * time: it happens once the walker goes past the tile at `teleportAfter`, so someone stopped
 * exactly on that tile is still there. A finished route always ends on its last tile.
 */
function tileReached({ route, elapsedTicks, totalTicks }: NonNullable<Actor['movement']>): Tile {
  const { path, teleportAfter, distance } = route;
  if (elapsedTicks >= totalTicks) return path[path.length - 1]!;
  const walked = distance * elapsedTicks / totalTicks;
  const jumped = teleportAfter !== null && walked > teleportAfter;
  return path[Math.floor(walked) + (jumped ? 1 : 0)]!;
}

/** The road tile an actor is on: for someone walking, the one reached. Nothing changes. */
export function tileOf({ movement, pos }: Actor): Tile {
  return movement ? tileReached(movement) : pos;
}

/**
 * Drops what an actor is doing: movement and job are cleared and the job's task is released.
 * Someone on the way stays on the road tile they had reached.
 */
export function stopActor(state: GameState, actor: Actor): void {
  if (actor.movement) actor.pos = { ...tileReached(actor.movement) };
  const taskId = actor.job?.taskId;
  const task = taskId === undefined ? undefined : state.tasks.find(({ id }) => id === taskId);
  if (task?.assignee === actor.id) task.assignee = null;
  actor.movement = null;
  actor.job = null;
}

/**
 * A new company that still has to choose its first shop: district 0 of a new town and one building,
 * with the player at its door. `seed` must be a whole number. Emits nothing and runs no module hooks;
 * `Engine.create` does that.
 */
export function createBaseState(seed: number, carriedCents?: number): GameState {
  const district = generateDistrict(seed, 0);
  const state: GameState = {
    version: 2,
    seed,
    // Not the seed itself: district 0 is generated from that stream.
    rng: ~seed,
    tick: 0,
    nextId: 1,
    phase: 'choosingShop',
    paused: false,
    town: { seed, districts: [district] },
    shops: [],
    buildings: [],
    tasks: [],
    player: {
      id: 'player', pos: { x: 0, y: 0 }, movement: null, job: null, skills: { office: 0, cleaning: 0, maintenance: 0 },
    },
    workers: [],
    candidates: [],
    proposals: [],
    cashCents: carriedCents ?? START.cashCents,
    reputation: START.reputation,
    vehicleLevel: 0,
    autoPricePercent: PROPOSALS.defaultAutoPricePercent,
    overtimeCents: 0,
    weekCommissionCents: 0,
    weeklyProfitCents: [],
    relapses: [],
    promises: [],
    meeting: null,
  };

  const lots = district.lots.filter((lot) => lot.kind === 'building');
  const lot = lots[randomInt(() => nextRandom(state), 0, lots.length - 1)]!;
  const size = START.buildingSize;
  const features = featuresFor(size, DISTRICT_OPENING.start);
  // No shop exists yet, so the price assumes the reference distance.
  const lines = suggestedLines(size, features, DISTRICT_OPENING.start, PRICING.referenceDistanceTiles);
  state.buildings.push(makeBuilding(state, { lotId: lot.id, size, features, weeklyFeeCents: totalOf(lines) }));
  state.player.pos = { ...lot.access };
  return state;
}
