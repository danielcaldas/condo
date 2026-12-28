import { describe, expect, it } from 'vitest';
import { checkConditions, netWorthCents, quantile } from './conditions.ts';
import type { GameResult, WeekRecord } from './results.ts';

const WEEKS = 30;

interface Made { worth?: number; buildings?: (week: number) => number; hire?: number | null; over?: number | null }

function game(strategy: string, seed: number, { worth = 0, buildings = () => 4, hire = 4, over = null }: Made): GameResult {
  const week = (number: number): WeekRecord => ({
    buildings: buildings(number), workers: 0, shops: 1, cashCents: 0, profitCents: 0, reputation: 50, meetings: 0, upset: 0, late: 0,
    playerTicks: { travel: 0, work: 0, other: 0 },
  });
  return {
    strategy, seed, netWorthCents: worth, cashCents: 0,
    weeks: Array.from({ length: over ?? WEEKS }, (_, i) => week(i + 1)),
    firstHireWeek: hire, gameOverWeek: over,
    meetings: { called: 0, won: 0, lost: 0 }, buildingsLost: 0, levelUps: [], brokenPromises: 0,
    proposals: { requested: 0, won: 0, refused: 0, expired: 0 },
    hires: 0, dismissals: 0, workersQuit: 0, upgrades: 0, shopsBought: 0, vehicleLevel: 0, rejected: 0,
  };
}

/** Results that pass everything: the changes replace what a strategy's games are like, seed by seed. */
function results(changes: Record<string, Made | ((seed: number) => Made)> = {}, seeds = 5): GameResult[] {
  const good: Record<string, Made> = {
    solo: { worth: 5_000 }, 'rush-cleaning': { worth: 9_000 }, 'rush-office': { worth: 10_000 }, 'rush-maintenance': { worth: 8_000 },
    mixed: { worth: 20_000 }, 'mixed-90': { worth: 19_000 }, 'mixed-110': { worth: 18_000 },
    'mixed-60': { worth: 3_000 }, 'mixed-80': { worth: 12_000 }, 'mixed-120': { worth: 12_000 }, 'mixed-140': { worth: 4_000 },
  };
  return Object.entries(good).flatMap(([name, usual]) => Array.from({ length: seeds }, (_, i) => {
    const change = changes[name];
    return game(name, i + 1, { ...usual, ...(typeof change === 'function' ? change(i + 1) : change) });
  }));
}

/** Which of the five pass, in order. */
const judged = (games: GameResult[]) => checkConditions(games, WEEKS).map(({ pass }) => pass);
const failing = (changes: Parameters<typeof results>[0], seeds?: number) =>
  judged(results(changes, seeds)).flatMap((pass, i) => (pass ? [] : [i + 1]));

describe('the five conditions', () => {
  it('pass for good results', () => {
    expect(judged(results())).toEqual([true, true, true, true, true]);
  });

  it('1: mixed needs 15% more than the best rush, whichever that is', () => {
    expect(failing({ 'rush-maintenance': { worth: 18_000 } })).toEqual([1]);
    expect(failing({ 'rush-cleaning': { worth: 17_391 } })).toEqual([]);
    expect(failing({ 'rush-cleaning': { worth: 17_392 } })).toEqual([1]);
    // Three rich games of five move the median, two do not.
    expect(failing({ 'rush-office': (seed) => ({ worth: seed <= 2 ? 900_000 : 10_000 }) })).toEqual([]);
    expect(failing({ 'rush-office': (seed) => ({ worth: seed <= 3 ? 900_000 : 10_000 }) })).toEqual([1]);
  });

  it('1: nothing at all beats nothing', () => {
    const none = { worth: 0 };
    const games = results({ mixed: none, 'rush-cleaning': none, 'rush-office': none, 'rush-maintenance': none });
    expect(judged(games)[0]).toBe(false);
  });

  it('2: solo stays from 3 to 5 in the last ten weeks', () => {
    expect(failing({ solo: { buildings: () => 3 } })).toEqual([]);
    expect(failing({ solo: { buildings: () => 5 } })).toEqual([]);
    expect(failing({ solo: { buildings: () => 2 } })).toEqual([2]);
    expect(failing({ solo: { buildings: () => 6 } })).toEqual([2]);
    // Before week 21 anything goes.
    expect(failing({ solo: { buildings: (week) => (week <= 20 ? 9 : 4) } })).toEqual([]);
    expect(failing({ solo: { buildings: (week) => (week === 21 ? 6 : 4) } })).toEqual([2]);
    expect(failing({ solo: { buildings: (week) => (week === 25 ? 2 : 4) } })).toEqual([2]);
  });

  it('2: solo does not go on growing or shrinking', () => {
    expect(failing({ solo: { buildings: (week) => (week < 26 ? 3 : 4) } })).toEqual([]);
    expect(failing({ solo: { buildings: (week) => (week < 24 ? 3 : week < 28 ? 4 : 5) } })).toEqual([2]);
    expect(failing({ solo: { buildings: (week) => (week < 24 ? 5 : week < 28 ? 4 : 3) } })).toEqual([2]);
  });

  it('2: solo does not go up and down', () => {
    expect(failing({ solo: { buildings: (week) => (week === 25 ? 5 : 3) } })).toEqual([2]);
    expect(failing({ solo: { buildings: (week) => (week % 2 ? 3 : 4) } })).toEqual([]);
  });

  it('2: a game that is over has no buildings', () => {
    expect(failing({ solo: (seed) => ({ over: seed <= 3 ? 10 : null }) })).toEqual([2]);
    expect(failing({ solo: (seed) => ({ over: seed <= 2 ? 10 : null }) })).toEqual([]);
  });

  it('3: the first hire is in weeks 3 to 6', () => {
    expect(failing({ mixed: { hire: 2 } })).toEqual([3]);
    expect(failing({ mixed: { hire: 3 } })).toEqual([]);
    expect(failing({ mixed: { hire: 6 } })).toEqual([]);
    expect(failing({ mixed: { hire: 7 } })).toEqual([3]);
    // Medians of 2.5 and 6.5 are outside.
    expect(failing({ mixed: (seed) => ({ hire: seed <= 2 ? 2 : 3 }) }, 4)).toEqual([3]);
    expect(failing({ mixed: (seed) => ({ hire: seed <= 2 ? 6 : 7 }) }, 4)).toEqual([3]);
  });

  it('3: never hiring counts as too late', () => {
    expect(failing({ mixed: (seed) => ({ hire: seed <= 2 ? null : 4 }) })).toEqual([]);
    expect(failing({ mixed: (seed) => ({ hire: seed <= 3 ? null : 4 }) })).toEqual([3]);
    expect(failing({ mixed: { hire: null } })).toEqual([3]);
  });

  it('4: every price within 10% beats both extremes', () => {
    for (const fair of ['mixed-90', 'mixed-110']) {
      expect(failing({ [fair]: { worth: 4_000 } })).toEqual([4]);
      expect(failing({ [fair]: { worth: 4_001 } })).toEqual([]);
    }
    expect(failing({ 'mixed-60': { worth: 18_000 } })).toEqual([4]);
    expect(failing({ 'mixed-140': { worth: 18_000 } })).toEqual([4]);
    // Neither within 10% nor an extreme.
    expect(failing({ 'mixed-120': { worth: 90_000 }, 'mixed-80': { worth: 90_000 } })).toEqual([]);
  });

  it('5: a fifth of the mixed games may not end early', () => {
    expect(failing({ mixed: (seed) => ({ over: seed <= 1 ? 9 : null }) }, 6)).toEqual([]);
    expect(failing({ mixed: (seed) => ({ over: seed <= 1 ? 9 : null }) }, 5)).toEqual([5]);
    expect(failing({ solo: (seed) => ({ over: seed <= 1 ? 9 : null }) }, 5)).toEqual([]);
  });

  it('are not judged without the games they need', () => {
    const without = (name: string) => judged(results().filter(({ strategy }) => strategy !== name));
    expect(without('rush-office')).toEqual([null, true, true, true, true]);
    expect(without('solo')).toEqual([true, null, true, true, true]);
    expect(without('mixed-140')).toEqual([true, true, true, null, true]);
    expect(without('mixed')).toEqual([null, true, null, null, null]);
  });
});

describe('net worth', () => {
  it('is the cash and 8 weeks of the average profit', () => {
    // (100 + 200 + 300 + 0) / 4 = 150, times 8 = 1,200.
    expect(netWorthCents({ phase: 'running', cashCents: 5_000, weeklyProfitCents: [100, 200, 300, 0] })).toBe(6_200);
    expect(netWorthCents({ phase: 'running', cashCents: 5_000, weeklyProfitCents: [100, 200] })).toBe(6_200);
    expect(netWorthCents({ phase: 'running', cashCents: 5_000, weeklyProfitCents: [] })).toBe(5_000);
  });

  it('never loses by the sale, but debts count', () => {
    expect(netWorthCents({ phase: 'running', cashCents: 5_000, weeklyProfitCents: [-900] })).toBe(5_000);
    expect(netWorthCents({ phase: 'running', cashCents: -700, weeklyProfitCents: [-900] })).toBe(-700);
  });

  it('is the cash alone after a game over, and not below zero', () => {
    expect(netWorthCents({ phase: 'gameOver', cashCents: -700, weeklyProfitCents: [500] })).toBe(0);
    expect(netWorthCents({ phase: 'gameOver', cashCents: 0, weeklyProfitCents: [500] })).toBe(0);
  });
});

describe('quantile', () => {
  it('works on unsorted lists, between entries and with infinity', () => {
    expect(quantile([9, 1, 5], 0.5)).toBe(5);
    expect(quantile([10, 2, 4, 1], 0.5)).toBe(3);
    expect(quantile([0, 10, 20, 30, 40], 0.25)).toBe(10);
    expect(quantile([3, Infinity, Infinity, Infinity], 0.5)).toBe(Infinity);
    expect(quantile([], 0.5)).toBeNaN();
  });
});
