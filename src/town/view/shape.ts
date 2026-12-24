// Sizes of the pieces, shared by the art tool and the map. In tiles.
import type { Size } from '../../contracts/types.ts';

export type Kind = Size;

/** Every building floor has the same height, so pieces fit any floor. */
export const FLOOR_HEIGHT = 0.34;
/** Where the awning over a front door is fixed. */
export const AWNING_HEIGHT = 0.275;

export const KINDS: Record<Kind, { width: number; corner: number; bays: number; floors: readonly number[] }> = {
  S: { width: 0.7, corner: 0.06, bays: 2, floors: [2, 3] },
  M: { width: 0.8, corner: 0.065, bays: 3, floors: [4] },
  L: { width: 0.84, corner: 0.11, bays: 3, floors: [6, 7] },
};

/** Where the windows sit along a wall, from its middle. */
export function bays(kind: Kind): number[] {
  const { bays: count, width } = KINDS[kind];
  return Array.from({ length: count }, (_, i) => ((i + 0.5) / count - 0.5) * (width - 0.06));
}

/** The bay with the front door: the first of two, the middle of three. */
export const doorBay = (kind: Kind): number => (KINDS[kind].bays === 2 ? 0 : 1);

/** Height of the roof that carries the load of a company car. */
export const ROOF_HEIGHT = { car: 0.188, van: 0.262 } as const;
