/** The game in a file, to carry to another device, and the swap of one game for another. */
import { TIME } from '../config/balance.ts';
import type { OtherGame, ProgressFiles } from '../contracts/view.ts';
import { dayOf } from '../rules/time.ts';
import { packGame, SAVE_KEY, type Saves, unpackGame } from './saves.ts';
import type { AppStore } from './store.ts';
import type { TutorialMemory } from './TutorialMemory.ts';

const MOST_BYTES = 20 * 1024 * 1024;

/** Why no other game can be opened here. */
export type NoOpening = 'sample' | 'otherTab';

/** What the app has beyond the contract, for the window that offers it. */
export interface AppProgressFiles extends ProgressFiles {
  whyNotOpen(): NoOpening | null;
}

export function createProgressFiles({ store, saves, tutorial, load }: {
  store: AppStore; saves: Saves | null; tutorial: TutorialMemory | null;
  /** Saves now. */
  save(): void;
  /** Puts the other game in the place of this one, tutorial included, and saves it. */
  load(game: OtherGame): void;
}): AppProgressFiles {
  // The sign that autosave gives way to. It is never taken back: only a reload brings that tab's game here.
  let otherTab = false;
  window.addEventListener('storage', ({ key, newValue }) => {
    if (key === SAVE_KEY && newValue !== null) otherTab = true;
  });
  // The app keeps no saves for a sample game.
  const whyNotOpen = (): NoOpening | null => (!saves ? 'sample' : otherTab ? 'otherTab' : null);
  /** The game being played, with what the player has just asked for done. */
  function current(): OtherGame {
    store.flush();
    return { state: store.getState(), learnt: tutorial?.load() ?? null };
  }

  return {
    whyNotOpen,
    exportGame() {
      const game = current();
      const week = Math.floor(dayOf(game.state.tick) / TIME.daysPerWeek) + 1;
      const url = URL.createObjectURL(new Blob([packGame(game)], { type: 'application/json' }));
      const link = Object.assign(document.createElement('a'), { href: url, download: `condo-semana-${week}.json` });
      link.click();
      // Not at once: some browsers only fetch it after the click has returned.
      setTimeout(() => URL.revokeObjectURL(url));
    },
    async read(file) {
      if (file.size > MOST_BYTES) return { status: 'broken', problem: 'corrupt' };
      try {
        return unpackGame(await file.text());
      } catch {
        return { status: 'broken', problem: 'corrupt' };
      }
    },
    open(game) {
      if (!saves || whyNotOpen()) return false;
      const kept = current();
      // A broken engine leaves a state that cannot be trusted, so the last good save stays.
      if (store.getCrash() || !saves.replace?.(kept, game.state)) return false;
      load(game);
      return true;
    },
    previous: () => saves?.previous?.() ?? null,
  };
}
