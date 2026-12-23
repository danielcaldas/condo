// Stable random choices for looks: the same key always gives the same sequence.
import { randomFrom } from '../../rules/random.ts';

/** FNV-1a. */
export function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash;
}

export const randomForText = (text: string): (() => number) => randomFrom(hashText(text));

/** Its own sequence for every tile, negative ones included. */
export const randomForTile = (seed: number, x: number, y: number): (() => number) =>
  randomFrom(Math.imul(Math.imul(x, 0x9e3779b1) ^ (y + 0x7f4a7c15), 0x85ebca6b) ^ seed);

export function pick<T>(random: () => number, from: readonly T[]): T {
  const picked = from[Math.floor(random() * from.length)];
  if (picked === undefined) throw new Error('pick: nothing to pick from');
  return picked;
}
