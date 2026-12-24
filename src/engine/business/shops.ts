/** Shops and company vehicles. */
import { VEHICLES } from '../../config/balance.ts';
import type { Command, CommandResult, Ctx } from '../../contracts/api.ts';
import type { GameState, Id, Lot } from '../../contracts/types.ts';
import { nextShopCents } from '../../rules/money.ts';
import { isLotFree, newId } from '../helpers.ts';
import { OK, rejected } from './result.ts';

/** The lot and its district, or undefined for a lot that is not in an open district. */
function findLot(state: GameState, lotId: Id): { lot: Lot; district: number } | undefined {
  for (const district of state.town.districts) {
    const lot = district.lots.find(({ id }) => id === lotId);
    if (lot) return { lot, district: district.index };
  }
  return undefined;
}

function addShop(state: GameState, lotId: Id): void {
  state.shops.push({ id: newId(state, 'shop'), lotId });
}

/** The first shop is free, in the first district. It starts the game. */
function chooseFirstShop(state: GameState, lotId: Id): CommandResult {
  const found = findLot(state, lotId);
  if (!found) return rejected('notFound');
  if (found.lot.kind !== 'shop' || found.district !== 0) return rejected('invalidValue');
  if (!isLotFree(state, lotId)) return rejected('lotTaken');
  addShop(state, lotId);
  state.player.pos = { ...found.lot.access };
  state.phase = 'running';
  return OK;
}

function buyShop(state: GameState, lotId: Id): CommandResult {
  const found = findLot(state, lotId);
  if (!found) return rejected('notFound');
  if (found.lot.kind !== 'shop') return rejected('invalidValue');
  if (!isLotFree(state, lotId)) return rejected('lotTaken');
  const cost = nextShopCents(state.shops.length);
  if (state.cashCents < cost) return rejected('notEnoughCash');
  state.cashCents -= cost;
  addShop(state, lotId);
  return OK;
}

function upgradeVehicles(state: GameState): CommandResult {
  const step = VEHICLES.levels[state.vehicleLevel];
  if (!step) return rejected('maxLevel');
  if (state.cashCents < step.costCents) return rejected('notEnoughCash');
  state.cashCents -= step.costCents;
  state.vehicleLevel += 1;
  return OK;
}

export function shopCommand({ state }: Ctx, command: Command): CommandResult | undefined {
  switch (command.type) {
    case 'chooseFirstShop': return chooseFirstShop(state, command.lotId);
    case 'buyShop': return buyShop(state, command.lotId);
    case 'upgradeVehicles': return upgradeVehicles(state);
    default: return undefined;
  }
}
