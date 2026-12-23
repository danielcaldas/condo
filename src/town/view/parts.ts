// The images in the atlas and how a thing on the map is made of them.
import frames from './atlas/clay.json' with { type: 'json' };
import { project } from './iso.ts';

export type PartName = keyof typeof frames;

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
export function piece(name: string, dx = 0, dy = 0, height = 0, tint?: number): Piece {
  const at = project(dx, dy, height);
  return tint === undefined ? { part: part(name), ...at } : { part: part(name), ...at, tint };
}
