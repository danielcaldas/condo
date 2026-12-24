/** Keeps what matters on the map in sight at the start: the lots to choose from, then the shop and the first building. */
import { useEffect, useSyncExternalStore } from 'react';
import { SHOPS } from '../config/balance.ts';
import type { GameState, Tile } from '../contracts/types.ts';
import type { GameStore } from '../contracts/view.ts';
import { lotById } from '../engine/helpers.ts';
import { freeMap } from './screen.ts';
import type { TownMapHolder } from './townMap.ts';

/** The lots offered for the first shop, and the building it is for. */
function placesOf({ town, buildings }: GameState): Tile[] {
  const { lots } = town.districts[0]!;
  const home = lots.find(({ id }) => id === buildings[0]?.lotId);
  return [...lots.filter(({ kind }) => kind === 'shop').slice(0, SHOPS.firstShopChoices), ...(home ? [home] : [])].map(({ tile }) => tile);
}

export function frameLots(state: GameState, map: Pick<TownMapHolder, 'frame'>): void {
  map.frame(placesOf(state), freeMap());
}

/** Render it after everything that lies over the map: it measures them. */
export function FirstLots({ store, map }: { store: GameStore; map: Pick<TownMapHolder, 'frame'> }) {
  const choosing = useSyncExternalStore(store.subscribe, () => {
    const { phase, seed } = store.getState();
    return phase === 'choosingShop' ? seed : null;
  });

  useEffect(() => {
    if (choosing === null) return undefined;
    const show = () => frameLots(store.getState(), map);
    show();
    window.addEventListener('resize', show);
    return () => {
      window.removeEventListener('resize', show);
      const state = store.getState();
      const [shop] = state.shops;
      const [home] = state.buildings;
      if (state.phase === 'running' && shop && home) map.frame([shop, home].map(({ lotId }) => lotById(state, lotId).tile), freeMap());
    };
  }, [choosing, store, map]);
  return null;
}
