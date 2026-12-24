// Where something driving or walking along road tiles is. Pure.
//
// A place on a path is a number of tiles from the middle of its first tile. `side` is how many tiles to
// the right of the middle of the road, as seen by who goes there; Portugal drives on the right.
import type { Tile } from '../../../contracts/types.ts';

/** A ground position and one of eight ways to face, as the art has them: 0 towards +y, 2 towards +x. */
export interface Place { x: number; y: number; way: number }

const wayOf = (dx: number, dy: number): number => (Math.round(Math.atan2(dx, dy) / (Math.PI / 4)) + 8) % 8;

/** The way someone faces who goes from this tile to one beside it. */
export const wayBetween = (a: Tile, b: Tile): number => (b.y > a.y ? 0 : b.x > a.x ? 2 : b.y < a.y ? 4 : 6);

/** The step from one tile to the next one, or null at an end of the path. */
function step(path: readonly Tile[], first: number, last: number, from: number): readonly [number, number] | null {
  if (from < first || from + 1 > last) return null;
  const a = path[from]!;
  const b = path[from + 1]!;
  return [b.x - a.x, b.y - a.y];
}

/**
 * The place `at` tiles along the path, of which only the tiles from `first` to `last` count. Corners
 * are round. A path of one tile faces down the screen.
 */
export function along(path: readonly Tile[], at: number, side: number, first = 0, last = path.length - 1): Place {
  const clamped = Math.min(Math.max(at, first), last);
  const index = Math.round(clamped);
  const ahead = clamped - index;
  const { x, y } = path[index]!;
  const into = step(path, first, last, index - 1);
  const out = step(path, first, last, index);
  const [ax, ay] = into ?? out ?? [0, 1];
  const [bx, by] = out ?? into ?? [0, 1];
  // The right hand of a step (dx, dy) is (-dy, dx).
  if ((ax === bx && ay === by) || (ax === -bx && ay === -by)) {
    const [dx, dy] = ahead < 0 ? [ax, ay] : [bx, by];
    return { x: x + 0.5 + dx * ahead - dy * side, y: y + 0.5 + dy * ahead + dx * side, way: wayOf(dx, dy) };
  }
  // Straight on, a quarter of a circle, and straight on again, all at one speed. Without the straight
  // parts a car would cut across the kerb of a right turn.
  const reach = cornerReach(ax * by - ay * bx, side);
  const radius = reach / 2;
  const gone = (ahead + 0.5) * cornerLength(reach);
  const angle = Math.min(Math.max((gone - radius) / radius, 0), Math.PI / 2);
  const before = Math.min(gone, radius) + radius * Math.sin(angle);
  const after = Math.max(gone - radius - (radius * Math.PI) / 2, 0) + radius * (1 - Math.cos(angle));
  return {
    x: x + 0.5 - ax / 2 - ay * side + ax * before + bx * after,
    y: y + 0.5 - ay / 2 + ax * side + ay * before + by * after,
    way: wayOf(ax * Math.cos(angle) + bx * Math.sin(angle), ay * Math.cos(angle) + by * Math.sin(angle)),
  };
}

/** From the edge of a corner tile to where the lanes cross. `turn` is 1 for a right turn, -1 for a left one. */
const cornerReach = (turn: number, side: number): number => 0.5 - turn * side;
const cornerLength = (reach: number): number => reach * (1 + Math.PI / 4);

/** A round trip: tiles in order, each next to the one before, the last next to the first. */
export interface Loop {
  tiles: readonly Tile[];
  /** Length of the trip up to the end of each tile, on this side of the road. */
  ends: readonly number[];
  length: number;
  side: number;
}

export function makeLoop(tiles: readonly Tile[], side: number): Loop {
  const count = tiles.length;
  const ends: number[] = [];
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    const [before, tile, after] = [tiles[(i + count - 1) % count]!, tiles[i]!, tiles[(i + 1) % count]!];
    const turn = (tile.x - before.x) * (after.y - tile.y) - (tile.y - before.y) * (after.x - tile.x);
    length += turn === 0 ? 1 : cornerLength(cornerReach(turn, side));
    ends.push(length);
  }
  return { tiles, ends, length, side };
}

/**
 * The place after going this far round, always at the same speed. `shift` may move it further to the
 * right: it gets the tile before, the one here and the one after, and how far past the middle of the one
 * here, from -0.5 to 0.5.
 */
export function aroundLoop({ tiles, ends, length, side }: Loop, distance: number, shift?: (near: readonly Tile[], ahead: number) => number): Place {
  const gone = ((distance % length) + length) % length;
  let low = 0;
  let high = ends.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (ends[middle]! > gone) high = middle;
    else low = middle + 1;
  }
  const from = low === 0 ? 0 : ends[low - 1]!;
  const ahead = (gone - from) / (ends[low]! - from) - 0.5;
  const count = tiles.length;
  const near = [tiles[(low + count - 1) % count]!, tiles[low]!, tiles[(low + 1) % count]!];
  return along(near, 1 + ahead, side + (shift?.(near, ahead) ?? 0));
}
