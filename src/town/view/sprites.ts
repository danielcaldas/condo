// Shows a scene with PixiJS. Everything comes from one image, so the whole town is a few draw calls.
import { Assets, Container, Rectangle, Sprite, Texture } from 'pixi.js';
import type { Id } from '../../contracts/types.ts';
import frames from './atlas/clay.json' with { type: 'json' };
import sheetUrl from './atlas/clay.webp';
import type { PartName, Piece } from './parts.ts';
import type { Scene } from './scene.ts';

export interface Art { texture(name: PartName): Texture }

export async function loadArt(): Promise<Art> {
  const sheet = await Assets.load<Texture>({ src: sheetUrl, data: { autoGenerateMipmaps: true, scaleMode: 'linear' } });
  const textures = new Map(Object.entries(frames).map(([name, frame]) => {
    const [x, y, w, h, anchorX, anchorY] = frame as [number, number, number, number, number, number, number];
    return [name, new Texture({ source: sheet.source, frame: new Rectangle(x, y, w, h), defaultAnchor: { x: anchorX / w, y: anchorY / h } })];
  }));
  return { texture: (name) => textures.get(name)! };
}

export function sprite(art: Art, { part, x, y, tint, alpha }: Piece): Sprite {
  const made = new Sprite(art.texture(part));
  made.anchor.copyFrom(made.texture.defaultAnchor!);
  made.position.set(x, y);
  made.scale.set(frames[part][6]);
  if (tint !== undefined) made.tint = tint;
  if (alpha !== undefined) made.alpha = alpha;
  return made;
}

export interface TownSprites {
  /** Put the camera on this. Its children are in world pixels. */
  world: Container;
  /** Everything standing, ordered by `zIndex` = `depthAt`. Add people and cars here. */
  things: Container;
  /** One container per building, for effects and picking. */
  buildings: Map<Id, Container>;
}

export function showScene(art: Art, scene: Scene): TownSprites {
  const world = new Container({ isRenderGroup: true });
  const flat = new Container();
  const things = new Container({ sortableChildren: true });
  const buildings = new Map<Id, Container>();
  for (const piece of [...scene.ground, ...scene.shadows]) flat.addChild(sprite(art, piece));
  for (const { x, y, depth, pieces, buildingId } of scene.things) {
    const thing = new Container({ x, y, zIndex: depth });
    for (const piece of pieces) thing.addChild(sprite(art, piece));
    things.addChild(thing);
    if (buildingId !== undefined) buildings.set(buildingId, thing);
  }
  world.addChild(flat, things);
  return { world, things, buildings };
}
