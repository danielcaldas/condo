// The clay atlas as PixiJS textures and sprites. Everything comes from one image, so a whole town is
// cheap to draw.
import { ImageSource, Rectangle, Sprite, Texture } from 'pixi.js';
import frames from './atlas/clay.json' with { type: 'json' };
import sheetUrl from './atlas/clay.webp';
import type { PartName, Piece } from './parts.ts';

export interface Art {
  texture(name: PartName): Texture;
  /** Frees the image. Destroy the sprites first. */
  release(): void;
}

/** Loads its own copy, so that closing one map never takes the image from another. */
export async function loadArt(): Promise<Art> {
  const response = await fetch(sheetUrl);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${sheetUrl}`);
  const image = await createImageBitmap(await response.blob());
  const source = new ImageSource({ resource: image, alphaMode: 'premultiply-alpha-on-upload', autoGenerateMipmaps: true, scaleMode: 'linear' });
  const textures = new Map(Object.entries(frames).map(([name, frame]) => {
    const [x, y, w, h, anchorX, anchorY] = frame as [number, number, number, number, number, number, number];
    return [name, new Texture({ source, frame: new Rectangle(x, y, w, h), defaultAnchor: { x: anchorX / w, y: anchorY / h } })];
  }));
  return {
    texture: (name) => textures.get(name)!,
    release: () => {
      for (const texture of textures.values()) texture.destroy();
      source.destroy();
      image.close();
    },
  };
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

/** How much a thing under the pointer brightens. */
const GLOW = 0.09;

/** The same image adding light, for a glow that keeps the shape and the details. */
export function glowOf(from: Sprite): Sprite {
  const copy = new Sprite({ texture: from.texture, blendMode: 'add', alpha: GLOW * from.alpha, tint: from.tint });
  copy.anchor.copyFrom(from.anchor);
  copy.position.copyFrom(from.position);
  copy.scale.copyFrom(from.scale);
  return copy;
}
