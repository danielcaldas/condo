import { useRef } from 'react';
import type { Actor, GameState, Task } from '../../contracts/types.ts';
import { accessOf, nearestShopAccess, travelTicks } from '../../engine/core/routes.ts';
import { tileOf } from '../../engine/helpers.ts';
import { roadDistance } from '../../town/roads.ts';

/** The tiles `routeTo` of the engine would walk, without working out the path. */
function tilesTo(state: GameState, actor: Actor, task: Task): number {
  const { town } = state;
  const from = tileOf(actor);
  const toShop = () => roadDistance(town, from, nearestShopAccess(state, from)!);
  if (task.place === 'shop') return toShop();
  const site = accessOf(state, state.buildings.find(({ id }) => id === task.buildingId)!);
  const byRoad = roadDistance(town, from, site);
  if (actor.id === state.player.id) return byRoad;
  return Math.min(byRoad, toShop() + roadDistance(town, site, nearestShopAccess(state, site)!));
}

/**
 * How many ticks someone needs to get to a task from where they are now. A trip is only worked out
 * again when its start, the shops or the vehicles change, so ask freely for what is on screen.
 */
export function useTravel(state: GameState): (actor: Actor, task: Task) => number {
  const known = useRef({ world: '', trips: new Map<string, number>() });
  const world = [state.seed, state.town.districts.length, state.shops.length, state.vehicleLevel].join();
  if (known.current.world !== world) known.current = { world, trips: new Map() };
  const { trips } = known.current;
  return (actor, task) => {
    const { x, y } = tileOf(actor);
    // Workers jump between shops and the player does not.
    const key = `${actor.id === state.player.id} ${x},${y} ${task.place === 'shop' ? '' : task.buildingId}`;
    let ticks = trips.get(key);
    if (ticks === undefined) trips.set(key, ticks = travelTicks(state, tilesTo(state, actor, task)));
    return ticks;
  };
}
