import type { FC } from 'react';
import type { GameState } from '../../contracts/types.ts';
import type { CopyKey } from '../../copy/index.ts';
import type { IconName } from '../clay/index.ts';

export type WindowId = 'building' | 'buildings' | 'inbox' | 'workers' | 'jobs' | 'proposals' | 'finances' | 'shops' | 'player';

/** What a window file exports. The frame does the rest: title bar, moving, focus and closing. */
export interface WindowDef {
  id: WindowId;
  title: CopyKey;
  /** For a title that depends on the game. `title` is still the name in the computer. */
  Title?: FC;
  icon: IconName;
  /** Colour of the roof over the window. */
  roof: 'terracotta' | 'blue' | 'teal' | 'green' | 'plum';
  width: number;
  /** The most it grows to; the content scrolls after that. */
  height: number;
  /** Where it first opens, as a share of the free space: 0 is left or top, 1 is right or bottom. */
  start: { x: number; y: number };
  /** A number shown on its icon in the computer. Runs on every change, so keep it a simple count. */
  count?: (state: GameState) => number;
  Content: FC;
}
