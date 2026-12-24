// Notices what changed in the town between two frames. The engine changes its state in place, so
// looking for new arrays or objects is not enough; ids are compared instead.
import type { GameState } from '../../contracts/types.ts';

export interface TownChange {
  /** It is another town: the first one seen, or that of a new company. */
  town: boolean;
  /** The open districts are others. Also true whenever `town` is. */
  land: boolean;
  /** What stands on the lots is different. Also true whenever `land` is. */
  lots: boolean;
}

export function watchTown(): (state: Pick<GameState, 'town' | 'buildings' | 'shops'>) => TownChange {
  let seed: number | null = null;
  const districts: string[] = [];
  const lots: string[] = [];
  /** Remembers `values` and says whether they differ from before. Four texts per building, a few hundred in all. */
  const differs = (seen: string[], count: number, value: (i: number) => string): boolean => {
    let changed = seen.length !== count;
    seen.length = count;
    for (let i = 0; i < count; i += 1) {
      const now = value(i);
      if (seen[i] === now) continue;
      seen[i] = now;
      changed = true;
    }
    return changed;
  };
  return ({ town, buildings, shops }) => {
    const other = town.seed !== seed;
    seed = town.seed;
    const land = differs(districts, town.districts.length, (i) => `${town.districts[i]!.index}`) || other;
    const onLots = differs(lots, buildings.length * 3 + shops.length, (i) => {
      const building = buildings[Math.floor(i / 3)];
      if (!building) return shops[i - buildings.length * 3]!.lotId;
      return [building.id, building.lotId, building.size][i % 3]!;
    });
    return { town: other, land, lots: onLots || land };
  };
}
