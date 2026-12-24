// Puts the land of the town on the map a little at a time. A late game has 26 districts with some
// 20,000 things in them: built at once, the first picture would take seconds. So what is in view is
// built right away, always whole, and the rest in the spare time of this and the following frames,
// nearest first. It goes row by row, as the layers do: a row that gets something new is prepared again
// for drawing, all of it, so each should get its things in one go.
import type { Box } from './camera.ts';
import { project, TILE_HEIGHT } from './iso.ts';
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

/** `row` counts from the far corner of the town, `x` and `y` are world pixels. */
interface Site { key: string; part: ScenePart; row: number; x: number; y: number }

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
        return { key, part, row: part.tile.x + part.tile.y, ...project(part.tile.x, part.tile.y) };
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
        const middle = (left + right) / 2;
        const row = Math.round((top + bottom) / TILE_HEIGHT);
        waiting.sort((a, b) =>
          Math.abs(b.row - row) - Math.abs(a.row - row) || b.row - a.row || Math.abs(b.x - middle) - Math.abs(a.x - middle));
      }
      while (waiting.length > 0 && performance.now() - started < SPARE) build(waiting.pop()!);
      return true;
    },
  };
}
