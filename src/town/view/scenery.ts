// Fills the ground no lot or road uses: cottages, gardens, trees and small squares, and dresses the
// pavements. Decoration only. Each tile depends on the seed and its own position.
import type { District, DistrictType, Tile } from '../../contracts/types.ts';
import { pickWeighted } from '../../rules/random.ts';
import { pick, randomForTile } from './hash.ts';
import { roadMap, type RoadMap } from './streets.ts';

/** `u`, `v` inside the tile, 0 to 1. `depth` overrides the drawing order inside the tile. */
export interface Prop { name: string; u: number; v: number; depth?: number }
export interface Dressing { tile: Tile; ground: string | null; props: Prop[] }

type Random = () => number;
const BROAD = ['tree-round', 'tree-round', 'tree-cloud', 'tree-tall', 'tree-orange'] as const;
const GROVES: Record<DistrictType, readonly string[]> = {
  oldQuarter: [...BROAD, ...BROAD, 'tree-cypress', 'tree-cypress', 'tree-lilac'],
  riverside: [...BROAD, 'tree-pine', 'tree-pine'],
  highRises: [...BROAD, 'tree-lilac'],
};
const LOW = ['bush-round', 'bush-round', 'bush-flower', 'bush-flower', 'grass-tuft', 'flower-bed'] as const;
const HOUSES = ['house-white', 'house-sand', 'house-rose', 'house-slate', 'house-long', 'house-tall'] as const;
const BEDS = ['allotment-cabbage', 'allotment-tomato', 'allotment-flower'] as const;

const near = (random: Random, at: number, spread = 0.05): number => at + (random() - 0.5) * 2 * spread;
const fences = (sides: string): Prop[] => [
  ...(sides.includes('n') ? [{ name: 'fence-l', u: 0.5, v: 0.03, depth: 0.01 }] : []),
  ...(sides.includes('w') ? [{ name: 'fence-r', u: 0.03, v: 0.5, depth: 0.02 }] : []),
  ...(sides.includes('e') ? [{ name: 'fence-r', u: 0.97, v: 0.5, depth: 0.97 }] : []),
  ...(sides.includes('s') ? [{ name: 'fence-l', u: 0.5, v: 0.97, depth: 0.98 }] : []),
];

function home(random: Random, trees: readonly string[], front: 'l' | 'r'): Omit<Dressing, 'tile'> {
  const props: Prop[] = [{ name: `${pick(random, HOUSES)}-${front}`, u: 0.4, v: 0.4 }];
  if (random() < 0.7) props.push({ name: pick(random, trees), u: near(random, 0.85, 0.02), v: near(random, 0.24) });
  for (const [u, v] of [[0.83, 0.62], [0.84, 0.84], [0.6, 0.86], [0.2, 0.84]] as const) {
    if (random() < 0.62) props.push({ name: pick(random, LOW), u: near(random, u, 0.02), v: near(random, v, 0.02) });
  }
  if (random() < 0.5) props.push(...fences(front === 'l' ? 'we' : 'ns'));
  return { ground: null, props };
}

function grove(random: Random, trees: readonly string[]): Omit<Dressing, 'tile'> {
  const kind = pick(random, trees);
  const props = ([[0.22, 0.22], [0.72, 0.2], [0.48, 0.5], [0.2, 0.72], [0.78, 0.76]] as const).flatMap(([u, v]): Prop[] => {
    const roll = random();
    if (roll > 0.9) return [];
    const name = roll < 0.42 ? kind : roll < 0.62 ? pick(random, trees) : pick(random, LOW);
    return [{ name, u: near(random, u, 0.08), v: near(random, v, 0.08) }];
  });
  return { ground: null, props };
}

function square(random: Random, trees: readonly string[]): Omit<Dressing, 'tile'> {
  const middle = pick(random, ['fountain', 'kiosk', 'table-red', 'table-blue', 'tree-cloud']);
  const props: Prop[] = [{ name: middle, u: 0.5, v: 0.5 }];
  if (middle.startsWith('table')) {
    return { ground: 'square', props: [
      { name: middle, u: 0.3, v: 0.3 }, { name: 'table-blue', u: 0.73, v: 0.36 }, { name: 'table-red', u: 0.37, v: 0.74 },
      { name: 'pot', u: 0.88, v: 0.88 },
    ] };
  }
  props.push({ name: 'bench-l', u: 0.5, v: 0.1 }, { name: 'bench-r', u: 0.1, v: 0.5 });
  props.push({ name: 'lamp', u: 0.1, v: 0.1 }, { name: 'pot', u: 0.9, v: 0.9 }, { name: 'pot', u: 0.1, v: 0.9 });
  if (middle === 'kiosk') props.push({ name: 'table-red', u: 0.78, v: 0.78 });
  else props.push({ name: random() < 0.5 ? 'pot' : pick(random, trees), u: 0.87, v: 0.13 });
  return { ground: 'square', props };
}

function garden(random: Random, trees: readonly string[]): Omit<Dressing, 'tile'> {
  if (random() < 0.55) return { ground: null, props: [{ name: pick(random, BEDS), u: 0.5, v: 0.5 }, ...fences('nw')] };
  if (random() < 0.22) {
    return { ground: null, props: [
      { name: 'pond', u: 0.5, v: 0.5, depth: 0 }, { name: pick(random, trees), u: 0.2, v: 0.16 },
      { name: 'bush-flower', u: 0.88, v: 0.2 }, { name: 'bush-round', u: 0.16, v: 0.86 }, { name: 'flower-bed', u: 0.8, v: 0.88 },
    ] };
  }
  return { ground: null, props: [
    ...[0.18, 0.5, 0.82].map((u) => ({ name: 'hedge', u, v: 0.1 })),
    { name: 'flower-bed', u: 0.3, v: 0.4 }, { name: 'flower-bed', u: 0.7, v: 0.4 },
    { name: 'bench-l', u: 0.5, v: 0.62 }, { name: pick(random, trees), u: 0.82, v: 0.74 }, { name: 'bush-flower', u: 0.2, v: 0.8 },
  ] };
}

function openGround(seed: number, tile: Tile, type: DistrictType, roads: RoadMap): Dressing {
  const random = randomForTile(seed, tile.x, tile.y);
  // Tiles in the same patch lean the same way, so groves and hamlets form.
  const mood = randomForTile(seed ^ 0x5bd1e995, Math.floor(tile.x / 3), Math.floor(tile.y / 3))();
  const front = roads.has(tile.x + 1, tile.y) && !roads.has(tile.x, tile.y + 1) ? 'r' : 'l';
  const byRoad = [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([dx, dy]) => roads.has(tile.x + dx!, tile.y + dy!));
  const trees = GROVES[type];
  const kind = pickWeighted(random, [
    ['home', byRoad ? 5 : mood < 0.5 ? 3.4 : 1], ['grove', mood < 0.5 ? 1.8 : 4.5],
    ['garden', byRoad ? 1.2 : 2.6], ['square', byRoad ? 1.3 : 0.35],
  ] as const);
  const made = { home: () => home(random, trees, front), grove: () => grove(random, trees), garden: () => garden(random, trees), square: () => square(random, trees) }[kind]();
  return { tile, ...made };
}

/** Lamps, trees and benches on the pavement of a straight road; crossings and front doors stay clear. */
function pavement(seed: number, tile: Tile, roads: RoadMap, isLot: (x: number, y: number) => boolean): Dressing {
  const random = randomForTile(seed ^ 0x2545f491, tile.x, tile.y);
  const mask = roads.mask(tile.x, tile.y);
  const props: Prop[] = [];
  const alongX = mask === 10;
  if (alongX || mask === 5) {
    const step = alongX ? tile.x : tile.y;
    const put = (name: string, along: number, across: number): void => {
      props.push(alongX ? { name, u: along, v: across } : { name, u: across, v: along });
    };
    const facing = alongX ? 'l' : 'r';
    for (const [across, shift] of [[0.075, 0], [0.925, 2]] as const) {
      // The far pavement runs along the visible front of the lot behind it.
      const infront = across < 0.5 && (alongX ? isLot(tile.x, tile.y - 1) : isLot(tile.x - 1, tile.y));
      if (infront) {
        if (random() < 0.5) put('pot', 0.14, across);
        continue;
      }
      const turn = (((step + shift) % 4) + 4) % 4;
      if (turn === 0) put('lamp', 0.5, across);
      else if (random() < 0.42) put(pick(random, ['tree-round', 'tree-orange', 'tree-tall']), 0.5, across);
      else if (random() < 0.3 && across < 0.5) put(random() < 0.6 ? `bench-${facing}` : `recycling-${facing}`, 0.5, across);
      else if (random() < 0.3) put(random() < 0.75 ? 'pot' : 'postbox', 0.3, across);
    }
  }
  return { tile, ground: null, props };
}

/** Open country beyond the last street: loose groves. */
export function dressMeadow(seed: number, origin: Tile, size: number): Dressing[] {
  return Array.from({ length: size * size }, (_, i): Dressing => {
    const tile = { x: origin.x + (i % size), y: origin.y + Math.floor(i / size) };
    const random = randomForTile(seed ^ 0x1b873593, tile.x, tile.y);
    const wooded = randomForTile(seed, Math.floor(tile.x / 3), Math.floor(tile.y / 3))() < 0.45;
    if (random() < (wooded ? 0.75 : 0.1)) return { tile, ...grove(random, GROVES.oldQuarter) };
    return { tile, ground: null, props: random() < 0.5 ? [{ name: 'grass-tuft', u: random(), v: random() }] : [] };
  });
}

/** `roads` is the whole town's: pavements join across districts. Gardens must not change when a neighbour opens. */
export function dressDistrict(seed: number, district: District, roads: RoadMap, size: number): Dressing[] {
  const lots = new Set(district.lots.map(({ tile }) => `${tile.x},${tile.y}`));
  const isLot = (x: number, y: number): boolean => lots.has(`${x},${y}`);
  const ownRoads = roadMap([district]);
  const dressings: Dressing[] = [];
  for (let y = district.origin.y; y < district.origin.y + size; y += 1) {
    for (let x = district.origin.x; x < district.origin.x + size; x += 1) {
      if (roads.has(x, y)) dressings.push(pavement(seed, { x, y }, roads, isLot));
      else if (!isLot(x, y)) dressings.push(openGround(seed, { x, y }, district.type, ownRoads));
    }
  }
  return dressings;
}
