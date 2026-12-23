import { describe, expect, it } from 'vitest';
import { nextRandom, pickWeighted, randomFrom, randomInt } from './random.ts';

const take = <T>(count: number, draw: () => T): T[] => Array.from({ length: count }, draw);

describe('nextRandom', () => {
  it('advances the state in place and stays in [0, 1)', () => {
    const state = { rng: 42 };
    let previous = state.rng;
    for (let i = 0; i < 10_000; i += 1) {
      const value = nextRandom(state);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      expect(Number.isSafeInteger(state.rng)).toBe(true);
      expect(state.rng).not.toBe(previous);
      previous = state.rng;
    }
  });

  // A saved game and its town depend on these. Change them only on purpose.
  it('keeps producing the same sequence for a seed', () => {
    const state = { rng: 0 };
    expect(take(4, () => [nextRandom(state), state.rng])).toEqual([
      [0.26642920868471265, 1831565813],
      [0.0003297457005828619, -631835670],
      [0.2232720274478197, 1199730143],
      [0.1462021479383111, -1263671340],
    ]);
  });

  it('spreads values evenly', () => {
    const state = { rng: 1 };
    const tenths = new Array<number>(10).fill(0);
    for (let i = 0; i < 100_000; i += 1) tenths[Math.floor(nextRandom(state) * 10)]! += 1;
    for (const count of tenths) expect(Math.abs(count / 100_000 - 0.1)).toBeLessThan(0.005);
  });

  it('keeps a plain integer even from an unusual starting value', () => {
    for (const rng of [0, -1, 1.5, 2 ** 40, Number.MAX_SAFE_INTEGER]) {
      const state = { rng };
      nextRandom(state);
      expect(Number.isInteger(state.rng)).toBe(true);
    }
  });

  it('continues identically after a JSON round trip', () => {
    const state = { rng: 123_456 };
    take(50, () => nextRandom(state));
    const restored = JSON.parse(JSON.stringify(state)) as { rng: number };
    expect(take(50, () => nextRandom(restored))).toEqual(take(50, () => nextRandom(state)));
  });
});

describe('randomFrom', () => {
  it('gives the same sequence as a state seeded the same way', () => {
    const state = { rng: 7 };
    expect(take(20, randomFrom(7))).toEqual(take(20, () => nextRandom(state)));
  });

  it('gives different sequences for different seeds', () => {
    expect(take(5, randomFrom(1))).not.toEqual(take(5, randomFrom(2)));
  });
});

describe('randomInt', () => {
  it('reaches both ends and every whole number between', () => {
    const random = randomFrom(3);
    const seen = new Set(take(500, () => randomInt(random, 3, 7)));
    expect([...seen].sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7]);
  });

  it('maps the extremes of the source to the ends', () => {
    expect(randomInt(() => 0, -2, 4)).toBe(-2);
    expect(randomInt(() => 0.999_999_999, -2, 4)).toBe(4);
    expect(randomInt(() => 0.5, 9, 9)).toBe(9);
  });
});

describe('pickWeighted', () => {
  it('picks in proportion to the weights', () => {
    const random = randomFrom(11);
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 100_000; i += 1) {
      counts[pickWeighted(random, [['a', 1], ['b', 2.7], ['c', 0.3]] as const)] += 1;
    }
    expect(Math.abs(counts.a / 100_000 - 0.25)).toBeLessThan(0.01);
    expect(Math.abs(counts.b / 100_000 - 0.675)).toBeLessThan(0.01);
    expect(Math.abs(counts.c / 100_000 - 0.075)).toBeLessThan(0.01);
  });

  it('never picks a zero weight, even at the extremes of the source', () => {
    const entries = [['first', 0], ['only', 0.1], ['last', 0]] as const;
    for (const value of [0, 0.5, 0.999_999_999]) expect(pickWeighted(() => value, entries)).toBe('only');
  });

  it('throws when nothing can be picked', () => {
    expect(() => pickWeighted(() => 0, [])).toThrow();
    expect(() => pickWeighted(() => 0, [['a', 0], ['b', 0]])).toThrow();
  });
});
