// Which tiles are road, and how each connects to its neighbours.
import type { District } from '../../contracts/types.ts';

export interface RoadMap {
  has(x: number, y: number): boolean;
  /** Neighbours that are road: 1 for y - 1, 2 for x + 1, 4 for y + 1, 8 for x - 1. */
  mask(x: number, y: number): number;
}

export function roadMap(districts: readonly District[]): RoadMap {
  const tiles = new Set(districts.flatMap(({ roads }) => roads.map(({ x, y }) => `${x},${y}`)));
  const has = (x: number, y: number): boolean => tiles.has(`${x},${y}`);
  return {
    has,
    mask: (x, y) => (has(x, y - 1) ? 1 : 0) | (has(x + 1, y) ? 2 : 0) | (has(x, y + 1) ? 4 : 0) | (has(x - 1, y) ? 8 : 0),
  };
}
