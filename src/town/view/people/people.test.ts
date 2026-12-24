import { Rectangle, Sprite, Texture, TextureSource, type Container } from 'pixi.js';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Actor, GameState, Job, Lot, Tile, Worker } from '../../../contracts/types.ts';
import { createBaseState } from '../../../engine/helpers.ts';
import { makeTask, makeWorker } from '../../../testing/make.ts';
import { visibleBox, type Camera } from '../camera.ts';
import { project } from '../iso.ts';
import { createLayers, type TownLayers } from '../layers.ts';
import { frames } from '../parts.ts';
import type { Art } from '../sprites.ts';
import { parkedAt, placeOf, trafficOf } from './ambient.ts';
import { createPeople, type People } from './people.ts';
import { parkingWay } from './places.ts';

const source = new TextureSource({ width: 10, height: 10 });
const textures = new Map(Object.entries(frames).map(([name, frame]) => {
  const [, , w, h, x, y] = frame as [number, number, number, number, number, number, number];
  return [name, new Texture({ source, label: name, frame: new Rectangle(0, 0, w, h), defaultAnchor: { x: x / w, y: y / h } })];
}));
const art: Art = { texture: (name) => textures.get(name)!, release: () => {} };
const view = { width: 1280, height: 720 };

let state: GameState;
let lots: Map<string, Lot>;
let shops: [Lot, Lot];
let home: Lot;
let layers: TownLayers;
let people: People;
let camera: Camera;
let time: number;
let still: boolean;

/** Every image on the map with its name and where it is, unless something above it is hidden. */
function seen(from: Container = layers.world, x = 0, y = 0): { name: string; x: number; y: number }[] {
  if (!from.visible) return [];
  if (from instanceof Sprite) return [{ name: from.texture.label!, x, y }];
  return from.children.flatMap((child) => seen(child, x + child.x, y + child.y));
}
const named = (pattern: RegExp) => seen().filter(({ name }) => pattern.test(name));
const images = (from: Container = layers.world): Sprite[] => (from instanceof Sprite ? [from] : from.children.flatMap((child) => images(child)));
const STAFF = /^(office|cleaning|maintenance)-(stand|work|ride)/;
const PLAYER = /^player-(stand|work|ride|car|van)/;

const lookAt = ({ x, y }: Tile, zoom = 0.45): void => {
  camera = { ...project(x + 0.5, y + 0.5), zoom };
  layers.show(visibleBox(camera, view));
};
/** One frame, this many seconds after the last. Returns whether the map must be drawn. */
const frame = (seconds = 0.016): boolean => {
  time += seconds;
  return people.update(state, time, camera, view, still);
};
/** The engine as far as the map can tell: a tick later, everybody is a tick further. */
const tick = (): void => {
  state.tick += 1;
  for (const actor of [state.player, ...state.workers]) {
    if (!actor.movement) continue;
    actor.movement.elapsedTicks += 1;
    if (actor.movement.elapsedTicks < actor.movement.totalTicks) continue;
    actor.pos = { ...actor.movement.route.path.at(-1)! };
    actor.movement = null;
  }
};
/** This many ticks of a tenth of a second at 60 frames per second. Returns how many frames were drawn. */
const run = (ticks: number, each: () => void = () => {}): number => {
  let drawn = 0;
  for (let i = 0; i < ticks; i += 1) {
    tick();
    for (let j = 0; j < 6; j += 1) {
      if (frame(1 / 60)) drawn += 1;
      each();
    }
  }
  return drawn;
};
const settle = (): void => {
  people.settle(state, lots);
  frame();
};
const hire = (count: number, pos: Tile, rest: Partial<Worker> = {}): void => {
  for (let i = 0; i < count; i += 1) state.workers.push(makeWorker({ id: `w${state.workers.length}`, pos: { ...pos }, ...rest }));
};
const work = (taskId: string): Job => ({ taskId, phase: 'work', elapsedTicks: 0, totalTicks: 1e6, attempt: 1 });
const travel = (actor: Actor, path: Tile[], ticksPerTile = 5, teleportAfter: number | null = null): void => {
  const distance = path.length - 1 - (teleportAfter === null ? 0 : 1);
  actor.movement = { route: { path, distance, teleportAfter }, elapsedTicks: 0, totalTicks: distance * ticksPerTile };
};
/** A straight piece of road of this length that begins at a tile. */
const roadFrom = ({ x, y }: Tile, length: number): Tile[] => {
  const roads = new Set(state.town.districts[0]!.roads.map((tile) => `${tile.x},${tile.y}`));
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const path = Array.from({ length: length + 1 }, (_, i) => ({ x: x + dx * i, y: y + dy * i }));
    if (path.every((tile) => roads.has(`${tile.x},${tile.y}`))) return path;
  }
  throw new Error('no such road');
};

beforeEach(() => {
  state = createBaseState(7);
  state.phase = 'running';
  lots = new Map(state.town.districts[0]!.lots.map((lot) => [lot.id, lot]));
  home = lots.get(state.buildings[0]!.lotId)!;
  shops = [...lots.values()].filter(({ kind }) => kind === 'shop').slice(0, 2) as [Lot, Lot];
  state.shops = shops.map(({ id }) => ({ id: `s-${id}`, lotId: id }));
  layers = createLayers(art);
  people = createPeople(art, layers);
  time = 100;
  still = false;
  lookAt(home.access);
});

describe('who is on the map', () => {
  it('has the player with a pin and a ring, and people of the town', () => {
    settle();
    expect(named(PLAYER)).toHaveLength(1);
    expect(named(/^player-(pin|ring)$/)).toHaveLength(2);
    expect(named(/^passer-/).length).toBeGreaterThan(0);
    expect(named(/^town-/).length).toBeGreaterThan(0);
    expect(named(STAFF)).toEqual([]);
  });

  it('shows two of those who work at a building and nobody who does paperwork', () => {
    state.tasks = [makeTask({ id: 'clean', kind: 'cleaning', buildingId: state.buildings[0]!.id }), makeTask({ id: 'bill', kind: 'bill' })];
    hire(5, home.access, { job: work('clean') });
    settle();
    expect(named(STAFF)).toHaveLength(2);
    expect(named(STAFF).every(({ name }) => name.includes('-work-'))).toBe(true);
    // Someone finishes and goes home: another comes out.
    state.workers.shift();
    run(4);
    expect(named(STAFF)).toHaveLength(2);
    state.workers = [];
    hire(3, shops[0].access, { job: work('bill') });
    lookAt(shops[0].access);
    run(4);
    expect(named(STAFF)).toEqual([]);
  });

  it('shows four of those who wait at a shop, and nobody absent or off duty', () => {
    hire(6, shops[0].access);
    lookAt(shops[0].access);
    settle();
    const idle = named(STAFF);
    expect(idle).toHaveLength(4);
    expect(idle.every(({ name }) => name.includes('-stand-'))).toBe(true);
    expect(new Set(idle.map(({ x, y }) => `${x},${y}`))).toHaveLength(4);
    for (const worker of state.workers) worker.absentToday = true;
    run(4);
    expect(named(STAFF)).toEqual([]);
  });

  it('forgets who was dismissed', () => {
    hire(1, home.access);
    settle();
    expect(named(STAFF)).toHaveLength(1);
    state.workers.pop();
    expect(frame()).toBe(true);
    expect(named(STAFF)).toEqual([]);
  });
});

describe('movement', () => {
  it('goes on between two ticks of the engine, a little on every frame', () => {
    settle();
    travel(state.player, roadFrom(home.access, 4));
    run(4);
    const xs: number[] = [];
    run(6, () => xs.push(named(PLAYER)[0]!.x));
    const steps = xs.slice(1).map((x, i) => Math.abs(x - xs[i]!));
    // 2 tiles a second, 128 world pixels sideways for each: 4.3 a frame.
    expect(Math.min(...steps)).toBeGreaterThan(3);
    expect(Math.max(...steps)).toBeLessThan(5.6);
  });

  it('stops dead when the game is paused, the town with it', () => {
    hire(1, home.access);
    settle();
    travel(state.workers[0]!, roadFrom(home.access, 4));
    run(5);
    state.paused = true;
    for (let i = 0; i < 30; i += 1) frame();
    const before = seen();
    for (let i = 0; i < 30; i += 1) expect(frame()).toBe(false);
    expect(frame(3600)).toBe(false);
    expect(seen()).toEqual(before);
  });

  it('starts in the right place when a save is loaded, without any show', () => {
    settle();
    const path = roadFrom(home.access, 4);
    travel(state.player, path);
    state.player.movement!.elapsedTicks = 10;
    state.tick = 5000;
    expect(frame()).toBe(true);
    const [me] = named(PLAYER);
    const middle = project(path[2]!.x + 0.5, path[2]!.y + 0.5);
    // In its own lane, so not on the very middle of the road.
    expect(Math.hypot(me!.x - middle.x, me!.y - middle.y)).toBeLessThan(40);
  });

  it('has no pin while the first shop is chosen: it would cover those of the lots', () => {
    state.phase = 'choosingShop';
    frame();
    frame();
    expect(named(PLAYER)).toHaveLength(1);
    expect(named(/^player-pin$/)).toEqual([]);
    state.phase = 'running';
    expect(frame()).toBe(true);
    expect(named(/^player-pin$/)).toHaveLength(1);
    // Sold, and at the start again.
    state.phase = 'choosingShop';
    frame();
    expect(named(/^player-pin$/)).toEqual([]);
  });

  it('has the pin over the player all the way', () => {
    settle();
    travel(state.player, roadFrom(home.access, 4));
    const gaps: number[] = [];
    const xs: number[] = [];
    run(15, () => {
      const [[pin], [me]] = [named(/^player-pin$/), named(/^player-ride/)];
      if (!me) return;
      gaps.push(Math.abs(pin!.x - me.x));
      xs.push(pin!.x);
    });
    expect(Math.max(...gaps)).toBeLessThan(1);
    expect(Math.abs(xs.at(-1)! - xs[0]!)).toBeGreaterThan(200);
  });

  it('does not go back to where a trip was stopped after a job that needs no travel', () => {
    settle();
    const path = roadFrom(home.access, 4);
    travel(state.player, path, 10);
    run(25);
    state.player.movement = null;
    state.player.pos = path[2]!;
    run(5);
    const height = (): number => images().find(({ texture }) => PLAYER.test(texture.label!))!.parent!.scale.y;
    expect(height()).toBe(1);
    state.player.job = work('paper');
    // They do not slide to the door: they pop up there.
    tick();
    frame();
    expect(height()).toBeLessThan(0.5);
    run(5);
    expect(height()).toBe(1);
    const [atWork] = named(PLAYER);
    state.player.job = null;
    run(5);
    const [after] = named(PLAYER);
    expect(after!.name).toContain('-stand-');
    expect([after!.x, after!.y]).toEqual([atWork!.x, atWork!.y]);
  });

  it('forgets where someone was halted when another save is loaded', () => {
    settle();
    const path = roadFrom(home.access, 4);
    travel(state.player, path, 10);
    run(25);
    state.player.movement = null;
    state.player.pos = path[2]!;
    run(5);
    const [halted] = named(PLAYER);
    const third = project(path[2]!.x + 0.5, path[2]!.y + 0.5);
    expect(Math.hypot(halted!.x - third.x, halted!.y - third.y)).toBeGreaterThan(40);
    state.tick = 9000;
    state.player.pos = path[4]!;
    frame();
    const [me] = named(PLAYER);
    const last = project(path[4]!.x + 0.5, path[4]!.y + 0.5);
    expect(Math.hypot(me!.x - last.x, me!.y - last.y)).toBeLessThan(90);
  });

  it('costs no drawing when it is out of sight', () => {
    still = true;
    hire(1, shops[1].access);
    settle();
    for (let i = 0; i < 5; i += 1) frame();
    lookAt({ x: home.access.x + 200, y: home.access.y });
    for (let i = 0; i < 5; i += 1) frame();
    travel(state.workers[0]!, roadFrom(shops[1].access, 4));
    expect(run(8)).toBe(0);
    expect(named(STAFF)).toEqual([]);
  });
});

describe('vehicles', () => {
  it('are scooters first, then cars and vans, parked outside while their owner works', () => {
    state.tasks = [makeTask({ id: 'clean', kind: 'cleaning', buildingId: state.buildings[0]!.id })];
    const kinds: string[] = [];
    for (const level of [0, 1, 2]) {
      state.vehicleLevel = level;
      state.workers = [];
      hire(1, home.access);
      settle();
      const [worker] = state.workers as [Worker];
      const there = roadFrom(home.access, 4);
      travel(worker, there.toReversed());
      run(6);
      kinds.push(named(/^(team-|cleaning-ride)/).map(({ name }) => name.replace(/-\d$/, '')).join());
      expect(named(/^cleaning-(stand|work)/)).toEqual([]);
      worker.job = work('clean');
      run(18);
      expect(named(/^cleaning-work/)).toHaveLength(1);
      expect(named(/^team-/)).toHaveLength(level === 0 ? 0 : 1);
      expect(named(/^cleaning-load/)).toHaveLength(level === 0 ? 0 : 1);
    }
    expect(kinds).toEqual(['cleaning-ride', 'team-car', 'team-van']);
  });

  it('stay parked when the work is done, until their owner sets out', () => {
    // A shop on the other side of the same piece of road takes nobody away from the building.
    const over = { x: 2 * home.access.x - home.tile.x, y: 2 * home.access.y - home.tile.y };
    lots.set('l-over', { id: 'l-over', kind: 'shop', tile: over, access: home.access });
    state.shops.push({ id: 's-over', lotId: 'l-over' });
    state.tasks = [makeTask({ id: 'clean', kind: 'cleaning', buildingId: state.buildings[0]!.id })];
    for (const level of [1, 2]) {
      state.vehicleLevel = level;
      const there = roadFrom(home.access, 4).toReversed();
      state.player.job = { ...work('clean'), phase: 'travel' };
      settle();
      travel(state.player, there);
      run(22);
      state.player.job = work('clean');
      run(5);
      const vehicle = named(/^player-(car|van)/);
      const me = named(/^player-work/);
      expect([vehicle.length, me.length]).toEqual([1, 1]);
      state.player.job = null;
      run(5);
      expect(named(/^player-(car|van)/)).toEqual(vehicle);
      const [idle] = named(/^player-stand/);
      expect([idle!.x, idle!.y]).toEqual([me[0]!.x, me[0]!.y]);
      travel(state.player, there.toReversed());
      run(10);
      expect(named(/^player-(car|van|stand|work)/)).toHaveLength(1);
      expect(named(/^player-(car|van)/)[0]!.x).not.toBe(vehicle[0]!.x);
      run(15);
    }
  });

  it('are still there when a save is loaded with the player at a building', () => {
    state.vehicleLevel = 1;
    settle();
    expect(named(/^player-car/)).toHaveLength(1);
  });

  it('do not appear beside someone stopped on the way at the door of a building', () => {
    state.vehicleLevel = 1;
    settle();
    const path = roadFrom(home.access, 4);
    travel(state.player, [...path.slice(0, 3).toReversed(), ...path.slice(1, 4)], 10);
    run(23);
    // The road leads past the building they started from.
    state.player.movement = null;
    state.player.pos = { ...home.access };
    run(5);
    expect(named(/^player-stand/)).toHaveLength(1);
    expect(named(/^player-car/)).toEqual([]);
  });

  it('stay the same on a trip during which better ones are bought', () => {
    state.vehicleLevel = 1;
    settle();
    travel(state.player, roadFrom(home.access, 4));
    run(5);
    state.vehicleLevel = 2;
    run(5);
    expect(named(/^player-car/)).toHaveLength(1);
    expect(named(/^player-van/)).toEqual([]);
  });

  it('make the traffic go round where they are parked', () => {
    const [district] = state.town.districts;
    const { cars } = trafficOf(state.town.seed, district!);
    // A moment at which a car of the town drives by a building, on its side of the road.
    const passing = (() => {
      for (let life = 2; life < 60; life += 0.1) for (const car of cars) {
        const { x, y, way } = placeOf(car, life);
        const by = [...lots.values()].find(({ kind, access }) => kind === 'building' && access.x === Math.floor(x) && access.y === Math.floor(y));
        if (by && way % 2 === 0 && parkingWay(by) === way && Math.abs((way % 4 === 0 ? y : x) % 1 - 0.5) < 0.1) return { life, car, by, way };
      }
      throw new Error('no car passes any building');
    })();
    const { life, car, by, way } = passing;
    state.vehicleLevel = 2;
    state.buildings[0]!.lotId = by.id;
    state.tasks = [makeTask({ id: 'clean', kind: 'cleaning', buildingId: state.buildings[0]!.id })];
    hire(1, by.access, { job: work('clean') });
    lookAt(by.access);
    settle();
    const passed = Math.round(life / 0.05);
    for (let i = 0; i < passed; i += 1) frame(0.05);
    const parked = new Set([parkedAt(by.access, way)]);
    const [round, straight] = [placeOf(car, passed * 0.05, parked), placeOf(car, passed * 0.05)].map(({ x, y }) => project(x, y));
    const distance = (to: { x: number; y: number }): number => Math.min(...named(/^town-/).map(({ x, y }) => Math.hypot(x - to.x, y - to.y)));
    expect(distance(round!)).toBeLessThan(1);
    expect(distance(straight!)).toBeGreaterThan(15);
  });

  it('have two places at a building, which come free again, and never stand in each other', () => {
    state.vehicleLevel = 2;
    state.tasks = [makeTask({ id: 'clean', kind: 'cleaning', buildingId: state.buildings[0]!.id })];
    const there = roadFrom(home.access, 4).toReversed();
    // Not at this building, where the player's own van would take a place.
    state.player.pos = { ...shops[0].access };
    settle();
    hire(4, there[0]!);
    for (const [i, worker] of state.workers.entries()) {
      worker.job = { ...work('clean'), phase: 'travel' };
      travel(worker, there, 5 + i);
    }
    run(50);
    for (const worker of state.workers) worker.job = work('clean');
    run(5);
    const parked = named(/^team-van/);
    expect(parked).toHaveLength(2);
    // A van is half a tile long, which is 64 world pixels sideways.
    expect(Math.abs(parked[0]!.x - parked[1]!.x)).toBeGreaterThan(64);
    // The first two are done.
    state.workers.splice(0, 2);
    run(5);
    expect(named(/^team-van/)).toHaveLength(0);
    const [late] = state.workers as [Worker];
    late.job = null;
    late.pos = there[0]!;
    travel(late, there);
    late.job = { ...work('clean'), phase: 'travel' };
    run(25);
    late.job = work('clean');
    run(5);
    expect(named(/^team-van/)).toHaveLength(1);
  });
});

describe('the jump between shops', () => {
  const RINGS = /^jump-ring$/;
  /** A worker walks a tile to the first shop, jumps, and walks on from the second. Stops right after the jump. */
  const jump = (): void => {
    const [from, to] = [roadFrom(shops[0].access, 1), roadFrom(shops[1].access, 3)];
    hire(1, from[1]!);
    settle();
    travel(state.workers[0]!, [from[1]!, from[0]!, ...to], 5, 1);
    run(5);
    expect(named(RINGS)).toEqual([]);
    run(3);
  };

  it('shows at the shop of departure and at the one of arrival', () => {
    // From far enough to see both.
    const middle = { x: (shops[0].tile.x + shops[1].tile.x) / 2, y: (shops[0].tile.y + shops[1].tile.y) / 2 };
    lookAt(middle, 0.12);
    jump();
    const rings = named(RINGS);
    expect(rings).toHaveLength(2);
    for (const { access } of shops) {
      const at = project(access.x + 0.5, access.y + 0.5);
      expect(Math.min(...rings.map(({ x, y }) => Math.hypot(x - at.x, y - at.y)))).toBeLessThan(80);
    }
    expect(named(/^jump-star$/).length).toBeGreaterThan(4);
    expect(named(STAFF)).toHaveLength(1);
    run(10);
    expect(named(/^jump-/)).toEqual([]);
  });

  it('costs nothing where nobody sees it', () => {
    still = true;
    lookAt({ x: home.access.x + 300, y: home.access.y });
    settle();
    for (let i = 0; i < 5; i += 1) frame();
    jump();
    expect(run(2)).toBe(0);
    expect(named(/^jump-/)).toEqual([]);
  });

  it('is one show for all who leave together', () => {
    const middle = { x: (shops[0].tile.x + shops[1].tile.x) / 2, y: (shops[0].tile.y + shops[1].tile.y) / 2 };
    lookAt(middle, 0.12);
    const [from, to] = [roadFrom(shops[0].access, 1), roadFrom(shops[1].access, 3)];
    hire(12, from[1]!);
    settle();
    for (const worker of state.workers) travel(worker, [from[1]!, from[0]!, ...to], 5, 1);
    run(8);
    expect(named(RINGS)).toHaveLength(2);
  });

  it('is a quiet ring under reduced motion', () => {
    still = true;
    const middle = { x: (shops[0].tile.x + shops[1].tile.x) / 2, y: (shops[0].tile.y + shops[1].tile.y) / 2 };
    lookAt(middle, 0.12);
    jump();
    expect(named(RINGS)).toHaveLength(2);
    expect(named(/^jump-(star|puff)$/)).toEqual([]);
  });

  it('is not made up for someone who had jumped before the map opened', () => {
    const [from, to] = [roadFrom(shops[0].access, 1), roadFrom(shops[1].access, 3)];
    hire(1, from[1]!);
    travel(state.workers[0]!, [from[1]!, from[0]!, ...to], 5, 1);
    state.workers[0]!.movement!.elapsedTicks = 8;
    state.tick = 8;
    lookAt(shops[1].access);
    settle();
    run(2);
    expect(named(/^jump-/)).toEqual([]);
    expect(named(STAFF)).toHaveLength(1);
  });
});

describe('reduced motion', () => {
  it('leaves the traffic out, and nothing moves that is not at work', () => {
    still = true;
    settle();
    frame();
    expect(named(/^town-/)).toEqual([]);
    expect(named(/^passer-/).length).toBeGreaterThan(0);
    expect(run(10)).toBe(0);
    travel(state.player, roadFrom(home.access, 4));
    expect(run(10)).toBeGreaterThan(50);
  });
});

it('has the traffic of the town that is on show, after another company began', () => {
  lookAt({ x: 12, y: 12 }, 0.1);
  settle();
  state = { ...createBaseState(8), phase: 'running' };
  lots = new Map(state.town.districts[0]!.lots.map((lot) => [lot.id, lot]));
  settle();
  const { cars } = trafficOf(8, state.town.districts[0]!);
  const wanted = cars.map((car) => placeOf(car, 0)).map(({ x, y }) => project(x, y));
  const shown = named(/^town-/);
  expect(shown).toHaveLength(cars.length);
  for (const { x, y } of wanted) expect(Math.min(...shown.map((car) => Math.hypot(car.x - x, car.y - y)))).toBeLessThan(5);
});

it('leaves nothing behind', () => {
  hire(3, home.access);
  settle();
  run(3);
  people.destroy();
  expect(seen()).toEqual([]);
  expect([...textures.values()].some(({ destroyed }) => destroyed)).toBe(false);
});
