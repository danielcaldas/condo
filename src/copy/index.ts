/** All player-facing text. Each area adds its keys to its own file in pt-PT/. */
import { app } from './pt-PT/app.ts';
import { business } from './pt-PT/business.ts';
import { common } from './pt-PT/common.ts';
import { core } from './pt-PT/core.ts';
import { town } from './pt-PT/town.ts';
import { trouble } from './pt-PT/trouble.ts';
import { tutorial } from './pt-PT/tutorial.ts';
import { ui } from './pt-PT/ui.ts';

export const catalogues = { common, core, trouble, business, town, ui, tutorial, app };

const texts = { ...common, ...core, ...trouble, ...business, ...town, ...ui, ...tutorial, ...app };

export type CopyKey = keyof typeof texts;
export type CopyParams = Record<string, string | number>;

/** Replaces each `{name}` in the template with the parameter of that name. */
export function format(template: string, params: CopyParams): string {
  return template.replace(/\{([^{}]+)\}/g, (_, name: string) => {
    const value = Object.hasOwn(params, name) ? params[name] : undefined;
    if (value === undefined) throw new Error(`Missing copy parameter "${name}" in "${template}"`);
    return String(value);
  });
}

export function t(key: CopyKey, params: CopyParams = {}): string {
  if (!Object.hasOwn(texts, key)) throw new Error(`Unknown copy key "${key}"`);
  return format(texts[key], params);
}

const money = new Intl.NumberFormat('pt-PT', {
  style: 'currency',
  currency: 'EUR',
  // No minus sign on an amount that shows as zero.
  signDisplay: 'negative',
});

export function formatMoney(cents: number): string {
  return money.format(cents / 100);
}

/** The name at `index`; once the list is used up, repeats are numbered from 2. */
export function nameAt(list: readonly string[], index: number): string {
  const name = list[index % list.length];
  if (name === undefined || !Number.isInteger(index) || index < 0) {
    throw new Error(`No name at index ${index} of a list of ${list.length}`);
  }
  const round = Math.floor(index / list.length) + 1;
  return round === 1 ? name : `${name} ${round}`;
}
