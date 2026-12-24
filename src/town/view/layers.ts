// The town as PixiJS containers, cut into chunks.
//
// A chunk keeps its own list of what to draw (a render group), so a change redraws one chunk's list and
// not the town's, moving the camera costs nothing, and a chunk off screen is skipped whole.
// Flat things are cut into squares of tiles. Standing things are cut into rows, one per tile depth,
// because rows can be drawn back to front without ever breaking the overlap order.
import { Container } from 'pixi.js';
import frames from './atlas/clay.json' with { type: 'json' };
import type { Box } from './camera.ts';
import { TILE_WIDTH, unproject } from './iso.ts';
import type { Piece } from './parts.ts';
import type { Scene } from './scene.ts';
import { sprite, type Art } from './sprites.ts';

/** Tiles along the side of a flat chunk. */
const CHUNK = 12;

interface Chunk { root: Container; box: Box }

/** What one part of the scene put on the map. */
export interface Placed {
  sprites: Container[];
  /** On a lot, the building, shop or empty plot. */
  thing: Container | null;
}

export interface TownLayers {
  /** Put the camera on this. Its children are in world pixels. */
  world: Container;
  /** For signs that float above the whole town. */
  signs: Container;
  add(scene: Scene): Placed;
  remove(placed: Placed): void;
  /**
   * Puts something up to a tile wide and two high among the standing things, or moves it there. Its
   * `x` and `y` are world pixels, `depth` is `depthAt` its ground position.
   */
  stand(thing: Container, depth: number): void;
  /** Skips every chunk outside the box. Returns whether that changed what is drawn. */
  show(box: Box): boolean;
}

export function createLayers(art: Art): TownLayers {
  const [lawn, ground, shadows, things, signs] = Array.from({ length: 5 }, () => new Container()) as
    [Container, Container, Container, Container, Container];
  things.sortableChildren = true;
  const world = new Container({ isRenderGroup: true, children: [lawn, ground, shadows, things, signs] });
  const flats = new Map<Container, Map<string, Chunk>>([[lawn, new Map()], [ground, new Map()], [shadows, new Map()]]);
  const rows = new Map<number, Chunk>();

  const chunkIn = <Key>(chunks: Map<Key, Chunk>, key: Key, layer: Container, zIndex = 0): Chunk => {
    let chunk = chunks.get(key);
    if (!chunk) {
      const root = new Container({ isRenderGroup: true, zIndex, sortableChildren: layer === things });
      chunk = { root, box: { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity } };
      chunks.set(key, chunk);
      layer.addChild(root);
    }
    return chunk;
  };
  const rowOf = (depth: number): Chunk => chunkIn(rows, Math.floor(depth), things, Math.floor(depth));

  const lay = (layer: Container, piece: Piece): Container => {
    const tile = unproject(piece);
    const chunk = chunkIn(flats.get(layer)!, `${Math.floor(tile.x / CHUNK)},${Math.floor(tile.y / CHUNK)}`, layer);
    include(chunk.box, piece, piece.x, piece.y);
    return chunk.root.addChild(sprite(art, piece));
  };

  return {
    world,
    signs,
    add(scene) {
      const sprites = [
        ...scene.ground.map((piece) => lay(piece.part === 'grass' ? lawn : ground, piece)),
        ...scene.shadows.map((piece) => lay(shadows, piece)),
      ];
      let onLot: Container | null = null;
      for (const { x, y, depth, pieces, lotId } of scene.things) {
        const thing = new Container({ x, y, zIndex: depth });
        const row = rowOf(depth);
        for (const piece of pieces) {
          thing.addChild(sprite(art, piece));
          include(row.box, piece, x + piece.x, y + piece.y);
        }
        row.root.addChild(thing);
        sprites.push(thing);
        if (lotId !== undefined) onLot = thing;
      }
      return { sprites, thing: onLot };
    },
    remove({ sprites }) {
      for (const made of sprites) made.destroy({ children: true });
    },
    stand(thing, depth) {
      const { root, box } = rowOf(depth);
      extend(box, thing.x - TILE_WIDTH / 2, thing.y - TILE_WIDTH, thing.x + TILE_WIDTH / 2, thing.y + TILE_WIDTH / 2);
      thing.zIndex = depth;
      if (thing.parent !== root) root.addChild(thing);
    },
    show(view) {
      let changed = false;
      for (const chunks of [...flats.values(), rows]) {
        for (const { root, box } of chunks.values()) {
          const seen = box.left < view.right && view.left < box.right && box.top < view.bottom && view.top < box.bottom;
          if (root.visible === seen) continue;
          root.visible = seen;
          changed = true;
        }
      }
      return changed;
    },
  };
}

/** Boxes only ever grow: too large a box costs a little drawing, too small a one would hide something. */
function extend(box: Box, left: number, top: number, right: number, bottom: number): void {
  box.left = Math.min(box.left, left);
  box.top = Math.min(box.top, top);
  box.right = Math.max(box.right, right);
  box.bottom = Math.max(box.bottom, bottom);
}

function include(box: Box, { part }: Piece, x: number, y: number): void {
  const [, , w, h, anchorX, anchorY, scale] = frames[part] as [number, number, number, number, number, number, number];
  extend(box, x - anchorX * scale, y - anchorY * scale, x + (w - anchorX) * scale, y + (h - anchorY) * scale);
}
