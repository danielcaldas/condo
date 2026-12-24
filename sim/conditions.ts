/**
 * The five conditions of design spec section 14, as numbers.
 *
 * All use medians over the seeds, so that a few extreme games decide nothing. A condition whose
 * strategies were not all played is not judged.
 *
 * 1. Mixed is ahead: median net worth of mixed >= 1.15 x the highest median of the three rushes,
 *    and above zero.
 * 2. Solo levels off: take the median number of buildings at each payday of the last third of the
 *    run (weeks 21 to 30 of 30). All of them are from 3 to 5, and the highest and the lowest differ
 *    by at most 1. The medians hide a company that keeps losing and regaining buildings, so the text
 *    also gives what an average game lost.
 * 3. First hire: the median week of mixed's first hire is from 3 to 6. Weeks count from 1, so a hire
 *    on the first day is in week 1. A game without a hire counts as later than all others.
 * 4. Prices: the lowest of the medians at 90%, 100% and 110% is above the higher of those at 60% and
 *    140%. Every price within 10% has to win, not only the best of them.
 * 5. Survival: under 20% of the mixed games end in game over.
 */
import { SELLING } from '../src/config/balance.ts';
import type { GameState } from '../src/contracts/types.ts';
import type { GameResult } from './results.ts';

/**
 * Cash plus what a sale pays: 8 x the average weekly profit of the last 4 weeks, never below zero.
 * It counts whether or not there are the 5 buildings a sale needs. After a game over: the cash alone,
 * not below zero.
 */
export function netWorthCents(state: Pick<GameState, 'phase' | 'cashCents' | 'weeklyProfitCents'>): number {
  if (state.phase === 'gameOver') return Math.max(0, state.cashCents);
  const profits = state.weeklyProfitCents;
  const average = profits.reduce((sum, profit) => sum + profit, 0) / Math.max(1, profits.length);
  return state.cashCents + Math.max(SELLING.minValueCents, Math.round(SELLING.profitMultiple * average));
}

/** The value below which this share of the list lies, between two entries where needed. */
export function quantile(values: readonly number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * share;
  const low = sorted[Math.floor(position)];
  const high = sorted[Math.ceil(position)];
  if (low === undefined || high === undefined) return NaN;
  // Equal ends first: between two infinities there is nothing to measure.
  return low === high ? low : low + (high - low) * (position % 1);
}

export const median = (values: readonly number[]): number => quantile(values, 0.5);

export interface Verdict { name: string; pass: boolean | null; detail: string }

export const RUSHES = ['rush-cleaning', 'rush-office', 'rush-maintenance'] as const;
export const FAIR_PRICES = ['mixed-90', 'mixed', 'mixed-110'] as const;
export const EXTREME_PRICES = ['mixed-60', 'mixed-140'] as const;

const euros = (cents: number) => `${Math.round(cents / 100)} EUR`;

/** Buildings after this many weeks; none after a game over. */
export const buildingsAt = (game: GameResult, week: number): number => game.weeks[week - 1]?.buildings ?? 0;

export function checkConditions(games: readonly GameResult[], weeks: number): Verdict[] {
  const of = (name: string) => games.filter((game) => game.strategy === name);
  const worth = (name: string) => median(of(name).map((game) => game.netWorthCents));
  const judge = (name: string, needs: readonly string[], check: () => [boolean, string]): Verdict => {
    const missing = needs.filter((strategy) => of(strategy).length === 0);
    if (missing.length > 0) return { name, pass: null, detail: `not played: ${missing.join(', ')}` };
    const [pass, detail] = check();
    return { name, pass, detail };
  };

  return [
    judge('1. Mixed beats the best rush by 15%', ['mixed', ...RUSHES], () => {
      const best = RUSHES.reduce((a, b) => (worth(b) > worth(a) ? b : a));
      const mixed = worth('mixed');
      const pass = mixed > 0 && mixed >= 1.15 * worth(best);
      const ratio = worth(best) > 0 ? `, ${(mixed / worth(best)).toFixed(2)} x` : '';
      return [pass, `mixed ${euros(mixed)}, best rush ${euros(worth(best))} (${best})${ratio}, needs 1.15 x`];
    }),
    judge('2. Solo levels off at 3 to 5 buildings', ['solo'], () => {
      const from = weeks - Math.ceil(weeks / 3) + 1;
      const line = Array.from({ length: weeks - from + 1 }, (_, i) => median(of('solo').map((game) => buildingsAt(game, from + i))));
      const pass = line.every((count) => count >= 3 && count <= 5) && Math.max(...line) - Math.min(...line) <= 1;
      const lost = of('solo').reduce((sum, game) => sum + game.buildingsLost, 0) / of('solo').length;
      return [pass, `median buildings in weeks ${from} to ${weeks}: ${line.join(' ')}, needs 3 to 5 and a change of at most 1; ${lost.toFixed(1)} buildings lost a game`];
    }),
    judge('3. Mixed hires first in weeks 3 to 6', ['mixed'], () => {
      const hires = of('mixed').map((game) => game.firstHireWeek ?? Infinity);
      const week = median(hires);
      const inside = hires.filter((hire) => hire >= 3 && hire <= 6).length / hires.length;
      return [week >= 3 && week <= 6, `median week ${week}, ${Math.round(inside * 100)}% of games in weeks 3 to 6`];
    }),
    judge('4. Fair prices beat 60% and 140%', [...FAIR_PRICES, ...EXTREME_PRICES], () => {
      const show = (names: readonly string[]) => names.map((name) => `${name} ${euros(worth(name))}`).join(', ');
      const pass = Math.min(...FAIR_PRICES.map(worth)) > Math.max(...EXTREME_PRICES.map(worth));
      return [pass, `${show(FAIR_PRICES)}; against ${show(EXTREME_PRICES)}`];
    }),
    judge('5. Under 20% of mixed games end early', ['mixed'], () => {
      const over = of('mixed').filter((game) => game.gameOverWeek !== null).length;
      const share = over / of('mixed').length;
      return [share < 0.2, `${over} of ${of('mixed').length} (${(share * 100).toFixed(1)}%)`];
    }),
  ];
}
