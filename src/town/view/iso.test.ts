import { describe, expect, it } from 'vitest';
import { project, tileAt, unproject } from './iso.ts';

describe('isometric projection', () => {
  // Written out, because the atlas was rendered for exactly this projection.
  it('sends x down-right, y down-left and height up, by the amounts the art was drawn for', () => {
    expect(project(1, 0)).toEqual({ x: 128, y: 64 });
    expect(project(0, 1)).toEqual({ x: -128, y: 64 });
    expect(project(0, 0, 1).x).toBe(0);
    expect(project(0, 0, 1).y).toBeCloseTo(-156.767, 3);
  });

  it.each([[0, 0], [3.25, 7.5], [-12.75, 4.125], [-30.5, -18.25]])('comes back to (%f, %f)', (x, y) => {
    const back = unproject(project(x, y));
    expect(back.x).toBeCloseTo(x, 9);
    expect(back.y).toBeCloseTo(y, 9);
  });

  it('finds the tile under a point, negative ones included', () => {
    expect(tileAt(project(-0.1, -23.9))).toEqual({ x: -1, y: -24 });
    expect(tileAt(project(5.95, 6.05))).toEqual({ x: 5, y: 6 });
  });
});
