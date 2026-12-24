import { describe, expect, it } from 'vitest';
import { randomFrom } from '../../rules/random.ts';
import { generateDistrict } from '../generator.ts';
import { cameraLimits, cameraShowing, roomIn, toView, toWorld, visibleBox, zoomAround } from './camera.ts';
import { project, unproject } from './iso.ts';

const view = { width: 1280, height: 720 };
const town = (count: number) => Array.from({ length: count }, (_, i) => generateDistrict(2026, i));

describe('view and world points', () => {
  const camera = { x: 1000, y: 500, zoom: 0.5 };

  it('puts the camera in the middle of the view', () => {
    expect(toWorld(camera, view, { x: 640, y: 360 })).toEqual({ x: 1000, y: 500 });
    expect(toWorld(camera, view, { x: 740, y: 310 })).toEqual({ x: 1200, y: 400 });
    expect(toView(camera, view, { x: 1200, y: 400 })).toEqual({ x: 740, y: 310 });
  });

  it('knows which part of the world shows', () => {
    expect(visibleBox(camera, view)).toEqual({ left: -280, top: -220, right: 2280, bottom: 1220 });
  });

  it('zooms around a point, which stays where it is on screen', () => {
    const point = { x: 200, y: 650 };
    const closer = zoomAround(camera, view, point, 0.8);
    expect(closer.zoom).toBe(0.8);
    expect(toWorld(closer, view, point).x).toBeCloseTo(120, 9);
    expect(toWorld(closer, view, point).y).toBeCloseTo(1080, 9);
    // Only the point itself: the middle moved.
    expect(closer.x).toBeCloseTo(670, 9);
  });
});

describe('a camera that shows several places', () => {
  const free = { left: 400, top: 100, right: 1200, bottom: 500 };

  it('puts them in the middle of the free part, as close as they fit with room around', () => {
    // The free part has 700 by 280 for the points: 50 aside, 84 above and 36 below are kept.
    const wide = cameraShowing([{ x: 1000, y: 0 }, { x: 4500, y: 700 }], view, roomIn(free));
    expect(wide.zoom).toBeCloseTo(0.2, 9);
    expect(toView(wide, view, { x: 1000, y: 0 })).toEqual({ x: expect.closeTo(450, 6), y: expect.closeTo(254, 6) });
    expect(toView(wide, view, { x: 4500, y: 700 })).toEqual({ x: expect.closeTo(1150, 6), y: expect.closeTo(394, 6) });
    const tall = cameraShowing([{ x: 0, y: 100 }, { x: 0, y: 1500 }, { x: 0, y: 700 }], view, roomIn(free));
    expect(tall.zoom).toBeCloseTo(0.2, 9);
    expect(toView(tall, view, { x: 0, y: 100 }).y).toBeCloseTo(184, 6);
    expect(toView(tall, view, { x: 0, y: 1500 }).y).toBeCloseTo(464, 6);
  });

  it('comes no closer than the street for one place', () => {
    const camera = cameraShowing([{ x: 500, y: 600 }], view, roomIn(free));
    expect(camera.zoom).toBe(0.45);
    expect(toView(camera, view, { x: 500, y: 600 })).toEqual({ x: expect.closeTo(800, 6), y: expect.closeTo(324, 6) });
  });
});

describe('camera limits', () => {
  // One district is a diamond from -3072 to 3072 across and 0 to 3072 down, shown with 256 around it.
  it('zooms out until the open town fits, and further with every district', () => {
    expect(cameraLimits(view, 1, town(1)).minZoom).toBeCloseTo(1280 / 6656, 9);
    expect(cameraLimits(view, 1, town(2)).minZoom).toBeCloseTo(1280 / 9728, 9);
    expect(cameraLimits({ width: 4000, height: 720 }, 1, town(1)).minZoom).toBeCloseTo(720 / 3584, 9);
  });

  it('zooms in to one screen pixel per pixel of the art', () => {
    expect(cameraLimits(view, 1, town(1)).maxZoom).toBe(1);
    expect(cameraLimits(view, 2, town(1)).maxZoom).toBe(0.5);
    expect(cameraLimits(view, 1, town(1)).settle({ x: 0, y: 1536, zoom: 7 }).zoom).toBe(1);
  });

  it('never needs more zoom to show the town than the art allows', () => {
    const { minZoom, maxZoom } = cameraLimits({ width: 5000, height: 3000 }, 3, town(1));
    expect(minZoom).toBeLessThanOrEqual(maxZoom);
  });

  it('centres a town that fits the view', () => {
    const { settle } = cameraLimits(view, 1, town(1));
    expect(settle({ x: 900, y: 100, zoom: 0.01 })).toEqual({ x: 0, y: 1536, zoom: 1280 / 6656 });
  });

  it('shows no more than the edge beyond the town', () => {
    const { settle } = cameraLimits(view, 1, town(1));
    const { x, y } = settle({ x: -100000, y: 1536, zoom: 0.5 });
    expect(x).toBeCloseTo(-3328 + 1280, 6);
    expect(y).toBeCloseTo(1536, 6);
  });

  it('reaches the edge on every side, whichever district lies furthest out', () => {
    // The second is furthest right, the third lowest, the fifth furthest left and the sixth highest. The
    // last is none of these, so every side has to remember the furthest one so far.
    const districts = [[0, 0], [24, 0], [24, 24], [-24, 0], [-24, 24], [0, -24], [0, 0]].map(([x, y], index) =>
      ({ ...generateDistrict(2026, 0), index, origin: { x: x!, y: y! } }));
    const { settle, minZoom } = cameraLimits(view, 1, districts);
    // Corners at tiles (-24, 48), (48, 0), (0, -24) and (48, 48), with 256 around.
    const [left, right, top, bottom] = [-9216 - 256, 6144 + 256, -1536 - 256, 6144 + 256];
    expect(minZoom).toBeCloseTo(1280 / (right - left), 9);
    // Aimed at the outermost corner itself, which is open ground.
    expect(settle({ x: -9216, y: 1536, zoom: 1 }).x).toBeCloseTo(left + 640, 6);
    expect(settle({ x: 6144, y: 3072, zoom: 1 }).x).toBeCloseTo(right - 640, 6);
    expect(settle({ x: 3072, y: -1536, zoom: 1 }).y).toBeCloseTo(top + 360, 6);
    expect(settle({ x: 0, y: 6144, zoom: 1 }).y).toBeCloseTo(bottom - 360, 6);
  });

  it('are about the free part when something covers the rest', () => {
    const free = { left: 400, top: 100, right: 1200, bottom: 500 };
    const { settle, minZoom } = cameraLimits(view, 1, town(1), free);
    // 800 by 400 has to hold 6656 by 3584.
    expect(minZoom).toBeCloseTo(400 / 3584, 9);
    const low = settle({ x: -320, y: 9000, zoom: 0.5 });
    expect(toView(low, view, { x: 0, y: 3328 }).y).toBeCloseTo(500, 6);
    const high = settle({ x: -320, y: -9000, zoom: 0.5 });
    expect(toView(high, view, { x: 0, y: -256 }).y).toBeCloseTo(100, 6);
    const left = settle({ x: -9000, y: 1536, zoom: 0.5 });
    expect(toView(left, view, { x: -3328, y: 0 }).x).toBeCloseTo(400, 6);
  });

  it('let the first shop lots of any town show in the free part, pins included', () => {
    const room = roomIn({ left: 420, top: 90, right: 1270, bottom: 520 });
    for (let seed = 1; seed <= 200; seed += 1) {
      const district = generateDistrict(seed, 0);
      const lots = district.lots.filter(({ kind }) => kind === 'shop').map(({ tile: { x, y } }) => project(x + 0.5, y + 0.5));
      const camera = cameraLimits(view, 2, [district], room).settle(cameraShowing(lots, view, room));
      for (const lot of lots) {
        const { x, y } = toView(camera, view, lot);
        expect(x > 420 && x < 1270 && y - 76 > 90 && y < 520, `seed ${seed}`).toBe(true);
      }
    }
  });

  it('leaves an allowed camera alone', () => {
    const camera = { x: 100, y: 1500, zoom: 0.6 };
    expect(cameraLimits(view, 1, town(1)).settle(camera)).toEqual(camera);
  });

  it('goes to the nearest district, not just any', () => {
    const { settle } = cameraLimits(view, 1, town(3));
    // Tile (20, 40) is closed: 4 tiles from district 2, 16 from district 0.
    const { x, y } = unproject(settle({ x: -2560, y: 3840, zoom: 1 }));
    expect(x).toBeCloseTo(24, 6);
    expect(y).toBeCloseTo(40, 6);
  });

  it('stays over an open district, also in the notch between three of them', () => {
    const { settle } = cameraLimits(view, 1, town(3));
    const random = randomFrom(4);
    let inNotch = 0;
    for (let i = 0; i < 500; i += 1) {
      const wild = { x: (random() - 0.5) * 20000, y: (random() - 0.3) * 14000, zoom: 0.2 + random() };
      const { x, y } = unproject(settle(wild));
      // Districts 0, 1 and 2 start at (0, 0), (24, 0) and (24, 24); the square at (0, 24) is closed.
      const open = [[0, 0], [24, 0], [24, 24]].some(([left, top]) =>
        x > left! - 1e-6 && x < left! + 24 + 1e-6 && y > top! - 1e-6 && y < top! + 24 + 1e-6);
      expect(open).toBe(true);
      const ground = unproject(wild);
      if (ground.x > 0 && ground.x < 24 && ground.y > 24 && ground.y < 48) inNotch += 1;
    }
    expect(inNotch).toBeGreaterThan(10);
  });
});
