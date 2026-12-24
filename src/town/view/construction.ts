// Puts the land of the town on the map a little at a time. A late game has 26 districts with some
// 20,000 things in them: built at once, the first picture would take seconds. So what is in view is
// built right away, always whole, and the rest in the spare time of this and the following frames,
// nearest first.
import type { Box } from './camera.ts';
import { project } from './iso.ts';
import type { Placed, TownLayers } from './layers.ts';
import { comparePlans, type ScenePart, type SceneParts } from './scene.ts';

/** Milliseconds a frame for what nobody sees yet. The renderer takes about as long again for it. */
const SPARE = 5;
/** World pixels a part may reach from its tile: the lawn is four tiles large, and trees are tall. */
const REACH = { side: 560, up: 300, down: 560 };

export interface Construction {
  /** Takes away what is no longer wanted, and starts on what is new. */
  plan(wanted: SceneParts): void;
  /** Call once a frame. Returns whether anything was built. */
  work(view: Box): boolean;
}

interface Site { key: string; part: ScenePart; x: number; y: number }

export function createConstruction({ add, remove }: Pick<TownLayers, 'add' | 'remove'>): Construction {
  const built = new Map<string, { signature: string; placed: Placed }>();
  /** The nearest last. */
  let waiting: Site[] = [];
  let ordered = true;

  const build = ({ key, part }: Site): void => {
    built.set(key, { signature: part.signature, placed: add(part.build()) });
  };
  return {
    plan(wanted) {
      const { remove: gone, build: fresh } = comparePlans(new Map([...built].map(([key, { signature }]) => [key, signature])), wanted);
      for (const key of gone) {
        remove(built.get(key)!.placed);
        built.delete(key);
      }
      waiting = fresh.map((key) => {
        const part = wanted.get(key)!;
        return { key, part, ...project(part.tile.x, part.tile.y) };
      });
      ordered = false;
    },
    work({ left, top, right, bottom }) {
      if (waiting.length === 0) return false;
      const started = performance.now();
      const later: Site[] = [];
      for (const site of waiting) {
        const { x, y } = site;
        if (x + REACH.side > left && x - REACH.side < right && y + REACH.down > top && y - REACH.up < bottom) build(site);
        else later.push(site);
      }
      waiting = later;
      if (!ordered) {
        ordered = true;
        const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
        const away = new Map(waiting.map((site) => [site, Math.hypot(site.x - middle.x, 2 * (site.y - middle.y))]));
        waiting.sort((a, b) => away.get(b)! - away.get(a)!);
      }
      while (waiting.length > 0 && performance.now() - started < SPARE) build(waiting.pop()!);
      return true;
    },
  };
}
