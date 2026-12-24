/** Where the next shop would help: a few free lots, with how much closer each brings the buildings. */
import { TIME } from '../../config/balance.ts';
import type { GameState, Id, Tile } from '../../contracts/types.ts';
import { travelTicks } from '../../engine/core/routes.ts';
import { distanceToNearestShop, isLotFree, lotById } from '../../engine/helpers.ts';
import { roadDistance } from '../../town/roads.ts';
import { placedLots } from './shops.town.ts';

/** Road distances need one search per lot, so only these many are measured. */
const MEASURED = 4;

export interface Choice {
  lotId: Id; district: number; tile: Tile;
  /** Average walk from a building to its nearest shop, in seconds, with this shop. */
  seconds: number;
  /** Buildings that would be nearer to a shop than now. */
  closer: number;
}

const straight = (a: Tile, b: Tile) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function shopChoices(state: GameState): { now: number; choices: Choice[] } {
  const lots = placedLots(state.town);
  const homes = state.buildings.map((building) => ({
    access: lotById(state, building.lotId).access, tiles: distanceToNearestShop(state, building.lotId),
  }));
  const shops = state.shops.map((shop) => lotById(state, shop.lotId).access);
  // Straight across the blocks is a cheap guess at which lots are worth measuring.
  const near = homes.map(({ access }) => Math.min(...shops.map((shop) => straight(access, shop))));
  const guess = (from: Tile) =>
    homes.reduce((sum, { access }, i) => sum + Math.max(0, near[i]! - straight(access, from)), 0);
  const seconds = (total: number) => travelTicks(state, total / Math.max(1, homes.length)) / TIME.ticksPerSecond;

  const choices = [...lots.values()]
    .filter(({ lot }) => lot.kind === 'shop' && isLotFree(state, lot.id))
    .map((placed) => ({ ...placed, guess: guess(placed.lot.access) }))
    .sort((a, b) => b.guess - a.guess)
    .slice(0, MEASURED)
    .map(({ lot, district }) => {
      let total = 0;
      let closer = 0;
      for (const { access, tiles } of homes) {
        // The lot is `to`: one road search serves every building.
        const via = roadDistance(state.town, access, lot.access);
        total += Math.min(tiles, via);
        closer += Number(via < tiles);
      }
      return { lotId: lot.id, district, tile: lot.tile, seconds: seconds(total), closer, total };
    })
    // Best first; the guess may have had them in another order.
    .sort((a, b) => a.total - b.total);
  return { now: seconds(homes.reduce((sum, { tiles }) => sum + tiles, 0)), choices };
}
