// The endless town: square districts laid out in a spiral. A district depends only on the seed and
// its index, so it never matters which others were generated.
import { DISTRICT_OPENING, TOWN } from '../config/balance.ts';
import type { District, DistrictType, Lot, Tile } from '../contracts/types.ts';
import { randomFrom, randomInt } from '../rules/random.ts';

const SIZE = TOWN.districtTiles;

/** The first districts, in order. Later ones are any of these. */
const TYPES: readonly [DistrictType, DistrictType, DistrictType] = [DISTRICT_OPENING.start, 'riverside', 'highRises'];

// Layout shape, not balance.
/** Parallel roads are at least half an even share of the district apart. */
const MIN_ROAD_GAP = Math.floor(SIZE / (TOWN.extraRoadsPerAxis + 1) / 2);
/** Manhattan distance kept between the shop lots of a district. */
const MIN_SHOP_GAP = Math.floor(SIZE / TOWN.shopLotsPerDistrict);

/** Where a lot's access road is looked for, front (south) first. */
const SIDES = [[0, 1], [-1, 0], [1, 0], [0, -1]] as const;

type Site = Pick<Lot, 'tile' | 'access'>;

/** Position of district `index` in a square spiral around district 0, counted in districts. */
function spiralCell(index: number): Tile {
  let x = 0;
  let y = 0;
  let dx = 1;
  let dy = 0;
  let leg = 1;
  let walked = 0;
  for (let i = 0; i < index; i += 1) {
    x += dx;
    y += dy;
    walked += 1;
    if (walked < leg) continue;
    walked = 0;
    [dx, dy] = [-dy, dx];
    if (dy === 0) leg += 1;
  }
  return { x, y };
}

/**
 * Road positions along one axis, inside the district: 0 and the random ones. The gap also holds up
 * to SIZE, where the next district's road 0 runs.
 */
function roadLines(random: () => number): number[] {
  const slack = SIZE - (TOWN.extraRoadsPerAxis + 1) * MIN_ROAD_GAP;
  const offsets = Array.from({ length: TOWN.extraRoadsPerAxis }, () => randomInt(random, 0, slack));
  offsets.sort((a, b) => a - b);
  return [0, ...offsets.map((offset, i) => (i + 1) * MIN_ROAD_GAP + offset)];
}

/** Removes and returns a random entry. */
function draw<T>(random: () => number, from: T[]): T {
  const [picked] = from.splice(randomInt(random, 0, from.length - 1), 1);
  if (picked === undefined) throw new Error('generateDistrict: not enough room for the lots');
  return picked;
}

export function generateDistrict(seed: number, index: number): District {
  // One scrambling step, so that neighbouring seeds and indexes get unrelated sequences.
  const scramble = randomFrom(seed ^ Math.imul(index, 0x9e3779b1));
  const random = randomFrom(scramble() * 2 ** 32);

  const type = TYPES[index] ?? TYPES[randomInt(random, 0, TYPES.length - 1)]!;
  const cell = spiralCell(index);
  const origin = { x: cell.x * SIZE, y: cell.y * SIZE };
  const at = (x: number, y: number): Tile => ({ x: origin.x + x, y: origin.y + y });

  const columns = new Set(roadLines(random));
  const rows = new Set(roadLines(random));
  const isRoad = (x: number, y: number): boolean =>
    x >= 0 && x < SIZE && y >= 0 && y < SIZE && (columns.has(x) || rows.has(y));

  const roads: Tile[] = [];
  const free: Site[] = [];
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (isRoad(x, y)) {
        roads.push(at(x, y));
        continue;
      }
      const side = SIDES.find(([dx, dy]) => isRoad(x + dx, y + dy));
      if (side) free.push({ tile: at(x, y), access: at(x + side[0], y + side[1]) });
    }
  }

  const shops: Site[] = [];
  while (shops.length < TOWN.shopLotsPerDistrict) {
    const apart = free.filter(({ tile }) =>
      shops.every((shop) => Math.abs(shop.tile.x - tile.x) + Math.abs(shop.tile.y - tile.y) >= MIN_SHOP_GAP));
    const shop = draw(random, apart);
    shops.push(shop);
    free.splice(free.indexOf(shop), 1);
  }
  const buildings = Array.from({ length: TOWN.buildingLotsPerDistrict }, () => draw(random, free));

  const lots = [...shops, ...buildings].map((site, i): Lot => ({
    id: `lot-${index}-${i}`,
    kind: i < shops.length ? 'shop' : 'building',
    ...site,
  }));
  return { index, type, origin, roads, lots };
}
