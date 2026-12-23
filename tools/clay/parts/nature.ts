// Trees, bushes and flowers. All stand on their own middle.
import { ball, block, clay, join, rope, turned, type Clay } from '../geo.ts';
import type { Part } from '../studio.ts';
import { ground } from './roofs.ts';

const BARK = '#8a5f42';
const LEAF = { gloss: 0.62, dents: 0.085, pigment: 0.3 };

const trunk = (h: number, r = 0.035): Clay =>
  clay(turned([[0, 0], [r * 1.7, 0], [r * 1.15, h * 0.18], [r, h * 0.5], [r * 0.9, h], [0, h]], 14), BARK, [0, 0, 0], { dents: 0.12, pigment: 0.3 });

type Puff = readonly [x: number, y: number, z: number, radius: number];
const crown = (puffs: readonly Puff[], hue: string, squash = 0.92): Clay[] =>
  puffs.map(([x, y, z, r], i) => clay(ball(r, [1, squash, 1], 0.07, i * 1.7 + r * 9), hue, [x, y, z], LEAF));

export const trees: Record<string, Clay[]> = {
  'tree-round': [trunk(0.2), ...crown([[0, 0.36, 0, 0.19], [0.02, 0.5, -0.01, 0.145]], '#7f9a55')],
  'tree-cloud': [trunk(0.24, 0.04), ...crown([[-0.11, 0.37, 0.05, 0.15], [0.12, 0.38, 0.02, 0.15], [0.0, 0.36, 0.12, 0.14], [0, 0.51, 0, 0.16]], '#5f7d5c')],
  'tree-tall': [trunk(0.16), ...crown([[0, 0.28, 0, 0.15], [0, 0.45, 0, 0.13], [0, 0.6, 0, 0.095]], '#95a95a', 0.85)],
  'tree-cypress': [trunk(0.1, 0.028), clay(turned([[0, 0.07], [0.075, 0.1], [0.095, 0.24], [0.075, 0.48], [0.035, 0.68], [0, 0.76]], 24), '#56765a', [0, 0, 0], LEAF)],
  // Stone pine: a flat umbrella on a bare trunk.
  'tree-pine': [trunk(0.5, 0.03), ...crown([[-0.1, 0.55, 0.04, 0.14], [0.11, 0.55, 0.03, 0.14], [0, 0.55, -0.1, 0.14], [0, 0.6, 0.02, 0.17]], '#6a8752', 0.55)],
  'tree-orange': [
    trunk(0.17, 0.03), ...crown([[0, 0.31, 0, 0.17]], '#6b8f57'),
    ...([[0.12, 0.36, 0.1], [0.02, 0.29, 0.17], [-0.08, 0.38, 0.13], [0.165, 0.28, 0.02], [0.05, 0.44, 0.09], [-0.13, 0.27, 0.11], [0.13, 0.22, 0.09]] as const)
      .map((at) => clay(ball(0.024), '#ef9a3a', [...at], { gloss: 0.8 })),
  ],
  // Jacaranda, as in the avenues of Lisbon.
  'tree-lilac': [trunk(0.24, 0.032), ...crown([[-0.1, 0.36, 0.03, 0.13], [0.1, 0.38, 0.04, 0.135], [0, 0.49, -0.01, 0.14]], '#b29cc6')],
};

export const bushes: Record<string, Clay[]> = {
  'bush-round': crown([[-0.05, 0.06, 0, 0.075], [0.055, 0.055, 0.02, 0.065], [0, 0.09, -0.02, 0.07]], '#6f9c4d'),
  'bush-flower': [
    ...crown([[-0.04, 0.055, 0, 0.07], [0.05, 0.05, 0.01, 0.06]], '#5f8c4f'),
    ...([[-0.06, 0.11, 0.035], [-0.01, 0.1, 0.05], [0.05, 0.1, 0.035], [0.075, 0.065, 0.05], [-0.09, 0.07, 0.045], [0.01, 0.055, 0.065]] as const)
      .map((at) => clay(ball(0.016), '#e58aa0', [...at], { gloss: 0.7 })),
  ],
  hedge: [clay(block(0.26, 0.11, 0.09, 0.04, 0.025), '#64904b', [0, 0, 0], LEAF)],
  'flower-bed': [
    clay(block(0.3, 0.03, 0.14, 0.014), '#8d6344'),
    ...Array.from({ length: 10 }, (_, i) => {
      const [x, z] = [((i % 5) - 2) * 0.056, i < 5 ? -0.03 : 0.035];
      return join(
        clay(ball(0.022, [1, 0.8, 1]), '#6c9a4c', [x, 0.038, z]),
        clay(ball(0.016), ['#e8637a', '#f2bd45', '#f4efe4'][(i * 2) % 3]!, [x, 0.062, z], { gloss: 0.7 }),
      );
    }),
  ],
  pot: [
    clay(turned([[0, 0], [0.035, 0], [0.05, 0.06], [0.054, 0.075], [0.04, 0.075], [0, 0.07]], 18), '#c56f4b'),
    ...crown([[0, 0.12, 0, 0.055]], '#6f9c4d'),
  ],
  'grass-tuft': [-0.03, -0.01, 0.012, 0.032].map((x, i) =>
    clay(rope([[x, 0, 0], [x * 1.4, 0.03, 0], [x * 2.1, 0.05 + (i % 2) * 0.015, 0.01]], 0.006), '#87a84c')),
};

/** A free-standing thing and the shadow it leaves on the ground. */
export const standing = (name: string, draw: Clay[], extra: Partial<Part> = {}): Part[] => [
  { name, draw, ...extra },
  { name: `${name}-shadow`, shadeOn: [ground(4)], flat: true, by: draw, scale: 0.4 },
];

export function natureParts(): Part[] {
  const grown = Object.entries(trees).map(([name, draw]): [string, Clay[]] => [name, draw.map((g) => g.clone().scale(1.16, 1.12, 1.16))]);
  return [...grown, ...Object.entries(bushes)].flatMap(([name, draw]) => standing(name, draw));
}
