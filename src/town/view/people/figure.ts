// One person or vehicle on the map: a shadow, the picture and what is on its roof.
import { Container, Sprite } from 'pixi.js';
import { depthAt } from '../depth.ts';
import { HEIGHT_UNIT, project } from '../iso.ts';
import type { TownLayers } from '../layers.ts';
import { sizeOf, type PartName } from '../parts.ts';
import type { Art } from '../sprites.ts';
import type { Picture } from './cast.ts';
import type { Ground } from './trail.ts';

/** Seconds to pop up or to go away. */
const POP = 0.17;
const SHADOW = 0.8;

export interface Figure {
  /** Shows it here from now on. `size` is 1 at the size of the art, `hop` in tiles. Returns whether the map changed. */
  show(at: Ground, picture: Picture, size: number, hop?: number): boolean;
  /** Lets it shrink away. */
  hide(): void;
  /** Gone at once, so that showing it again makes it pop up. */
  vanish(): void;
  /** Time passes for appearing and going away; `still` does both at once. Returns whether the map changed. */
  tick(seconds: number, still: boolean): boolean;
  /** Something lying under it, drawn with it. */
  under: Container;
  tint: number;
  destroy(): void;
}

export function createFigure(art: Art, layers: Pick<TownLayers, 'stand'>): Figure {
  const under = new Container();
  const [shadow, body, load] = [new Sprite(), new Sprite(), new Sprite()];
  shadow.alpha = SHADOW;
  const upright = new Container({ children: [body, load] });
  const all = new Container({ children: [under, shadow, upright] });
  const spot = layers.stand(all);
  /** 0 is gone, 1 fully there. */
  let there = 0;
  let wanted = false;
  let on = false;
  let size = 1;
  let [lastHop, lastTint] = [0, 0xffffff];
  const drawn = new Map<Sprite, PartName | null>();

  const wear = (sprite: Sprite, name: PartName | null): boolean => {
    if (drawn.get(sprite) === name) return false;
    drawn.set(sprite, name);
    sprite.visible = name !== null;
    if (name === null) return true;
    sprite.texture = art.texture(name);
    sprite.anchor.copyFrom(sprite.texture.defaultAnchor!);
    sprite.scale.set(sizeOf(name));
    return true;
  };
  const scale = (): void => {
    all.scale.set(size);
    // Stretches up first, and a little too far, as if pushed out of the ground.
    const over = there * (1 + 0.55 * there * (1 - there) * 2);
    upright.scale.set(0.35 + 0.65 * there, over);
    shadow.alpha = SHADOW * there;
  };
  scale();

  return {
    under,
    get tint() { return lastTint; },
    set tint(value) {
      lastTint = value;
      body.tint = value;
    },
    show({ x, y }, { body: name, load: extra, loadHeight, shadow: shade }, newSize, hop = 0) {
      let changed = wear(body, name);
      changed = wear(load, extra) || changed;
      changed = wear(shadow, shade) || changed;
      if (extra) load.y = -loadHeight * HEIGHT_UNIT;
      if (newSize !== size) {
        size = newSize;
        scale();
        changed = true;
      }
      if (hop !== lastHop) {
        lastHop = hop;
        upright.y = -hop * HEIGHT_UNIT;
        changed = true;
      }
      wanted = true;
      const at = project(x, y);
      // A hidden or resting thing off screen changes nothing that is drawn.
      const moved = spot.move(at.x, at.y, depthAt(x, y));
      on = true;
      return moved || (changed && all.parent !== null);
    },
    hide() { wanted = false; },
    vanish() {
      there = 0;
      scale();
    },
    tick(seconds, still) {
      const goal = wanted ? 1 : 0;
      if (there !== goal) {
        const step = still ? 1 : seconds / POP;
        there = wanted ? Math.min(1, there + step) : Math.max(0, there - step);
        scale();
        if (there > 0) return all.parent !== null;
      }
      if (there > 0 || !on) return false;
      const seen = all.parent !== null;
      on = false;
      spot.leave();
      return seen;
    },
    destroy() {
      spot.leave();
      all.destroy({ children: true });
    },
  };
}
