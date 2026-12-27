/** The game in a file, to carry to another device. A stand-in: nothing is written or read yet. */
import type { OtherGame, ProgressFiles } from '../contracts/view.ts';
import type { Saves } from './saves.ts';
import type { AppStore } from './store.ts';
import type { TutorialMemory } from './TutorialMemory.ts';

export function createProgressFiles(_parts: {
  store: AppStore; saves: Saves | null; tutorial: TutorialMemory | null;
  /** Saves now. */
  save(): void;
  /** Puts the other game in the place of this one, tutorial included, and saves it. */
  load(game: OtherGame): void;
}): ProgressFiles {
  return {
    exportGame() {},
    read: async () => ({ status: 'broken', problem: 'corrupt' }),
    open: () => false,
    previous: () => null,
  };
}
