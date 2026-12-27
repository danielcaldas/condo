// What stands out on the map: the selected building, and a place pointed at for a moment.
//
// The town is dimmed by one see-through shape, and a copy of the building is drawn over it, so it shows
// through whatever stands in front. Its outline is made of flat silhouettes of the same images, set off
// in eight directions: a filter would cost a pass over the whole screen on every frame.
import { Container, Sprite, Texture } from 'pixi.js';
import type { Box } from './camera.ts';
import { TILE_WIDTH, type Point } from './iso.ts';
import { drawPin, drawRing, paper, PIN_DETAIL } from './markers.ts';
import { PIN } from './picking.ts';

const DIM = { colour: 0x241b2f, alpha: 0.3 };
/** From the outer one in. `reach` in view pixels, the same at every zoom. */
const OUTLINE = [{ tint: 0xc4492f, reach: 4 }, { tint: 0xfff6e3, reach: 2 }] as const;
const AROUND = Array.from({ length: 8 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 4), y: Math.sin((i * Math.PI) / 4) }));
/** How much larger than the pin of a lot. */
const PIN_SIZE = 1.5;
/** View pixels the pin rises and sinks, and the seconds that takes. */
const BOB = { height: 8, seconds: 1.4 };
/** View pixels the pin takes over a roof. */
export const PIN_ROOM = (PIN.height + PIN.radius) * PIN_SIZE + BOB.height;
/** Seconds a place pointed at stays marked. */
const POINTED = 3;
/** Longest step in seconds counted against them, so that a tab that was hidden takes none of them. */
const LONGEST_STEP = 0.25;
/** From far away a ring of one tile would be lost: it is never narrower than this, in view pixels. */
const SMALLEST_RING = 64;

export interface SelectionFrame {
  /** In seconds. */
  now: number;
  zoom: number;
  view: Box;
  /** For reduced motion. */
  still: boolean;
  /** What trouble draws on the selected building, and whether that may look different now. */
  effects: Container | null;
  acted: boolean;
  /** World y of the top of its sign, which the pin stays above; null without one. */
  signTop: number | null;
}

export interface Selection {
  /** The copy of the selected building, where it can be seen; null when none is marked. */
  readonly body: Container | null;
  /** Marks what is drawn for a building; `roof` is the world y of its top. Call again when either changes. */
  show(thing: Container | null, roof: number): void;
  /** Marks a place on the ground for a moment, with the pin's tip at `tip`. */
  point(at: Point, tip: number): void;
  /** `changed`: the picture is different. `moving`: a pin rises or sinks. */
  update(frame: SelectionFrame): { changed: boolean; moving: boolean };
  destroy(): void;
}

interface Mark {
  thing: Container;
  roof: number;
  dim: Sprite;
  outline: Container;
  body: Container;
  effects: Container;
  pin: Container;
  /** The effects they were last copied from. */
  copied: Container | null;
  zoom: number;
}

export function createSelection(over: Container, signs: Container): Selection {
  let mark: Mark | null = null;
  let pointed: { ring: Sprite; pin: Container; left: number; seen: number | null; fresh: boolean } | null = null;
  let changed = false;
  let pinTexture: Texture | null = null;
  let ringTexture: Texture | null = null;
  /** White shapes of the town's images, by image. */
  const silhouettes = new Map<Texture, Texture>();

  const smooth = (texture: Texture): Texture => {
    texture.source.autoGenerateMipmaps = true;
    texture.source.updateMipmaps();
    return texture;
  };
  const silhouetteOf = (texture: Texture): Texture => {
    let made = silhouettes.get(texture);
    if (made) return made;
    const { x, y, width, height } = texture.frame;
    const [drawn, context] = paper(width, height);
    context.drawImage(texture.source.resource as CanvasImageSource, x, y, width, height, 0, 0, width, height);
    context.globalCompositeOperation = 'source-in';
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    made = smooth(Texture.from(drawn));
    silhouettes.set(texture, made);
    return made;
  };
  const copyOf = (from: Sprite, texture = from.texture): Sprite => {
    const copy = new Sprite(texture);
    copy.anchor.copyFrom(from.anchor);
    copy.position.copyFrom(from.position);
    copy.scale.copyFrom(from.scale);
    return copy;
  };
  const makePin = (label: string): Container => {
    pinTexture ??= smooth(Texture.from(drawPin('mark')));
    const head = new Sprite({ texture: pinTexture, anchor: { x: 0.5, y: 1 }, scale: PIN_SIZE / PIN_DETAIL });
    return signs.addChild(new Container({ label, zIndex: 1e9, children: [head] }));
  };

  const unmark = (): void => {
    if (!mark) return;
    for (const part of [mark.dim, mark.outline, mark.body, mark.effects, mark.pin]) part.destroy({ children: true });
    mark = null;
    changed = true;
  };
  const unpoint = (): void => {
    if (!pointed) return;
    pointed.ring.destroy();
    pointed.pin.destroy({ children: true });
    pointed = null;
    changed = true;
  };

  /** Copies of the effects, in step with them. */
  const mirror = (to: Container, from: Container | null): void => {
    const sprites = (from?.children ?? []) as Sprite[];
    while (to.children.length > sprites.length) to.children.at(-1)!.destroy();
    if (from) to.position.copyFrom(from.position);
    for (const [i, sprite] of sprites.entries()) {
      const copy = (to.children[i] ?? to.addChild(new Sprite())) as Sprite;
      copy.texture = sprite.texture;
      copy.anchor.copyFrom(sprite.anchor);
      copy.position.copyFrom(sprite.position);
      copy.scale.copyFrom(sprite.scale);
      copy.alpha = sprite.alpha;
      copy.tint = sprite.tint;
    }
  };

  const follow = (made: Mark, { zoom, view, effects, acted, signTop }: SelectionFrame): void => {
    const { dim, outline, body, thing, pin } = made;
    const [width, height] = [view.right - view.left, view.bottom - view.top];
    if (dim.x !== view.left || dim.y !== view.top || dim.width !== width || dim.height !== height) {
      dim.position.set(view.left, view.top);
      dim.setSize(width, height);
      changed = true;
    }
    if (made.zoom !== zoom) {
      made.zoom = zoom;
      for (const [i, copy] of outline.children.entries()) {
        const { x, y } = AROUND[i % AROUND.length]!;
        const reach = OUTLINE[Math.floor(i / AROUND.length)]!.reach / zoom;
        copy.position.set(thing.x + x * reach, thing.y + y * reach);
      }
      pin.scale.set(1 / zoom);
      changed = true;
    }
    // Trouble may darken the building.
    if (body.tint !== thing.tint) {
      body.tint = thing.tint;
      changed = true;
    }
    if (made.copied !== effects || (effects && acted)) {
      made.copied = effects;
      mirror(made.effects, effects);
      changed = true;
    }
    const tip = Math.min(made.roof, signTop ?? made.roof);
    if (pin.y !== tip) {
      pin.position.set(thing.x, tip);
      changed = true;
    }
  };

  return {
    get body() { return mark?.body ?? null; },
    show(thing, roof) {
      if (thing === (mark?.thing ?? null)) {
        if (mark) mark.roof = roof;
        return;
      }
      unmark();
      if (!thing) return;
      const images = thing.children.filter((child): child is Sprite => child instanceof Sprite);
      const at = { x: thing.x, y: thing.y };
      const dim = new Sprite({ texture: Texture.WHITE, label: 'dim', tint: DIM.colour, alpha: DIM.alpha });
      const outline = new Container({
        label: 'outline',
        children: OUTLINE.flatMap(({ tint }) => AROUND.map(() => new Container({
          children: images.map((image) => Object.assign(copyOf(image, silhouetteOf(image.texture)), { tint })),
        }))),
      });
      const body = new Container({
        label: 'lifted', ...at,
        children: images.map((image) => Object.assign(copyOf(image), { tint: image.tint, alpha: image.alpha })),
      });
      const effects = new Container({ label: 'effects' });
      over.addChildAt(dim, 0);
      over.addChild(outline, body, effects);
      mark = { thing, roof, dim, outline, body, effects, pin: makePin('pin'), copied: null, zoom: 0 };
      changed = true;
    },
    point(at, tip) {
      unpoint();
      ringTexture ??= smooth(Texture.from(drawRing('#c4492f')));
      const ring = over.addChild(new Sprite({ texture: ringTexture, label: 'ring', anchor: 0.5, ...at }));
      const pin = makePin('pointer');
      pin.position.set(at.x, tip);
      pointed = { ring, pin, left: POINTED, seen: null, fresh: true };
      changed = true;
    },
    update(frame) {
      const { now, zoom, still } = frame;
      if (pointed) {
        pointed.left -= Math.min(now - (pointed.seen ?? now), LONGEST_STEP);
        pointed.seen = now;
        if (pointed.left <= 0) unpoint();
      }
      if (mark) follow(mark, frame);
      if (pointed) {
        pointed.pin.scale.set(1 / zoom);
        pointed.ring.scale.set(Math.max(1, SMALLEST_RING / (TILE_WIDTH * zoom)));
      }
      const pins = [mark?.pin, pointed?.pin].filter((pin) => pin !== undefined);
      const up = still ? 0 : (-BOB.height * (1 - Math.cos((now / BOB.seconds) * 2 * Math.PI))) / 2;
      for (const pin of pins) pin.children[0]!.y = up;
      const result = { changed, moving: !still && pins.length > 0 };
      changed = false;
      return result;
    },
    destroy() {
      unmark();
      unpoint();
      for (const texture of [pinTexture, ringTexture, ...silhouettes.values()]) texture?.destroy(true);
      silhouettes.clear();
    },
  };
}
