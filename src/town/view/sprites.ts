// The clay atlas as PixiJS textures and sprites. The whole town comes from one image and everybody in it
// from another, so both are cheap to draw.
import { ImageSource, Rectangle, Sprite, Texture } from 'pixi.js';
import clay from './atlas/clay.json' with { type: 'json' };
import clayUrl from './atlas/clay.webp';
import people from './atlas/people.json' with { type: 'json' };
import peopleUrl from './atlas/people.webp';
import trouble from './atlas/trouble.json' with { type: 'json' };
import troubleUrl from './atlas/trouble.webp';
import { sizeOf, type PartName, type Piece } from './parts.ts';

/** The pages of the atlas. */
const PAGES: readonly (readonly [frames: Record<string, number[]>, url: string])[] = [
  [clay, clayUrl], [people, peopleUrl], [trouble, troubleUrl],
];

export interface Art {
  texture(name: PartName): Texture;
  /** Frees the image. Destroy the sprites first. */
  release(): void;
}

/** Loads its own copy, so that closing one map never takes the images from another. */
export async function loadArt(): Promise<Art> {
  const loaded = await Promise.allSettled(PAGES.map(([frames, url]) => loadPage(frames, url)));
  const pages = loaded.flatMap((page) => (page.status === 'fulfilled' ? [page.value] : []));
  const release = (): void => { for (const page of pages) page.release(); };
  const failed = loaded.find((page) => page.status === 'rejected');
  if (failed) {
    release();
    throw failed.reason;
  }
  const textures = new Map(pages.flatMap((page) => [...page.textures]));
  return { texture: (name) => textures.get(name)!, release };
}

async function loadPage(frames: Record<string, number[]>, url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  const image = await createImageBitmap(await response.blob());
  const source = new ImageSource({ resource: image, alphaMode: 'premultiply-alpha-on-upload', autoGenerateMipmaps: true, scaleMode: 'linear' });
  const textures = new Map(Object.entries(frames).map(([name, frame]) => {
    const [x, y, w, h, anchorX, anchorY] = frame as [number, number, number, number, number, number, number];
    return [name, new Texture({ source, frame: new Rectangle(x, y, w, h), defaultAnchor: { x: anchorX / w, y: anchorY / h } })];
  }));
  return {
    textures,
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
  made.scale.set(sizeOf(part));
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
