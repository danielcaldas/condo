import type { Id, Lot, TownMap } from '../../contracts/types.ts';

export interface PlacedLot { lot: Lot; district: number }

/** Every lot of the open districts, with the number of its district. */
export function placedLots(town: TownMap): Map<Id, PlacedLot> {
  return new Map(town.districts.flatMap(
    ({ index, lots }) => lots.map((lot) => [lot.id, { lot, district: index }] as const),
  ));
}
