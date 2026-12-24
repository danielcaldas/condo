/**
 * Other balance numbers for one run, without editing balance.ts:
 *   --set PRICING.centsPerSecond=220   (any number of times)
 *   --balance file.json                {"PRICING": {"centsPerSecond": 220}}
 * `HUMAN` stands for the bots' own limits in human.ts, to see how much a result depends on them.
 *
 * Only numbers, texts and switches that exist can be replaced, so that a typing mistake is an error
 * and not an experiment without effect.
 */
import * as balance from '../src/config/balance.ts';
import { HUMAN } from './human.ts';

export type Overrides = { [key: string]: number | string | boolean | Overrides };

type Table = Record<string, unknown>;
const isTable = (value: unknown): value is Table => typeof value === 'object' && value !== null;

function replaceIn(table: Table, changes: Overrides, path: string): void {
  for (const [key, value] of Object.entries(changes)) {
    const name = path ? `${path}.${key}` : key;
    if (!Object.hasOwn(table, key)) throw new Error(`Balance has no "${name}"`);
    const old = table[key];
    if (isTable(old) && isTable(value)) replaceIn(old, value, name);
    else if (isTable(old) || typeof old !== typeof value) throw new Error(`"${name}" is ${JSON.stringify(old)}, not like ${JSON.stringify(value)}`);
    else table[key] = value;
  }
}

/**
 * Changes the balance tables of this thread. Call it before the engine is loaded: some modules read
 * a number once, while they load.
 */
export function applyOverrides(changes: Overrides): void {
  replaceIn({ ...balance, HUMAN }, changes, '');
}

/** Adds "A.b.c=1" to the changes. */
export function addSetting(changes: Overrides, setting: string): void {
  const at = setting.indexOf('=');
  if (at < 1) throw new Error(`"${setting}" is not like NAME.key=value`);
  const keys = setting.slice(0, at).split('.');
  const text = setting.slice(at + 1);
  let value: number | string | boolean = text;
  if (text === 'true' || text === 'false') value = text === 'true';
  else if (text.trim() !== '' && Number.isFinite(Number(text))) value = Number(text);

  let table = changes;
  for (const key of keys.slice(0, -1)) {
    const next = table[key];
    table = isTable(next) ? next as Overrides : (table[key] = {});
  }
  table[keys.at(-1)!] = value;
}
