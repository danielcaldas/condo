import { describe, expect, it } from 'vitest';
import { PRICING, PROPOSALS, REPUTATION, START, TASKS, TOWN } from '../config/balance.ts';
import type { GameEvent } from '../contracts/api.ts';
import type { Actor, Feature, GameState, Lot, Movement, Proposal, Task, Tile, Worker } from '../contracts/types.ts';
import { suggestedLines, totalOf } from '../rules/money.ts';
import { nextRandom } from '../rules/random.ts';
import { generateDistrict } from '../town/generator.ts';
import { roadDistance } from '../town/roads.ts';
import {
  actorById, addBuilding, addTask, createBaseState, distanceToNearestShop, districtTypeOfLot,
  featuresFor, isLotFree, loseBuilding, lotById, newId, removeTasks, stopActor, tileOf,
} from './helpers.ts';

function fakeCtx(state = createBaseState(1)) {
  const events: GameEvent[] = [];
  return { state, events, emit: (event: GameEvent) => void events.push(event) };
}

function lotsOf(state: GameState, kind: Lot['kind']): Lot[] {
  return state.town.districts[0]!.lots.filter((lot) => lot.kind === kind);
}

function freeLot(state: GameState): Lot {
  return lotsOf(state, 'building').find((lot) => isLotFree(state, lot.id))!;
}

function makeWorker(id: string): Worker {
  return {
    id, pos: { x: 0, y: 0 }, movement: null, job: null, nameIndex: 0,
    stars: { office: 1, cleaning: 1, maintenance: 1 }, trait: null, speedLevel: 1, accuracyLevel: 1,
    specialty: null, departments: [], absentToday: false, weekend: { sat: false, sun: false },
  };
}

function assign(actor: Actor, task: Task): void {
  task.assignee = actor.id;
  actor.job = { taskId: task.id, phase: 'travel', elapsedTicks: 0, totalTicks: 10, attempt: 1 };
}

/** Tiles along row 0, which is always a road. */
const row = (...xs: number[]): Tile[] => xs.map((x) => ({ x, y: 0 }));

/** Four road tiles of walking with a teleport from x = 2 to x = 10. */
function teleporting(elapsedTicks: number): Movement {
  return {
    route: { path: row(0, 1, 2, 10, 11, 12), teleportAfter: 2, distance: 4 },
    elapsedTicks,
    totalTicks: 40,
  };
}

const walking = (elapsedTicks: number): Movement => ({
  route: { path: row(0, 1, 2, 3, 4), teleportAfter: null, distance: 4 },
  elapsedTicks,
  totalTicks: 40,
});

describe('createBaseState', () => {
  it('starts a company that still has to choose its shop', () => {
    const state = createBaseState(7);
    expect(state).toMatchObject({
      version: 2, seed: 7, tick: 0, phase: 'choosingShop', paused: false,
      cashCents: START.cashCents, reputation: START.reputation, vehicleLevel: 0,
      autoPricePercent: PROPOSALS.defaultAutoPricePercent, overtimeCents: 0, weekCommissionCents: 0,
      shops: [], tasks: [], workers: [], candidates: [], proposals: [], weeklyProfitCents: [],
      relapses: [], promises: [], meeting: null,
    });
    expect(state.town.seed).toBe(7);
    expect(state.town.districts.map((district) => district.index)).toEqual([0]);
  });

  it('gives the player no points yet, in any department', () => {
    expect(createBaseState(7).player.skills).toEqual({ office: 0, cleaning: 0, maintenance: 0 });
  });

  it('gives it one small building at the suggested fee, with the player at its door', () => {
    const state = createBaseState(7);
    expect(state.buildings).toHaveLength(1);
    const building = state.buildings[0]!;
    const lot = lotsOf(state, 'building').find(({ id }) => id === building.lotId)!;
    const district = state.town.districts[0]!.type;
    expect(building).toMatchObject({ size: START.buildingSize, features: [], anger: 0, angerLog: [] });
    expect(building.weeklyFeeCents)
      .toBe(totalOf(suggestedLines('S', [], district, PRICING.referenceDistanceTiles)));
    const skills = { office: 0, cleaning: 0, maintenance: 0 };
    expect(state.player).toEqual({ id: 'player', pos: lot.access, movement: null, job: null, skills });
    expect(state.player.pos).not.toBe(lot.access);
    expect(newId(state, 'x')).not.toBe(building.id);
  });

  it('draws from a random stream of its own, not the one that built the town', () => {
    const town = { rng: 7 };
    const townStates = Array.from({ length: 5 }, () => (nextRandom(town), town.rng));
    expect([7, ...townStates]).not.toContain(createBaseState(7).rng);
  });

  it('uses the carried cash when given, even none', () => {
    expect(createBaseState(7, 123).cashCents).toBe(123);
    expect(createBaseState(7, 0).cashCents).toBe(0);
  });

  it('depends only on the seed, and picks the building lot at random', () => {
    expect(createBaseState(7)).toEqual(createBaseState(7));
    const lots = new Set(Array.from({ length: 40 }, (_, seed) => {
      const state = createBaseState(seed);
      const lot = lotById(state, state.buildings[0]!.lotId);
      expect(lot.kind).toBe('building');
      return lot.id;
    }));
    expect(lots.size).toBeGreaterThan(TOWN.buildingLotsPerDistrict / 2);
  });

  it('survives JSON unchanged', () => {
    const state = createBaseState(7);
    expect(JSON.parse(JSON.stringify(state))).toStrictEqual(state);
  });
});

describe('lookups', () => {
  it('numbers ids from the state', () => {
    const state = createBaseState(1);
    const next = state.nextId;
    expect([newId(state, 'task'), newId(state, 'shop')]).toEqual([`task-${next}`, `shop-${next + 1}`]);
    expect(state.nextId).toBe(next + 2);
  });

  it('finds the player and workers by id', () => {
    const state = createBaseState(1);
    const worker = makeWorker('worker-1');
    state.workers.push(worker);
    expect(actorById(state, 'player')).toBe(state.player);
    expect(actorById(state, 'worker-1')).toBe(worker);
    expect(actorById(state, 'worker-2')).toBeUndefined();
  });

  it('finds a lot and its district type, and throws for an unknown lot', () => {
    const state = createBaseState(1);
    const lot = lotsOf(state, 'shop')[0]!;
    expect(lotById(state, lot.id)).toBe(lot);
    expect(districtTypeOfLot(state, lot.id)).toBe(state.town.districts[0]!.type);
    expect(() => lotById(state, 'lot-9-9')).toThrow('lot-9-9');
    expect(() => districtTypeOfLot(state, 'lot-9-9')).toThrow('lot-9-9');
  });

  it('finds lots in every open district', () => {
    const state = createBaseState(1);
    const second = generateDistrict(1, 1);
    state.town.districts.push(second);
    const lot = second.lots.at(-1)!;
    expect(lotById(state, lot.id)).toBe(lot);
    expect(districtTypeOfLot(state, lot.id)).toBe(second.type);
    expect(second.type).not.toBe(state.town.districts[0]!.type);
  });

  it('gives a building the features of its size and district, each once', () => {
    expect(featuresFor('S', 'riverside')).toEqual([]);
    expect(featuresFor('M', 'oldQuarter')).toEqual(['elevator']);
    expect(featuresFor('M', 'riverside')).toEqual(['elevator', 'pump']);
    expect(featuresFor('L', 'riverside')).toEqual(['elevator', 'pump', 'alarm']);
    featuresFor('M', 'oldQuarter').push('alarm');
    expect(featuresFor('M', 'oldQuarter')).toEqual(['elevator']);
  });

  it('knows which lots are taken', () => {
    const state = createBaseState(1);
    expect(isLotFree(state, state.buildings[0]!.lotId)).toBe(false);

    const shopLot = lotsOf(state, 'shop')[0]!;
    expect(isLotFree(state, shopLot.id)).toBe(true);
    state.shops.push({ id: 'shop-1', lotId: shopLot.id });
    expect(isLotFree(state, shopLot.id)).toBe(false);

    for (const status of ['open', 'sent'] as const) {
      const lot = freeLot(state);
      state.proposals.push({ id: `proposal-${status}`, lotId: lot.id, status } as Proposal);
      expect(isLotFree(state, lot.id)).toBe(false);
    }
  });

  it('measures the road to the nearest shop, and is infinite without shops', () => {
    const state = createBaseState(1);
    const lotId = state.buildings[0]!.lotId;
    expect(distanceToNearestShop(state, lotId)).toBe(Infinity);

    const from = lotById(state, lotId).access;
    const [a, b] = lotsOf(state, 'shop').map((lot) => roadDistance(state.town, from, lot.access));
    for (const lot of lotsOf(state, 'shop').slice(0, 2)) state.shops.push({ id: lot.id, lotId: lot.id });
    expect(distanceToNearestShop(state, lotId)).toBe(Math.min(a!, b!));
    state.shops.reverse();
    expect(distanceToNearestShop(state, lotId)).toBe(Math.min(a!, b!));
  });
});

describe('addTask', () => {
  it('fills in what follows from the kind and announces the task', () => {
    const ctx = fakeCtx();
    ctx.state.tick = 50;
    const id = `task-${ctx.state.nextId}`;
    const task = addTask(ctx, { kind: 'bill', buildingId: 'b', utility: 'power', baseSeconds: 5, dueTick: 900 });
    expect(task).toEqual({
      id, kind: 'bill', department: TASKS.bill.department, place: TASKS.bill.place, buildingId: 'b',
      proposalId: null, issue: null, utility: 'power', baseSeconds: 5, createdTick: 50, dueTick: 900,
      blockedBy: null, assignee: null,
    });
    expect(ctx.state.tasks).toEqual([task]);
    expect(ctx.events).toEqual([{ type: 'taskCreated', taskId: id, kind: 'bill', buildingId: 'b' }]);
  });

  it('keeps the optional links', () => {
    const task = addTask(fakeCtx(), {
      kind: 'issue', issue: 'fire', proposalId: 'p', blockedBy: 'task-1', baseSeconds: 60, dueTick: 300,
    });
    expect(task).toMatchObject({ issue: 'fire', proposalId: 'p', blockedBy: 'task-1', buildingId: null });
  });
});

describe('addBuilding', () => {
  it('adds a calm building with the features of its lot, and announces it', () => {
    const ctx = fakeCtx();
    const lot = freeLot(ctx.state);
    ctx.state.town.districts[0]!.type = 'riverside';
    const building = addBuilding(ctx, { lotId: lot.id, size: 'M', weeklyFeeCents: 23_000 });
    expect(building).toEqual({
      id: building.id, nameIndex: 1, lotId: lot.id, size: 'M', features: ['elevator', 'pump'],
      weeklyFeeCents: 23_000, anger: 0, angerLog: [],
    });
    expect(ctx.state.buildings.at(-1)).toBe(building);
    expect(ctx.events).toEqual([{ type: 'buildingGained', buildingId: building.id }]);
  });

  it('takes the lowest unused name, unless given features or a name', () => {
    const ctx = fakeCtx();
    const add = () => addBuilding(ctx, { lotId: freeLot(ctx.state).id, size: 'S', weeklyFeeCents: 1 });
    const second = add();
    add();
    loseBuilding(ctx, second.id);
    expect(add().nameIndex).toBe(1);
    const features: Feature[] = ['alarm'];
    const named = addBuilding(ctx, {
      lotId: freeLot(ctx.state).id, size: 'S', weeklyFeeCents: 1, features, nameIndex: 30,
    });
    expect(named).toMatchObject({ features: ['alarm'], nameIndex: 30 });
    expect(named.features).not.toBe(features);
  });

  it('keeps a given name index of 0, even when it is in use', () => {
    const ctx = fakeCtx();
    const lotId = freeLot(ctx.state).id;
    expect(addBuilding(ctx, { lotId, size: 'S', weeklyFeeCents: 1, nameIndex: 0 }).nameIndex).toBe(0);
  });
});

describe('loseBuilding', () => {
  function twoBuildings() {
    const ctx = fakeCtx();
    const lost = ctx.state.buildings[0]!.id;
    const kept = addBuilding(ctx, { lotId: freeLot(ctx.state).id, size: 'S', weeklyFeeCents: 1 }).id;
    for (const buildingId of [lost, kept]) {
      addTask(ctx, { kind: 'cleaning', buildingId, baseSeconds: 10, dueTick: 900 });
      ctx.state.promises.push({ buildingId, taskId: 't', dueTick: 1 });
      ctx.state.relapses.push({ buildingId, issue: 'fire', dueTick: 1 });
    }
    ctx.events.length = 0;
    return { ctx, lost, kept };
  }

  it('removes the building and everything about it, and costs reputation', () => {
    const { ctx, lost, kept } = twoBuildings();
    const worker = makeWorker('worker-1');
    ctx.state.workers.push(worker);
    assign(worker, ctx.state.tasks[0]!);

    loseBuilding(ctx, lost);

    const { state } = ctx;
    for (const list of [state.tasks, state.promises, state.relapses]) {
      expect(list.map((entry) => entry.buildingId)).toEqual([kept]);
    }
    expect(state.buildings.map((building) => building.id)).toEqual([kept]);
    expect(worker.job).toBeNull();
    expect(state.reputation).toBe(START.reputation - REPUTATION.lossPerLostBuilding);
    expect(ctx.events).toEqual([{ type: 'buildingLost', buildingId: lost }]);
  });

  it.each(['buildings', 'promises', 'relapses'] as const)(
    'replaces %s, so a loop over the old list skips nothing',
    (name) => {
      const { ctx } = twoBuildings();
      let seen = 0;
      for (const entry of ctx.state[name]) {
        loseBuilding(ctx, 'buildingId' in entry ? entry.buildingId : entry.id);
        seen += 1;
      }
      expect(seen).toBe(2);
      expect(ctx.state[name]).toEqual([]);
    },
  );

  it('keeps reputation within its limits', () => {
    const { ctx, lost } = twoBuildings();
    ctx.state.reputation = REPUTATION.min + 1;
    loseBuilding(ctx, lost);
    expect(ctx.state.reputation).toBe(REPUTATION.min);
  });

  it('does nothing for a building that is already gone', () => {
    const { ctx } = twoBuildings();
    const before = structuredClone(ctx.state);
    loseBuilding(ctx, 'building-99');
    expect(ctx.state).toEqual(before);
    expect(ctx.events).toEqual([]);
  });
});

describe('removeTasks', () => {
  it('frees whoever was on a removed task, and nobody else', () => {
    const ctx = fakeCtx();
    const [mine, theirs, other, blocked] = [1, 2, 3, 4].map(() =>
      addTask(ctx, { kind: 'cleaning', baseSeconds: 10, dueTick: 900 }));
    blocked!.blockedBy = mine!.id;
    const [first, second] = [makeWorker('worker-1'), makeWorker('worker-2')];
    ctx.state.workers.push(first, second);
    assign(ctx.state.player, mine!);
    ctx.state.player.movement = walking(20);
    assign(first, theirs!);
    assign(second, other!);

    removeTasks(ctx.state, [mine!.id, theirs!.id]);

    // Only the listed ids go, not what they block.
    expect(ctx.state.tasks).toEqual([other, blocked]);
    expect(ctx.state.player).toMatchObject({ job: null, movement: null, pos: { x: 2, y: 0 } });
    expect(first.job).toBeNull();
    expect(second.job?.taskId).toBe(other!.id);
    expect(other!.assignee).toBe('worker-2');
  });

  it('replaces the list, so a loop over the old one skips nothing', () => {
    const ctx = fakeCtx();
    addTask(ctx, { kind: 'cleaning', baseSeconds: 10, dueTick: 900 });
    addTask(ctx, { kind: 'cleaning', baseSeconds: 10, dueTick: 900 });
    let seen = 0;
    for (const task of ctx.state.tasks) {
      removeTasks(ctx.state, [task.id]);
      seen += 1;
    }
    expect(seen).toBe(2);
    expect(ctx.state.tasks).toEqual([]);
  });
});

describe('tileOf', () => {
  it('gives the tile reached on the way, and leaves the walker, the job and the task as they were', () => {
    const state = createBaseState(1);
    const task = addTask({ state, emit: () => {} }, { kind: 'cleaning', baseSeconds: 10, dueTick: 900 });
    task.assignee = 'player';
    state.player.pos = { x: 0, y: 0 };
    state.player.movement = walking(25);
    state.player.job = { taskId: task.id, phase: 'travel', elapsedTicks: 25, totalTicks: 40, attempt: 1 };
    const before = structuredClone(state);
    expect(tileOf(state.player)).toEqual({ x: 2, y: 0 });
    expect(state).toEqual(before);
  });

  it('gives the position of someone who is not walking', () => {
    const state = createBaseState(1);
    expect(tileOf(state.player)).toEqual(state.player.pos);
  });
});

describe('stopActor', () => {
  function stopped(movement: Movement): Tile {
    const state = createBaseState(1);
    state.player.pos = { ...movement.route.path[0]! };
    state.player.movement = movement;
    stopActor(state, state.player);
    expect(state.player.movement).toBeNull();
    return state.player.pos;
  }

  it('leaves a walker on the last road tile reached', () => {
    expect(stopped(walking(0))).toEqual({ x: 0, y: 0 });
    expect(stopped(walking(25))).toEqual({ x: 2, y: 0 });
    expect(stopped(walking(29))).toEqual({ x: 2, y: 0 });
    expect(stopped(walking(30))).toEqual({ x: 3, y: 0 });
    expect(stopped(walking(40))).toEqual({ x: 4, y: 0 });
  });

  it('crosses a teleport only once walking past it', () => {
    expect(stopped(teleporting(15))).toEqual({ x: 1, y: 0 });
    expect(stopped(teleporting(20))).toEqual({ x: 2, y: 0 });
    expect(stopped(teleporting(21))).toEqual({ x: 10, y: 0 });
    expect(stopped(teleporting(29))).toEqual({ x: 10, y: 0 });
    expect(stopped(teleporting(30))).toEqual({ x: 11, y: 0 });
    expect(stopped(teleporting(40))).toEqual({ x: 12, y: 0 });
  });

  it('counts a finished route as arrived, even one with no ticks or a last-step teleport', () => {
    const jump = { path: row(0, 10), teleportAfter: 0, distance: 0 };
    expect(stopped({ route: jump, elapsedTicks: 0, totalTicks: 0 })).toEqual({ x: 10, y: 0 });
    const walkThenJump = { path: row(0, 1, 10), teleportAfter: 1, distance: 1 };
    expect(stopped({ route: walkThenJump, elapsedTicks: 3, totalTicks: 3 })).toEqual({ x: 10, y: 0 });
  });

  it('does not share the tile with the route', () => {
    const movement = walking(25);
    expect(stopped(movement)).not.toBe(movement.route.path[2]);
  });

  it('drops the job and releases its task, without moving someone at work', () => {
    const ctx = fakeCtx();
    const task = addTask(ctx, { kind: 'cleaning', baseSeconds: 10, dueTick: 900 });
    const pos = { ...ctx.state.player.pos };
    assign(ctx.state.player, task);
    stopActor(ctx.state, ctx.state.player);
    expect(ctx.state.player).toEqual({
      id: 'player', pos, movement: null, job: null, skills: { office: 0, cleaning: 0, maintenance: 0 },
    });
    expect(task.assignee).toBeNull();
    expect(ctx.state.tasks).toEqual([task]);
  });

  it('does not release a task that belongs to somebody else', () => {
    const ctx = fakeCtx();
    const task = addTask(ctx, { kind: 'cleaning', baseSeconds: 10, dueTick: 900 });
    assign(ctx.state.player, task);
    task.assignee = 'worker-1';
    stopActor(ctx.state, ctx.state.player);
    expect(task.assignee).toBe('worker-1');
  });
});
