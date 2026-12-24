// Cars and people who only make the town look lived in. Pure, and never part of the game: who there is
// comes from the seed, and where they are from the time alone. They go round the blocks of one district
// for ever, so nobody has to appear, wait or leave, and nothing they do looks like a delay.
import { TOWN } from '../../../config/balance.ts';
import type { District, Tile } from '../../../contracts/types.ts';
import { pick, randomForText } from '../hash.ts';
import { PASSER_LOOKS } from './cast.ts';
import { aroundLoop, makeLoop, wayBetween, type Loop, type Place } from './lane.ts';

/** Soft paints. None is the teal or the yellow of the company. */
const PAINTS = [0xe9b7a4, 0xd98d7c, 0xc3cfdb, 0xf1ead9, 0xb9b3cc, 0xd9c7a6, 0xc7a58b] as const;

/** From the middle of the road: cars keep to the kerb, and the company's faster ones pass on their left. */
const CAR_SIDE = 0.215;
/** Where a car goes round one that is parked. */
const GIVE_WAY = -0.17;
/** Between the kerb and the lamps. */
const WALK_SIDE = 0.367;

interface Mover { loop: Loop; start: number; speed: number }
export interface TownCar extends Mover { taxi: boolean; paint: number }
export interface Passer extends Mover { look: number }
export interface Traffic { cars: TownCar[]; passers: Passer[] }

/** The tiles round a block with these roads as its sides, going right, down, left and up on the grid. */
function block(west: number, east: number, north: number, south: number): Tile[] {
  const tiles: Tile[] = [];
  for (let x = west; x < east; x += 1) tiles.push({ x, y: north });
  for (let y = north; y < south; y += 1) tiles.push({ x: east, y });
  for (let x = east; x > west; x -= 1) tiles.push({ x, y: south });
  for (let y = south; y > north; y -= 1) tiles.push({ x: west, y });
  return tiles;
}

/** Roads that run the whole way through the district, in order. */
function lines(district: District, axis: 'x' | 'y'): number[] {
  const count = new Map<number, number>();
  for (const tile of district.roads) count.set(tile[axis], (count.get(tile[axis]) ?? 0) + 1);
  return [...count].filter(([, tiles]) => tiles === TOWN.districtTiles).map(([line]) => line).sort((a, b) => a - b);
}

export function trafficOf(seed: number, district: District): Traffic {
  const random = randomForText(`traffic ${seed} ${district.index}`);
  const [columns, rows] = [lines(district, 'x'), lines(district, 'y')];
  if (columns.length < 2 || rows.length < 2) return { cars: [], passers: [] };
  const [west, east, north, south] = [columns[0]!, columns.at(-1)!, rows[0]!, rows.at(-1)!];

  // One ring each way. The inner one shares streets with the outer one only in the opposite lane.
  const cars: TownCar[] = [];
  const ring = (tiles: Tile[], count: number): void => {
    const loop = makeLoop(tiles, CAR_SIDE);
    const speed = 1.25 + random() * 0.3;
    const start = random() * loop.length;
    for (let i = 0; i < count; i += 1) {
      cars.push({ loop, speed, start: start + ((i + random() * 0.6) * loop.length) / count, taxi: random() < 0.2, paint: pick(random, PAINTS) });
    }
  };
  ring(block(west, east, north, south), 4);
  const inner = random() < 0.5
    ? block(west, columns[1]!, north, south)
    : block(west, east, north, rows[1]!);
  ring(inner.reverse(), 3);

  // People keep to the pavement on the side of the block, so they only cross where the stripes are.
  const passers = Array.from({ length: 12 }, (): Passer => {
    const [i, j] = [Math.floor(random() * (columns.length - 1)), Math.floor(random() * (rows.length - 1))];
    const around = block(columns[i]!, columns[i + 1]!, rows[j]!, rows[j + 1]!);
    const back = random() < 0.5;
    const loop = makeLoop(back ? around.reverse() : around, back ? -WALK_SIDE : WALK_SIDE);
    return { loop, start: random() * loop.length, speed: 0.42 + random() * 0.2, look: Math.floor(random() * PASSER_LOOKS) };
  });
  return { cars, passers };
}

/** One entry of the set of parked cars: the tile, and the way that lane goes. */
export const parkedAt = ({ x, y }: Tile, way: number): number => (y * 0x10000 + x) * 8 + way;

/** Where a mover is after this many seconds. Cars go round what is parked in their lane. */
export function placeOf({ loop, start, speed }: Mover, seconds: number, parked?: ReadonlySet<number>): Place {
  return aroundLoop(loop, start + speed * seconds, parked && parked.size > 0 ? (near, ahead) => {
    let most = 0;
    for (let i = 0; i < 3; i += 1) {
      const [a, b] = i === 0 ? [near[0]!, near[1]!] : [near[i - 1]!, near[i]!];
      const way = wayBetween(a, b);
      if (parked.has(parkedAt(near[i]!, way))) most = Math.max(most, (1.2 - Math.abs(ahead - (i - 1))) / 0.6);
    }
    return GIVE_WAY * Math.min(most, 1);
  } : undefined);
}
