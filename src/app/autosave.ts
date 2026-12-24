/** When the game is saved: at each new day, when the tab is hidden and when the page goes away. */
import type { AppStore } from './store.ts';
import { SAVE_KEY, type Saves } from './saves.ts';

export interface Autosave {
  /** Saves now, unless nothing changed since the last time. */
  save(): void;
  stop(): void;
}

/** Saving fails, or another tab saved a game of its own over this one. */
export type SaveTrouble = 'unsaved' | 'otherTab';

/** `isSaved` when the store holds what was just loaded. `onTrouble` is told of each trouble once. */
export function startAutosave(
  store: AppStore, saves: Saves, isSaved: boolean, onTrouble: (trouble: SaveTrouble) => void,
): Autosave {
  // A tab that was only looked at must not write over what another one saved later.
  let savedVersion = isSaved ? store.getVersion() : null;
  const known = new Set<SaveTrouble>();

  function report(trouble: SaveTrouble): void {
    if (known.has(trouble)) return;
    known.add(trouble);
    onTrouble(trouble);
  }

  function save(): void {
    // Two tabs would undo each other's game for ever, so the first to hear of the other gives way.
    if (known.has('otherTab')) return;
    if (store.getVersion() === savedVersion || store.getCrash()) return;
    savedVersion = store.getVersion();
    if (!saves.write(store.getState())) report('unsaved');
  }
  function leave(): void {
    // What the player did last must not be lost for want of one more step.
    store.flush();
    save();
  }
  /** Only other tabs cause this event. */
  function onStorage({ key, newValue }: StorageEvent): void {
    if (key === SAVE_KEY && newValue !== null) report('otherTab');
  }
  function onVisibility(): void {
    if (document.hidden) leave();
  }

  const stopEvents = store.onEvents((events) => {
    if (events.some(({ type }) => type === 'dayStarted')) save();
  });
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', leave);
  window.addEventListener('storage', onStorage);
  save();
  return {
    save,
    stop() {
      stopEvents();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('storage', onStorage);
    },
  };
}
