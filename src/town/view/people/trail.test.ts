import { describe, expect, it } from 'vitest';
import type { Actor, GameState, Movement, Route, Tile } from '../../../contracts/types.ts';
import { businessModule } from '../../../engine/business/index.ts';
import { coreModule } from '../../../engine/core/index.ts';
import { createEngine } from '../../../engine/engine.ts';
import { troubleModule } from '../../../engine/trouble/index.ts';
import { randomFrom } from '../../../rules/random.ts';
import { makeSample } from '../../../testing/samples.ts';
import { createClock } from './clock.ts';
import { createTrail, type Doors, type Ground, type Manner, type Trail, type Travelling } from './trail.ts';

const tiles = (...list: [number, number][]): Tile[] => list.map(([x, y]) => ({ x, y }));
const row = (from: number, to: number, y = 0): Tile[] =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => ({ x: from + Math.sign(to - from) * i, y }));
const go = (path: Tile[], elapsedTicks = 0, teleportAfter: number | null = null, ticksPerTile = 10): Movement => {
  const distance = path.length - 1 - (teleportAfter === null ? 0 : 1);
  const route: Route = { path, teleportAfter, distance };
  return { route, elapsedTicks, totalTicks: distance * ticksPerTile };
};
const NO_DOORS: Doors = { out: null, in: null, end: null, short: 0 };
const MIDDLE: Manner = { side: 0, lag: 0 };

/** Follows an actor whose route is `movement` from tick 100 on. */
function watch(trail: Trail, seen: Ground | null = null, manner = MIDDLE, doors = NO_DOORS) {
  const actor: Actor = { id: 'w', pos: { x: 0, y: 0 }, movement: null, job: null };
  return {
    actor,
    at(tick: number, shown = tick): Travelling | null {
      trail.follow(actor, tick, () => ({ seen, manner, doors }));
      return trail.show(shown);
    },
  };
}

describe('someone on a route', () => {
  it('is as far along as the engine says: distance times the share of the time', () => {
    const { actor, at } = watch(createTrail());
    actor.movement = go(row(0, 4), 10);
    expect(at(110)).toMatchObject({ x: 1.5, y: 0.5, way: 2, jumped: false });
    actor.movement.elapsedTicks = 25;
    expect(at(125)).toMatchObject({ x: 3, y: 0.5 });
    // Between two ticks.
    expect(at(125, 124.5)!.x).toBeCloseTo(2.95);
  });

  it('jumps once it has walked past the tile of the shop, and not on it', () => {
    const { actor, at } = watch(createTrail());
    // Two tiles to the shop at x 2, then on from the shop at (20, 5).
    actor.movement = go([...row(0, 2), ...row(20, 23, 5)], 20, 2);
    expect(at(120)).toMatchObject({ x: 2.5, y: 0.5, jumped: false });
    actor.movement.elapsedTicks = 21;
    const after = at(121)!;
    expect(after).toMatchObject({ y: 5.5, jumped: true });
    expect(after.x).toBeCloseTo(20.6);
    actor.movement.elapsedTicks = 45;
    expect(at(145)!.x).toBeCloseTo(23);
  });

  it('leaves from where they stood, and ends at the door of where they go', () => {
    const doors = { ...NO_DOORS, end: { x: 4.5, y: 0.1 } };
    const { actor, at } = watch(createTrail(), { x: 0.7, y: 0.9 }, { side: 0.1, lag: 0 }, doors);
    actor.movement = go(row(0, 4));
    const start = at(100)!;
    expect([start.x, start.y]).toEqual([0.7, 0.9]);
    actor.movement.elapsedTicks = 20;
    expect(at(120)!.y).toBeCloseTo(0.6);
    actor.movement.elapsedTicks = 40;
    const end = at(140, 139.999)!;
    expect(end.x).toBeCloseTo(4.5, 2);
    expect(end.y).toBeCloseTo(0.1, 2);
    expect(at(140)).toBeNull();
  });

  it('goes to the doors of both shops of a jump', () => {
    const doors = { ...NO_DOORS, out: { x: 2.5, y: 0.1 }, in: { x: 20.5, y: 5.9 } };
    const { actor, at } = watch(createTrail(), null, MIDDLE, doors);
    actor.movement = go([...row(0, 2), ...row(20, 23, 5)], 20, 2);
    expect(at(120)!.y).toBeCloseTo(0.1);
    expect(at(120, 120.01)!.y).toBeCloseTo(5.9, 2);
    actor.movement.elapsedTicks = 26;
    expect(at(126)!.y).toBeCloseTo(5.5);
  });

  it('stops short of a parking place before the end, without going back', () => {
    const doors = { ...NO_DOORS, end: { x: 4, y: 0.7 }, short: 0.5 };
    const { actor, at } = watch(createTrail(), null, MIDDLE, doors);
    actor.movement = go(row(0, 4), 40);
    let last = -1;
    for (let tick = 100; tick < 140; tick += 0.25) {
      const { x } = at(140, tick)!;
      expect(x).toBeGreaterThanOrEqual(last);
      last = x;
    }
    expect(last).toBeCloseTo(4);
  });

  it('hangs back on the open road only, and never moves backwards', () => {
    const { actor, at } = watch(createTrail(), null, { side: 0, lag: 1.2 });
    actor.movement = go(row(0, 8), 40);
    expect(at(140)!.x).toBeCloseTo(3.3);
    let last = 0.5;
    for (let tick = 100; tick < 180; tick += 0.5) {
      const { x } = at(140, tick)!;
      expect(x).toBeGreaterThanOrEqual(last);
      last = x;
    }
    // Half a tick before the end there are 0.05 tiles to go, and 0.03 of the 1.2 to make up.
    expect(last).toBeCloseTo(8.42);
  });

  it('is the same trip in a copied state', () => {
    let begun = 0;
    const trail = createTrail();
    const actor: Actor = { id: 'w', pos: { x: 0, y: 0 }, movement: go(row(0, 4), 5), job: null };
    const follow = (who: Actor, tick: number) => trail.follow(who, tick, () => {
      begun += 1;
      return { seen: null, manner: MIDDLE, doors: NO_DOORS };
    });
    follow(actor, 105);
    actor.movement!.elapsedTicks = 6;
    follow(structuredClone(actor), 106);
    expect(begun).toBe(1);
    // The same way again, later, is another trip.
    follow({ ...actor, movement: go(row(0, 4)) }, 180);
    expect(begun).toBe(2);
  });
});

describe('someone stopped on the way', () => {
  /** Walks 3.7 tiles of a road along x, is stopped, and gets this route. Returns places from then on. */
  function redirected(path: Tile[], lag = 0): Travelling[] {
    const { actor, at } = watch(createTrail(), null, { side: 0, lag });
    actor.movement = go(row(0, 9), 37);
    at(137, 136);
    const next = go(path, 0);
    actor.movement = next;
    actor.pos = path[0]!;
    const places = [at(137, 136.5)!, at(137, 136.99)!];
    for (let tick = 137; tick < 137 + next.totalTicks; tick += 0.5) {
      next.elapsedTicks = Math.floor(tick) - 137;
      places.push(at(Math.floor(tick) + 1 > 137 + next.totalTicks ? 137 : 137 + next.elapsedTicks, tick)!);
    }
    return places;
  }

  it('goes on ahead from where they were seen, though the engine puts them back on the last tile', () => {
    for (const lag of [0, 1]) {
      const xs = redirected(row(3, 8), lag).map(({ x }) => x);
      expect(xs[1]).toBeCloseTo(4.2 - lag, 1);
      xs.slice(1).forEach((x, i) => {
        expect(x).toBeGreaterThanOrEqual(xs[i]!);
        expect(x - xs[i]!).toBeLessThan(0.16);
        // 0.05 tiles are walked each time on the new trip. They keep moving until they are level with the engine.
        if (i >= 2) expect(x - xs[i]!).toBeGreaterThan(0.02);
      });
      expect(xs.at(-1)).toBeCloseTo(8.45, 1);
    }
  });

  it('turns round and drives back the way they came', () => {
    const xs = redirected(row(3, 0)).map(({ x }) => x);
    expect(xs[1]).toBeCloseTo(4.2, 1);
    // From the first moment of the new trip on.
    xs.slice(3).forEach((x, i) => {
      expect(x).toBeLessThanOrEqual(xs[i + 2]!);
      expect(xs[i + 2]! - x).toBeLessThan(0.12);
    });
    expect(xs.at(-1)).toBeCloseTo(0.55, 1);
  });

  it('keeps to the road when the new way is round the corner behind them', () => {
    for (const lag of [0, 1]) {
      const places = redirected([{ x: 3, y: 0 }, { x: 3, y: 1 }, { x: 3, y: 2 }, { x: 3, y: 3 }], lag);
      places.slice(1).forEach(({ x, y }, i) => {
        expect(Math.hypot(x - places[i]!.x, y - places[i]!.y)).toBeLessThan(0.2);
        // The road runs along y 0 to 1 and x 3 to 4.
        expect(Math.abs(y - 0.5) < 0.01 || Math.abs(x - 3.5) < 0.01 || (Math.abs(x - 3.5) < 0.5 && Math.abs(y - 0.5) < 0.5)).toBe(true);
      });
    }
  });

  it('stands on the pavement right there, and leaves from there', () => {
    const trail = createTrail();
    const { actor, at } = watch(trail);
    actor.movement = go(row(0, 9), 37);
    at(137, 136);
    expect(trail.halt).toBeNull();
    Object.assign(actor, { movement: null, pos: { x: 3, y: 0 } });
    // The map still shows the last moments before the stop.
    expect(at(138, 136.9)!.x).toBeCloseTo(4.19);
    expect(at(138, 137.2)).toBeNull();
    const halt = trail.halt!;
    expect(halt.x).toBeCloseTo(4.2);
    expect(halt.y).toBeCloseTo(0.9);

    const from = watch(trail, halt);
    from.actor.movement = go(row(3, 8), 1);
    const first = from.at(301, 300)!;
    expect([first.x, first.y]).toEqual([expect.closeTo(4.2), expect.closeTo(0.9)]);
    let last = first.x;
    for (let tick = 300; tick < 350; tick += 0.5) {
      const { x } = from.at(301, tick)!;
      expect(x).toBeGreaterThanOrEqual(last - 1e-9);
      last = x;
    }
  });

  it('goes no further when stopped on the very last tick, a tile short for the engine', () => {
    const trail = createTrail();
    const { actor, at } = watch(trail);
    actor.movement = go(row(0, 3), 2, null, 1);
    at(102, 101);
    // The command comes before the step, so the tick is the one they would have arrived on.
    Object.assign(actor, { movement: null, pos: { x: 2, y: 0 } });
    expect(at(103, 102.5)).toBeNull();
    expect(trail.halt!.x).toBeCloseTo(2.5);
  });

  it('forgets the place once they have worked there', () => {
    const trail = createTrail();
    const { actor, at } = watch(trail);
    actor.movement = go(row(0, 9), 37);
    at(137, 136);
    Object.assign(actor, { movement: null, pos: { x: 3, y: 0 } });
    at(138);
    expect(trail.halt).not.toBeNull();
    actor.job = { taskId: 'bill', phase: 'work', elapsedTicks: 0, totalTicks: 10, attempt: 1 };
    at(139);
    actor.job = null;
    at(150);
    expect(trail.halt).toBeNull();
    // Stopped on another trip, they stand where that one ended.
    actor.movement = go(row(3, 9), 12);
    at(212, 211);
    actor.movement = null;
    actor.pos = { x: 4, y: 0 };
    at(213);
    expect(trail.halt!.x).toBeCloseTo(4.7);
  });

  it('comes up to the corner on the road before turning, when it hung back', () => {
    const { actor, at } = watch(createTrail(), null, { side: 0, lag: 1 });
    actor.movement = go(row(0, 9), 31);
    expect(at(131)!.x).toBeCloseTo(2.6);
    // The engine is just past tile 3, where the new way turns off.
    actor.movement = go(tiles([3, 0], [3, 1], [3, 2], [3, 3]));
    actor.pos = { x: 3, y: 0 };
    let before = 0;
    let last = { x: 2.6, y: 0.5 };
    for (let tick = 131; tick < 161; tick += 0.25) {
      const { x, y } = at(131, tick)!;
      // 0.025 tiles walked, and 0.9 to make up over three tiles: 1.3 times as fast.
      expect(Math.hypot(x - last.x, y - last.y)).toBeLessThan(0.025 * 1.35);
      last = { x, y };
      if (x >= 3) continue;
      before += 1;
      expect(y).toBeCloseTo(0.5);
    }
    expect(before).toBeGreaterThan(1);
  });

  it('is not left standing halfway once they have arrived', () => {
    const trail = createTrail();
    const { actor, at } = watch(trail);
    actor.movement = go(row(0, 2), 19);
    at(119, 118);
    Object.assign(actor, { movement: null, pos: { x: 2, y: 0 } });
    expect(at(120, 119)).not.toBeNull();
    expect(at(120)).toBeNull();
    expect(trail.halt).toBeNull();
    expect(trail.arrival).toBe(2);
  });
});

describe('a new trip that starts at the end of one still on show', () => {
  it('waits until that one has been shown to its end', () => {
    const { actor, at } = watch(createTrail());
    actor.movement = go(row(0, 2), 19);
    at(119, 118);
    actor.movement = go(tiles([2, 0], [2, 1], [2, 2]), 0);
    expect(at(120, 119)!.x).toBeCloseTo(2.4);
    expect(at(121, 119.5)!.x).toBeCloseTo(2.45);
  });

  it('begins where that one ends', () => {
    const doors = { ...NO_DOORS, end: { x: 2.5, y: 0.1 } };
    const { actor, at } = watch(createTrail(), { x: 77, y: 77 }, MIDDLE, doors);
    actor.movement = go(row(0, 2), 19);
    at(119, 118);
    // It arrived with tick 120 and was sent on at once.
    actor.movement = go(tiles([2, 0], [2, 1], [2, 2]), 0);
    const before = at(120, 119.99)!;
    const after = at(120, 120.01)!;
    expect(Math.hypot(before.x - after.x, before.y - after.y)).toBeLessThan(0.02);
    expect(after.y).toBeCloseTo(0.1, 1);
  });
});

describe('with the real engine', { timeout: 30_000 }, () => {
  /** Tiles moved in a frame of 1/60 s: 6 per second at most, and somewhat more while catching up. */
  const FARTHEST = 0.3;

  it('nobody ever leaps, whatever the player and the workers are told', () => {
    const engine = createEngine([coreModule, troubleModule, businessModule]);
    const state: GameState = makeSample('busy');
    const random = randomFrom(5);
    const clock = createClock();
    const people = new Map([state.player, ...state.workers].map((actor) => [actor.id, { trail: createTrail(), seen: null as Travelling | null }]));
    let [trips, jumps, redirections] = [0, 0, 0];
    for (let frame = 0; frame < 60 * 90; frame += 1) {
      if (frame % 6 === 0) {
        const roll = random();
        const open = state.tasks.filter(({ assignee, blockedBy, kind }) => !assignee && !blockedBy && kind !== 'meeting');
        const task = open[Math.floor(random() * open.length)];
        const worker = state.workers[Math.floor(random() * state.workers.length)]!;
        if (state.player.movement && roll < 0.2) redirections += 1;
        engine.advance(state, [
          ...(roll < 0.2 && task ? [{ type: 'startTask', taskId: task.id } as const] : []),
          ...(roll > 0.96 ? [{ type: 'abandonTask' } as const] : []),
          ...(roll > 0.4 && roll < 0.6 && task ? [{ type: 'assignWorker', workerId: worker.id, taskId: task.id } as const] : []),
        ]);
      }
      const { shown } = clock.read(state.tick, 1 / 60);
      for (const actor of [state.player, ...state.workers]) {
        const person = people.get(actor.id)!;
        person.trail.follow(actor, state.tick, () => {
          trips += 1;
          return { seen: person.seen, manner: { side: 0.1, lag: actor === state.player ? 0 : 0.8 }, doors: NO_DOORS };
        });
        const now = person.trail.show(shown);
        if (!now) continue;
        const before = person.seen;
        if (before && now.jumped && !before.jumped) jumps += 1;
        else if (before) expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan(FARTHEST);
        person.seen = now;
      }
    }
    // The game was not a quiet one.
    expect(trips).toBeGreaterThan(60);
    expect(jumps).toBeGreaterThan(5);
    expect(redirections).toBeGreaterThan(10);
  });
});
