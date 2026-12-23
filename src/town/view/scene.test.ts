import { describe, expect, it } from 'vitest';
import { TOWN } from '../../config/balance.ts';
import type { Building, Size } from '../../contracts/types.ts';
import { generateDistrict } from '../generator.ts';
import { depthAt } from './depth.ts';
import { project, unproject } from './iso.ts';
import { hasPart, type PartName } from './parts.ts';
import { buildScene, type Thing } from './scene.ts';
import { dressDistrict } from './scenery.ts';
import { roadMap } from './streets.ts';

const seed = 2026;
// District 5 lies at negative coordinates.
const districts = [0, 1, 5].map((index) => generateDistrict(seed, index));
const lots = districts.flatMap((district) => district.lots);
const sizes: readonly Size[] = ['S', 'M', 'L'];
const buildings = lots.filter(({ kind }) => kind === 'building').slice(3).map(({ id }, i): Building => ({
  id: `b${i}`, nameIndex: i, lotId: id, size: sizes[i % 3]!, features: [], weeklyFeeCents: 0, anger: 0, angerLog: [],
}));
const shops = [{ id: 'shop', lotId: lots.find(({ kind }) => kind === 'shop')!.id }];
const scene = buildScene({ seed, districts, buildings, shops });
const roads = roadMap(districts);
const dressings = districts.flatMap((district) => dressDistrict(seed, district, roads, TOWN.districtTiles));

/** Ground covered by the solid part of a thing, by its first image. Slim things are left out. */
function footprint({ x, y, pieces }: Thing): { x0: number; y0: number; x1: number; y1: number } | null {
  const name = pieces[0]!.part;
  const half = /^[SML]-wall/.test(name) ? 0.35 : name.startsWith('house') ? 0.2 : name === 'shop' ? 0.38
    : /^(tree|bush|lamp|pot|postbox|table|fountain|kiosk)/.test(name) ? 0.03 : null;
  if (half === null) return null;
  const at = unproject({ x, y });
  return { x0: at.x - half, y0: at.y - half, x1: at.x + half, y1: at.y + half };
}

describe('overlap order', () => {
  it('draws whatever stands in front later', () => {
    const solid = scene.things.flatMap((thing) => {
      const box = footprint(thing);
      return box ? [{ thing, box }] : [];
    });
    let compared = 0;
    const wrong: string[] = [];
    solid.forEach(({ thing: back, box: a }, i) => {
      for (const { thing: front, box: b } of solid.slice(i + 1)) {
        // `front` is drawn later, so `back` must not be ahead of it on either axis while level on the other.
        if (Math.abs(a.x0 - b.x0) > 3 || Math.abs(a.y0 - b.y0) > 3) continue;
        compared += 1;
        const ahead = (a.x0 >= b.x1 && a.y1 > b.y0) || (a.y0 >= b.y1 && a.x1 > b.x0);
        const behind = (b.x0 >= a.x1 && b.y1 > a.y0) || (b.y0 >= a.y1 && b.x1 > a.x0);
        if (ahead && !behind) wrong.push(`${back.pieces[0]!.part} at ${back.depth} is ahead of ${front.pieces[0]!.part} at ${front.depth}`);
      }
    });
    expect(compared).toBeGreaterThan(5000);
    expect(wrong).toEqual([]);
  });

  it('orders by tile first, so a tree beside a building in the next row never covers it', () => {
    expect(depthAt(4.95, 5.95)).toBeLessThan(depthAt(5.01, 5.01));
    expect(depthAt(5.2, 5.2)).toBeLessThan(depthAt(5.6, 5.1));
    expect(depthAt(-1.9, -3.9)).toBeLessThan(depthAt(-1.5, -3.5));
    expect(depthAt(-1.1, -3.1)).toBeLessThan(depthAt(-1, -3));
  });

  it('lists things from back to front', () => {
    const depths = scene.things.map(({ depth }) => depth);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
  });
});

describe('scenery', () => {
  const roadTiles = new Set(districts.flatMap((d) => d.roads.map(({ x, y }) => `${x},${y}`)));
  const lotTiles = new Set(lots.map(({ tile }) => `${tile.x},${tile.y}`));

  it('never stands on a lot', () => {
    const taken = dressings.filter(({ tile }) => lotTiles.has(`${tile.x},${tile.y}`));
    expect(taken).toEqual([]);
  });

  it('keeps the roadway and the crossings free: only slim things, and only on the pavement', () => {
    const onRoad = dressings.filter(({ tile }) => roadTiles.has(`${tile.x},${tile.y}`));
    const props = onRoad.flatMap(({ tile, props: list }) => list.map((prop) => ({ tile, prop })));
    expect(props.length).toBeGreaterThan(100);
    for (const { tile, prop } of props) {
      expect(prop.name).toMatch(/^(lamp|tree|bench|recycling|pot|postbox)/);
      const across = roads.mask(tile.x, tile.y) === 10 ? prop.v : prop.u;
      expect(Math.min(across, 1 - across)).toBeLessThan(0.12);
      expect([5, 10]).toContain(roads.mask(tile.x, tile.y));
    }
  });

  it('fills every other tile and stays inside it', () => {
    const open = dressings.filter(({ tile }) => !roadTiles.has(`${tile.x},${tile.y}`));
    expect(open.length).toBe(districts.length * TOWN.districtTiles ** 2 - roadTiles.size - lotTiles.size);
    expect(open.filter(({ props }) => props.length === 0).length).toBeLessThan(open.length * 0.01);
    for (const { props } of dressings) {
      for (const { u, v } of props) {
        expect(Math.min(u, v)).toBeGreaterThan(0);
        expect(Math.max(u, v)).toBeLessThan(1);
      }
    }
  });

  it('is the same for the same seed and different for another', () => {
    const again = (s: number): unknown => dressDistrict(s, districts[0]!, roads, TOWN.districtTiles);
    expect(again(seed)).toEqual(again(seed));
    expect(again(seed + 1)).not.toEqual(again(seed));
  });
});

describe('scene', () => {
  const images = [...scene.ground, ...scene.shadows, ...scene.things.flatMap(({ pieces }) => pieces)];

  it('uses only parts that are in the atlas', () => {
    expect(images.map(({ part }): string => part).filter((name) => !hasPart(name))).toEqual([]);
  });

  it('shows every lot once: a building, a shop, or an empty plot', () => {
    expect(scene.things.flatMap(({ lotId }) => lotId ?? []).sort()).toEqual(lots.map(({ id }) => id).sort());
    const shown = scene.things.flatMap(({ buildingId }) => buildingId ?? []);
    expect(shown.sort()).toEqual(buildings.map(({ id }) => id).sort());
    const count = (part: PartName): number => scene.things.filter(({ pieces }) => pieces[0]!.part === part).length;
    expect(count('shop')).toBe(1);
    expect(count('vacant')).toBe(lots.length - buildings.length - 1);
  });

  it('puts each building on the middle of its lot', () => {
    for (const building of buildings) {
      const { tile } = lots.find(({ id }) => id === building.lotId)!;
      const { x, y } = scene.things.find(({ buildingId }) => buildingId === building.id)!;
      expect({ x, y }).toEqual(project(tile.x + 0.5, tile.y + 0.5));
    }
  });
});
