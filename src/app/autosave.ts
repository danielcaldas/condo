/** When the game is saved: at each new day, when the tab is hidden and when the page goes away. */
import type { AppStore } from './store.ts';
import type { Saves } from './saves.ts';

export interface Autosave {
  /** Saves now, unless nothing changed since the last time. */
  save(): void;
  stop(): void;
}

/** `isSaved` when the store holds what was just loaded. `onFailed` is called each time saving fails. */
export function startAutosave(store: AppStore, saves: Saves, isSaved: boolean, onFailed: () => void): Autosave {
  // A tab that was only looked at must not write over what another one saved later.
  let savedVersion = isSaved ? store.getVersion() : null;

  function save(): void {
    if (store.getVersion() === savedVersion || store.getCrash()) return;
    savedVersion = store.getVersion();
    if (!saves.write(store.getState())) onFailed();
  }
  function leave(): void {
    // What the player did last must not be lost for want of one more step.
    store.flush();
    save();
  }
  function onVisibility(): void {
    if (document.hidden) leave();
  }

  const stopEvents = store.onEvents((events) => {
    if (events.some(({ type }) => type === 'dayStarted')) save();
  });
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', leave);
  save();
  return {
    save,
    stop() {
      stopEvents();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', leave);
    },
  };
}
