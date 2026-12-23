// Puts a building together from clay parts. Its look comes from its id alone, so it never changes.
import type { Id } from '../../contracts/types.ts';
import { pick, randomForText } from './hash.ts';
import { piece, type Piece } from './parts.ts';
import { AWNING_HEIGHT, bays, doorBay, FLOOR_HEIGHT, KINDS, type Kind } from './shape.ts';

/** The wall with the front door: left faces down-left (+y), right faces down-right (+x). */
export type Face = 'l' | 'r';

export interface Look {
  floors: number;
  wall: number;
  /** Tile pattern on the walls, or null for plain plaster. */
  tiles: { style: 1 | 2; tint: number } | null;
  roof: number;
  door: number;
  shutters: number | null;
  awning: number;
  /** What hangs in each bay, by floor above the ground, then left bays, then right bays. */
  extras: (string | null)[][];
}

const PLASTER = [0xf6e2b8, 0xe9ac98, 0xeabf6d, 0xdf9670, 0xa9c3d3, 0xbccaa0, 0xf4ecdc, 0xcf8068, 0xf0c9a8, 0x8fb0b8] as const;
const MODERN = [0xf3e7cf, 0xe8c9a0, 0xb9cdd2, 0xe6b5a0, 0xcfd6b4, 0xf0d58f] as const;
/** Pale glaze behind the painted motif. */
const GLAZE = [0xf2efe4, 0xe6eef0, 0xf5ecd2] as const;
const MOTIFS = [0x5f86b4, 0x4f9a94, 0x7fa066, 0xd9a24a, 0x6f7fb8] as const;
const ROOFS = [0xea7f5a, 0xe27354, 0xf49364, 0xd86c56, 0x90abcb, 0xe08c62] as const;
const DOORS = [0x4f7f6b, 0xa8483f, 0x4d739c, 0x8a5a3c, 0x3f7f86] as const;
const SHUTTERS = [0x6f9c80, 0x6d93b8, 0xa9604f, 0x8fa58b, 0xc9a56b] as const;
const AWNINGS = [0xd58069, 0x7499b8, 0x83a67f, 0xdcae62] as const;

const HANGING = ['laundry-1', 'laundry-2', 'laundry-3'] as const;
const SMALL = ['flowers-1', 'flowers-2', 'cooler'] as const;

export function buildingLook(id: Id, kind: Kind): Look {
  const random = randomForText(`${id}/${kind}`);
  const floors = pick(random, KINDS[kind].floors);
  const tiled = random() < (kind === 'L' ? 0.3 : 0.45);
  const motif = pick(random, MOTIFS);
  const wall = tiled ? pick(random, GLAZE) : pick(random, kind === 'L' ? MODERN : PLASTER);
  // Balconies run up whole columns, as on real facades; the rest is scattered.
  const columns = Array.from({ length: KINDS[kind].bays * 2 }, () => random() < (kind === 'L' ? 0.5 : 0.4));
  const extras = Array.from({ length: floors - 1 }, () => columns.map((balcony) => {
    const roll = random();
    if (balcony) return kind === 'L' ? 'veranda' : 'balcony';
    if (roll < 0.17) return pick(random, HANGING);
    if (roll < 0.4) return pick(random, SMALL);
    return null;
  }));
  return {
    floors,
    wall,
    tiles: tiled ? { style: random() < 0.5 ? 1 : 2, tint: motif } : null,
    roof: pick(random, ROOFS),
    door: pick(random, DOORS),
    shutters: random() < (kind === 'L' ? 0 : 0.6) ? pick(random, SHUTTERS) : null,
    awning: pick(random, AWNINGS),
    extras,
  };
}

/** A small part in a bay of one wall. */
export function onWall(kind: Kind, face: Face, bay: number, height: number, name: string, tint?: number): Piece {
  const wall = KINDS[kind].width / 2;
  const u = bays(kind)[bay]!;
  return face === 'l' ? piece(`${name}-l`, u, wall, height, tint) : piece(`${name}-r`, wall, -u, height, tint);
}

/** Every piece from the bottom up, in drawing order. The shadow is separate: it lies on the ground. */
export function buildingPieces(id: Id, kind: Kind, front: Face): Piece[] {
  const look = buildingLook(id, kind);
  const pieces: Piece[] = [];
  const perFace = KINDS[kind].bays;
  for (let floor = 0; floor < look.floors; floor += 1) {
    const height = floor * FLOOR_HEIGHT;
    pieces.push(piece(`${kind}-wall`, 0, 0, height, look.wall));
    if (look.tiles) pieces.push(piece(`${kind}-tiles-${look.tiles.style}`, 0, 0, height, look.tiles.tint, 0.7));
    if (floor === 0) {
      pieces.push(piece(`${kind}-door-${front}`, 0, 0, 0, look.door), piece(`${kind}-ground-${front}`));
      if (kind !== 'S') {
        pieces.push(onWall(kind, front, doorBay(kind), AWNING_HEIGHT, 'awning-a'), onWall(kind, front, doorBay(kind), AWNING_HEIGHT, 'awning-b', look.awning));
      }
      continue;
    }
    pieces.push(piece(`${kind}-trim`, 0, 0, height));
    if (look.shutters !== null) pieces.push(piece(`${kind}-shutters`, 0, 0, height, look.shutters));
    if (floor === look.floors - 1) pieces.push(piece(`${kind}-eaves`, 0, 0, height + FLOOR_HEIGHT));
    look.extras[floor - 1]!.forEach((name, i) => {
      const overDoor = floor === 1 && i === doorBay(kind) + (front === 'r' ? perFace : 0);
      if (!name || (overDoor && name.startsWith('laundry'))) return;
      const drop = name.startsWith('laundry') ? 0.045 : name === 'cooler' ? -0.005 : 0.022;
      const tint = name === 'veranda' ? look.awning : undefined;
      pieces.push(onWall(kind, i < perFace ? 'l' : 'r', i % perFace, height + drop, name, tint));
    });
  }
  const top = look.floors * FLOOR_HEIGHT;
  if (kind !== 'L') pieces.push(piece(`${kind}-cornice`, 0, 0, top));
  pieces.push(piece(`${kind}-roof`, 0, 0, top, kind === 'L' ? look.wall : look.roof), piece(`${kind}-roof-extras`, 0, 0, top));
  return pieces;
}

export const buildingShadow = (id: Id, kind: Kind): Piece => piece(`${kind}-shadow-${buildingLook(id, kind).floors}`);
/** Height of the walls in tiles, for placing effects above the roof. */
export const buildingHeight = (id: Id, kind: Kind): number => buildingLook(id, kind).floors * FLOOR_HEIGHT;
