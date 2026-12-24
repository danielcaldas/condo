// What people and cars look like: which images of the "people" atlas page. Pure.
//
// The pictures are made once and shared, because hundreds of them are asked for on every frame.
import { VEHICLES } from '../../../config/balance.ts';
import type { Department, Worker } from '../../../contracts/types.ts';
import { part, type PartName } from '../parts.ts';
import { ROOF_HEIGHT } from '../shape.ts';

export type Trade = 'player' | Department;

/** One picture of a person or a vehicle, and what it carries on the roof. */
export interface Picture {
  body: PartName;
  load: PartName | null;
  /** In tiles. */
  loadHeight: number;
  shadow: PartName;
}

/** Kinds of passers-by on the atlas page. */
export const PASSER_LOOKS = 5;
const TRADES = ['player', 'office', 'cleaning', 'maintenance'] as const satisfies readonly Trade[];
/** One for each of the eight ways to face. */
type AllWays = readonly Picture[];

const plain = (body: string, shadow = 'person-shadow'): Picture => ({ body: part(body), load: null, loadHeight: 0, shadow: part(shadow) });
const eight = (make: (way: number) => Picture): AllWays => Array.from({ length: 8 }, (_, way) => make(way));
const perTrade = <T>(make: (trade: Trade) => T): Record<Trade, T> =>
  Object.fromEntries(TRADES.map((trade) => [trade, make(trade)])) as Record<Trade, T>;

/** Scooters at first, then small cars, then vans. */
const RIDING = perTrade((trade) => ([null, 'car', 'van'] as const).map((kind) => eight((way) => {
  if (!kind) return plain(`${trade}-ride-${way}`);
  if (trade === 'player') return plain(`player-${kind}-${way}`, `${kind}-shadow-${way}`);
  return { ...plain(`team-${kind}-${way}`, `${kind}-shadow-${way}`), load: part(`${trade}-load-${way}`), loadHeight: ROOF_HEIGHT[kind] };
})));
/** People on foot show their face, so they only look down the screen: ways 0 and 2. */
const STANDING = perTrade((trade) => [0, 2].map((way) => ({
  idle: plain(`${trade}-stand-${way}`), working: [plain(`${trade}-work-a-${way}`), plain(`${trade}-work-b-${way}`)] as const,
})));
/** Between two of the four ways of a street they look the earlier way. */
const PASSERS = Array.from({ length: PASSER_LOOKS }, (_, look) => (['a', 'b'] as const)
  .map((step) => eight((way) => plain(`passer-${look}-${step}-${way - (way % 2)}`))));
const TRAFFIC = (['car', 'taxi'] as const).map((kind) => eight((way) => plain(`town-${kind}-${way}`, `car-shadow-${way}`)));

/** `level` is the vehicle upgrade. */
export const ridingPicture = (trade: Trade, level: number, way: number): Picture =>
  RIDING[trade][Math.min(level, VEHICLES.levels.length)]![way]!;

/** `stroke` counts the halves of a movement at work; null for someone with nothing to do. */
export function standingPicture(trade: Trade, way: number, stroke: number | null): Picture {
  const { idle, working } = STANDING[trade][way === 2 ? 1 : 0]!;
  return stroke === null ? idle : working[stroke % 2]!;
}

export const passerPicture = (look: number, step: number, way: number): Picture => PASSERS[look]![step % 2]![way]!;
export const trafficPicture = (taxi: boolean, way: number): Picture => TRAFFIC[taxi ? 1 : 0]![way]!;

/** From the least to the most common ability, so that a worker good at two things shows the rarer one. */
const ORDER: readonly Department[] = ['maintenance', 'cleaning', 'office'];

/** What a worker is dressed for: the best of the departments they cover, or of all when they cover none. */
export function tradeOf({ stars, departments }: Pick<Worker, 'stars' | 'departments'>): Department {
  let best: Department | null = null;
  for (const department of ORDER) {
    if (departments.length > 0 && !departments.includes(department)) continue;
    if (best === null || stars[department] > stars[best]) best = department;
  }
  return best!;
}
