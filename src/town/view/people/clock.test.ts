import { describe, expect, it } from 'vitest';
import { createClock } from './clock.ts';

/** Plays a clock at some frames per second, with a tick every tenth of a second as in the app. */
function play(frames: number, fps: number, clock = createClock(), from = 100) {
  const shown: number[] = [];
  const ticks: number[] = [];
  for (let i = 0; i < frames; i += 1) {
    // Rounded, so that adding up frames does not lose a tick.
    const tick = from + Math.floor((i * 10) / fps + 1e-9);
    ticks.push(tick);
    shown.push(clock.read(tick, i === 0 ? 0 : 1 / fps).shown);
  }
  return { shown, ticks, clock };
}
const steps = (values: number[]): number[] => values.slice(1).map((value, i) => value - values[i]!);

describe('the clock of the map', () => {
  it('starts on the tick of the engine', () => {
    expect(createClock().read(4321, 0)).toEqual({ shown: 4321, jumped: true });
  });

  it('moves evenly between ticks, about one tick behind and never ahead', () => {
    for (const fps of [60, 144, 50]) {
      const { shown, ticks } = play(fps * 6, fps);
      const late = shown.slice(fps * 2);
      for (const step of steps(late)) {
        expect(step).toBeGreaterThan((10 / fps) * 0.85);
        expect(step).toBeLessThan((10 / fps) * 1.15);
      }
      const behind = late.map((value, i) => ticks[i + fps * 2]! - value);
      expect(Math.min(...behind)).toBeGreaterThan(0);
      expect(Math.max(...behind)).toBeLessThan(2.2);
      expect(shown.every((value, i) => value <= ticks[i]!)).toBe(true);
    }
  });

  it('moves evenly when the game goes five times as fast, and settles again after it', () => {
    for (const fps of [60, 30, 12]) {
      const clock = createClock();
      const shown: number[] = [];
      let tick = 100;
      clock.read(tick, 0);
      // Never more than 5 ticks in a frame: see the loop.
      for (let i = 1; i <= fps * 4; i += 1) {
        tick = 100 + Math.floor((i * 50) / fps + 1e-9);
        const read = clock.read(tick, 1 / fps);
        expect(read.jumped).toBe(false);
        shown.push(read.shown);
      }
      for (const step of steps(shown.slice(fps * 2))) {
        expect(step).toBeGreaterThan((50 / fps) * 0.7);
        expect(step).toBeLessThan((50 / fps) * 1.3);
      }
      // Two tenths of a second, then half a second at the normal speed to be back on time.
      expect(tick - shown.at(-1)!).toBeLessThan(11);
      let { shown: last } = clock.read(tick, 0);
      for (let i = 1; i <= fps; i += 1) {
        const read = clock.read(tick + Math.floor((i * 10) / fps + 1e-9), 1 / fps);
        expect(read.shown - last).toBeLessThanOrEqual((50 / fps) * 1.3);
        last = read.shown;
      }
      expect(tick + 10 - last).toBeLessThan(3);
    }
  });

  it('never goes back, whatever the frames and ticks do', () => {
    const clock = createClock();
    let tick = 50;
    let last = clock.read(tick, 0).shown;
    for (let i = 0; i < 500; i += 1) {
      tick += [0, 0, 1, 0, 3, 0, 0, 0, 5][i % 9]!;
      const { shown, jumped } = clock.read(tick, [0.001, 0.4, 0, 0.016][i % 4]!);
      expect(jumped).toBe(false);
      expect(shown).toBeGreaterThanOrEqual(last);
      expect(shown).toBeLessThanOrEqual(tick);
      last = shown;
    }
  });

  it('comes to rest on the tick of a paused game and goes on from there', () => {
    const { clock, ticks } = play(60, 60);
    const paused = ticks.at(-1)!;
    for (let i = 0; i < 20; i += 1) clock.read(paused, 1 / 60);
    expect(clock.read(paused, 1 / 60).shown).toBe(paused);
    // A tab that was hidden for an hour.
    expect(clock.read(paused, 3600)).toEqual({ shown: paused, jumped: false });
    const { shown } = clock.read(paused + 1, 1 / 60);
    expect(shown).toBeGreaterThan(paused);
    expect(shown).toBeLessThan(paused + 0.3);
  });

  it('catches up after slow frames without a leap', () => {
    const { clock, ticks } = play(60, 60);
    const tick = ticks.at(-1)! + 10;
    const values = Array.from({ length: 60 }, (_, i) => clock.read(tick + Math.floor(i / 6), 1 / 60).shown);
    expect(steps(values).every((step) => step < 1)).toBe(true);
    expect(tick + 9 - values.at(-1)!).toBeLessThan(4);
  });

  it('starts anew for another moment of the game', () => {
    const { clock, ticks } = play(60, 60);
    const later = ticks.at(-1)! + 300;
    expect(clock.read(later, 1 / 60)).toEqual({ shown: later, jumped: true });
    expect(clock.read(0, 1 / 60)).toEqual({ shown: 0, jumped: true });
    expect(clock.read(0, 1 / 60).jumped).toBe(false);
  });
});
