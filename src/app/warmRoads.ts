/**
 * The first search for the way to a place is slow and later ones are free, until a district opens and
 * all are forgotten. Many first searches in one step would show, so this does them ahead, a few per frame.
 */
import type { GameState, Tile } from '../contracts/types.ts';
import { lotById } from '../engine/helpers.ts';
import { roadDistance } from '../town/roads.ts';

/** Call the result once per frame. It searches for up to `budgetMs`, and at least one place. */
export function createRoadWarmer(budgetMs = 3): (state: GameState) => void {
  let town: GameState['town'] | null = null;
  let districts = 0;
  let waiting: Tile[] = [];

  return (state) => {
    if (state.town !== town || state.town.districts.length !== districts) {
      town = state.town;
      districts = town.districts.length;
      // Shops last, to be taken first: most walks start, end or pass there.
      waiting = [...state.buildings, ...state.shops].map(({ lotId }) => lotById(state, lotId).access);
    }
    if (waiting.length === 0) return;
    const end = performance.now() + budgetMs;
    do {
      const place = waiting.pop()!;
      roadDistance(town, place, place);
    } while (waiting.length > 0 && performance.now() < end);
  };
}
