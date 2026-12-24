// How people get from one road tile to another.
import { TRAVEL, VEHICLES } from '../../config/balance.ts';
import type { Actor, Building, GameState, Route, Shop, Tile } from '../../contracts/types.ts';
import { toTicks } from '../../rules/time.ts';
import { roadDistance, roadPath } from '../../town/roads.ts';
import { lotById } from '../helpers.ts';

// Shops and buildings never move, and finding their lot means a search through the whole town.
const accesses = new WeakMap<Shop | Building, Tile>();

/** The road tile people stand on to use this shop or building. */
export function accessOf(state: GameState, place: Shop | Building): Tile {
  let access = accesses.get(place);
  if (!access) accesses.set(place, access = lotById(state, place.lotId).access);
  return access;
}

/** The access tile of every shop, in the order of state.shops. */
export function shopAccesses(state: GameState): Tile[] {
  return state.shops.map((shop) => accessOf(state, shop));
}

/** The access tile of the shop fewest road tiles from `from`, or null without shops. */
export function nearestShopAccess(state: GameState, from: Tile): Tile | null {
  let nearest: Tile | null = null;
  let shortest = Infinity;
  for (const access of shopAccesses(state)) {
    // The shop is `to`, so that its road search is shared.
    const distance = roadDistance(state.town, from, access);
    if (distance < shortest) [nearest, shortest] = [access, distance];
  }
  return nearest;
}

/**
 * The way from where the actor is to the road tile `target`. The player takes the road. A worker may
 * also walk to the nearest shop, teleport and walk on from the shop nearest the target, if that is
 * fewer tiles.
 */
export function routeTo(state: GameState, actor: Actor, target: Tile): Route {
  const { town } = state;
  const direct = roadPath(town, actor.pos, target)!;
  const byRoad: Route = { path: direct, teleportAfter: null, distance: direct.length - 1 };
  if (actor.id === state.player.id) return byRoad;

  const from = nearestShopAccess(state, actor.pos);
  const to = nearestShopAccess(state, target);
  if (!from || !to) return byRoad;
  if (roadDistance(town, actor.pos, from) + roadDistance(town, to, target) >= byRoad.distance) return byRoad;

  const first = roadPath(town, actor.pos, from)!;
  const second = roadPath(town, to, target)!;
  return {
    path: [...first, ...second],
    teleportAfter: first.length - 1,
    distance: first.length - 1 + second.length - 1,
  };
}

/** How long walking this many road tiles takes, with the company's vehicles. */
export function travelTicks(state: GameState, distance: number): number {
  const bonus = VEHICLES.levels
    .slice(0, state.vehicleLevel)
    .reduce((total, level) => total + level.speedBonus, 0);
  return toTicks(distance / (TRAVEL.tilesPerSecond * (1 + bonus)));
}
