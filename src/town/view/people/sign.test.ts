import { describe, expect, it } from 'vitest';
import { pinPlace } from './sign.ts';

const view = { width: 1280, height: 720 };

describe('the pin of the player', () => {
  it('points down at whoever is in view', () => {
    expect(pinPlace({ x: 600, y: 400 }, view)).toEqual({ x: 600, y: 400, angle: 0, away: false });
  });

  it('waits at the edge and points at a player who is elsewhere', () => {
    // Turned from pointing down: a quarter back to point right, a quarter on to point left, half for up.
    const right = pinPlace({ x: 5000, y: 400 }, view);
    expect(right).toMatchObject({ x: 1246, y: 400, away: true });
    expect(right.angle).toBeCloseTo(-Math.PI / 2);
    const left = pinPlace({ x: -900, y: 400 }, view);
    expect(left.x).toBe(34);
    expect(Math.cos(left.angle)).toBeCloseTo(0);
    expect(Math.sin(left.angle)).toBeCloseTo(1);
    const above = pinPlace({ x: 600, y: -900 }, view);
    expect(above.y).toBe(104);
    expect(Math.cos(above.angle)).toBeCloseTo(-1);
    expect(pinPlace({ x: 600, y: 3000 }, view)).toMatchObject({ y: 680, angle: 0, away: true });
  });

  it('turns bit by bit as the player leaves the view', () => {
    const angles = [1246, 1256, 1276, 1306, 1400].map((x) => Math.abs(pinPlace({ x, y: 400 }, view).angle));
    expect(angles[0]).toBe(0);
    angles.slice(1).forEach((angle, i) => expect(angle).toBeGreaterThanOrEqual(angles[i]!));
    expect(angles[1]).toBeLessThan(0.3);
  });

  it('stays somewhere sensible on a very small map', () => {
    expect(pinPlace({ x: 500, y: 500 }, { width: 40, height: 60 })).toMatchObject({ x: 34, y: 104 });
  });
});
