import { expect, it } from 'vitest';
import { generateDistrict } from '../town/generator.ts';
import { firstShopLots } from './shops.ts';

it('offers three shop lots of the first district for the first shop, in the order of the town', () => {
  const districts = [generateDistrict(7, 0), generateDistrict(7, 1)];
  const { lots } = districts[0]!;
  const extra = { ...lots.find(({ kind }) => kind === 'shop')!, id: 'one-more' };
  const offered = firstShopLots({ seed: 7, districts: [{ ...districts[0]!, lots: [...lots, extra] }, districts[1]!] });
  expect(offered).toEqual(lots.filter(({ kind }) => kind === 'shop'));
  expect(offered).toHaveLength(3);
});
