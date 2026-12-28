/**
 * One saved game, as JSON of the state. Its `version` says which shape it has. Beside it, the game that the last
 * one opened took the place of, in the same form as a game in a file.
 */
import type { GameState } from '../contracts/types.ts';
import type { OtherGame, ReadGame } from '../contracts/view.ts';
import { readState } from './readState.ts';
import { knownOnly } from './saves.known.ts';
import { readLearnt } from './TutorialMemory.ts';
import { upgradeSave } from './upgradeSave.ts';

export const SAVE_KEY = 'condo.save';
export const BACKUP_KEY = 'condo.save.backup';
/** Where the previous game goes when a save that cannot be used needs the backup key. */
export const PREVIOUS_KEY = 'condo.save.previous';
/** Where such a copy goes when a game is opened, numbered from 2 when one is there already. */
export const BROKEN_KEY = 'condo.save.broken';
/** The shape of what surrounds a game in a file. */
const FORMAT = 1;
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
  /** The game that the last one opened took the place of, or null. Saves that keep none leave both out. */
  previous?(): OtherGame | null;
  /**
   * Keeps `current` as the previous game and saves `next`. All or nothing: on false, everything is as it was, or,
   * if the storage stopped taking writes half way, the save holds `current`.
   */
  replace?(current: OtherGame, next: GameState): boolean;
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

type Read = Exclude<Loaded, { status: 'none' }>;

/** Throws on what is not a game at all. */
function readGame(saved: unknown): Read {
  const game = upgradeSave(saved);
  const version = (game as { version?: unknown } | null)?.version;
  if (typeof version === 'number' && version !== VERSION) return { status: 'broken', problem: 'version' };
  return { status: 'ok', state: readState(game) };
}

function read(text: string): Read {
  try {
    return readGame(JSON.parse(text));
  } catch (error) {
    console.warn('The saved game cannot be used:', error);
    return { status: 'broken', problem: 'corrupt' };
  }
}

type Envelope = { app: 'condo'; format?: unknown; game?: unknown; learnt?: unknown };

/** What `text` says it is: a game of ours with something around it, of whatever shape. Null for anything else. */
function envelope(text: string): Envelope | null {
  try {
    const value = JSON.parse(text) as Partial<Envelope> | null;
    return value?.app === 'condo' ? value as Envelope : null;
  } catch {
    return null;
  }
}

/** A game as a file holds it, and the backup key. */
export function packGame({ state, learnt }: OtherGame): string {
  return JSON.stringify({ app: 'condo', format: FORMAT, game: state, learnt });
}

/** Never throws: the text may come from anywhere. Only the fields a game has are taken from it. */
export function unpackGame(text: string): ReadGame {
  const file = envelope(text);
  if (!file) return { status: 'broken', problem: 'corrupt' };
  if (file.format !== FORMAT) return { status: 'broken', problem: 'version' };
  try {
    const game = readGame(file.game);
    if (game.status === 'broken') return game;
    // It is kept as JSON, so it must still be a game after that: 1e999 is read as Infinity and written as null.
    const kept = readGame(JSON.parse(JSON.stringify(knownOnly(game.state))));
    if (kept.status === 'broken') return kept;
    return { status: 'ok', game: { state: kept.state, learnt: readLearnt(file.learnt) } };
  } catch (error) {
    console.warn('The game in the file cannot be used:', error);
    return { status: 'broken', problem: 'corrupt' };
  }
}

function previousIn(text: string | null): OtherGame | null {
  if (text === null) return null;
  const unpacked = unpackGame(text);
  return unpacked.status === 'ok' ? unpacked.game : null;
}

export function createSaves(storage: SaveStorage | null): Required<Saves> {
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

  /** Takes the text from one key to another, also with no room for two. False leaves it where it was. */
  function move(from: string, to: string, text: string): boolean {
    // Not when nothing at all can be written: it could not come back.
    if (!set(from, text)) return false;
    storage!.removeItem(from);
    if (set(to, text)) return true;
    set(from, text);
    return false;
  }

  /** The save also stays where it is until a new game takes its place: another version may open it. */
  function keepBackup(text: string): void {
    const held = get(BACKUP_KEY);
    // A previous game is not lost under the copy. It moves out of the way first, even one that only a later version reads.
    if (held !== null && envelope(held) && !move(BACKUP_KEY, PREVIOUS_KEY, held)) {
      locked = true;
      return;
    }
    if (!set(BACKUP_KEY, text) && !move(SAVE_KEY, BACKUP_KEY, text)) locked = true;
  }

  function get(key: string): string | null {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      // Blocked, like having no storage: writing will fail as well and say so.
      return null;
    }
  }

  return {
    load() {
      const text = get(SAVE_KEY);
      if (text === null) return { status: 'none' };
      const loaded = read(text);
      if (loaded.status === 'broken') keepBackup(text);
      return loaded;
    },
    write: (state) => storage !== null && !locked && set(SAVE_KEY, JSON.stringify(state)),
    setAside() {
      const text = get(SAVE_KEY);
      if (text !== null) keepBackup(text);
    },
    previous: () => previousIn(get(BACKUP_KEY)) ?? previousIn(get(PREVIOUS_KEY)),
    replace(current, next) {
      if (!storage || locked) return false;
      const written: [key: string, before: string | null][] = [];
      function put(key: string, text: string): void {
        written.push([key, storage!.getItem(key)]);
        storage!.setItem(key, text);
        // Only what can be read back is kept.
        if (storage!.getItem(key) !== text) throw new Error(`${key} was not kept`);
      }
      try {
        put(SAVE_KEY, JSON.stringify(current.state));
        const held = storage.getItem(BACKUP_KEY);
        // The copy of a save that could not be used is not written over: it goes to a place of its own.
        if (held !== null && !previousIn(held)) {
          let key = BROKEN_KEY;
          for (let n = 2; ![null, held].includes(storage.getItem(key)); n += 1) key = `${BROKEN_KEY}.${n}`;
          put(key, held);
        }
        put(BACKUP_KEY, packGame(current));
        put(SAVE_KEY, JSON.stringify(next));
        return true;
      } catch (error) {
        console.warn('Another game cannot be opened:', error);
        // Backwards, so that each step goes back to a size that fitted.
        for (const [key, before] of written.reverse()) {
          try {
            if (before === null) storage.removeItem(key);
            else storage.setItem(key, before);
          } catch {
            // The storage takes nothing any more. The save already holds the current game.
          }
        }
        return false;
      }
    },
  };
}
