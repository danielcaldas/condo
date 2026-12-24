/** The ways of running a company that are compared (design spec, section 14). */
import type { Department } from '../src/contracts/types.ts';

export interface Strategy {
  name: string;
  /** Hires, and upgrades people, for these departments only. */
  hiresFor: readonly Department[];
  /** What clients are asked for, as a percentage of the suggested fee. */
  pricePercent: number;
}

const ALL: readonly Department[] = ['office', 'cleaning', 'maintenance'];

const mixed = (pricePercent: number): Strategy => ({
  name: pricePercent === 100 ? 'mixed' : `mixed-${pricePercent}`, hiresFor: ALL, pricePercent,
});

/** Everything not named here is the same for all: how tasks are chosen, meetings, vehicles, shops, growth. */
export const STRATEGIES: readonly Strategy[] = [
  { name: 'solo', hiresFor: [], pricePercent: 100 },
  { name: 'rush-cleaning', hiresFor: ['cleaning'], pricePercent: 100 },
  { name: 'rush-office', hiresFor: ['office'], pricePercent: 100 },
  { name: 'rush-maintenance', hiresFor: ['maintenance'], pricePercent: 100 },
  mixed(100), mixed(60), mixed(80), mixed(90), mixed(110), mixed(120), mixed(140),
];

export function strategyByName(name: string): Strategy {
  const found = STRATEGIES.find((strategy) => strategy.name === name);
  if (!found) throw new Error(`No strategy "${name}". There are: ${STRATEGIES.map((s) => s.name).join(', ')}`);
  return found;
}
