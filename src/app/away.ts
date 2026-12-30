/** Whether the player is still here, and what the game does when they are not. */
import type { SaveStorage } from './saves.ts';

export const AWAY_MINUTES = 5;
const AWAY_MS = AWAY_MINUTES * 60_000;
const SIGNS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'] as const;

/**
 * Calls `onAway` once the player has given no sign for five minutes, and again after each time they were back.
 * A tab in sight counts too: beside another window it is never hidden, and its game would play itself to the end.
 */
export function watchAway(onAway: () => void): () => void {
  let seen = Date.now();
  let told = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function look(): void {
    clearTimeout(timer);
    if (told) return;
    const left = seen + AWAY_MS - Date.now();
    if (left > 0) {
      timer = setTimeout(look, left);
      return;
    }
    told = true;
    onAway();
  }
  function here(): void {
    // Timers sleep with the computer, and run late in a hidden tab.
    if (Date.now() - seen >= AWAY_MS) look();
    seen = Date.now();
    if (!told) return;
    told = false;
    look();
  }
  function onSign(): void {
    // The mouse also crosses this page on its way to the window the player is using.
    if (document.hasFocus()) here();
  }
  function onVisibility(): void {
    if (!document.hidden) look();
  }

  for (const type of SIGNS) window.addEventListener(type, onSign, { capture: true, passive: true });
  // Leaving is the last sign: until then they were here.
  window.addEventListener('blur', here);
  document.addEventListener('visibilitychange', onVisibility);
  look();
  return () => {
    clearTimeout(timer);
    for (const type of SIGNS) window.removeEventListener(type, onSign, { capture: true });
    window.removeEventListener('blur', here);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

export const AWAY_KEY = 'condo.away';

/** Whether the game pauses while the player is away. It belongs to the player, so it is kept apart from the game's save. */
export interface AwayMemory {
  load(): boolean;
  save(pauses: boolean): void;
}

/** Without storage, or with something unreadable in it, the game pauses: that harms nobody. */
export function createAwayMemory(storage: SaveStorage | null): AwayMemory {
  return {
    load() {
      try {
        return storage?.getItem(AWAY_KEY) !== 'goOn';
      } catch {
        return true;
      }
    },
    save(pauses) {
      try {
        storage?.setItem(AWAY_KEY, pauses ? 'pause' : 'goOn');
      } catch {
        // The game itself already says when nothing can be kept.
      }
    },
  };
}
