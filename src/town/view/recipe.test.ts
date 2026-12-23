import { describe, expect, it } from 'vitest';
import { hasPart } from './parts.ts';
import { buildingHeight, buildingLook, buildingPieces, buildingShadow } from './recipe.ts';
import type { Kind } from './shape.ts';

const KINDS: readonly Kind[] = ['S', 'M', 'L'];
const ids = Array.from({ length: 300 }, (_, i) => `b${i}`);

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

  it('uses only parts that are in the atlas, on both fronts', () => {
    const used = new Set<string>();
    for (const kind of KINDS) {
      for (const id of ids) {
        for (const { part } of [...buildingPieces(id, kind, 'l'), ...buildingPieces(id, kind, 'r'), buildingShadow(id, kind)]) used.add(part);
      }
    }
    expect([...used].filter((name) => !hasPart(name))).toEqual([]);
    for (const name of ['balcony-l', 'laundry-1-r', 'S-shutters', 'M-tiles-1', 'L-tiles-2', 'veranda-r']) expect(used).toContain(name);
  });

  it('puts the door on the asked wall only', () => {
    const names = buildingPieces('b1', 'S', 'r').map(({ part }) => part);
    expect(names).toContain('S-door-r');
    expect(names).not.toContain('S-door-l');
  });
});
