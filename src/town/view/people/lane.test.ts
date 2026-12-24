import { describe, expect, it } from 'vitest';
import type { Tile } from '../../../contracts/types.ts';
import { along, aroundLoop, makeLoop, wayBetween, type Place } from './lane.ts';

const path = (...tiles: [number, number][]): Tile[] => tiles.map(([x, y]) => ({ x, y }));
const gap = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y);

describe('a place along a road', () => {
  it('is in the right lane, for each of the four ways', () => {
    // On screen +x is down-right and +y down-left, so the right hand of someone going +x is +y.
    expect(along(path([3, 5], [4, 5]), 0.25, 0.2)).toEqual({ x: 3.75, y: 5.7, way: 2 });
    expect(along(path([4, 5], [3, 5]), 0.25, 0.2)).toEqual({ x: 4.25, y: 5.3, way: 6 });
    expect(along(path([3, 5], [3, 6]), 0.25, 0.2)).toEqual({ x: 3.3, y: 5.75, way: 0 });
    expect(along(path([3, 6], [3, 5]), 0.25, 0.2)).toEqual({ x: 3.7, y: 6.25, way: 4 });
    expect([[0, 1], [1, 0], [0, -1], [-1, 0]].map(([x, y]) => wayBetween({ x: 0, y: 0 }, { x: x!, y: y! }))).toEqual([0, 2, 4, 6]);
  });

  it('starts and ends in the middle of the first and last tile, and stays there', () => {
    const road = path([0, 0], [1, 0], [2, 0]);
    expect(along(road, 0, 0)).toMatchObject({ x: 0.5, y: 0.5 });
    expect(along(road, 2, 0)).toMatchObject({ x: 2.5, y: 0.5 });
    expect(along(road, 9, 0)).toMatchObject({ x: 2.5, y: 0.5 });
    expect(along(road, -9, 0)).toMatchObject({ x: 0.5, y: 0.5 });
    expect(along(path([7, 7]), 0, 0.1).way).toBe(0);
  });

  it('counts only the tiles it is told to: the shop after a jump is not next to the one before', () => {
    const road = path([0, 0], [1, 0], [30, 9], [30, 10]);
    expect(along(road, 0.75, 0, 0, 1)).toMatchObject({ x: 1.25, y: 0.5, way: 2 });
    expect(along(road, 2.25, 0, 2, 3)).toMatchObject({ x: 30.5, y: 9.75, way: 0 });
    expect(along(road, 1, 0, 0, 1)).toMatchObject({ x: 1.5, y: 0.5 });
    expect(along(road, 1.4, 0, 0, 1)).toMatchObject({ x: 1.5, y: 0.5 });
  });

  it('rounds corners without a jump and without leaving the road, turning by way of the diagonal', () => {
    for (const turn of [path([0, 0], [1, 0], [1, 1]), path([0, 1], [1, 1], [1, 0]), path([1, 1], [1, 0], [0, 0])]) {
      const ways = new Set<number>();
      let last = along(turn, 0, 0.2);
      for (let at = 0.01; at <= 2; at += 0.01) {
        const place = along(turn, at, 0.2);
        expect(gap(place, last)).toBeLessThan(0.025);
        ways.add(place.way);
        last = place;
        // Never on the pavement of the corner tile: 0.33 from the middle in the direction without road.
        expect(Math.abs(place.x - Math.floor(place.x) - 0.5) < 0.33 || Math.abs(place.y - Math.floor(place.y) - 0.5) < 0.33).toBe(true);
      }
      expect(ways.size).toBe(3);
    }
    expect(along(path([0, 0], [1, 0], [1, 1]), 1, 0.2).way).toBe(1);
    expect(along(path([1, 1], [1, 0], [0, 0]), 1, 0.2).way).toBe(5);
  });
});

describe('a round trip', () => {
  const square = path([0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]);

  it('goes round at an even speed, wherever the lane is, and closes', () => {
    for (const side of [0.36, 0.2, -0.36]) {
      const loop = makeLoop(square, side);
      let last = aroundLoop(loop, 0);
      let longest = 0;
      let shortest = Infinity;
      for (let i = 1; i <= 800; i += 1) {
        const place = aroundLoop(loop, (i / 800) * loop.length);
        longest = Math.max(longest, gap(place, last));
        shortest = Math.min(shortest, gap(place, last));
        last = place;
      }
      expect(gap(aroundLoop(loop, loop.length), aroundLoop(loop, 0))).toBeLessThan(1e-9);
      expect(longest).toBeLessThan((loop.length / 800) * 1.02);
      expect(shortest).toBeGreaterThan((loop.length / 800) * 0.95);
    }
  });

  it('is shorter on the inside of its turns', () => {
    // Right turns only.
    expect(makeLoop(square, 0.3).length).toBeLessThan(makeLoop(square, 0).length);
    expect(makeLoop(square, -0.3).length).toBeGreaterThan(makeLoop(square, 0).length);
  });

  it('works for any distance, negative ones included', () => {
    const loop = makeLoop(square, 0.1);
    expect(gap(aroundLoop(loop, -1), aroundLoop(loop, 5 * loop.length - 1))).toBeLessThan(1e-9);
  });

  it('can be moved to the side, by the tiles it is near', () => {
    const loop = makeLoop(square, 0.2);
    const seen: Tile[][] = [];
    // From the edge of tile 0, in the middle of a corner, one tile and a half further is on tile 1.
    const first = loop.ends[0]! + 0.5;
    const moved = aroundLoop(loop, first, (near, ahead) => {
      seen.push([...near]);
      expect(ahead).toBeCloseTo(0);
      return -0.1;
    });
    expect(seen).toEqual([path([0, 0], [1, 0], [2, 0])]);
    expect(moved.y).toBeCloseTo(0.6);
    expect(aroundLoop(loop, first).y).toBeCloseTo(0.7);
  });
});
