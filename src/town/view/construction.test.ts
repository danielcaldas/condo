import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Box } from './camera.ts';
import { createConstruction } from './construction.ts';
import { project } from './iso.ts';
import type { Placed } from './layers.ts';
import type { ScenePart } from './scene.ts';

/** Milliseconds one part takes to build. */
const COST = 2;
let time = 0;

/** Keeps the names of what stands, in the order it was built. */
function yard() {
  const standing: string[] = [];
  const land = createConstruction({
    add: (scene) => {
      const name = (scene as unknown as { name: string }).name;
      standing.push(name);
      return { sprites: [], thing: null, name } as Placed;
    },
    remove: (placed) => { standing.splice(standing.indexOf((placed as Placed & { name: string }).name), 1); },
  });
  return { land, standing };
}
/** A part that is called by its key and its signature. */
const part = (key: string, x: number, signature = ''): [string, ScenePart] =>
  [key, { signature, tile: { x, y: 0 }, build: () => { time += COST; return { name: key + signature } as never; } }];
/** A view around tile 0, some 5 tiles wide. */
const around = (tile: number): Box => {
  const { x, y } = project(tile, 0);
  return { left: x - 640, right: x + 640, top: y - 360, bottom: y + 360 };
};

beforeEach(() => {
  time = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => time);
});
afterEach(() => { vi.restoreAllMocks(); });

describe('construction', () => {
  it('builds all that is in view at once, however long it takes, and nothing else then', () => {
    const { land, standing } = yard();
    const near = Array.from({ length: 10 }, (_, i) => part(`near${i}`, i / 10));
    land.plan(new Map([part('far', 40), ...near, part('further', 80)]));
    expect(land.work(around(0))).toBe(true);
    expect(standing.toSorted()).toEqual(near.map(([key]) => key).toSorted());
  });

  it('spreads the rest over frames, nearest first, and then rests', () => {
    const { land, standing } = yard();
    const tiles = [90, 30, 70, 50, 40, 80, 60, -30];
    land.plan(new Map(tiles.map((x) => part(`${x}`, x))));
    const perFrame: number[] = [];
    while (land.work(around(5))) perFrame.push(standing.length);
    // Three parts of 2 ms each use up the 5 spare ones.
    expect(perFrame).toEqual([3, 6, 8]);
    expect(standing).toEqual(['30', '-30', '40', '50', '60', '70', '80', '90']);
    expect(land.work(around(5))).toBe(false);
  });

  it('finishes a row before it starts on the next, from the middle outwards', () => {
    const { land, standing } = yard();
    // A row is where x + y is the same. The view is on row 0.
    const at = (x: number, y: number): [string, ScenePart] => {
      const [key, made] = part(`${x},${y}`, 0);
      return [key, { ...made, tile: { x, y } }];
    };
    land.plan(new Map([at(20, -18), at(30, -29), at(-20, 21), at(40, -39), at(-30, 28), at(-20, 22)]));
    while (land.work(around(0)));
    expect(standing).toEqual(['-20,21', '30,-29', '40,-39', '-30,28', '20,-18', '-20,22']);
  });

  it('builds what the camera comes to before its turn', () => {
    const { land, standing } = yard();
    land.plan(new Map(Array.from({ length: 30 }, (_, i) => part(`${i * 10}`, i * 10))));
    land.work(around(0));
    expect(standing).not.toContain('290');
    land.work(around(290));
    expect(standing).toContain('290');
  });

  it('counts what reaches into the view from any side, such as a tree below it', () => {
    const { x, y } = project(0, 0);
    const views: Box[] = [
      { left: x - 100, right: x + 100, top: y - 700, bottom: y - 250 }, { left: x - 100, right: x + 100, top: y + 500, bottom: y + 900 },
      { left: x + 500, right: x + 900, top: y - 100, bottom: y + 100 }, { left: x - 900, right: x - 500, top: y - 100, bottom: y + 100 },
    ];
    for (const view of views) {
      const { land, standing } = yard();
      // It would come first in the spare time, and leave nothing of that for the tree.
      const slow: ScenePart = { signature: '', tile: { x: 0, y: 0 }, build: () => { time += 50; return { name: 'slow' } as never; } };
      land.plan(new Map([part('tree', 0), ['slow', slow]]));
      land.work(view);
      expect(standing.toSorted()).toEqual(['slow', 'tree']);
    }
  });

  it('builds a part again that was gone for a while', () => {
    const { land, standing } = yard();
    for (const wanted of [[part('a', 0), part('b', 1)], [part('a', 0)], [part('a', 0), part('b', 1)]]) {
      land.plan(new Map(wanted));
      while (land.work(around(0)));
      expect(standing.toSorted()).toEqual(wanted.map(([key]) => key));
    }
  });

  it('builds a changed part again, keeps the others, and drops what is gone, built or not', () => {
    const { land, standing } = yard();
    land.plan(new Map([part('a', 0), part('b', 1), part('c', 2), part('later', 100), part('never', 200)]));
    time = 0;
    land.work(around(0));
    expect(standing).toEqual(['a', 'b', 'c']);
    land.plan(new Map([part('a', 0), part('b', 1, '!'), part('later', 100)]));
    expect(standing).toEqual(['a']);
    while (land.work(around(0)));
    expect(standing).toEqual(['a', 'b!', 'later']);
  });
});
