import { describe, expect, it } from 'vitest';
import { project, TILE_HEIGHT, TILE_WIDTH, tileAt, unproject } from './iso.ts';

describe('isometric projection', () => {
  it('sends x down-right, y down-left and height up', () => {
    expect(project(1, 0)).toEqual({ x: TILE_WIDTH / 2, y: TILE_HEIGHT / 2 });
    expect(project(0, 1)).toEqual({ x: -TILE_WIDTH / 2, y: TILE_HEIGHT / 2 });
    expect(project(2, 2, 1).y).toBeLessThan(project(2, 2).y);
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
