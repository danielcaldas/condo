// What is under the pointer. Pure: works on outlines in world pixels, never on images.
// Scenery has no outline, so it is never picked and never in the way.
import type { Building, Id, Lot } from '../../contracts/types.ts';
import frames from './atlas/clay.json' with { type: 'json' };
import { depthAt } from './depth.ts';
import { HEIGHT_UNIT, project, TILE_HEIGHT, TILE_WIDTH, type Point } from './iso.ts';
import { buildingHeight } from './recipe.ts';
import { KINDS } from './shape.ts';

export interface Target {
  kind: 'building' | 'lot';
  id: Id;
  lotId: Id;
  depth: number;
  /** Convex, clockwise on screen. */
  outline: Point[];
}

/** View pixels from a lot's middle on the ground up to the middle of its pin's head, and the head's radius. */
export const PIN = { height: 50, radius: 20 } as const;

const middleOf = ({ tile }: Lot): Point => project(tile.x + 0.5, tile.y + 0.5);
const depthOf = ({ tile }: Lot): number => depthAt(tile.x + 0.5, tile.y + 0.5);
const outlineAt = ({ x, y }: Point, points: readonly (readonly [number, number])[]): Point[] =>
  points.map(([dx, dy]) => ({ x: x + dx, y: y + dy }));

/** The block of the building with its roof, as wide as the roof really is. */
export function buildingTarget({ id, size }: Building, lot: Lot): Target {
  const [, , , , eaves, ridge] = frames[`${size}-roof`] as [number, number, number, number, number, number, number];
  const wall = (KINDS[size].width * TILE_WIDTH) / 2;
  const height = buildingHeight(id, size) * HEIGHT_UNIT;
  return {
    kind: 'building',
    id,
    lotId: lot.id,
    depth: depthOf(lot),
    outline: outlineAt(middleOf(lot), [[0, -height - ridge], [eaves, -height], [wall, 0], [0, wall / 2], [-wall, 0], [-eaves, -height]]),
  };
}

/** The ground of the lot. */
export function lotTarget(lot: Lot): Target {
  const [w, h] = [TILE_WIDTH / 2, TILE_HEIGHT / 2];
  return { kind: 'lot', id: lot.id, lotId: lot.id, depth: depthOf(lot), outline: outlineAt(middleOf(lot), [[0, -h], [w, 0], [0, h], [-w, 0]]) };
}

/** Buildings and pickable lots, the last drawn first. */
export function frontFirst(targets: readonly Target[]): Target[] {
  return [...targets].sort((a, b) => b.depth - a.depth);
}

/**
 * `targets` as ordered by `frontFirst`. Pins float above the town, so they win over any building, and
 * so does `signed`, the building whose sign is at the point.
 */
export function pickAt(point: Point, zoom: number, targets: readonly Target[], signed: Id | null = null): Target | null {
  const onPin = ({ kind, outline }: Target): boolean => {
    if (kind !== 'lot') return false;
    const x = outline[0]!.x;
    const y = outline[1]!.y - PIN.height / zoom;
    return Math.hypot(point.x - x, point.y - y) <= PIN.radius / zoom;
  };
  return targets.find(onPin) ?? targets.find(({ kind, id }) => kind === 'building' && id === signed)
    ?? targets.find(({ outline }) => contains(outline, point)) ?? null;
}

function contains(outline: readonly Point[], { x, y }: Point): boolean {
  return outline.every((from, i) => {
    const to = outline[(i + 1) % outline.length]!;
    return (to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x) >= 0;
  });
}
