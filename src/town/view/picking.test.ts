import { describe, expect, it } from 'vitest';
import type { Building, Lot, Size, Tile } from '../../contracts/types.ts';
import { project } from './iso.ts';
import { buildingTarget, frontFirst, lotTarget, pickAt } from './picking.ts';
import { buildingLook } from './recipe.ts';

const lot = (id: string, tile: Tile): Lot => ({ id, kind: 'building', tile, access: { x: tile.x, y: tile.y + 1 } });
const building = (id: string, size: Size): Building => ({ id, nameIndex: 0, lotId: id, size, features: [], weeklyFeeCents: 0, anger: 0, angerLog: [] });
const ground = (x: number, y: number, height = 0) => project(x + 0.5, y + 0.5, height);

// A tower of at least 6 floors (2.04 tiles high) stands on (5, 5); a small house right behind it on (4, 4).
const tower = buildingTarget(building('tower', 'L'), lot('front', { x: 5, y: 5 }));
const small = buildingTarget(building('small', 'S'), lot('back', { x: 4, y: 4 }));

describe('picking', () => {
  it('finds a building from its foot to its roof, and nothing beside or above it', () => {
    const floors = buildingLook('tower', 'L').floors;
    expect(pickAt(ground(5, 5), 1, [tower])).toBe(tower);
    expect(pickAt(ground(5, 5, floors * 0.34), 1, [tower])).toBe(tower);
    expect(pickAt(ground(5, 5, floors * 0.34 + 0.6), 1, [tower])).toBeNull();
    expect(pickAt(ground(6, 4, 1), 1, [tower])).toBeNull();
    expect(pickAt(ground(6, 6), 1, [tower])).toBeNull();
  });

  it('takes the tall building in front, not the one it covers, whatever the order given', () => {
    const covered = ground(4, 4, 0.3);
    expect(pickAt(covered, 1, [small])).toBe(small);
    for (const targets of [[tower, small], [small, tower]]) expect(pickAt(covered, 1, frontFirst(targets))).toBe(tower);
  });

  it('finds a lot by its ground, unless a building stands in front of the point', () => {
    const open = lotTarget(lot('open', { x: 8, y: 2 }));
    expect(pickAt(ground(8, 2), 1, [open])).toBe(open);
    expect(pickAt(ground(8.9, 2), 1, [open])).toBeNull();
    const behind = lotTarget(lot('behind', { x: 4, y: 4 }));
    expect(pickAt(ground(4, 4), 1, frontFirst([behind, tower]))).toBe(tower);
  });

  it('finds a covered lot by its pin, which has the same size on screen at any zoom', () => {
    const behind = lotTarget(lot('behind', { x: 4, y: 4 }));
    const { x, y } = ground(4, 4);
    const targets = frontFirst([tower, behind]);
    // The head of the pin is 50 view pixels up, 20 in radius.
    expect(pickAt({ x, y: y - 50 / 0.5 }, 0.5, targets)).toBe(behind);
    expect(pickAt({ x, y: y - 50 / 0.2 }, 0.2, targets)).toBe(behind);
    expect(pickAt({ x: x + 15 / 0.2, y: y - 50 / 0.2 }, 0.2, targets)).toBe(behind);
    expect(pickAt({ x: x + 15 / 0.2, y: y - 50 / 0.2 }, 0.5, targets)).not.toBe(behind);
  });

  it('takes the building whose sign is there, over what stands behind the sign but not over a pin', () => {
    const over = ground(4, 4, 0.3);
    const both = frontFirst([tower, small]);
    expect(pickAt(over, 1, both, 'small')).toBe(small);
    expect(pickAt({ x: 9e4, y: 9e4 }, 1, both, 'small')).toBe(small);
    // Its building may be gone since the sign was drawn.
    expect(pickAt(over, 1, both, 'gone')).toBe(tower);
    const open = lotTarget(lot('open', { x: 4, y: 4 }));
    const pin = { x: ground(4, 4).x, y: ground(4, 4).y - 46 };
    expect(pickAt(pin, 1, frontFirst([tower, small, open]))).toBe(open);
    expect(pickAt(pin, 1, frontFirst([tower, small, open]), 'small')).toBe(open);
  });

  it('gives buildings no pin', () => {
    const { x, y } = ground(4, 4);
    expect(pickAt({ x, y: y - 500 }, 0.1, [small])).toBeNull();
  });
});
