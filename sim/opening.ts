/**
 * The first two weeks of a new company, as the mixed bot plays them: how soon things happen, and how
 * long there is nothing to do. `node sim/opening.ts [seeds] [first seed] [NUMBER=value ...]`
 */
import { TIME } from '../src/config/balance.ts';
import type { Engine } from '../src/contracts/api.ts';
import type { TaskKind } from '../src/contracts/types.ts';
import { quantile } from './conditions.ts';
import { addSetting, applyOverrides, type Overrides } from './overrides.ts';
import { strategyByName } from './strategies.ts';

// Some modules read a number once, while they load: change the numbers first.
const overrides: Overrides = {};
for (const setting of process.argv.slice(4)) addSetting(overrides, setting);
applyOverrides(overrides);
const { playGame, realEngine } = await import('./play.ts');

const FIRSTS = ['email', 'issue', 'proposal'] as const satisfies readonly TaskKind[];
const WEEKS = 2;
/** Long enough for the first of everything in nearly every game. */
const WEEKS_PLAYED = 10;

/** All in real seconds, except `emptyShare`. */
interface Opening {
  /** When the first task of a kind came; Infinity if it never did. */
  firsts: Record<(typeof FIRSTS)[number], number>;
  /** The part of the first two weeks without a single task, open or in hand. */
  emptyShare: number;
  longestGap: number;
}

function openingOf(engine: Engine, seed: number): Opening {
  const firsts = { email: Infinity, issue: Infinity, proposal: Infinity };
  const ticks = WEEKS * TIME.daysPerWeek * TIME.ticksPerDay;
  let empty = 0;
  let gap = 0;
  let longest = 0;
  playGame(engine, strategyByName('mixed'), seed, WEEKS_PLAYED, (state, _commands, events) => {
    const seconds = state.tick / TIME.ticksPerSecond;
    for (const event of events) {
      const kind = event.type === 'taskCreated' && FIRSTS.find((first) => first === event.kind);
      if (kind) firsts[kind] = Math.min(firsts[kind], seconds);
    }
    if (state.tick > ticks) return;
    gap = state.tasks.length === 0 ? gap + 1 : 0;
    if (gap > 0) empty += 1;
    longest = Math.max(longest, gap);
  });
  return { firsts, emptyShare: empty / ticks, longestGap: longest / TIME.ticksPerSecond };
}

const [seeds = 200, firstSeed = 1] = process.argv.slice(2, 4).map(Number);
const games = Array.from({ length: seeds }, (_, i) => openingOf(realEngine(), firstSeed + i));
const show = (name: string, values: number[], unit: string) =>
  console.log(`${name.padEnd(28)}${quantile(values, 0.5).toFixed(0).padStart(5)}${quantile(values, 0.9).toFixed(0).padStart(6)} ${unit}`);
console.log(`${seeds} seeds from ${firstSeed}: median, 90th percentile`);
for (const kind of FIRSTS) show(`first ${kind}`, games.map(({ firsts }) => firsts[kind]), 's');
show('no task at all', games.map(({ emptyShare }) => 100 * emptyShare), '%');
show('longest time without a task', games.map(({ longestGap }) => longestGap), 's');
