import { describe, expect, it } from 'vitest';
import type { Size } from '../../../contracts/types.ts';
import { moodsAt } from './neighbours.ts';

const SIZES: readonly Size[] = ['S', 'M', 'L'];
const heat = { cross: 1, shout: 2, rage: 3 };
const crossness = (anger: number, size: Size): number => moodsAt(anger, size).reduce((sum, mood) => sum + heat[mood], 0);

describe('neighbours outside', () => {
  it('stay in below 30, and the first comes out with arms folded', () => {
    for (const size of SIZES) {
      expect(moodsAt(29, size)).toEqual([]);
      expect(moodsAt(30, size)).toEqual(['cross']);
    }
  });

  it.each(SIZES)('grow in number and temper with the anger of a %s building, never the other way', (size) => {
    for (let anger = 30; anger < 100; anger += 1) {
      const [now, next] = [moodsAt(anger, size), moodsAt(anger + 1, size)];
      expect(next.length).toBeGreaterThanOrEqual(now.length);
      // Each one gets crosser, and nobody calms down.
      now.forEach((mood, i) => expect(heat[next[i]!]).toBeGreaterThanOrEqual(heat[mood]));
    }
    expect(crossness(45, size)).toBeLessThan(crossness(65, size));
    expect(crossness(65, size)).toBeLessThan(crossness(85, size));
  });

  it('shout and bang pans in turn on the way up', () => {
    expect(moodsAt(51, 'M')).not.toContain('shout');
    expect(moodsAt(52, 'M')[0]).toBe('shout');
    expect(moodsAt(73, 'M')).not.toContain('rage');
    expect(moodsAt(74, 'M')[0]).toBe('rage');
  });

  it('are all beside themselves at 100, and more of them in a larger building', () => {
    for (const size of SIZES) {
      expect(new Set(moodsAt(99, size)).size).toBeGreaterThan(1);
      expect(new Set(moodsAt(100, size))).toEqual(new Set(['rage']));
    }
    const [small, medium, large] = SIZES.map((size) => moodsAt(100, size).length) as [number, number, number];
    expect(small).toBeLessThan(medium);
    expect(medium).toBeLessThan(large);
  });
});
