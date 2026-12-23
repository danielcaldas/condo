// Sizes of the building pieces, shared by the art tool and the map. In tiles.
import type { Size } from '../../contracts/types.ts';

export type Kind = Size;

/** Every building floor has the same height, so pieces fit any floor. */
export const FLOOR_HEIGHT = 0.34;

export const KINDS: Record<Kind, { width: number; corner: number; bays: number; floors: readonly number[] }> = {
  S: { width: 0.64, corner: 0.045, bays: 2, floors: [2, 3] },
  M: { width: 0.72, corner: 0.05, bays: 3, floors: [4, 5] },
  L: { width: 0.78, corner: 0.08, bays: 3, floors: [7, 8] },
};

/** Where the windows sit along a wall, from its middle. */
export function bays(kind: Kind): number[] {
  const { bays: count, width } = KINDS[kind];
  return Array.from({ length: count }, (_, i) => ((i + 0.5) / count - 0.5) * (width - 0.06));
}

/** The bay with the front door: the first of two, the middle of three. */
export const doorBay = (kind: Kind): number => (KINDS[kind].bays === 2 ? 0 : 1);
