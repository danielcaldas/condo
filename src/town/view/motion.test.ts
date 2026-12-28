import { describe, expect, it } from 'vitest';
import type { Camera, Limits } from './camera.ts';
import { createMotion, type Motion } from './motion.ts';

const view = { width: 1000, height: 600 };
const free: Limits = {
  view, minZoom: 0.1, maxZoom: 1,
  settle: (camera) => ({ ...camera, zoom: Math.min(Math.max(camera.zoom, 0.1), 1) }),
};
const from = (camera: Partial<Camera> = {}): Motion => createMotion({ x: 0, y: 0, zoom: 0.5, ...camera }, free);
const run = (motion: Motion, seconds: number, frame = 1 / 60): void => {
  for (let i = 0; i < Math.round(seconds / frame); i += 1) motion.step(frame);
};
/** 20 view pixels to the right every 10 ms. */
const throwRight = (motion: Motion): void => {
  motion.grab();
  for (let time = 0; time <= 100; time += 10) motion.drag(20, 0, time);
};

describe('showing a camera', () => {
  it('glides to exactly that camera, zoom included, or jumps with reduced motion', () => {
    const wanted = { x: 900, y: -300, zoom: 0.2 };
    const motion = from();
    motion.show(wanted);
    motion.step(1 / 60);
    expect(motion.camera.zoom).toBeLessThan(0.5);
    expect(motion.camera.zoom).toBeGreaterThan(0.2);
    run(motion, 1);
    expect(motion.camera).toEqual(wanted);
    const still = from();
    still.setStill(true);
    still.show({ ...wanted, zoom: 0.01 });
    expect(still.camera).toEqual({ ...wanted, zoom: 0.1 });
  });
});

describe('dragging', () => {
  it('keeps the ground under the pointer', () => {
    const motion = from();
    motion.grab();
    motion.drag(30, -10, 0);
    motion.step(1 / 60);
    expect(motion.camera).toEqual({ x: -60, y: 20, zoom: 0.5 });
  });

  it('coasts on after a throw, slows down and stops', () => {
    const motion = from();
    throwRight(motion);
    motion.release(100);
    const start = motion.camera.x;
    run(motion, 0.1);
    const early = start - motion.camera.x;
    run(motion, 0.1);
    const later = start - early - motion.camera.x;
    expect(early).toBeGreaterThan(100);
    expect(later).toBeGreaterThan(0);
    expect(later).toBeLessThan(early * 0.8);
    run(motion, 3);
    expect(motion.step(1 / 60)).toBe(false);
  });

  it('ends in the same place at any frame rate', () => {
    const [smooth, slow] = [from(), from()].map((motion) => {
      throwRight(motion);
      motion.release(100);
      return motion;
    }) as [Motion, Motion];
    run(smooth, 2, 1 / 120);
    run(slow, 2, 1 / 20);
    expect(Math.abs(smooth.camera.x - slow.camera.x)).toBeLessThan(4);
  });

  it('does not coast when the pointer rested first, or with reduced motion', () => {
    const rested = from();
    throwRight(rested);
    rested.release(300);
    const still = from();
    still.setStill(true);
    throwRight(still);
    still.release(100);
    for (const motion of [rested, still]) {
      const { x } = motion.camera;
      run(motion, 0.5);
      expect(motion.camera.x).toBe(x);
    }
  });

  it.each([
    ['taking hold', (motion: Motion) => motion.grab()],
    ['scrolling', (motion: Motion) => motion.scroll(0, 0)],
  ])('stops a coasting or gliding map on %s', (_, interrupt) => {
    for (const set of [(motion: Motion) => { throwRight(motion); motion.release(100); }, (motion: Motion) => motion.focus({ x: 5000, y: 0 })]) {
      const motion = from();
      set(motion);
      run(motion, 0.05);
      interrupt(motion);
      const before = motion.camera;
      run(motion, 1);
      expect(motion.camera).toEqual(before);
    }
  });
});

it('obeys new limits at once, also when nothing moves', () => {
  const motion = from({ x: 900, zoom: 0.2 });
  motion.step(1 / 60);
  motion.setLimits({ ...free, minZoom: 0.4, settle: ({ y }) => ({ x: 300, y, zoom: 0.4 }) });
  expect(motion.camera).toEqual({ x: 300, y: 0, zoom: 0.4 });
  expect(motion.step(1 / 60)).toBe(true);
});

describe('zooming', () => {
  it('eases to the asked zoom and keeps the point in place all the way', () => {
    const motion = from();
    motion.zoomBy(1.5, { x: 900, y: 300 }, true);
    motion.step(1 / 60);
    expect(motion.camera.zoom).toBeGreaterThan(0.5);
    expect(motion.camera.zoom).toBeLessThan(0.75);
    expect(motion.camera.x + 400 / motion.camera.zoom).toBeCloseTo(800, 6);
    run(motion, 1);
    expect(motion.camera.zoom).toBeCloseTo(0.75, 9);
    expect(motion.camera.x + 400 / 0.75).toBeCloseTo(800, 6);
  });

  it('adds up quick notches instead of losing them', () => {
    const motion = from({ zoom: 0.2 });
    motion.zoomBy(1.5, { x: 500, y: 300 }, true);
    motion.zoomBy(1.5, { x: 500, y: 300 }, true);
    run(motion, 1);
    expect(motion.camera.zoom).toBeCloseTo(0.45, 9);
  });

  it('stops at the limit without sliding sideways', () => {
    const motion = from({ zoom: 1 });
    motion.zoomBy(3, { x: 900, y: 100 }, false);
    expect(motion.camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it('is immediate for a pinch and with reduced motion', () => {
    const pinched = from();
    pinched.zoomBy(1.2, { x: 0, y: 0 }, false);
    const still = from();
    still.setStill(true);
    still.zoomBy(1.2, { x: 0, y: 0 }, true);
    for (const motion of [pinched, still]) expect(motion.camera.zoom).toBeCloseTo(0.6, 9);
  });
});

describe('arrow keys', () => {
  it('move while held, equally fast in a diagonal, and stop soon after', () => {
    const [right, diagonal] = [from(), from()];
    right.steer(1, 0);
    diagonal.steer(1, 1);
    for (const motion of [right, diagonal]) run(motion, 1);
    const before = [right, diagonal].map(({ camera }) => camera);
    for (const motion of [right, diagonal]) run(motion, 1);
    const paths = [right, diagonal].map(({ camera }, i) => Math.hypot(camera.x - before[i]!.x, camera.y - before[i]!.y));
    // 900 view pixels a second at half size.
    expect(paths[0]).toBeCloseTo(1800, 0);
    expect(paths[1]).toBeCloseTo(1800, 0);
    right.steer(0, 0);
    run(right, 3);
    expect(right.step(1 / 60)).toBe(false);
  });

  it.each([false, true])('notice a tap shorter than a frame (reduced motion: %s)', (still) => {
    const motion = from();
    motion.setStill(still);
    motion.steer(0, -1);
    motion.steer(0, 0);
    run(motion, 2);
    expect(motion.camera.x).toBe(0);
    expect(motion.camera.y).toBeLessThan(-60);
    expect(motion.camera.y).toBeGreaterThan(-90);
  });
});

describe('focus', () => {
  it('glides to the place in under a second', () => {
    const motion = from();
    motion.focus({ x: 4000, y: -1000 });
    run(motion, 0.2);
    expect(motion.camera.x).toBeGreaterThan(0);
    expect(motion.camera.x).toBeLessThan(4000);
    run(motion, 0.8);
    expect(motion.camera).toEqual({ x: 4000, y: -1000, zoom: 0.5 });
  });

  it('jumps with reduced motion', () => {
    const motion = from();
    motion.setStill(true);
    motion.focus({ x: 4000, y: -1000 });
    expect(motion.camera).toEqual({ x: 4000, y: -1000, zoom: 0.5 });
  });

  it('comes down to the street from far away, and never zooms out', () => {
    const [far, close] = [from({ zoom: 0.1 }), from({ zoom: 0.9 })];
    for (const motion of [far, close]) {
      motion.focus({ x: 10, y: 10 });
      run(motion, 1);
    }
    expect(far.camera.zoom).toBeCloseTo(0.45, 9);
    expect(close.camera.zoom).toBeCloseTo(0.9, 9);
  });

  it('keeps within the limits, also ones that change on the way', () => {
    const motion = from();
    motion.focus({ x: 4000, y: 0 });
    run(motion, 0.1);
    motion.setLimits({ ...free, settle: (camera) => ({ ...camera, x: Math.min(camera.x, 300) }) });
    run(motion, 1);
    expect(motion.camera.x).toBe(300);
  });
});

describe('limits borrowed for a place', () => {
  /** Keeps the camera at or left of `most`. */
  const upTo = (most: number): Limits => ({
    ...free, settle: (camera) => ({ ...free.settle(camera), x: Math.min(camera.x, most) }),
  });
  /** At 400, which only the borrowed limits allow: usually 100 is the most. */
  const lent = (): Motion => {
    const motion = createMotion({ x: 0, y: 0, zoom: 0.5 }, upTo(100));
    motion.borrow(upTo(500), upTo(100));
    motion.jump({ x: 400, y: 0, zoom: 0.5 });
    motion.step(1 / 60);
    return motion;
  };
  const moves: [string, (motion: Motion) => void, number][] = [
    ['a drag', (motion) => { motion.grab(); motion.drag(10, 0, 0); motion.release(Infinity); }, 80],
    ['a scroll', (motion) => motion.scroll(-10, 0), 80],
    ['a zoom', (motion) => motion.zoomBy(0.9, { x: 500, y: 300 }, false), 100],
    ['an arrow key', (motion) => { motion.steer(-1, 0); motion.steer(0, 0); }, 20],
  ];

  it.each(moves)('give way to the usual ones at %s, gliding back within them', (_, move, end) => {
    const motion = lent();
    move(motion);
    motion.step(1 / 60);
    expect(motion.camera.x).toBeGreaterThan(350);
    let last = motion.camera.x;
    for (let i = 0; i < 180; i += 1) {
      motion.step(1 / 60);
      expect(last - motion.camera.x).toBeLessThan(30);
      last = motion.camera.x;
    }
    // Coasting after a key stops just short of its 80.
    expect(Math.abs(motion.camera.x - end)).toBeLessThan(3);
    expect(motion.step(1 / 60)).toBe(false);
  });

  it('stay while the player only holds the map, or lets go of keys', () => {
    const motion = lent();
    motion.grab();
    motion.release(0);
    motion.steer(0, 0);
    run(motion, 1);
    expect(motion.camera.x).toBe(400);
  });

  it('give way at once with reduced motion', () => {
    const motion = lent();
    motion.setStill(true);
    motion.scroll(-10, 0);
    expect(motion.camera.x).toBe(80);
  });

  it('do not move the camera when borrowed: it glides from where it is', () => {
    const motion = createMotion({ x: 400, y: 0, zoom: 0.5 }, upTo(500));
    motion.borrow(upTo(100), upTo(500));
    expect(motion.camera.x).toBe(400);
    motion.focus({ x: 0, y: 0 });
    motion.step(1 / 60);
    expect(motion.camera.x).toBeGreaterThan(390);
    run(motion, 1);
    expect(motion.camera.x).toBe(0);
  });

  it('end with limits that are set, as after a resize', () => {
    const motion = lent();
    motion.setLimits(upTo(200));
    expect(motion.camera.x).toBe(200);
    motion.scroll(1, 0);
    motion.step(1);
    expect(motion.camera.x).toBe(200);
  });
});

it('says whether the camera moved since the last step, for whatever reason', () => {
  const motion = from();
  expect(motion.step(0.01)).toBe(true);
  expect(motion.step(0.01)).toBe(false);
  motion.scroll(5, 0);
  expect(motion.step(0.01)).toBe(true);
  expect(motion.step(0.01)).toBe(false);
});
