// The images in the atlas and how a thing on the map is made of them.
import clay from './atlas/clay.json' with { type: 'json' };
import people from './atlas/people.json' with { type: 'json' };
import trouble from './atlas/trouble.json' with { type: 'json' };
import { project } from './iso.ts';

/** Every image, whichever page it is on: x, y, width, height, anchor x and y, world pixels per image pixel. */
export const frames = { ...clay, ...people, ...trouble };
export type PartName = keyof typeof frames;

/** World pixels per pixel of this image: 1 for most. */
export const sizeOf = (name: PartName): number => frames[name][6]!;

/** One image, placed relative to the thing it belongs to, in world pixels. */
export interface Piece { part: PartName; x: number; y: number; tint?: number; alpha?: number }

export function hasPart(name: string): name is PartName {
  return Object.hasOwn(frames, name);
}

/** Checks a name put together at run time. */
export function part(name: string): PartName {
  if (!hasPart(name)) throw new Error(`No part "${name}" in the clay atlas`);
  return name;
}

/** A piece `dx`, `dy` tiles from the thing's middle and `height` tiles up. */
export function piece(name: string, dx = 0, dy = 0, height = 0, tint?: number, alpha?: number): Piece {
  const made: Piece = { part: part(name), ...project(dx, dy, height) };
  if (tint !== undefined) made.tint = tint;
  if (alpha !== undefined) made.alpha = alpha;
  return made;
}
