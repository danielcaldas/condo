/** One saved game, as JSON of the state. Its `version` says which shape it has. */
import type { GameState } from '../contracts/types.ts';
import { readState } from './readState.ts';
import { upgradeSave } from './upgradeSave.ts';

export const SAVE_KEY = 'condo.save';
export const BACKUP_KEY = 'condo.save.backup';
const VERSION: GameState['version'] = 2;

export type SaveProblem = 'corrupt' | 'version';
export type Loaded =
  | { status: 'none' }
  | { status: 'ok'; state: GameState }
  /** It cannot be played. A copy is kept under the backup key. */
  | { status: 'broken'; problem: SaveProblem };

export interface Saves {
  load(): Loaded;
  /** False when the game could not be kept. */
  write(state: GameState): boolean;
  /** Copies the save to the backup key, for a new game to take its place. */
  setAside(): void;
}

export type SaveStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Null when the browser does not allow it. */
export function browserStorage(): SaveStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function read(text: string): Loaded {
  try {
    const saved = upgradeSave(JSON.parse(text));
    const version = (saved as { version?: unknown } | null)?.version;
    if (typeof version === 'number' && version !== VERSION) return { status: 'broken', problem: 'version' };
    return { status: 'ok', state: readState(saved) };
  } catch (error) {
    console.warn('The saved game cannot be used:', error);
    return { status: 'broken', problem: 'corrupt' };
  }
}

export function createSaves(storage: SaveStorage | null): Saves {
  /** The only copy of an old game is where the new one would go. */
  let locked = false;

  function set(key: string, text: string): boolean {
    try {
      storage!.setItem(key, text);
      return true;
    } catch {
      return false;
    }
  }

  /** The save also stays where it is until a new game takes its place: another version may open it. */
  function keepBackup(text: string): void {
    if (set(BACKUP_KEY, text)) return;
    // No room for two, so it moves. Not when nothing at all can be written: it could not come back.
    if (set(SAVE_KEY, text)) {
      storage!.removeItem(SAVE_KEY);
      if (set(BACKUP_KEY, text)) return;
      set(SAVE_KEY, text);
    }
    locked = true;
  }

  function get(): string | null {
    try {
      return storage?.getItem(SAVE_KEY) ?? null;
    } catch {
      // Blocked, like having no storage: writing will fail as well and say so.
      return null;
    }
  }

  return {
    load() {
      const text = get();
      if (text === null) return { status: 'none' };
      const loaded = read(text);
      if (loaded.status === 'broken') keepBackup(text);
      return loaded;
    },
    write: (state) => storage !== null && !locked && set(SAVE_KEY, JSON.stringify(state)),
    setAside() {
      const text = get();
      if (text !== null) keepBackup(text);
    },
  };
}
