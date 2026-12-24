import type { FC } from 'react';
import type { Tile } from '../contracts/types.ts';
import type { GameStore } from '../contracts/view.ts';

/** The first building, step by step. Task 7.3 fills this in. It is drawn over the windows. */
export const Tutorial: FC<{ store: GameStore; focusOn(tile: Tile): void }> = () => null;
