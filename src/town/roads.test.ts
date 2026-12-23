import { describe, expect, it, vi } from 'vitest';
import type { District, Tile, TownMap } from '../contracts/types.ts';
import { generateDistrict } from './generator.ts';
import { roadDistance, roadPath } from './roads.ts';

/** A district whose roads are the '#' tiles of a picture, with its top left corner at (x, 0). */
function drawn(x: number, ...picture: string[]): District {
  const roads = picture.flatMap((line, y) =>
    [...line].flatMap((mark, column) => (mark === '#' ? [{ x: x + column, y }] : [])));
  return { index: 0, type: 'oldQuarter', origin: { x, y: 0 }, roads, lots: [] };
}

/** A loop with a shortcut down the left, and a short road at the bottom joined to nothing. */
const handMade = (): TownMap => ({
  seed: 0,
  districts: [
    drawn(
      0,
      '#####',
      '#...#',
      '###.#',
      '..#.#',
      '..###',
      '.....',
      '##...',
    ),
  ],
});

const at = (x: number, y: number): Tile => ({ x, y });
const manhattan = (a: Tile, b: Tile): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

const roadsOf = (town: TownMap): Set<string> =>
  new Set(town.districts.flatMap((district) => district.roads.map((tile) => `${tile.x},${tile.y}`)));

/** The path's defects: wrong ends or length, a step off the road, or a jump. */
function faults(town: TownMap, from: Tile, to: Tile, roads = roadsOf(town)): string[] {
  const path = roadPath(town, from, to);
  if (!path) return ['no path'];
  const found: string[] = [];
  if (path.length !== roadDistance(town, from, to) + 1) found.push('length');
  if (manhattan(path[0]!, from) !== 0 || manhattan(path.at(-1)!, to) !== 0) found.push('ends');
  if (path.some((tile) => !roads.has(`${tile.x},${tile.y}`))) found.push('off road');
  if (path.some((tile, i) => i > 0 && manhattan(tile, path[i - 1]!) !== 1)) found.push('jump');
  return found;
}

describe('roadDistance on a hand-made town', () => {
  it.each([
    [at(0, 0), at(4, 0), 4],
    [at(0, 0), at(0, 2), 2],
    [at(0, 0), at(2, 4), 6],
    [at(4, 0), at(2, 4), 6],
    [at(4, 0), at(2, 2), 8],
    [at(0, 6), at(1, 6), 1],
  ])('walks from %o to %o in %i steps, both ways', (from, to, steps) => {
    const town = handMade();
    expect(roadDistance(town, from, to)).toBe(steps);
    expect(roadDistance(town, to, from)).toBe(steps);
  });

  it('is zero from a road tile to itself', () => {
    expect(roadDistance(handMade(), at(2, 2), at(2, 2))).toBe(0);
    expect(roadPath(handMade(), at(2, 2), at(2, 2))).toEqual([at(2, 2)]);
  });

  it('follows the shortest route', () => {
    expect(roadPath(handMade(), at(0, 0), at(2, 3))).toEqual(
      [at(0, 0), at(0, 1), at(0, 2), at(1, 2), at(2, 2), at(2, 3)],
    );
  });

  it.each([
    ['no road joins them', at(0, 0), at(0, 6)],
    ['the start is not a road', at(1, 1), at(0, 0)],
    ['the destination is not a road', at(0, 0), at(1, 1)],
    ['both are the same tile off the road', at(1, 1), at(1, 1)],
    ['a tile is outside the town', at(0, 0), at(-7, 90)],
  ])('gives Infinity and no path when %s', (_, from, to) => {
    expect(roadDistance(handMade(), from, to)).toBe(Infinity);
    expect(roadPath(handMade(), from, to)).toBeNull();
  });

  it('notices a district added to the same town', () => {
    const town = handMade();
    expect(roadDistance(town, at(0, 0), at(4, 4))).toBe(8);
    expect(roadDistance(town, at(0, 0), at(0, 6))).toBe(Infinity);

    // Joins the short road to the rest through (1, 5) and (1, 4).
    town.districts.push(drawn(1, '', '', '', '', '#', '#'));

    expect(roadDistance(town, at(0, 0), at(0, 6))).toBe(10);
    expect(roadDistance(town, at(4, 4), at(0, 6))).toBe(6);
    expect(faults(town, at(0, 0), at(0, 6))).toEqual([]);
  });

  it('notices a shortcut added to the same town', () => {
    const town = handMade();
    expect(roadDistance(town, at(4, 0), at(2, 2))).toBe(8);

    // The road tile (3, 2) joins the two sides of the loop.
    town.districts.push(drawn(3, '', '', '#'));

    expect(roadDistance(town, at(4, 0), at(2, 2))).toBe(4);
    expect(faults(town, at(4, 0), at(2, 2))).toEqual([]);
  });

  it('notices the districts being replaced by as many others', () => {
    const town = handMade();
    expect(roadDistance(town, at(0, 0), at(4, 0))).toBe(4);

    town.districts = [drawn(0, '#...#', '#...#', '#####')];

    expect(roadDistance(town, at(0, 0), at(4, 0))).toBe(8);
    expect(faults(town, at(0, 0), at(4, 0))).toEqual([]);
  });

  it('leaves nothing in the town, which is saved and cloned', () => {
    const town = handMade();
    const before = JSON.stringify(town);
    roadPath(town, at(0, 0), at(4, 4));
    expect(JSON.stringify(town)).toBe(before);
    expect(Reflect.ownKeys(town)).toEqual(['seed', 'districts']);
    expect(roadDistance(structuredClone(town), at(0, 0), at(4, 4))).toBe(8);
    expect(roadDistance(JSON.parse(before) as TownMap, at(0, 0), at(4, 4))).toBe(8);
  });

  it('returns a path the caller may change', () => {
    const town = handMade();
    const path = roadPath(town, at(0, 0), at(4, 0))!;
    for (const tile of path) tile.x = 99;
    expect(faults(town, at(0, 0), at(4, 0))).toEqual([]);
    expect(town).toEqual(handMade());
  });
});

describe('roads of generated towns', () => {
  const town = (seed: number, districts: number): TownMap => ({
    seed,
    districts: Array.from({ length: districts }, (_, index) => generateDistrict(seed, index)),
  });
  const accesses = (map: TownMap): Tile[] => map.districts.flatMap((district) => district.lots.map((lot) => lot.access));

  it('reaches every lot across 10 districts, by neighbouring road tiles, for 20 seeds', () => {
    for (let seed = 0; seed < 20; seed += 1) {
      const map = town(seed, 10);
      // The fixed place goes in `to`, so each town needs one search.
      const hub = map.districts[0]!.lots[0]!.access;
      const roads = roadsOf(map);
      expect(accesses(map)).toHaveLength(270);
      expect(accesses(map).flatMap((access) => faults(map, access, hub, roads))).toEqual([]);
    }
  });

  it('searches once per destination, however many places ask', () => {
    const map = town(3, 1);
    const { roads, lots } = map.districts[0]!;
    // Every search makes one distance field, so counting fields counts searches.
    let fields = 0;
    class CountedField extends Int32Array {
      constructor(length: number) {
        super(length);
        fields += 1;
      }
    }
    vi.stubGlobal('Int32Array', CountedField);
    try {
      for (const tile of roads) roadDistance(map, tile, lots[0]!.access);
      for (const tile of roads) roadPath(map, tile, lots[0]!.access);
      expect(fields).toBe(1);
      for (const tile of roads) roadDistance(map, tile, lots[1]!.access);
      expect(fields).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('is as far one way as the other', () => {
    const map = town(3, 5);
    const places = accesses(map).filter((_, i) => i % 5 === 0);
    const hub = places[0]!;
    expect(places.map((place) => roadDistance(map, hub, place))).toEqual(
      places.map((place) => roadDistance(map, place, hub)),
    );
  });
});
