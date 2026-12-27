import { describe, expect, it } from 'vitest';
import type { GameState, Job, Lot, Task, Worker } from '../../../contracts/types.ts';
import { makeTask, makeWorker } from '../../../testing/make.ts';
import { createQueue, doorstep, findPlaces, parkingSpot, parkingWay, standingOf } from './places.ts';

const lot = (id: string, kind: Lot['kind'], tile: [number, number], access: [number, number]): Lot =>
  ({ id, kind, tile: { x: tile[0], y: tile[1] }, access: { x: access[0], y: access[1] } });
const LOTS = [lot('l-shop', 'shop', [2, 0], [2, 1]), lot('l-home', 'building', [8, 0], [8, 1]), lot('l-free', 'building', [5, 0], [5, 1]), lot('l-near', 'building', [2, 2], [2, 1])];
const byId = new Map(LOTS.map((entry) => [entry.id, entry]));
const [SHOP, HOME, , NEAR] = LOTS as [Lot, Lot, Lot, Lot];
const base = {
  buildings: [{ id: 'home', lotId: 'l-home' }, { id: 'near', lotId: 'l-near' }], shops: [{ id: 'shop', lotId: 'l-shop' }], tick: 0,
} as unknown as GameState;
const stateWith = (tasks: Task[], tick = 0): GameState =>
  ({ ...base, tasks, tick, player: { id: 'player', pos: { x: 5, y: 1 }, movement: null, job: null, skills: { office: 80, cleaning: 80, maintenance: 80 } } });
const working = (taskId: string): Job => ({ taskId, phase: 'work', elapsedTicks: 0, totalTicks: 10, attempt: 1 });
const places = findPlaces(base, byId);
const see = (worker: Partial<Worker>, tasks: Task[] = [], tick = 0) => standingOf(stateWith(tasks, tick), makeWorker(worker), places);

describe('what someone who is not travelling is doing', () => {
  const clean = makeTask({ id: 'clean', kind: 'cleaning', buildingId: 'home' });
  const bill = makeTask({ id: 'bill', kind: 'bill', buildingId: 'home' });

  it('works in front of the building, whatever else is used from that road tile', () => {
    expect(see({ pos: { x: 8, y: 1 }, job: working('clean') }, [clean])).toEqual({ lot: HOME, tile: { x: 8, y: 1 }, working: true, atBuilding: true, outside: true });
    const near = makeTask({ id: 'near-by', kind: 'cleaning', buildingId: 'near' });
    expect(see({ pos: { x: 2, y: 1 }, job: working('near-by') }, [near]).lot).toBe(NEAR);
  });

  it('does paperwork inside the shop, except the player, who is always seen', () => {
    const at = { pos: { x: 2, y: 1 }, job: working('bill') };
    expect(see(at, [bill])).toMatchObject({ lot: SHOP, working: true, atBuilding: false, outside: false });
    const state = stateWith([bill]);
    expect(standingOf(state, { ...state.player, ...at }, places)).toMatchObject({ lot: SHOP, working: true, atBuilding: false, outside: true });
  });

  it('waits in front of the shop, and stays at home when absent or off duty', () => {
    const at = { pos: { x: 2, y: 1 }, weekend: { sat: false, sun: true } };
    expect(see(at)).toMatchObject({ lot: SHOP, working: false, outside: true });
    expect(see({ ...at, absentToday: true }).outside).toBe(false);
    // Day 5 is a Saturday, day 6 a Sunday, of 300 ticks each.
    expect(see(at, [], 1500).outside).toBe(false);
    expect(see(at, [], 1800).outside).toBe(true);
  });

  it('knows no lot in the middle of a road', () => {
    const state = stateWith([]);
    expect(standingOf(state, state.player, places)).toMatchObject({ lot: null, outside: true, working: false });
  });
});

describe('the pavement', () => {
  it('has a place in front of the lot for the player and four more, on whichever side it is', () => {
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      const front = lot('l', 'shop', [10 + dx, 10 + dy], [10, 10]);
      const spots = [0, 1, 2, 3, 4].map((spot) => doorstep(front, front.access, spot));
      for (const { x, y } of spots) {
        // Between the kerb, 0.33 from the middle of the road, and the lot.
        const out = (x - 10.5) * dx + (y - 10.5) * dy;
        expect(out).toBeGreaterThan(0.33);
        expect(out).toBeLessThan(0.5);
      }
      spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.15)));
      expect(new Set(spots.map(({ way }) => way)).size).toBe(1);
    }
    expect(doorstep(SHOP, SHOP.access, 0)).toMatchObject({ x: 2.5, way: 0 });
    expect(doorstep(null, { x: 4, y: 4 }, 0)).toMatchObject({ x: 4.5, way: 0 });
  });

  it('never shows anybody from behind', () => {
    const ways = [[0, -1], [0, 1], [-1, 0], [1, 0]].map(([dx, dy]) => doorstep(lot('l', 'shop', [dx!, dy!], [0, 0]), { x: 0, y: 0 }, 0).way);
    expect(ways).toEqual([0, 2, 2, 0]);
  });
});

describe('parking', () => {
  it('is at the right kerb and clear of the door', () => {
    // Going +x, the kerb is towards +y.
    const ahead = parkingSpot({ x: 0, y: 0 }, 2, 1);
    expect(ahead.y).toBeCloseTo(0.74);
    // People stand up to 0.2 to each side of the door, and half a van is 0.26 long.
    expect(ahead.x - 0.5).toBeGreaterThan(0.2 + 0.2);
    const before = parkingSpot({ x: 0, y: 0 }, 2, 2);
    expect(ahead.x - before.x).toBeGreaterThan(0.52);
    expect(0.5 - before.x).toBeGreaterThan(0.2 + 0.2);
    expect(parkingSpot({ x: 0, y: 0 }, 0, 1).x).toBeCloseTo(0.26);
    expect(parkingSpot({ x: 0, y: 0 }, 6, 1)).toMatchObject({ way: 6, y: expect.closeTo(0.26) });
  });

  it('has the lot on its right when nobody saw the car arrive', () => {
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      const spot = parkingSpot({ x: 0, y: 0 }, parkingWay(lot('l', 'building', [dx, dy], [0, 0])), 1);
      expect((spot.x - 0.5) * dx + (spot.y - 0.5) * dy).toBeCloseTo(0.24);
    }
  });
});

describe('the spots at a door', () => {
  it('go to whoever comes first and stay theirs', () => {
    const queue = createQueue();
    expect([queue.take('a', 'x', 2), queue.take('a', 'y', 2), queue.take('a', 'z', 2)]).toEqual([1, 2, 0]);
    expect([queue.take('a', 'x', 2), queue.take('a', 'y', 2)]).toEqual([1, 2]);
    queue.leave('x');
    expect(queue.take('a', 'y', 2)).toBe(2);
    expect(queue.take('a', 'z', 2)).toBe(1);
    expect(queue.take('b', 'z', 2)).toBe(1);
    expect(queue.take('a', 'x', 2)).toBe(1);
    queue.leave('nobody');
  });
});
