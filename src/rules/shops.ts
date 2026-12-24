/** The first shop is free, but only on one of these. */
import { SHOPS } from '../config/balance.ts';
import type { Lot, TownMap } from '../contracts/types.ts';

/** The lots offered for the first shop, in the order they are numbered. */
export function firstShopLots({ districts }: TownMap): Lot[] {
  return districts[0]!.lots.filter(({ kind }) => kind === 'shop').slice(0, SHOPS.firstShopChoices);
}
