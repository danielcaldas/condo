/** The results as text. */
import { SKILLS } from '../src/config/balance.ts';
import { DEPARTMENTS } from '../src/engine/business/departments.ts';
import { buildingsAt, median, quantile, type Verdict } from './conditions.ts';
import type { GameResult } from './results.ts';

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
const euros = (cents: number): string => Math.round(cents / 100).toLocaleString('en-GB');
const short = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(1));

function table(head: string[], rows: string[][]): string {
  const widths = head.map((cell, i) => Math.max(cell.length, ...rows.map((row) => row[i]!.length)));
  return [head, ...rows]
    .map((row) => row.map((cell, i) => (i === 0 ? cell.padEnd(widths[i]!) : cell.padStart(widths[i]!))).join('  '))
    .join('\n');
}

/** The first week, every fifth and the last. */
function weeksShown(weeks: number): number[] {
  return Array.from({ length: weeks }, (_, i) => i + 1).filter((week) => week === 1 || week % 5 === 0 || week === weeks);
}

function groups(games: readonly GameResult[]): [string, GameResult[]][] {
  const byName = new Map<string, GameResult[]>();
  for (const game of games) byName.set(game.strategy, [...(byName.get(game.strategy) ?? []), game]);
  return [...byName];
}

/** The strategies whose player is worth following: one alone, and one with a team. */
const LEARNERS = ['solo', 'mixed'];

/** When the player got to each level, and how full the first two weeks are, which is when it is slowest. */
function learning(all: [string, GameResult[]][]): string[] {
  const followed = all.filter(([name]) => LEARNERS.includes(name));
  if (followed.length === 0) return [];
  /** The first week with this level or a higher one; Infinity for never. */
  const weekOf = (game: GameResult, departments: readonly string[], level: number) =>
    game.levelUps.find((up) => departments.includes(up.department) && up.level >= level)?.week ?? Infinity;
  const percent = (share: number) => `${Math.round(100 * share)}%`;
  const levels = Array.from({ length: SKILLS.maxLevel - 1 }, (_, i) => i + 2);
  const reached = table(
    ['Level of the player', ...levels.map(String)],
    followed.flatMap(([name, list]) => DEPARTMENTS.map((department) => [`${name} ${department}`, ...levels.map((level) => {
      const weeks = list.map((game) => weekOf(game, [department], level));
      const middle = median(weeks);
      const share = percent(weeks.filter(Number.isFinite).length / list.length);
      return `${Number.isFinite(middle) ? `week ${short(middle)}` : 'never'} (${share})`;
    })])),
  );
  const opening = table(
    ['The first two weeks', 'busy week 1', 'busy week 2', 'cleaning or office 2 by week 2'],
    followed.map(([name, list]) => [name, ...[0, 1].map((i) => {
      const ticks = list.flatMap((game) => game.weeks[i]?.playerTicks ?? []);
      const sum = (value: (week: typeof ticks[number]) => number) => ticks.reduce((total, week) => total + value(week), 0);
      const all = sum(({ travel, work, other }) => travel + work + other);
      return all === 0 ? '-' : percent(sum(({ travel, work }) => travel + work) / all);
    }), percent(list.filter((game) => weekOf(game, ['cleaning', 'office'], 2) <= 2).length / list.length)]),
  );
  return [reached, opening];
}

/** Medians, unless the title says otherwise. */
export function report(games: readonly GameResult[], weeks: number): string {
  const all = groups(games);
  const last = (game: GameResult) => game.weeks.at(-1);

  const money = table(
    ['Net worth, EUR', 'games', 'lower quarter', 'median', 'upper quarter', 'cash', 'profit/week', 'game over', 'staff quit'],
    all.map(([name, list]) => {
      const worth = list.map((game) => game.netWorthCents);
      const over = list.filter((game) => game.gameOverWeek !== null).length;
      return [name, String(list.length), ...[0.25, 0.5, 0.75].map((share) => euros(quantile(worth, share))),
        euros(median(list.map((game) => game.cashCents))),
        euros(median(list.map((game) => (game.gameOverWeek === null ? last(game)!.profitCents : 0)))),
        `${short(100 * over / list.length)}%`,
        `${short(100 * list.filter((game) => game.workersQuit > 0).length / list.length)}%`];
    }),
  );

  const shown = weeksShown(weeks);
  const growth = table(
    ['Buildings after week', ...shown.map(String), 'most', 'first hire', 'never hired', 'workers', 'reputation'],
    all.map(([name, list]) => {
      const hired = list.map((game) => game.firstHireWeek ?? Infinity);
      const first = median(hired);
      return [name, ...shown.map((week) => short(median(list.map((game) => buildingsAt(game, week))))),
        short(median(list.map((game) => Math.max(0, ...game.weeks.map((week) => week.buildings))))),
        Number.isFinite(first) ? `week ${short(first)}` : 'never',
        `${short(100 * hired.filter((week) => week === Infinity).length / list.length)}%`,
        short(median(list.map((game) => last(game)?.workers ?? 0))),
        short(median(list.map((game) => last(game)?.reputation ?? 0)))];
    }),
  );

  const average = (list: GameResult[], value: (game: GameResult) => number) => mean(list.map(value)).toFixed(1);
  const trouble = table(
    ['Average per game', 'meetings', 'won', 'lost', 'buildings lost', 'broken promises', 'requests', 'accepted', 'refused',
      'expired', 'hires', 'upgrades', 'shops', 'vehicles', 'player travels', 'works', 'pauses'],
    all.map(([name, list]) => {
      const ticks = list.flatMap((game) => game.weeks.map((week) => week.playerTicks));
      const spent = (kind: 'travel' | 'work' | 'other') => ticks.reduce((sum, week) => sum + week[kind], 0);
      const total = spent('travel') + spent('work') + spent('other');
      const share = (kind: 'travel' | 'work' | 'other') => `${Math.round(100 * spent(kind) / total)}%`;
      return [name, average(list, (g) => g.meetings.called), average(list, (g) => g.meetings.won),
        average(list, (g) => g.meetings.lost), average(list, (g) => g.buildingsLost), average(list, (g) => g.brokenPromises),
        average(list, (g) => g.proposals.requested), average(list, (g) => g.proposals.won),
        average(list, (g) => g.proposals.refused), average(list, (g) => g.proposals.expired),
        average(list, (g) => g.hires), average(list, (g) => g.upgrades), average(list, (g) => g.shopsBought),
        average(list, (g) => g.vehicleLevel), share('travel'), share('work'), share('other')];
    }),
  );
  // What the weeks up to each one shown were like. Averages: in a calm company the median is zero.
  const periods = shown.slice(1).map((to, i) => [shown[i]! + 1, to] as const);
  const pressure = table(
    ['Average in weeks', ...periods.flatMap(([from, to]) => [`${from}-${to}`, 'upset', 'late', 'cash'])],
    all.map(([name, list]) => [name, ...periods.flatMap(([from, to]) => {
      const weeksIn = list.flatMap((game) => game.weeks.slice(from - 1, to));
      if (weeksIn.length === 0) return ['-', '-', '-', '-'];
      const buildings = mean(weeksIn.map((week) => week.buildings));
      return [`${mean(weeksIn.map((week) => week.meetings)).toFixed(2)} met`,
        `${(100 * mean(weeksIn.map((week) => week.upset)) / Math.max(1, buildings)).toFixed(0)}%`,
        mean(weeksIn.map((week) => week.late)).toFixed(1), euros(median(weeksIn.map((week) => week.cashCents)))];
    })]),
  );
  return [money, growth, trouble, pressure, ...learning(all)].join('\n\n');
}

export function verdictLines(verdicts: readonly Verdict[]): string {
  const word = ({ pass }: Verdict) => (pass === null ? 'SKIP' : pass ? 'PASS' : 'FAIL');
  return verdicts.map((verdict) => `${word(verdict)}  ${verdict.name}: ${verdict.detail}`).join('\n');
}
