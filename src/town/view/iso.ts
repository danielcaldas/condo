// Isometric projection. Tile x runs down-right on screen, tile y down-left. A tile covers the square
// from (x, y) to (x + 1, y + 1), so its middle is at + 0.5. Heights are in tiles as well.
import type { Tile } from '../../contracts/types.ts';

export interface Point { x: number; y: number }

/** Width of a tile diamond in world pixels, at which the art is drawn one to one. */
export const TILE_WIDTH = 256;
export const TILE_HEIGHT = TILE_WIDTH / 2;
/** World pixels per tile of height, for a camera looking down at 30 degrees. */
export const HEIGHT_UNIT = (TILE_WIDTH / Math.SQRT2) * Math.cos(Math.PI / 6);

export function project(x: number, y: number, height = 0): Point {
  return { x: ((x - y) * TILE_WIDTH) / 2, y: ((x + y) * TILE_HEIGHT) / 2 - height * HEIGHT_UNIT };
}

/** The ground position under a world point; the reverse of `project` at height 0. */
export function unproject(point: Point): Point {
  const across = point.x / TILE_WIDTH;
  const down = point.y / TILE_HEIGHT;
  return { x: down + across, y: down - across };
}

export function tileAt(point: Point): Tile {
  const { x, y } = unproject(point);
  return { x: Math.floor(x), y: Math.floor(y) };
}
