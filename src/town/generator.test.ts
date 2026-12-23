import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TOWN } from '../config/balance.ts';
import type { District, Tile } from '../contracts/types.ts';
import { generateDistrict } from './generator.ts';

const SIZE = TOWN.districtTiles;
const SEEDS = Array.from({ length: 200 }, (_, seed) => seed);
/** A few seeds at several places in the spiral, negative coordinates included. */
const SAMPLE = SEEDS.flatMap((seed) => [0, seed % 40].map((index) => generateDistrict(seed, index)));

const key = (tile: Tile): string => `${tile.x},${tile.y}`;
const manhattan = (a: Tile, b: Tile): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

const local = (district: District, tile: Tile): string =>
  key({ x: tile.x - district.origin.x, y: tile.y - district.origin.y });

/** Where the roads and lots are inside the district, wherever the district is. */
const layout = (district: District): string =>
  [
    ...district.roads.map((tile) => local(district, tile)),
    ...district.lots.map((lot) => `${lot.kind} ${local(district, lot.tile)}`),
  ].join(';');

/** Local positions of the rows (axis y) or columns (axis x) that are road from edge to edge. */
function roadLines(district: District, axis: 'x' | 'y'): number[] {
  const counts = new Map<number, number>();
  for (const tile of district.roads) {
    const at = tile[axis] - district.origin[axis];
    counts.set(at, (counts.get(at) ?? 0) + 1);
  }
  return [...counts].filter(([, count]) => count === SIZE).map(([at]) => at).sort((a, b) => a - b);
}

describe('generateDistrict', () => {
  it('gives the same district for the same seed and index', () => {
    expect(generateDistrict(5, 2)).toEqual(generateDistrict(5, 2));
  });

  it('gives different districts for different seeds and indexes', () => {
    expect(layout(generateDistrict(1, 0))).not.toEqual(layout(generateDistrict(2, 0)));
    expect(layout(generateDistrict(1, 0))).not.toEqual(layout(generateDistrict(1, 1)));
  });

  it('gives seeds 0 and 10669 different first districts', () => {
    expect(layout(generateDistrict(0, 0))).not.toEqual(layout(generateDistrict(10_669, 0)));
  });

  it('gives every seed and every index a layout of its own', () => {
    const bySeed = SEEDS.map((seed) => layout(generateDistrict(seed, 0)));
    expect(new Set(bySeed).size).toBe(200);
    const byIndex = Array.from({ length: 40 }, (_, index) => layout(generateDistrict(7, index)));
    expect(new Set(byIndex).size).toBe(40);
  });

  // Saved games keep their town, but a seed should not quietly start to mean another one.
  it('keeps producing the same district for a seed', () => {
    const { index, type, origin, roads, lots } = generateDistrict(2026, 5);
    const content = JSON.stringify([
      index,
      type,
      origin,
      roads.map((tile) => [tile.x, tile.y]),
      lots.map((lot) => [lot.id, lot.kind, lot.tile.x, lot.tile.y, lot.access.x, lot.access.y]),
    ]);
    expect(createHash('sha256').update(content).digest('hex')).toBe(
      '1091acc5d45bf3d70106b6265c2b8b420ec978d2f45a12b8a3e5708ff25cf591',
    );
  });

  it('does not depend on which other districts were generated', () => {
    const forwards = [0, 1, 2, 3, 4, 5].map((index) => generateDistrict(9, index));
    const backwards = [5, 4, 3, 2, 1, 0].map((index) => generateDistrict(9, index)).reverse();
    expect(backwards).toEqual(forwards);
    expect(generateDistrict(9, 5)).toEqual(forwards[5]);
  });

  it('places districts in a square spiral', () => {
    const cells = Array.from({ length: 11 }, (_, index) => {
      const { origin } = generateDistrict(1, index);
      return [origin.x / SIZE, origin.y / SIZE];
    });
    expect(cells).toEqual([
      [0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [2, -1], [2, 0],
    ]);
  });

  it('never overlaps another district and always touches an earlier one', () => {
    const origins: Tile[] = [];
    for (let index = 0; index < 100; index += 1) {
      const district = generateDistrict(1, index);
      expect(district.index).toBe(index);
      const outside = [...district.roads, ...district.lots.map((lot) => lot.tile)].filter((tile) => {
        const x = tile.x - district.origin.x;
        const y = tile.y - district.origin.y;
        return x < 0 || x >= SIZE || y < 0 || y >= SIZE;
      });
      expect(outside).toEqual([]);
      expect(origins.map(key)).not.toContain(key(district.origin));
      if (index > 0) expect(origins.some((other) => manhattan(other, district.origin) === SIZE)).toBe(true);
      origins.push(district.origin);
    }
  });

  it('starts with the three district types in order, then picks any of them', () => {
    const types = (seed: number) => Array.from({ length: 30 }, (_, index) => generateDistrict(seed, index).type);
    for (const seed of [1, 2, 3]) {
      expect(types(seed).slice(0, 3)).toEqual(['oldQuarter', 'riverside', 'highRises']);
      expect(new Set(types(seed).slice(3))).toEqual(new Set(['oldQuarter', 'riverside', 'highRises']));
    }
    expect(types(1)).not.toEqual(types(2));
    // Not a cycle of the three: somewhere a type differs from the one three places before.
    for (const seed of [1, 2, 3]) {
      const later = types(seed).slice(3);
      expect(later.some((type, i) => i >= 3 && type !== later[i - 3])).toBe(true);
    }
  });

  it('runs roads across the whole district at row and column 0 and at the extra rows and columns', () => {
    for (const district of SAMPLE) {
      const rows = roadLines(district, 'y');
      const columns = roadLines(district, 'x');
      for (const lines of [rows, columns]) {
        expect(lines).toHaveLength(1 + TOWN.extraRoadsPerAxis);
        expect(lines[0]).toBe(0);
      }
      const lineCount = rows.length + columns.length;
      expect(district.roads).toHaveLength(lineCount * SIZE - rows.length * columns.length);
      expect(new Set(district.roads.map(key)).size).toBe(district.roads.length);
    }
  });

  it('leaves blocks between parallel roads, the next district included', () => {
    for (const district of SAMPLE) {
      for (const axis of ['x', 'y'] as const) {
        const lines = [...roadLines(district, axis), SIZE];
        for (let i = 1; i < lines.length; i += 1) expect(lines[i]! - lines[i - 1]!).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('varies where the roads run', () => {
    const layouts = new Set(SEEDS.map((seed) => String(roadLines(generateDistrict(seed, 0), 'x'))));
    expect(layouts.size).toBeGreaterThan(20);
  });

  it('lays out rows independently of columns', () => {
    const differ = SEEDS.filter((seed) => {
      const district = generateDistrict(seed, 0);
      return String(roadLines(district, 'x')) !== String(roadLines(district, 'y'));
    });
    expect(differ.length).toBeGreaterThan(100);
  });

  it('puts buildings in both the top and the bottom half, for 200 seeds', () => {
    const oneSided = SEEDS.filter((seed) => {
      const { origin, lots } = generateDistrict(seed, 0);
      const halves = lots.filter((lot) => lot.kind === 'building').map((lot) => lot.tile.y - origin.y < SIZE / 2);
      return new Set(halves).size < 2;
    });
    expect(oneSided).toEqual([]);
  });

  it('puts each shop lot in many different places', () => {
    const districts = SEEDS.map((seed) => generateDistrict(seed, 0));
    for (let shop = 0; shop < TOWN.shopLotsPerDistrict; shop += 1) {
      const places = new Set(districts.map((district) => local(district, district.lots[shop]!.tile)));
      expect(places.size).toBeGreaterThan(60);
    }
  });

  it('gives 3 shop lots and 24 building lots for 200 seeds', () => {
    for (const district of SAMPLE) {
      expect(district.lots.filter((lot) => lot.kind === 'shop')).toHaveLength(3);
      expect(district.lots.filter((lot) => lot.kind === 'building')).toHaveLength(24);
    }
  });

  it('puts every lot beside its road tile, off the road and on a tile of its own', () => {
    for (const district of SAMPLE) {
      const roads = new Set(district.roads.map(key));
      const misplaced = district.lots.filter(
        (lot) => roads.has(key(lot.tile)) || !roads.has(key(lot.access)) || manhattan(lot.tile, lot.access) !== 1,
      );
      expect(misplaced).toEqual([]);
      expect(new Set(district.lots.map((lot) => key(lot.tile))).size).toBe(district.lots.length);
    }
  });

  it('spreads the shop lots out', () => {
    for (const district of SAMPLE) {
      const shops = district.lots.filter((lot) => lot.kind === 'shop').map((lot) => lot.tile);
      for (const [i, a] of shops.entries()) {
        for (const b of shops.slice(i + 1)) expect(manhattan(a, b)).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('gives lot ids that are unique across districts and stable', () => {
    const ids = () => Array.from({ length: 20 }, (_, index) => generateDistrict(4, index).lots.map((lot) => lot.id));
    expect(new Set(ids().flat()).size).toBe(20 * 27);
    expect(ids()).toEqual(ids());
  });
});
