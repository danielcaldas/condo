/**
 * Plays the balance bots and checks the five conditions of design spec section 14.
 *
 *   npm run sim                20 seeds, about a minute
 *   npm run sim:full           200 seeds: the one that counts
 *   npm run sim -- --help      the options
 *
 * Exit code 1 if a condition fails, 2 for wrong options or if the program itself fails.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { checkConditions } from './conditions.ts';
import { addSetting, applyOverrides, type Overrides } from './overrides.ts';
import { defaultThreads, playAll } from './pool.ts';
import { report, verdictLines } from './report.ts';
import { STRATEGIES, strategyByName } from './strategies.ts';

const HELP = `Options
  --seeds <n>             how many seeds (20)
  --first-seed <n>        the first of them (1)
  --weeks <n>             length of a game (30)
  --strategies <a,b>      ${STRATEGIES.map((strategy) => strategy.name).join(', ')}
  --threads <n>           all processor cores but one
  --set NAME.key=value    another balance number, e.g. PRICING.centsPerSecond=220; may be repeated
  --balance <file>        the same from a JSON file
  --json <file>           writes the raw results`;

function count(name: string, text: string): number {
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} needs a whole number from 1, not "${text}"`);
  return value;
}

function readOptions() {
  const { values } = parseArgs({
    options: {
      seeds: { type: 'string', default: '20' },
      'first-seed': { type: 'string', default: '1' },
      weeks: { type: 'string', default: '30' },
      strategies: { type: 'string' },
      threads: { type: 'string', default: String(defaultThreads()) },
      set: { type: 'string', multiple: true, default: [] },
      balance: { type: 'string' },
      json: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
  });
  const overrides: Overrides = values.balance ? JSON.parse(readFileSync(values.balance, 'utf8')) as Overrides : {};
  for (const setting of values.set) addSetting(overrides, setting);
  // Also here, so that a mistake shows before any game is played.
  applyOverrides(overrides);
  const strategies = values.strategies?.split(',').map((name) => strategyByName(name).name)
    ?? STRATEGIES.map((strategy) => strategy.name);
  return {
    help: values.help, json: values.json,
    run: {
      strategies, overrides, seeds: count('seeds', values.seeds),
      firstSeed: count('first-seed', values['first-seed']), weeks: count('weeks', values.weeks),
      threads: count('threads', values.threads),
    },
  };
}

let options;
try {
  options = readOptions();
} catch (error) {
  console.error(`${(error as Error).message}\n\n${HELP}`);
  process.exit(2);
}
if (options.help) {
  console.log(HELP);
  process.exit(0);
}

const { run, json } = options;
const started = performance.now();
const games = await playAll(run, (done, all) => {
  if (process.stderr.isTTY) process.stderr.write(`\r${done} of ${all} games `);
}).catch((error: unknown) => {
  console.error(error);
  process.exit(2);
});
if (process.stderr.isTTY) process.stderr.write('\r');
const verdicts = checkConditions(games, run.weeks);

console.log(`${run.seeds} seeds from ${run.firstSeed}, ${run.weeks} weeks, ${run.threads} threads, ${((performance.now() - started) / 1000).toFixed(0)} s`);
if (Object.keys(run.overrides).length > 0) console.log(`Changed: ${JSON.stringify(run.overrides)}`);
console.log(`\n${report(games, run.weeks)}\n\n${verdictLines(verdicts)}`);
if (json) writeFileSync(json, `${JSON.stringify({ run, verdicts, games })}\n`);
if (verdicts.some((verdict) => verdict.pass === false)) process.exitCode = 1;
