// The town as PixiJS containers, cut into chunks.
//
// A chunk keeps its own list of what to draw (a render group), so a change redraws one chunk's list and
// not the town's, moving the camera costs nothing, and a chunk off screen is skipped whole.
// Flat things are cut into squares of tiles. Standing things are cut into rows, one per tile depth,
// because rows can be drawn back to front without ever breaking the overlap order. A row ends in the
// middle of its tiles, and whatever moves goes in a lane between two rows: in front of what stands in the
// far half of its tile and behind the near half. So a passer-by goes behind the lamps of the near pavement,
// and a walk through town never makes a row's long list again. The lanes have no list of their own: one
// for each would take longer than the short one they share.
//
// People, cars and other things that move, hundreds of them:
//   const spot = layers.stand(container);        // once each; nothing shows yet
//   if (spot.move(x, y, depth)) stale = true;    // every frame, for each one that moves
//   spot.leave();                                // when it is gone, before destroying the container
// `x`, `y` are `project` of the ground position and `depth` is `depthAt` the same one. `move` compares
// with the last box given to `show`, so nobody else has to look at what is on screen: off screen a thing
// is not in the scene at all and moving it costs next to nothing. `move` and `show` may come in any order
// within a frame. Leave the container's own x, y and zIndex alone; anything inside it is the caller's,
// who then has to ask for a drawing as well.
import { Container } from 'pixi.js';
import type { Box } from './camera.ts';
import { unproject } from './iso.ts';
import { frames, type Piece } from './parts.ts';
import type { Scene } from './scene.ts';
import { sprite, type Art } from './sprites.ts';

/** Tiles along the side of a flat chunk, and of one with few things in it. */
const CHUNK = { full: 16, sparse: 48 };
/**
 * Kerbs and plots overlap their neighbours a little, so the order of drawing must come from the place and
 * never from what was added first. Between things equally deep, this much for each pixel or tile to the
 * side decides. It is too little to outweigh a real difference in depth. PixiJS sorts whatever has a zIndex.
 */
const TIE = 1e-12;

interface Chunk { root: Container; box: Box }

interface Spot {
  thing: Container;
  x: number;
  y: number;
  depth: number;
  /** How far up it reaches. */
  up: number;
  /** It is in view, and in its lane. */
  shown: boolean;
}

/** World pixels a standing thing may reach from its place: sideways, up and down. */
const REACH = { side: 160, up: 288, down: 96 };

/** The place of one thing that can move. */
export interface Standing {
  /** Returns whether the picture changed: false while it rests or stays off screen. */
  move(x: number, y: number, depth: number): boolean;
  /** Takes it off the map, without destroying it. `move` would put it back. */
  leave(): void;
}

/** What one part of the scene put on the map. */
export interface Placed {
  sprites: Container[];
  /** On a lot, the building, shop or empty plot. */
  thing: Container | null;
}

export interface TownLayers {
  /** Put the camera on this. Its children are in world pixels. */
  world: Container;
  /** For what is lifted out of the town: over all that stands, under the signs. */
  over: Container;
  /** For signs that float above the whole town. */
  signs: Container;
  add(scene: Scene): Placed;
  remove(placed: Placed): void;
  /**
   * A place among the standing things for something up to a tile wide and two high, shown once it is
   * moved somewhere. See the top of this file. `up` is for what is taller: world pixels from the ground.
   */
  stand(thing: Container, up?: number): Standing;
  /** Skips every chunk, and all that stands, outside the box. Returns whether that changed what is drawn. */
  show(box: Box): boolean;
}

export function createLayers(art: Art): TownLayers {
  const [lawn, ground, shadows, things, signs] = Array.from({ length: 5 }, () => new Container()) as
    [Container, Container, Container, Container, Container];
  // Over the rest of the ground: the plots of buildings are raised, and show their whole edge.
  const plots = ground.addChild(new Container({ zIndex: Infinity }));
  things.sortableChildren = true;
  // A list of its own, so that what changes in it does not make the world's again.
  const over = new Container({ isRenderGroup: true });
  const world = new Container({ isRenderGroup: true, children: [lawn, ground, shadows, things, over, signs] });
  const flats = new Map<Container, Map<string, Chunk>>([lawn, ground, plots, shadows].map((layer) => [layer, new Map()]));
  const rows = new Map<number, Chunk>();
  const lanes = new Map<number, Container>();
  /** What `show` was last asked for. Everything, before that. */
  let view: Box = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
  const standings = new Set<Spot>();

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
  const rowOf = (depth: number): Chunk => {
    const row = Math.ceil(depth - 0.5);
    return chunkIn(rows, row, things, row);
  };
  const laneOf = (depth: number): Container => {
    const tile = Math.floor(depth);
    let lane = lanes.get(tile);
    if (!lane) {
      lane = new Container({ zIndex: tile + 0.5, sortableChildren: true });
      lanes.set(tile, lane);
      things.addChild(lane);
    }
    return lane;
  };

  /** Puts a thing where it belongs, or out of the scene when that is off screen. Returns whether it shows. */
  const place = (spot: Spot): boolean => {
    const { thing, x, y, depth, up } = spot;
    const seen = x - REACH.side < view.right && view.left < x + REACH.side && y - up < view.bottom && view.top < y + REACH.down;
    if (seen) {
      const lane = laneOf(depth);
      thing.position.set(x, y);
      thing.zIndex = depth;
      if (thing.parent !== lane) lane.addChild(thing);
    } else if (spot.shown) thing.removeFromParent();
    spot.shown = seen;
    return seen;
  };

  const lay = (layer: Container, piece: Piece): Container => {
    const tile = unproject(piece);
    const side = layer === lawn || layer === plots ? CHUNK.sparse : CHUNK.full;
    const [column, line] = [Math.floor(tile.x / side), Math.floor(tile.y / side)];
    const chunk = chunkIn(flats.get(layer)!, `${column},${line}`, layer, column + line + line * TIE);
    include(chunk.box, piece, piece.x, piece.y);
    const made = sprite(art, piece);
    made.zIndex = tile.x + tile.y + tile.y * TIE;
    return chunk.root.addChild(made);
  };

  return {
    world,
    over,
    signs,
    add(scene) {
      const sprites = [
        ...scene.ground.map((piece) => lay(piece.part === 'grass' ? lawn : piece.part === 'plot' ? plots : ground, piece)),
        ...scene.shadows.map((piece) => lay(shadows, piece)),
      ];
      let onLot: Container | null = null;
      for (const { x, y, depth, pieces, lotId } of scene.things) {
        const thing = new Container({ x, y, zIndex: depth - x * TIE });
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
    stand(thing, up = REACH.up) {
      const spot: Spot = { thing, x: NaN, y: NaN, depth: NaN, up, shown: false };
      return {
        move(x, y, depth) {
          if (x === spot.x && y === spot.y && depth === spot.depth) return false;
          spot.x = x;
          spot.y = y;
          spot.depth = depth;
          standings.add(spot);
          const before = spot.shown;
          return place(spot) || before;
        },
        leave() {
          standings.delete(spot);
          spot.x = NaN; // Nowhere, so never in view, and a next move is always a change.
          place(spot);
        },
      };
    },
    show(box) {
      view = box;
      let changed = false;
      for (const chunks of [...flats.values(), rows]) {
        for (const { root, box: { left, top, right, bottom } } of chunks.values()) {
          const seen = left < view.right && view.left < right && top < view.bottom && view.top < bottom;
          if (root.visible === seen) continue;
          root.visible = seen;
          changed = true;
        }
      }
      for (const spot of standings) {
        const before = spot.shown;
        if (place(spot) !== before) changed = true;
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
