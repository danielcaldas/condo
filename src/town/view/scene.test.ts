import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TOWN } from '../../config/balance.ts';
import type { Building, DistrictType, Lot, Size, Tile } from '../../contracts/types.ts';
import { generateDistrict } from '../generator.ts';
import { depthAt } from './depth.ts';
import { project, tileAt, unproject } from './iso.ts';
import { frames, type PartName } from './parts.ts';
import { buildingLook } from './recipe.ts';
import { buildScene, comparePlans, landParts, lotParts, type Scene, type SceneParts, type Thing } from './scene.ts';
import { dressDistrict, dressMeadow, type Dressing } from './scenery.ts';
import { roadMap } from './streets.ts';

const seed = 2026;
// District 5 lies at negative coordinates.
const districts = [0, 1, 5].map((index) => generateDistrict(seed, index));
const lots = districts.flatMap((district) => district.lots);
const sizes: readonly Size[] = ['S', 'M', 'L'];
const occupy = (places: readonly Lot[]): Building[] => places.filter(({ kind }) => kind === 'building').map(({ id }, i): Building => ({
  id: `b${i}`, nameIndex: i, lotId: id, size: sizes[i % 3]!, features: [], weeklyFeeCents: 0, anger: 0, angerLog: [],
}));
// Three lots stay empty.
const buildings = occupy(lots).slice(3);
const shops = [{ id: 'shop', lotId: lots.find(({ kind }) => kind === 'shop')!.id }];
const scene = buildScene({ seed, districts, buildings, shops });
const roads = roadMap(districts);
const dressings = districts.flatMap((district) => dressDistrict(seed, district, roads, TOWN.districtTiles));

const key = ({ x, y }: Tile): string => `${x},${y}`;
const roadTiles = new Set(districts.flatMap((district) => district.roads.map(key)));
const lotTiles = new Set(lots.map(({ tile }) => key(tile)));
const standsOn = (thing: { x: number; y: number }): string => key(tileAt(thing));
const nameOf = ({ pieces }: Thing): string => pieces[0]!.part;

/** Half sizes on the ground (x, y) of the images as modelled, roofs included, for the front to the left. */
const HALF: Record<string, readonly [number, number]> = {
  'S-wall': [0.415, 0.415], 'M-wall': [0.465, 0.465], 'L-wall': [0.44, 0.44], shop: [0.42, 0.42], vacant: [0.44, 0.44],
  'house-white': [0.295, 0.255], 'house-sand': [0.325, 0.265], 'house-rose': [0.275, 0.275],
  'house-long': [0.355, 0.225], 'house-tall': [0.265, 0.265], 'house-slate': [0.325, 0.255],
  'allotment-cabbage': [0.41, 0.41], 'allotment-tomato': [0.41, 0.41], 'allotment-flower': [0.41, 0.41],
  fence: [0.47, 0.01], bench: [0.12, 0.07], hedge: [0.13, 0.045], 'flower-bed': [0.15, 0.07], recycling: [0.165, 0.05],
  fountain: [0.34, 0.34], kiosk: [0.19, 0.19], pot: [0.054, 0.054], postbox: [0.047, 0.047], lamp: [0.036, 0.036],
  'table-red': [0.13, 0.13], 'table-blue': [0.13, 0.13], 'bush-round': [0.12, 0.09], 'bush-flower': [0.11, 0.07], 'grass-tuft': [0.07, 0.01],
};
/** Ground a thing covers. Trees count as their trunk, since crowns may touch; ponds are flat and tested apart. */
function footprint(thing: Thing): { x0: number; y0: number; x1: number; y1: number } | null {
  const name = nameOf(thing);
  if (name === 'pond') return null;
  const half = name.startsWith('tree') ? [0.05, 0.05] as const : HALF[name.replace(/-[lr]$/, '')];
  if (!half) throw new Error(`No size for "${name}"`);
  const [w, d] = name.endsWith('-r') ? [half[1], half[0]] : half;
  const at = unproject(thing);
  return { x0: at.x - w, y0: at.y - d, x1: at.x + w, y1: at.y + d };
}

/** Empty border left out of every image, since the shapes are round. */
const RIM = 8;
interface Box { left: number; top: number; right: number; bottom: number }
/** Screen space a thing fills: its images, or for a tree its crown and its trunk. */
function screenBoxes({ x, y, pieces }: Thing): Box[] {
  return pieces.flatMap((piece): Box[] => {
    const [, , w, h, anchorX, anchorY, size] = frames[piece.part] as [number, number, number, number, number, number, number];
    const [left, top] = [x + piece.x - anchorX * size + RIM, y + piece.y - anchorY * size + RIM];
    const image = { left, top, right: left + w * size - 2 * RIM, bottom: top + h * size - 2 * RIM };
    if (!piece.part.startsWith('tree')) return [image];
    return [{ ...image, bottom: top + h * size * 0.65 - RIM }, { ...image, left: x - 6, right: x + 6 }];
  });
}
/** A wrong order only shows where two things meet on screen. */
const meetOnScreen = (a: Thing, b: Thing): boolean => screenBoxes(a).some((p) => screenBoxes(b).some((q) =>
  p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom));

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
        if (ahead && !behind && meetOnScreen(back, front)) wrong.push(`${back.pieces[0]!.part} at ${back.depth} is ahead of ${front.pieces[0]!.part} at ${front.depth}`);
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
    expect(depthAt(-0.5, -0.5)).toBe(-1.5);
  });

  it('lists things from back to front', () => {
    const depths = scene.things.map(({ depth }) => depth);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
  });

  it('draws a pond under everything else on its tile', () => {
    const ponds = scene.things.filter((thing) => nameOf(thing) === 'pond');
    expect(ponds.length).toBeGreaterThan(10);
    for (const pond of ponds) {
      const others = scene.things.filter((thing) => thing !== pond && standsOn(thing) === standsOn(pond));
      expect(others).toHaveLength(4);
      for (const other of others) expect(other.depth).toBeGreaterThan(pond.depth);
    }
  });
});

describe('scenery', () => {
  it('keeps the roadway and the crossings free: only slim things, and only on the pavement', () => {
    const onRoad = dressings.filter(({ tile }) => roadTiles.has(key(tile)));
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
    const open = dressings.filter(({ tile }) => !roadTiles.has(key(tile)));
    expect(open.length).toBe(districts.length * TOWN.districtTiles ** 2 - roadTiles.size - lotTiles.size);
    expect(open.filter(({ props }) => props.length === 0).length).toBeLessThan(open.length * 0.01);
    for (const { props } of dressings) {
      for (const { u, v } of props) {
        expect(Math.min(u, v)).toBeGreaterThan(0);
        expect(Math.max(u, v)).toBeLessThan(1);
      }
    }
  });

  it('keeps the pavement in front of a lot clear of anything but a pot', () => {
    let fronts = 0;
    let pots = 0;
    for (const district of districts) {
      const own = new Set(district.lots.map(({ tile }) => key(tile)));
      for (const { tile, props } of dressDistrict(seed, district, roads, TOWN.districtTiles)) {
        const mask = roads.mask(tile.x, tile.y);
        if (!roadTiles.has(key(tile)) || (mask !== 5 && mask !== 10)) continue;
        if (!own.has(key(mask === 10 ? { x: tile.x, y: tile.y - 1 } : { x: tile.x - 1, y: tile.y }))) continue;
        const near = props.filter(({ u, v }) => (mask === 10 ? v : u) < 0.5);
        fronts += 1;
        pots += near.length;
        expect(near.filter(({ name }) => name !== 'pot')).toEqual([]);
      }
    }
    expect(fronts).toBeGreaterThan(20);
    expect(pots).toBeGreaterThan(5);
  });

  it.each([0, 1, 2])('varies from tile to tile in district %i of the sample', (i) => {
    const open = dressDistrict(seed, districts[i]!, roads, TOWN.districtTiles).filter(({ tile }) => !roadTiles.has(key(tile)));
    const names = (list: Dressing): string => list.props.map(({ name }) => name).join();
    expect(new Set(open.map(names)).size).toBeGreaterThan(open.length / 2);
    const used = new Set(open.flatMap(({ props }) => props.map(({ name }) => name.replace(/-[lr]$/, ''))));
    for (const name of [...Object.keys(HALF).filter((n) => /^(house|allotment|bush|hedge|fence|flower)/.test(n)), 'pond', 'tree-round']) expect(used).toContain(name);
    expect(open.some(({ ground }) => ground === 'square')).toBe(true);
  });

  it('turns cottages to the road on their right only when there is none in front', () => {
    const own = new Map(districts.flatMap((district) => district.roads.map((tile) => [key(tile), district.index])));
    let right = 0;
    for (const { index, origin } of districts) {
      const isRoad = (x: number, y: number): boolean => own.get(key({ x, y })) === index;
      const mine = ({ tile }: Dressing): boolean => tile.x >= origin.x && tile.x < origin.x + 24 && tile.y >= origin.y && tile.y < origin.y + 24;
      for (const { tile, props } of dressings.filter(mine)) {
        for (const { name } of props.filter((prop) => prop.name.startsWith('house'))) {
          const facesRight = isRoad(tile.x + 1, tile.y) && !isRoad(tile.x, tile.y + 1);
          right += facesRight ? 1 : 0;
          expect(name.endsWith(facesRight ? '-r' : '-l')).toBe(true);
        }
      }
    }
    expect(right).toBeGreaterThan(5);
  });

  it('is the same for the same seed; another seed changes gardens, pavements and meadow alike', () => {
    const on = (s: number, road: boolean): Dressing[] =>
      dressDistrict(s, districts[0]!, roads, TOWN.districtTiles).filter(({ tile }) => roadTiles.has(key(tile)) === road);
    const meadow = (s: number): Dressing[] => dressMeadow(s, { x: -8, y: 24 }, 8);
    // Lamps stand at fixed distances for every seed, so fewer pavements change.
    for (const [make, share] of [[(s: number) => on(s, true), 0.4], [(s: number) => on(s, false), 0.95], [meadow, 0.95]] as const) {
      expect(make(seed)).toEqual(make(seed));
      const [a, b] = [make(seed), make(seed + 1)];
      const dressed = a.flatMap(({ props }, i) => (props.length && b[i]!.props.length ? [[props, b[i]!.props]] : []));
      expect(dressed.length).toBeGreaterThan(8);
      const changed = dressed.filter(([before, after]) => JSON.stringify(before) !== JSON.stringify(after));
      expect(changed.length / dressed.length).toBeGreaterThan(share);
    }
  });

  it('grows other trees in each type of district', () => {
    const trees = (type: DistrictType): Map<string, number> => {
      const count = new Map<string, number>();
      for (const { tile, props } of dressDistrict(seed, { ...districts[0]!, type }, roads, TOWN.districtTiles)) {
        if (roadTiles.has(key(tile))) continue;
        for (const { name } of props) if (name.startsWith('tree')) count.set(name, (count.get(name) ?? 0) + 1);
      }
      return count;
    };
    const [old, river, high] = [trees('oldQuarter'), trees('riverside'), trees('highRises')];
    expect([old, river, high].map((count) => count.has('tree-cypress'))).toEqual([true, false, false]);
    expect([old, river, high].map((count) => count.has('tree-pine'))).toEqual([false, true, false]);
    expect([old, river, high].map((count) => count.has('tree-lilac'))).toEqual([true, false, true]);
  });
});

describe('fewer trees', () => {
  // Counted for this seed and these three districts before the trees were thinned.
  const BEFORE = { openGround: 1850, meadow: 2308, pavementTrees: 213, pavements: '98e98f9c93e7632d', squares: 'cd41440893b24852' };
  const trees = (props: readonly { name: string }[]): number => props.filter(({ name }) => name.startsWith('tree')).length;
  const hash = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
  const open = dressings.filter(({ tile }) => !roadTiles.has(key(tile)));

  it('leaves about two thirds of them on open ground and in the meadow', () => {
    const inMeadow = scene.things.filter((thing) => {
      const { x, y } = tileAt(thing);
      return !districts.some(({ origin }) => x >= origin.x && x < origin.x + 24 && y >= origin.y && y < origin.y + 24);
    }).map((thing) => ({ name: nameOf(thing) }));
    for (const [now, before] of [[trees(open.flatMap(({ props }) => props)), BEFORE.openGround], [trees(inMeadow), BEFORE.meadow]] as const) {
      expect(now / before).toBeGreaterThanOrEqual(0.6);
      expect(now / before).toBeLessThanOrEqual(0.72);
    }
  });

  it('leaves pavements and squares exactly as they were', () => {
    const pavements = dressings.filter(({ tile }) => roadTiles.has(key(tile)));
    expect(trees(pavements.flatMap(({ props }) => props))).toBe(BEFORE.pavementTrees);
    expect(hash(pavements)).toBe(BEFORE.pavements);
    expect(hash(open.filter(({ ground }) => ground === 'square'))).toBe(BEFORE.squares);
  });
});

describe('opening more districts', () => {
  it.each([7, 8, 2026, -5, 90210])('leaves the gardens and buildings of the first one alone (seed %i)', (s) => {
    const all = Array.from({ length: 9 }, (_, i) => generateDistrict(s, i));
    const first = all[0]!;
    const paved = new Set(first.roads.map(key));
    const view = (count: number): Pick<Scene, 'things' | 'shadows' | 'ground'> => {
      const open = all.slice(0, count);
      const made = buildScene({ seed: s, districts: open, buildings: occupy(open.flatMap((district) => district.lots)), shops: [] });
      const kept = (item: { x: number; y: number }): boolean => {
        const { x, y } = tileAt(item);
        return x >= 0 && x < 24 && y >= 0 && y < 24 && !paved.has(key({ x, y }));
      };
      return { things: made.things.filter(kept), shadows: made.shadows.filter(kept), ground: made.ground.filter(kept) };
    };
    const alone = view(1);
    expect(alone.things.length).toBeGreaterThan(800);
    expect(alone.things.filter(({ buildingId }) => buildingId !== undefined)).toHaveLength(24);
    expect(view(2)).toEqual(alone);
    expect(view(9)).toEqual(alone);
  });
});

describe('scene', () => {
  const props = scene.things.filter(({ lotId }) => lotId === undefined);
  const inDistrict = (thing: Thing): boolean => {
    const { x, y } = tileAt(thing);
    return districts.some(({ origin }) => x >= origin.x && x < origin.x + 24 && y >= origin.y && y < origin.y + 24);
  };

  it('stands nothing on a lot but its building, and only slim things on road tiles', () => {
    expect(props.filter((thing) => lotTiles.has(standsOn(thing)))).toEqual([]);
    const onRoad = props.filter((thing) => roadTiles.has(standsOn(thing)));
    expect(onRoad.length).toBeGreaterThan(100);
    expect(onRoad.filter((thing) => !/^(lamp|tree|bench|recycling|pot|postbox)/.test(nameOf(thing)))).toEqual([]);
    for (const thing of onRoad) {
      const { x, y } = unproject(thing);
      const edge = Math.min(...[x - Math.floor(x), y - Math.floor(y)].map((v) => Math.min(v, 1 - v)));
      expect(edge).toBeLessThan(0.12);
    }
  });

  it('shows the scenery of every district, and meadow around them', () => {
    const place = ({ x, y }: { x: number; y: number }): string => `${x.toFixed(1)},${y.toFixed(1)}`;
    const planned = dressings.flatMap(({ tile, props: list }) => list.map(({ name, u, v }) => `${name} ${place(project(tile.x + u, tile.y + v))}`));
    expect(props.filter(inDistrict).map((thing) => `${nameOf(thing)} ${place(thing)}`).sort()).toEqual(planned.sort());
    const meadow = props.filter((thing) => !inDistrict(thing));
    expect(meadow.filter((thing) => nameOf(thing).startsWith('tree')).length).toBeGreaterThan(300);
  });

  it('covers the districts and 8 tiles around them with lawn, once', () => {
    const covered = new Map<string, number>();
    for (const patch of scene.ground.filter(({ part }) => part === 'grass')) {
      const { x, y } = unproject(patch);
      for (let i = 0; i < 16; i += 1) {
        const tile = key({ x: x - 2 + (i % 4), y: y - 2 + Math.floor(i / 4) });
        covered.set(tile, (covered.get(tile) ?? 0) + 1);
      }
    }
    const wanted = new Set<string>();
    for (const { origin } of districts) for (let y = -8; y < 32; y += 1) for (let x = -8; x < 32; x += 1) wanted.add(key({ x: origin.x + x, y: origin.y + y }));
    expect([...covered.keys()].sort()).toEqual([...wanted].sort());
    expect([...covered.values()].filter((times) => times !== 1)).toEqual([]);
  });

  it('gives every road tile the image that joins its neighbours, across districts too', () => {
    const shown = scene.ground.filter(({ part }) => part.startsWith('road-')).map(({ part, x, y }) => `${x},${y} ${part}`);
    const wanted = [...roadTiles].map((tile) => {
      const [x, y] = tile.split(',').map(Number) as [number, number];
      const joins = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => roadTiles.has(key({ x: x + dx!, y: y + dy! })));
      const at = project(x + 0.5, y + 0.5);
      return `${at.x},${at.y} road-${joins.reduce((sum, join, bit) => sum + (join ? 2 ** bit : 0), 0)}`;
    });
    expect(shown.sort()).toEqual(wanted.sort());
  });

  it('lays paving in the middle of built lots and squares only', () => {
    const paved = (part: PartName): string[] => scene.ground.filter((piece) => piece.part === part).map(({ x, y }) => `${x},${y}`).sort();
    const middle = ({ x, y }: Tile): string => { const at = project(x + 0.5, y + 0.5); return `${at.x},${at.y}`; };
    const built = new Set([...buildings, ...shops].map(({ lotId }) => lotId));
    expect(paved('plot')).toEqual(lots.filter(({ id }) => built.has(id)).map(({ tile }) => middle(tile)).sort());
    expect(paved('square')).toEqual(dressings.filter(({ ground }) => ground === 'square').map(({ tile }) => middle(tile)).sort());
  });

  it('puts one shadow under everything that stands, a building\'s own size under a building', () => {
    const wanted = scene.things.filter((thing) => nameOf(thing) !== 'vacant').map((thing) => {
      const building = buildings.find(({ id }) => id === thing.buildingId);
      const name = building ? `${building.size}-shadow-${buildingLook(building.id, building.size).floors}` : `${nameOf(thing)}-shadow`;
      return `${name} ${thing.x},${thing.y}`;
    });
    expect(scene.shadows.map(({ part, x, y }) => `${part} ${x},${y}`).sort()).toEqual(wanted.sort());
    expect(scene.shadows.filter(({ alpha }) => alpha !== 0.8)).toEqual([]);
  });

  it('shows no two buildings with the same look', () => {
    const looks = scene.things.filter(({ buildingId }) => buildingId !== undefined).map(({ pieces }) => JSON.stringify(pieces));
    expect(looks).toHaveLength(buildings.length);
    expect(new Set(looks).size).toBe(looks.length);
  });

  it('finds every part it needs in the atlas for any seed: an unknown one throws', () => {
    for (let s = 0; s < 12; s += 1) {
      const open = [generateDistrict(s, 0), generateDistrict(s, s + 1)];
      const places = open.flatMap((district) => district.lots);
      expect(() => buildScene({ seed: s, districts: open, buildings: occupy(places), shops: [] })).not.toThrow();
    }
  });

  it('shows every lot once: a building, a shop, or an empty plot', () => {
    expect(scene.things.flatMap(({ lotId }) => lotId ?? []).sort()).toEqual(lots.map(({ id }) => id).sort());
    const shown = scene.things.flatMap(({ buildingId }) => buildingId ?? []);
    expect(shown.sort()).toEqual(buildings.map(({ id }) => id).sort());
    const count = (part: PartName): number => scene.things.filter(({ pieces }) => pieces[0]!.part === part).length;
    expect(count('shop')).toBe(1);
    expect(count('vacant')).toBe(lots.length - buildings.length - 1);
  });

  it('puts each building on the middle of its lot, its door on the right wall only for a road to the east', () => {
    const doors = { l: 0, r: 0 };
    for (const building of buildings) {
      const { tile, access } = lots.find(({ id }) => id === building.lotId)!;
      const { x, y, pieces } = scene.things.find(({ buildingId }) => buildingId === building.id)!;
      expect({ x, y }).toEqual(project(tile.x + 0.5, tile.y + 0.5));
      const side = access.x === tile.x + 1 ? 'r' : 'l';
      doors[side] += 1;
      expect(pieces.map(({ part }): string => part)).toContain(`${building.size}-door-${side}`);
    }
    expect(Math.min(doors.l, doors.r)).toBeGreaterThan(3);
  });
});

describe('what a change rebuilds', () => {
  const signatures = (parts: SceneParts): Map<string, string> => new Map([...parts].map(([k, { signature }]) => [k, signature]));
  const plan = (before: SceneParts, after: SceneParts) => comparePlans(signatures(before), after);
  const built = lots.filter(({ kind }) => kind === 'building');

  it('is nothing for the same town', () => {
    expect(plan(landParts({ seed, districts }), landParts({ seed, districts }))).toEqual({ remove: [], build: [] });
    expect(plan(lotParts({ districts, buildings, shops }), lotParts({ districts, buildings, shops }))).toEqual({ remove: [], build: [] });
  });

  it('is one lot for a new, a lost or a larger building, or a shop', () => {
    const base = { districts, buildings, shops };
    const added = { ...buildings[0]!, id: 'new', lotId: built[0]!.id };
    const freeShop = lots.filter(({ kind }) => kind === 'shop')[1]!.id;
    for (const [after, lot] of [
      [{ ...base, buildings: [...buildings, added] }, built[0]!.id],
      [{ ...base, buildings: buildings.slice(1) }, buildings[0]!.lotId],
      [{ ...base, buildings: [{ ...buildings[0]!, size: buildings[0]!.size === 'L' ? 'S' as const : 'L' as const }, ...buildings.slice(1)] }, buildings[0]!.lotId],
      [{ ...base, shops: [...shops, { id: 'shop2', lotId: freeShop }] }, freeShop],
    ] as const) expect(plan(lotParts(base), lotParts(after))).toEqual({ remove: [lot], build: [lot] });
  });

  it('is the new land, the meadow it replaces and the roads it joins for a new district', () => {
    const [first, second] = [districts[0]!, districts[1]!];
    const { remove, build } = plan(landParts({ seed, districts: [first] }), landParts({ seed, districts: [first, second] }));
    const oldTiles = remove.filter((k) => k.startsWith('tile'));
    // District 1 lies to the east: only roads in column 23 gain a neighbour.
    const joined = first.roads.filter(({ x }) => x === 23).map(({ x, y }) => `tile ${x},${y}`).sort();
    expect(joined.length).toBeGreaterThan(0);
    expect(oldTiles.sort()).toEqual(joined);
    expect(remove.filter((k) => !k.startsWith('tile')).every((k) => k.startsWith('meadow'))).toBe(true);
    expect(build.filter((k) => k.startsWith('tile'))).toHaveLength(24 * 24 - 27 + joined.length);
  });

  it('is every lot when another town has the same ids in other places', () => {
    const empty = { buildings: [], shops: [] };
    const { build } = plan(lotParts({ districts: [generateDistrict(1, 0)], ...empty }), lotParts({ districts: [generateDistrict(2, 0)], ...empty }));
    expect(build.length).toBeGreaterThan(24);
  });

  it('is every garden of another seed', () => {
    const other = [generateDistrict(1, 0)];
    const { build } = plan(landParts({ seed, districts: [districts[0]!] }), landParts({ seed: 1, districts: other }));
    expect(build.filter((k) => k.startsWith('tile'))).toHaveLength(24 * 24 - other[0]!.lots.length);
  });
});
