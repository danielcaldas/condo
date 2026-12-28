import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PRICING, SEVERITIES } from '../src/config/balance.ts';
import { HUMAN } from './human.ts';
import { addSetting, applyOverrides, type Overrides } from './overrides.ts';
import { playGame, realEngine } from './play.ts';
import { playAll, type Run } from './pool.ts';
import { report } from './report.ts';
import type { GameResult } from './results.ts';
import { strategyByName } from './strategies.ts';

const settings = (...list: string[]): Overrides => {
  const changes: Overrides = {};
  for (const setting of list) addSetting(changes, setting);
  return changes;
};

describe('other balance numbers', () => {
  it('are read from the command line', () => {
    expect(settings('PRICING.centsPerSecond=220', 'PRICING.sizeFactor.M=1.2', 'TRAITS.quick.neverAbsent=true', 'START.buildingSize=M'))
      .toEqual({
        PRICING: { centsPerSecond: 220, sizeFactor: { M: 1.2 } },
        TRAITS: { quick: { neverAbsent: true } },
        START: { buildingSize: 'M' },
      });
    expect(() => settings('PRICING.centsPerSecond')).toThrow('not like');
    expect(() => settings('=3')).toThrow('not like');
  });

  it('replace what is there and nothing else', () => {
    const before = structuredClone(PRICING);
    applyOverrides(settings('PRICING.sizeFactor.M=9', 'SEVERITIES.minor.dueDays=7', 'HUMAN.meetingSlip=0.5'));
    try {
      expect(PRICING).toEqual({ ...before, sizeFactor: { ...before.sizeFactor, M: 9 } });
      expect(SEVERITIES.minor.dueDays).toBe(7);
      expect(HUMAN.meetingSlip).toBe(0.5);
    } finally {
      applyOverrides(settings(`PRICING.sizeFactor.M=${before.sizeFactor.M}`, 'SEVERITIES.minor.dueDays=5', 'HUMAN.meetingSlip=0.1'));
    }
    expect(PRICING).toEqual(before);
  });

  it('must exist and be of the same kind', () => {
    expect(() => applyOverrides(settings('PRICING.centPerSecond=1'))).toThrow('no "PRICING.centPerSecond"');
    expect(() => applyOverrides(settings('PRICE.centsPerSecond=1'))).toThrow('no "PRICE"');
    expect(() => applyOverrides(settings('PRICING.sizeFactor=1'))).toThrow('PRICING.sizeFactor');
    expect(() => applyOverrides(settings('PRICING.centsPerSecond=lots'))).toThrow('PRICING.centsPerSecond');
    expect(() => applyOverrides(settings('PRICING.centsPerSecond.S=1'))).toThrow('PRICING.centsPerSecond');
  });
});

describe('games in threads', () => {
  const run: Run = { strategies: ['solo', 'mixed'], seeds: 2, firstSeed: 5, weeks: 2, threads: 3, overrides: {} };

  it('are those played here, in the order of the seeds', async () => {
    const engine = realEngine();
    const here = [5, 6].flatMap((seed) => ['solo', 'mixed'].map((name) => playGame(engine, strategyByName(name), seed, 2)));
    expect(await playAll(run)).toEqual(here);
  });

  it('use the other numbers, from the first tick on', async () => {
    const poor = await playAll({ ...run, strategies: ['solo'], overrides: settings('START.cashCents=1234500') });
    const usual = await playAll({ ...run, strategies: ['solo'] });
    expect(poor.map((game, i) => game.cashCents - usual[i]!.cashCents)).toEqual([1_184_500, 1_184_500]);
  });
});

describe('the report', () => {
  it('shows quartiles, and no profit for a company that is gone', () => {
    const usual = playGame(realEngine(), strategyByName('solo'), 1, 1);
    const games = [1, 2, 3, 4, 5].map((n): GameResult => ({
      ...usual, netWorthCents: n * 100_000, weeks: usual.weeks.map((week) => ({ ...week, profitCents: 7_700 })),
    }));
    const row = (list: GameResult[]) => report(list, 1).split('\n').find((line) => line.startsWith('solo'))!.split(/ {2,}/);
    // Name, games, lower quarter, median, upper quarter, cash, profit.
    expect(row(games).slice(1, 5)).toEqual(['5', '2,000', '3,000', '4,000']);
    expect(row(games)[6]).toBe('77');
    expect(row(games.map((game) => ({ ...game, gameOverWeek: 1 }))).slice(6, 8)).toEqual(['0', '100%']);
  });
});

describe('the levels of the player', () => {
  const played = playGame(realEngine(), strategyByName('solo'), 1, 2);

  // Two cleanings of 7 s in the first week are past the 12 points of level 2.
  it('are written down with their week', () => {
    expect(played.levelUps).toContainEqual({ department: 'cleaning', level: 2, week: 1 });
  });

  it('are shown as the median week, with how full the first two weeks are', () => {
    const week = (travel: number, work: number, other: number) => (
      { ...played.weeks[0]!, playerTicks: { travel, work, other } }
    );
    const games = ([
      [{ department: 'cleaning', level: 2, week: 1 }, { department: 'office', level: 3, week: 4 }],
      [{ department: 'cleaning', level: 2, week: 2 }, { department: 'office', level: 2, week: 3 }],
      [{ department: 'cleaning', level: 2, week: 5 }],
    ] as GameResult['levelUps'][]).map((levelUps): GameResult => (
      { ...played, levelUps, weeks: [week(300, 600, 1_200), week(0, 525, 1_575)] }
    ));
    const lines = report(games, 2).split('\n').map((line) => line.split(/ {2,}/));
    const row = (name: string) => lines.find(([first]) => first === name)!.slice(1);
    // Level 3 jumps over 2, so it counts for both. A game that never got there counts as the latest.
    expect(row('solo cleaning')).toEqual(['week 2 (100%)', 'never (0%)', 'never (0%)', 'never (0%)']);
    expect(row('solo office')).toEqual(['week 4 (67%)', 'never (33%)', 'never (0%)', 'never (0%)']);
    // Busy 900 and then 525 of 2,100 ticks. Two games of three have level 2 in one of the two by week 2.
    const opening = lines.slice(lines.findIndex(([first]) => first === 'The first two weeks') + 1);
    expect(opening[0]).toEqual(['solo', '43%', '25%', '67%']);
  });
});

describe('the command', () => {
  let folder = '';
  beforeAll(() => { folder = mkdtempSync(join(tmpdir(), 'condo-sim-')); });
  afterAll(() => rmSync(folder, { recursive: true }));

  const sim = (...options: string[]) => spawnSync(
    process.execPath, [fileURLToPath(new URL('./main.ts', import.meta.url)), '--threads', '1', ...options], { encoding: 'utf8' },
  );

  it('ends with 1 and says why when a condition fails, and writes the games down', () => {
    const file = join(folder, 'games.json');
    // Nobody has 3 buildings after a day-one start and one week without a request.
    const { status, stdout } = sim('--seeds', '2', '--weeks', '1', '--strategies', 'solo', '--set', 'PROPOSALS.maxOpen=0', '--json', file, '--first-seed', '31');
    expect(stdout).toMatch(/FAIL {2}2\. Solo levels off.*weeks 1 to 1: 1,/);
    expect(stdout).toMatch(/SKIP {2}1\. .*not played: mixed/);
    expect(status).toBe(1);
    const raw = JSON.parse(readFileSync(file, 'utf8')) as { games: GameResult[]; run: Run };
    expect(raw.games.map(({ strategy, seed }) => [strategy, seed])).toEqual([['solo', 31], ['solo', 32]]);
    expect(raw.run.overrides).toEqual({ PROPOSALS: { maxOpen: 0 } });
  });

  it('ends with 0 when none fails', () => {
    const file = join(folder, 'balance.json');
    writeFileSync(file, '{"HIRING": {"baseWageCents": 7000}}');
    const { status, stdout } = sim('--seeds', '1', '--weeks', '1', '--strategies', 'mixed-80,mixed-120', '--balance', file);
    expect(stdout).toContain('Changed: {"HIRING":{"baseWageCents":7000}}');
    expect(stdout).not.toMatch(/FAIL|PASS/);
    expect(status).toBe(0);
  });

  it('ends with 2 when a game breaks down, not as if a condition had failed', () => {
    const { status, stderr } = sim('--seeds', '1', '--weeks', '1', '--strategies', 'solo', '--set', 'START.buildingSize=X');
    expect(status).toBe(2);
    expect(stderr).toContain('Error');
  });

  it.each([['--seeds', 'many'], ['--first-seed', '0'], ['--strategies', 'rush-everything'], ['--set', 'PRICING.nothing=1'], ['--speed', '3']])(
    'ends with 2 for %s %s', (...options) => {
      const { status, stderr } = sim(...options);
      expect(status).toBe(2);
      expect(stderr).toContain('--strategies <a,b>');
    }, 30_000,
  );
});
