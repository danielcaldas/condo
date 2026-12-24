import { describe, expect, it } from 'vitest';
import { generateDistrict } from '../../generator.ts';
import { roadMap } from '../streets.ts';
import { parkedAt, placeOf, trafficOf } from './ambient.ts';

const SEEDS = [1, 7, 31, 99];
const towns = SEEDS.flatMap((seed) => [0, 1, 5].map((index) => {
  const district = generateDistrict(seed, index);
  return { seed, district, traffic: trafficOf(seed, district) };
}));
/** From the middle of the tile it is on, the larger of the two distances and the smaller one. */
const offset = ({ x, y }: { x: number; y: number }): [number, number] => {
  const [a, b] = [Math.abs(x - Math.floor(x) - 0.5), Math.abs(y - Math.floor(y) - 0.5)];
  return [Math.max(a, b), Math.min(a, b)];
};

const KERB = 0.33;
/** How far a place on a road is from the nearest pavement: a strip along sides without road, or a corner. */
function toKerb(roads: ReturnType<typeof roadMap>, { x, y }: { x: number; y: number }): number {
  const [tx, ty] = [Math.floor(x), Math.floor(y)];
  const [ax, ay] = [x - tx - 0.5, y - ty - 0.5];
  const distances = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) =>
    (roads.has(tx + dx!, ty + dy!) ? Infinity : KERB - (ax * dx! + ay * dy!)));
  for (const cx of [-1, 1]) for (const cy of [-1, 1]) distances.push(Math.hypot(Math.max(KERB - ax * cx, 0), Math.max(KERB - ay * cy, 0)));
  return Math.min(...distances);
}

describe('the life of the town', () => {
  it('is always the same for the same district, and another for another', () => {
    const district = generateDistrict(7, 0);
    expect(trafficOf(7, district)).toEqual(trafficOf(7, generateDistrict(7, 0)));
    expect(trafficOf(7, generateDistrict(7, 1))).not.toEqual(trafficOf(7, district));
    expect(trafficOf(8, district)).not.toEqual(trafficOf(7, district));
  });

  it('has some cars and a few people in every district', () => {
    for (const { traffic: { cars, passers } } of towns) {
      expect(cars.length).toBeGreaterThanOrEqual(5);
      expect(cars.length).toBeLessThanOrEqual(9);
      expect(passers.length).toBeGreaterThanOrEqual(8);
      expect(passers.length).toBeLessThanOrEqual(14);
    }
  });

  it('keeps cars on the road and people on the pavement or the crossings', () => {
    for (const { district, traffic } of towns) {
      const roads = roadMap([district]);
      for (let time = 0; time < 200; time += 1.7) {
        for (const car of traffic.cars) {
          const place = placeOf(car, time);
          expect(roads.has(Math.floor(place.x), Math.floor(place.y))).toBe(true);
          // Half the width of a car.
          expect(toKerb(roads, place)).toBeGreaterThan(0.09);
        }
        for (const passer of traffic.passers) {
          const place = placeOf(passer, time);
          expect(roads.has(Math.floor(place.x), Math.floor(place.y))).toBe(true);
          expect(offset(place)[0]).toBeGreaterThan(KERB);
        }
      }
    }
  });

  it('never stands still: nothing it does looks like a delay', () => {
    for (const { traffic: { cars, passers } } of towns) {
      for (const mover of [...cars, ...passers]) {
        for (let time = 0; time < 100; time += 0.9) {
          const [a, b] = [placeOf(mover, time), placeOf(mover, time + 0.1)];
          const moved = Math.hypot(a.x - b.x, a.y - b.y);
          expect(moved).toBeGreaterThan(mover.speed * 0.1 * 0.9);
          expect(moved).toBeLessThan(mover.speed * 0.1 * 1.01);
        }
      }
    }
  });

  it('is slower than anybody of the company, who does at least 4 tiles a second', () => {
    for (const { traffic: { cars, passers } } of towns) {
      expect(Math.max(...cars.map(({ speed }) => speed))).toBeLessThan(2);
      expect(Math.max(...passers.map(({ speed }) => speed))).toBeLessThan(1);
    }
  });

  it('has no two cars driving into each other in the same lane', () => {
    for (const { traffic: { cars } } of towns) {
      for (let time = 0; time < 120; time += 1.3) {
        const places = cars.map((car) => placeOf(car, time));
        places.forEach((a, i) => places.slice(i + 1).forEach((b) => {
          if (a.way === b.way && a.way % 2 === 0) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.45);
        }));
      }
    }
  });

  it('goes round a car of the company that is parked in its lane, and only there', () => {
    const car = towns[0]!.traffic.cars[0]!;
    // A moment on a straight stretch.
    let time = 0;
    while (placeOf(car, time - 1).way !== placeOf(car, time + 1).way || placeOf(car, time).way % 2 !== 0) time += 0.5;
    const free = placeOf(car, time);
    const tile = { x: Math.floor(free.x), y: Math.floor(free.y) };
    const parked = new Set([parkedAt(tile, free.way)]);
    const round = placeOf(car, time, parked);
    expect(round.way).toBe(free.way);
    expect(Math.hypot(round.x - free.x, round.y - free.y)).toBeGreaterThan(0.1);
    expect(offset(round)[1]).toBeLessThan(0.1);
    // The other lane is not in the way.
    expect(placeOf(car, time, new Set([parkedAt(tile, (free.way + 4) % 8)]))).toEqual(free);
    // It swerves, it does not leap.
    let last = placeOf(car, time - 2, parked);
    for (let t = time - 2; t < time + 2; t += 0.02) {
      const place = placeOf(car, t, parked);
      expect(Math.hypot(place.x - last.x, place.y - last.y)).toBeLessThan(0.05);
      last = place;
    }
  });

  it('gives every tile and way its own number, negative tiles included', () => {
    const keys = new Set<number>();
    for (let x = -30; x < 30; x += 1) for (let y = -30; y < 30; y += 1) for (const way of [0, 2, 4, 6]) keys.add(parkedAt({ x, y }, way));
    expect(keys.size).toBe(60 * 60 * 4);
  });
});
