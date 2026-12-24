import { useRef } from 'react';
import type { Actor, GameState, Task } from '../../contracts/types.ts';
import { routeMeasure, travelTicks } from '../../engine/core/routes.ts';
import { tileOf } from '../../engine/helpers.ts';

/**
 * How many ticks someone needs to get to a task from where they are now. A trip is only worked out
 * again when its start, the shops or the vehicles change, so ask freely for what is on screen.
 */
export function useTravel(state: GameState): (actor: Actor, task: Task) => number {
  const known = useRef({ world: '', trips: new Map<string, number>() });
  const world = [state.seed, state.town.districts.length, state.shops.length, state.vehicleLevel].join();
  if (known.current.world !== world) known.current = { world, trips: new Map() };
  const { trips } = known.current;
  let measure: ReturnType<typeof routeMeasure> | undefined;
  return (actor, task) => {
    const from = tileOf(actor);
    // Workers jump between shops and the player does not.
    const teleports = actor.id !== state.player.id;
    const key = `${teleports} ${from.x},${from.y} ${task.place === 'shop' ? '' : task.buildingId}`;
    let ticks = trips.get(key);
    if (ticks === undefined) {
      measure ??= routeMeasure(state);
      trips.set(key, ticks = travelTicks(state, measure(from, teleports)(task)));
    }
    return ticks;
  };
}
