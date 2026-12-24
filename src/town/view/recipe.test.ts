import { describe, expect, it } from 'vitest';
import { project } from './iso.ts';
import { buildingHeight, buildingLook, buildingPieces, buildingShadow, type Face } from './recipe.ts';
import type { Kind } from './shape.ts';

const KINDS: readonly Kind[] = ['S', 'M', 'L'];
const ids = Array.from({ length: 300 }, (_, i) => `b${i}`);

/** Whole buildings, bottom to top: each part and its place in world pixels from the middle of the lot. */
const PINNED: readonly { id: string; kind: Kind; front: Face; shadow: string; pieces: string[] }[] = [
  { id: 'b2', kind: 'S', front: 'l', shadow: 'S-shadow-3', pieces: [
      'S-wall 0,0', 'S-tiles-2 0,0', 'S-door-l 0,0', 'S-ground-l 0,0', 'S-wall 0,-53.3', 'S-tiles-2 0,-53.3',
      'S-trim 0,-53.3', 'S-shutters 0,-53.3', 'balcony-r 65.3,-44.6', 'S-wall 0,-106.6', 'S-tiles-2 0,-106.6',
      'S-trim 0,-106.6', 'S-shutters 0,-106.6', 'S-eaves 0,-159.9', 'laundry-2-l -65.3,-101.5',
      'balcony-r 65.3,-97.9', 'S-cornice 0,-159.9', 'S-roof 0,-159.9', 'S-roof-extras 0,-159.9',
  ] },
  { id: 'b15', kind: 'M', front: 'r', shadow: 'M-shadow-4', pieces: [
      'M-wall 0,0', 'M-door-r 0,0', 'M-ground-r 0,0', 'awning-a-r 51.2,-17.5', 'awning-b-r 51.2,-17.5',
      'M-wall 0,-53.3', 'M-trim 0,-53.3', 'M-shutters 0,-53.3', 'balcony-l -51.2,-31.1', 'balcony-l -19.6,-15.4',
      'cooler-r 51.2,-26.9', 'balcony-r 82.8,-46.9', 'M-wall 0,-106.6', 'M-trim 0,-106.6', 'M-shutters 0,-106.6',
      'balcony-l -51.2,-84.5', 'balcony-l -19.6,-68.7', 'flowers-2-r 19.6,-68.7', 'balcony-r 82.8,-100.2',
      'M-wall 0,-159.9', 'M-trim 0,-159.9', 'M-shutters 0,-159.9', 'M-eaves 0,-213.2', 'cooler-l -82.8,-149.3',
      'balcony-l -51.2,-137.8', 'balcony-l -19.6,-122', 'flowers-1-r 19.6,-122', 'laundry-2-r 51.2,-141.4',
      'balcony-r 82.8,-153.5', 'M-cornice 0,-213.2', 'M-roof 0,-213.2', 'M-roof-extras 0,-213.2',
  ] },
  { id: 'b2', kind: 'L', front: 'l', shadow: 'L-shadow-6', pieces: [
      'L-wall 0,0', 'L-door-l 0,0', 'L-ground-l 0,0', 'awning-a-l -53.8,-16.2', 'awning-b-l -53.8,-16.2',
      'L-wall 0,-53.3', 'L-trim 0,-53.3', 'laundry-3-l -87,-50.1', 'laundry-1-l -20.5,-16.8',
      'veranda-r 20.5,-13.2', 'veranda-r 53.8,-29.9', 'veranda-r 87,-46.5', 'L-wall 0,-106.6', 'L-trim 0,-106.6',
      'laundry-3-l -53.8,-86.8', 'veranda-r 20.5,-66.5', 'veranda-r 53.8,-83.2', 'veranda-r 87,-99.8',
      'L-wall 0,-159.9', 'L-trim 0,-159.9', 'flowers-2-l -87,-153.1', 'cooler-l -53.8,-132.2',
      'veranda-r 20.5,-119.8', 'veranda-r 53.8,-136.5', 'veranda-r 87,-153.1', 'L-wall 0,-213.2',
      'L-trim 0,-213.2', 'laundry-3-l -20.5,-176.7', 'veranda-r 20.5,-173.1', 'veranda-r 53.8,-189.8',
      'veranda-r 87,-206.4', 'L-wall 0,-266.5', 'L-trim 0,-266.5', 'L-eaves 0,-319.8',
      'flowers-1-l -20.5,-226.4', 'veranda-r 20.5,-226.4', 'veranda-r 53.8,-243.1', 'veranda-r 87,-259.7',
      'L-roof 0,-319.8', 'L-roof-extras 0,-319.8',
  ] },
];
const TINTED = /^[SML]-(wall|tiles-.|door-.|shutters|roof)$|^awning-b|^veranda/;

describe('building recipe', () => {
  it('gives an id the same look every time, whatever was built in between', () => {
    const first = buildingPieces('b7', 'M', 'l');
    for (const id of ids) buildingPieces(id, 'L', 'r');
    expect(buildingPieces('b7', 'M', 'l')).toEqual(first);
  });

  it.each(KINDS)('makes consecutive %s buildings look different', (kind) => {
    const looks = ids.map((id) => JSON.stringify(buildingLook(id, kind)));
    expect(looks.filter((look, i) => look === looks[i + 1])).toEqual([]);
    expect(new Set(looks).size).toBeGreaterThan(290);
    const walls = ids.map((id) => buildingLook(id, kind).wall);
    expect(new Set(walls).size).toBeGreaterThan(5);
  });

  it('keeps every S lower than every M and every M lower than every L', () => {
    const heights = KINDS.map((kind) => ids.map((id) => buildingHeight(id, kind)));
    expect(Math.max(...heights[0]!)).toBeLessThan(Math.min(...heights[1]!));
    expect(Math.max(...heights[1]!)).toBeLessThan(Math.min(...heights[2]!));
  });

  it.each(PINNED)('stacks $kind building $id exactly like this', ({ id, kind, front, shadow, pieces }) => {
    const place = (value: number): number => Math.round(value * 10) / 10 + 0;
    expect(buildingPieces(id, kind, front).map(({ part, x, y }) => `${part} ${place(x)},${place(y)}`)).toEqual(pieces);
    expect(buildingShadow(id, kind)).toEqual({ part: shadow, x: 0, y: 0 });
  });

  it('uses every kind of extra, and only parts the atlas has: an unknown one throws', () => {
    const used = new Set<string>();
    for (const kind of KINDS) {
      for (const id of ids) {
        for (const front of ['l', 'r'] as const) for (const { part } of buildingPieces(id, kind, front)) used.add(part);
        used.add(buildingShadow(id, kind).part);
      }
    }
    for (const name of ['balcony', 'veranda', 'laundry-1', 'laundry-2', 'laundry-3', 'flowers-1', 'flowers-2', 'cooler']) {
      expect(used).toContain(`${name}-l`);
      expect(used).toContain(`${name}-r`);
    }
    for (const name of ['S-shutters', 'M-shutters', 'S-tiles-1', 'M-tiles-2', 'L-tiles-1', 'S-shadow-2', 'L-shadow-7']) expect(used).toContain(name);
  });

  it('colours exactly the parts that are drawn pale', () => {
    for (const kind of KINDS) {
      for (const id of ids) {
        const pieces = buildingPieces(id, kind, 'l');
        expect(pieces.filter(({ part, tint }) => TINTED.test(part) !== (tint !== undefined))).toEqual([]);
      }
    }
  });

  it('never hangs laundry over the front door, but does above it and beside it', () => {
    // Middle of the door bay along the wall, and distance to the wall, in tiles.
    const doors = { S: { along: -0.16, wall: 0.35 }, M: { along: 0, wall: 0.4 }, L: { along: 0, wall: 0.42 } };
    const seen = { door: 0, above: 0, beside: 0 };
    for (const kind of KINDS) {
      for (const front of ['l', 'r'] as const) {
        const { along, wall } = doors[kind];
        const door = front === 'l' ? project(along, wall) : project(wall, -along);
        for (const { part, x, y } of ids.flatMap((id) => buildingPieces(id, kind, front))) {
          if (!part.startsWith('laundry') || !part.endsWith(front)) continue;
          // Height above the pavement at that point of the wall, in floors.
          const ground = door.y + (front === 'l' ? 0.5 : -0.5) * (x - door.x);
          const floor = Math.floor((ground - y) / project(0, 0, -0.34).y);
          if (Math.abs(x - door.x) > 1) seen.beside += floor === 1 ? 1 : 0;
          else if (floor === 1) seen.door += 1;
          else seen.above += 1;
        }
      }
    }
    expect(seen.door).toBe(0);
    expect(seen.above).toBeGreaterThan(50);
    expect(seen.beside).toBeGreaterThan(50);
  });

  it('puts the door on the asked wall only', () => {
    const names = buildingPieces('b1', 'S', 'r').map(({ part }) => part);
    expect(names).toContain('S-door-r');
    expect(names).not.toContain('S-door-l');
  });
});
