// The jump of a worker from one shop to another: a golden ring on the ground, clay puffs and stars, at
// the shop they leave and at the one they arrive in. Always in front of the houses, so it is never missed.
import { Container, Sprite } from 'pixi.js';
import type { Box } from '../camera.ts';
import { project } from '../iso.ts';
import type { TownLayers } from '../layers.ts';
import { sizeOf, type PartName } from '../parts.ts';
import type { Art } from '../sprites.ts';
import type { Ground } from './trail.ts';

/** Seconds from the first puff to the last star. */
const LENGTH = 0.8;
/** When many leave one shop together they share a few of these. */
const APART = 0.25;
const MOST = 24;

export interface Jumps {
  /** `up` for an arrival, whose stars fly up; those of a departure are sucked in. Nothing happens off screen. */
  play(at: Ground, up: boolean, size: number): void;
  /** What is on screen now. Returns whether anything moved. */
  tick(seconds: number, box: Box, still: boolean): boolean;
  destroy(): void;
}

interface Burst { root: Container; ring: Sprite; stars: Sprite[]; puffs: Sprite[]; at: Ground; up: boolean; age: number }

const STARS = 7;
const PUFFS = 6;

export function createJumps(art: Art, { signs }: Pick<TownLayers, 'signs'>): Jumps {
  const live: Burst[] = [];
  /** Everything, until the first frame. */
  let view: Box = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
  const image = (name: PartName): Sprite => {
    const made = new Sprite(art.texture(name));
    made.anchor.copyFrom(made.texture.defaultAnchor!);
    return made;
  };
  const end = (burst: Burst): void => {
    burst.root.destroy({ children: true });
    live.splice(live.indexOf(burst), 1);
  };

  const pose = ({ ring, stars, puffs, up, age }: Burst, still: boolean): void => {
    const t = age / LENGTH;
    if (still) {
      // The ring alone, fading away.
      for (const part of [...stars, ...puffs]) part.visible = false;
      ring.scale.set(sizeOf('jump-ring'));
      ring.alpha = 1 - t;
      return;
    }
    const out = 1 - (1 - t) ** 3;
    ring.scale.set(sizeOf('jump-ring') * (up ? 0.25 + 1.15 * out : 1.3 - 1.1 * out));
    ring.alpha = Math.min(1, 2.4 * (1 - t));
    stars.forEach((star, i) => {
      const angle = (i / STARS) * 2 * Math.PI + t * (up ? 1.2 : 3.4);
      const wide = up ? 0.12 + 0.42 * out : 0.5 * (1 - t);
      const high = up ? 0.95 * out - 0.5 * t * t : 0.12 + 0.75 * t;
      const at = project(wide * Math.cos(angle), wide * Math.sin(angle), high);
      star.position.set(at.x, at.y);
      star.rotation = (i % 2 ? 1 : -1) * t * 4;
      star.scale.set(sizeOf('jump-star') * (t < 0.6 ? 1 : (1 - t) / 0.4) * (0.75 + 0.25 * (i % 3)));
    });
    puffs.forEach((puff, i) => {
      const angle = ((i + 0.5) / PUFFS) * 2 * Math.PI;
      const wide = 0.1 + 0.24 * out;
      const at = project(wide * Math.cos(angle), wide * Math.sin(angle), 0.05 + 0.08 * out);
      puff.position.set(at.x, at.y);
      puff.scale.set(sizeOf('jump-puff') * Math.sin(Math.PI * Math.min(1, t * 1.5) ** 0.6) * (0.7 + 0.15 * (i % 3)));
    });
  };

  return {
    play(at, up, size) {
      const { x, y } = project(at.x, at.y);
      if (x < view.left || x > view.right || y < view.top || y > view.bottom) return;
      const same = live.some((other) => other.up === up && other.age < APART && Math.hypot(other.at.x - at.x, other.at.y - at.y) < 0.8);
      if (same || live.length >= MOST) return;
      const ring = image('jump-ring');
      const puffs = Array.from({ length: PUFFS }, () => image('jump-puff'));
      const stars = Array.from({ length: STARS }, () => image('jump-star'));
      const root = new Container({ x, y, zIndex: y, scale: size, children: [ring, ...puffs, ...stars] });
      signs.addChild(root);
      const burst: Burst = { root, ring, stars, puffs, at: { ...at }, up, age: 0 };
      live.push(burst);
      pose(burst, false);
    },
    tick(seconds, box, still) {
      view = box;
      if (live.length === 0) return false;
      for (const burst of [...live]) {
        burst.age += seconds;
        if (burst.age >= LENGTH) end(burst);
        else pose(burst, still);
      }
      return true;
    },
    destroy() {
      for (const burst of [...live]) end(burst);
    },
  };
}
