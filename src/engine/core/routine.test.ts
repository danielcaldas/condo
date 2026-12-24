import { describe, expect, it } from 'vitest';
import type { EngineModule, GameEvent } from '../../contracts/api.ts';
import type { Size, Task } from '../../contracts/types.ts';
import { createEngine } from '../engine.ts';
import { addBuilding } from '../helpers.ts';
import { game } from './fixture.ts';
import { coreModule } from './index.ts';

/** The step the random state takes with each draw of mulberry32. */
const RNG_STEP = 0x6d2b79f5;

/** How many draws took the random state from `before` to `after`. */
function drawsBetween(before: number, after: number): number {
  let count = 0;
  for (let rng = before; rng !== after; rng = (rng + RNG_STEP) | 0) {
    count += 1;
    if (count > 10_000) throw new Error('too many draws');
  }
  return count;
}

/** A game with routines and only these buildings, numbered from 5 (the first four are taken out). */
function town(sizes: Size[]) {
  const set = game([], coreModule);
  const { state, engine } = set;
  state.buildings = [];
  const ctx = { state, emit: () => {} };
  const buildings = sizes.map((size) => addBuilding(ctx, { lotId: 'near', size, weeklyFeeCents: 1_000 }));

  /** Runs the one tick that starts this day and returns the tasks it created. */
  const dawn = (day: number): Task[] => {
    state.tick = day * 300 - 1;
    state.tasks = [];
    engine.advance(state, []);
    return state.tasks.filter((task) => task.kind !== 'email');
  };

  return { ...set, buildings, dawn };
}

const ofKind = (tasks: Task[], kind: Task['kind'], buildingId: string) =>
  tasks.filter((task) => task.kind === kind && task.buildingId === buildingId);

describe('bills', () => {
  it('arrive on every Monday: 2, 3 and 4 by size, power and water first', () => {
    const { buildings, dawn } = town(['S', 'M', 'L']);
    for (const day of [7, 14, 21, 28]) {
      const tasks = dawn(day);
      expect(buildings.map(({ id }) => ofKind(tasks, 'bill', id).map((bill) => bill.utility))).toEqual([
        ['power', 'water'],
        ['power', 'water', null],
        ['power', 'water', null, null],
      ]);
    }
  });

  it('are office work at a shop, 5 s long and due in 7 days', () => {
    const { dawn, buildings } = town(['S']);
    expect(dawn(7)[0]).toMatchObject({
      kind: 'bill', department: 'office', place: 'shop', buildingId: buildings[0]!.id,
      baseSeconds: 5, createdTick: 2100, dueTick: 4200,
    });
  });

  it('come on no other day', () => {
    const { dawn } = town(['L']);
    for (const day of [8, 9, 10, 11, 12, 13]) {
      expect(dawn(day).filter((task) => task.kind === 'bill')).toEqual([]);
    }
  });

  it('arrive on day 0, when the first shop is chosen', () => {
    const business: EngineModule = {
      id: 'business',
      command(ctx, sent) {
        if (sent.type !== 'chooseFirstShop') return undefined;
        ctx.state.phase = 'running';
        return { ok: true };
      },
    };
    const engine = createEngine([coreModule, business]);
    const state = engine.create(1);
    expect(state.tasks).toEqual([]);
    engine.advance(state, [{ type: 'chooseFirstShop', lotId: 'any' }]);
    // The starter building is small.
    expect(state.tasks.filter((task) => task.kind === 'bill').map((task) => [task.utility, task.createdTick]))
      .toEqual([['power', 0], ['water', 0]]);
    expect(state.tasks.filter((task) => task.kind === 'cleaning')).toEqual([]);
  });
});

describe('cleaning', () => {
  it('is due on Tuesdays and Fridays only, week after week', () => {
    const { dawn } = town(['S']);
    const cleaningDays = Array.from({ length: 28 }, (_, i) => i + 1)
      .filter((day) => dawn(day).some((task) => task.kind === 'cleaning'));
    expect(cleaningDays).toEqual([1, 4, 8, 11, 15, 18, 22, 25]);
  });

  it('is one task at the building, longer in bigger ones, due in 3 days', () => {
    const { dawn, buildings } = town(['S', 'M', 'L']);
    const tasks = dawn(8).filter((task) => task.kind === 'cleaning');
    expect(tasks.map((task) => [task.buildingId, task.baseSeconds]))
      .toEqual([[buildings[0]!.id, 7], [buildings[1]!.id, 20], [buildings[2]!.id, 40]]);
    expect(tasks[0]).toMatchObject({ department: 'cleaning', place: 'site', createdTick: 2400, dueTick: 3300 });
  });
});

describe('several weeks without a jump', () => {
  it('counts exactly the bills and cleanings of each size', () => {
    const { buildings, run } = town(['S', 'M', 'L']);
    // Up to the first tick of day 28: four Mondays (7 to 28) and the eight cleaning days 1 to 25.
    const events = run(28 * 300);
    const count = (kind: string, id: string) => events.filter(
      (event) => event.type === 'taskCreated' && event.kind === kind && event.buildingId === id,
    ).length;
    expect(buildings.map(({ id }) => count('bill', id))).toEqual([8, 12, 16]);
    expect(buildings.map(({ id }) => count('cleaning', id))).toEqual([8, 8, 8]);
  });

  it('gives a building gained mid-week its first tasks on the next scheduled day', () => {
    const { state, run } = town([]);
    run(2 * 300 + 7);
    const added = addBuilding({ state, emit: () => {} }, { lotId: 'mid', size: 'M', weeklyFeeCents: 1_000 });
    // Emails and major repairs are random, so only the scheduled kinds count.
    const mine = () => state.tasks.filter(
      (task) => task.buildingId === added.id && (task.kind === 'bill' || task.kind === 'cleaning'),
    );

    run(4 * 300 - state.tick - 1);
    expect(mine()).toEqual([]);
    run(1);
    expect(mine().map((task) => task.kind)).toEqual(['cleaning']);
    run(7 * 300 - state.tick - 1);
    expect(mine()).toHaveLength(1);
    run(1);
    expect(mine().map((task) => task.kind)).toEqual(['cleaning', 'bill', 'bill', 'bill']);
  });
});

describe('emails', () => {
  it('arrive at about 1, 4 and 8 a week by size, at any time', () => {
    const sizes = Array.from({ length: 30 }, (_, i) => (['S', 'M', 'L'] as const)[i % 3]!);
    const { state, buildings, engine } = town(sizes);
    const bySize = { S: 0, M: 0, L: 0 };
    const sizeOf = new Map(buildings.map(({ id, size }) => [id, size]));
    const ticksOfDay = new Set<number>();
    const weeks = 20;
    for (let tick = 0; tick < weeks * 2100; tick += 1) {
      for (const event of engine.advance(state, [])) {
        if (event.type !== 'taskCreated' || event.kind !== 'email') continue;
        bySize[sizeOf.get(event.buildingId!)!] += 1;
        ticksOfDay.add(state.tick % 300);
      }
      state.tasks = [];
    }
    // 10 buildings of each size for 20 weeks: 200, 800 and 1600, give or take 35 and 10%.
    expect(bySize.S).toBeGreaterThan(165);
    expect(bySize.S).toBeLessThan(235);
    expect(bySize.M).toBeGreaterThan(720);
    expect(bySize.M).toBeLessThan(880);
    expect(bySize.L).toBeGreaterThan(1440);
    expect(bySize.L).toBeLessThan(1760);
    expect(ticksOfDay.size).toBeGreaterThan(250);
  }, 20_000);

  it('are office work at a shop, 4 s long and due 900 ticks later', () => {
    const { state, run } = town(['L']);
    let email: Task | undefined;
    for (let tick = 0; tick < 20_000 && !email; tick += 1) {
      run(1);
      email = state.tasks.find((task) => task.kind === 'email');
    }
    expect(email).toMatchObject({ department: 'office', place: 'shop', baseSeconds: 4, utility: null });
    expect(email!.dueTick - email!.createdTick).toBe(900);
  });
});

describe('major repairs', () => {
  it('draws once per building every 28 days, on a day set by the number in its id', () => {
    const { state, buildings, engine } = town(Array.from({ length: 40 }, () => 'S' as const));
    const numbers = buildings.map(({ id }) => Number(id.split('-')[1]));
    const draws = new Map<number, number>();
    for (let day = 1; day <= 56; day += 1) {
      state.tick = day * 300 - 1;
      state.tasks = [];
      const before = state.rng;
      engine.advance(state, []);
      // Every tick also draws once per building for emails.
      draws.set(day, drawsBetween(before, state.rng) - 40);
      for (const task of state.tasks.filter(({ kind }) => kind === 'majorRepair')) {
        const number = Number(task.buildingId!.split('-')[1]);
        expect(day % 28).toBe(number % 28);
      }
    }
    for (let day = 1; day <= 56; day += 1) {
      expect(draws.get(day)).toBe(numbers.filter((number) => number % 28 === day % 28).length);
    }
    expect([...draws.values()].reduce((total, n) => total + n, 0)).toBe(80);
    expect(Math.max(...draws.values())).toBeLessThan(4);
  });

  it('come to about one draw in four', () => {
    const { dawn } = town(Array.from({ length: 56 }, () => 'M' as const));
    let repairs = 0;
    for (let day = 1; day <= 40 * 28; day += 1) {
      repairs += dawn(day).filter((task) => task.kind === 'majorRepair').length;
    }
    // 56 buildings × 40 periods = 2240 draws: 560, give or take 12%.
    expect(repairs).toBeGreaterThan(493);
    expect(repairs).toBeLessThan(627);
  }, 20_000);

  it('are office work at a shop, 10 s long and due in 7 days', () => {
    const { dawn } = town(Array.from({ length: 28 }, () => 'L' as const));
    let repair: Task | undefined;
    let day = 1;
    for (; !repair && day <= 200; day += 1) repair = dawn(day).find((task) => task.kind === 'majorRepair');
    expect(repair).toMatchObject({
      department: 'office', place: 'shop', baseSeconds: 10, createdTick: (day - 1) * 300, dueTick: (day + 6) * 300,
    });
  });
});

describe('announcements', () => {
  it('emits taskCreated after dayStarted', () => {
    const { state, run } = town(['S']);
    state.tick = 7 * 300 - 1;
    const events: GameEvent[] = run(1);
    expect(events.map(({ type }) => type).slice(0, 3)).toEqual(['dayStarted', 'taskCreated', 'taskCreated']);
  });
});
