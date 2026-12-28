import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../contracts/types.ts';
import { makeMeeting, makeSample } from '../testing/samples.ts';
/** The busy sample as the game before version 2 wrote it. */
import versionOne from './fixtures/save-v1.json?raw';
import {
  BACKUP_KEY, BROKEN_KEY, browserStorage, createSaves, packGame, PREVIOUS_KEY, SAVE_KEY, type SaveStorage,
} from './saves.ts';
import { createGameStore, newCompany } from './store.ts';
import { fakeStorage, nextCommands } from './testing.ts';

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe('saving and loading', () => {
  it('finds nothing the first time', () => {
    expect(createSaves(fakeStorage()).load()).toEqual({ status: 'none' });
  });

  it.each([
    ['a new company', () => newCompany(9)], ['a busy one', () => makeSample('busy')], ['a meeting', makeMeeting],
  ])('brings back the same game: %s', (_, make) => {
    const storage = fakeStorage();
    const state = make();
    expect(createSaves(storage).write(state)).toBe(true);
    expect(createSaves(storage).load()).toEqual({ status: 'ok', state });
    expect([...storage.all.keys()]).toEqual([SAVE_KEY]);
  });

  it('keeps one game: the last', () => {
    const storage = fakeStorage();
    const saves = createSaves(storage);
    saves.write(makeSample('busy'));
    saves.write(makeSample('early'));
    expect(saves.load()).toEqual({ status: 'ok', state: makeSample('early') });
  });

  it.each<[string, () => GameState, string[]]>([
    ['from the start', () => newCompany(3), ['contracts', 'workers']],
    ['in the middle of trouble', () => makeSample('busy'), ['contracts', 'meeting', 'workers']],
  ])('goes on exactly as the game that was never closed: %s', { timeout: 60_000 }, (_, make, wanted) => {
    const played = createGameStore(make());
    let reopened = createGameStore(make());
    const saves = createSaves(fakeStorage());
    const seen = new Set<string>();
    for (let i = 1; i <= 4 * 7 * 300; i += 1) {
      for (const store of [played, reopened]) {
        nextCommands(store.getState()).forEach(store.send);
        store.tick();
      }
      const state = played.getState();
      if (state.meeting) seen.add('meeting');
      if (state.workers.length > 0) seen.add('workers');
      if (state.buildings.length > 1) seen.add('contracts');
      // Not a whole part of a day, so that it happens in the middle of everything.
      if (i % 97 !== 0) continue;
      saves.write(reopened.getState());
      const loaded = saves.load();
      if (loaded.status !== 'ok') throw new Error('The game did not load');
      expect(JSON.stringify(loaded.state)).toBe(JSON.stringify(state));
      reopened = createGameStore(loaded.state);
    }
    // The game was worth the comparison.
    expect([...seen].sort()).toEqual(wanted);
  });
});

describe('a save of version 1', () => {
  const old = versionOne;

  it('opens with the same week, cash, buildings and workers, and the player at level 3', () => {
    const storage = fakeStorage();
    storage.all.set(SAVE_KEY, old);
    const loaded = createSaves(storage).load();
    if (loaded.status !== 'ok') throw new Error('The old game did not load');
    const { state } = loaded;
    expect(state.version).toBe(2);
    // Week 6 of 7 days of 300 ticks.
    expect(Math.floor(state.tick / 2_100) + 1).toBe(6);
    expect(state.cashCents).toBe(305_000);
    expect(state.buildings.map(({ nameIndex }) => nameIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(state.workers.map(({ nameIndex }) => nameIndex)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(state.player.skills).toEqual({ office: 80, cleaning: 80, maintenance: 80 });
    // Nothing went to the backup, and the old save stays until a new one is written.
    expect([...storage.all]).toEqual([[SAVE_KEY, old]]);
  });
});

describe('a save that cannot be used', () => {
  it.each([
    ['cut short', JSON.stringify(newCompany(1)).slice(0, -40), 'corrupt'],
    ['empty', '', 'corrupt'],
    ['null', 'null', 'corrupt'],
    ['without a version', '{"tick":3}', 'corrupt'],
    ['of this version, with something missing', JSON.stringify({ ...newCompany(1), tasks: undefined }), 'corrupt'],
    ['from a later version', JSON.stringify({ ...newCompany(1), version: 3 }), 'version'],
    ['of version 1, with no player', JSON.stringify({ ...newCompany(1), version: 1, player: undefined }), 'corrupt'],
    ['from an earlier version', JSON.stringify({ version: 0, anything: true }), 'version'],
  ])('is copied to the backup key: %s', (_, text, problem) => {
    const storage = fakeStorage();
    storage.all.set(SAVE_KEY, text);
    const saves = createSaves(storage);
    expect(saves.load()).toEqual({ status: 'broken', problem });
    expect(storage.all.get(BACKUP_KEY)).toBe(text);
    // Still there after a reload, for the version that can open it.
    expect(createSaves(storage).load()).toEqual({ status: 'broken', problem });

    expect(saves.write(newCompany(2))).toBe(true);
    expect(saves.load()).toMatchObject({ status: 'ok', state: { seed: 2 } });
    expect(storage.all.get(BACKUP_KEY)).toBe(text);
  });

  it('moves to the backup key when there is no room for two', () => {
    const text = JSON.stringify({ ...newCompany(1), version: 3 });
    const storage = fakeStorage(text.length + 10);
    storage.all.set(SAVE_KEY, text);
    expect(createSaves(storage).load()).toEqual({ status: 'broken', problem: 'version' });
    expect([...storage.all]).toEqual([[BACKUP_KEY, text]]);
  });

  it('is never written over when no backup could be made', () => {
    const text = '{"version":3}';
    const storage = fakeStorage();
    storage.all.set(SAVE_KEY, text);
    const { setItem } = storage;
    storage.setItem = function (key, value) {
      if (key === BACKUP_KEY) throw new Error('No');
      setItem.call(this, key, value);
    };
    const saves = createSaves(storage);
    expect(saves.load().status).toBe('broken');
    expect(saves.write(newCompany(2))).toBe(false);
    expect([...storage.all]).toEqual([[SAVE_KEY, text]]);
  });
});

describe('storage that can be read and emptied but not written', () => {
  it('keeps the only copy of a save that cannot be used', () => {
    const storage = fakeStorage(0);
    storage.all.set(SAVE_KEY, '{"version":3}');
    const saves = createSaves(storage);
    expect(saves.load()).toEqual({ status: 'broken', problem: 'version' });
    expect([...storage.all]).toEqual([[SAVE_KEY, '{"version":3}']]);
    // Room again, and still no copy anywhere else.
    storage.room = Infinity;
    expect(saves.write(newCompany(2))).toBe(false);
    expect([...storage.all]).toEqual([[SAVE_KEY, '{"version":3}']]);
  });
});

describe('setting a save aside', () => {
  it('copies it to the backup key, so that a new game can take its place', () => {
    const storage = fakeStorage();
    const saves = createSaves(storage);
    saves.setAside();
    expect([...storage.all]).toEqual([]);
    saves.write(newCompany(1));
    saves.setAside();
    expect(storage.all.get(BACKUP_KEY)).toBe(JSON.stringify(newCompany(1)));
    expect(saves.write(newCompany(2))).toBe(true);
    expect(storage.all.get(BACKUP_KEY)).toBe(JSON.stringify(newCompany(1)));
  });

  it('does nothing where there is no storage', () => {
    expect(() => createSaves(null).setAside()).not.toThrow();
  });
});

describe('storage that does not work', () => {
  const state: GameState = newCompany(1);

  it('is reported when it is missing', () => {
    const saves = createSaves(null);
    expect(saves.load()).toEqual({ status: 'none' });
    expect(saves.write(state)).toBe(false);
  });

  it('is reported when every use is refused', () => {
    const no = () => { throw new DOMException('No', 'SecurityError'); };
    const saves = createSaves({ getItem: no, setItem: no, removeItem: no });
    expect(saves.load()).toEqual({ status: 'none' });
    expect(saves.write(state)).toBe(false);
  });

  it('is reported when it is full, and the last save stays', () => {
    const storage = fakeStorage(JSON.stringify(state).length + 200);
    const saves = createSaves(storage);
    expect(saves.write(state)).toBe(true);
    expect(saves.write(makeSample('busy'))).toBe(false);
    expect(saves.load()).toEqual({ status: 'ok', state });
    storage.room = Infinity;
    expect(saves.write(makeSample('busy'))).toBe(true);
  });
});

describe('the storage of the browser', () => {
  it('is localStorage, or null when even asking for it fails', () => {
    expect(browserStorage()).toBe(window.localStorage);
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new DOMException('No', 'SecurityError'); });
    expect(browserStorage()).toBeNull();
  });
});

/** A game of its own for each seed, so that no two can be taken for each other. */
const game = (seed: number, over = false) => ({ state: newCompany(seed), learnt: { done: ['shop'], over } });
const text = (seed: number) => JSON.stringify(newCompany(seed));
const BROKEN = '{"version":3,"seed":99}';

/** Game 1 is being played, game 5 is the previous one, and game 2 is about to be opened. */
function played(backup: string | null = packGame(game(5))) {
  const storage = fakeStorage();
  storage.all.set(SAVE_KEY, text(9));
  if (backup !== null) storage.all.set(BACKUP_KEY, backup);
  return storage;
}
const replace = (storage: SaveStorage | null) => createSaves(storage).replace(game(1), newCompany(2));

describe('putting another game in the place of this one', () => {
  it('saves the other one, and keeps this one with its tutorial as the previous', () => {
    const storage = played(null);
    const saves = createSaves(storage);
    expect(saves.previous()).toBeNull();
    expect(saves.replace(game(1, true), newCompany(2))).toBe(true);
    expect(storage.all.get(SAVE_KEY)).toBe(text(2));
    expect([...storage.all.keys()].sort()).toEqual([SAVE_KEY, BACKUP_KEY]);
    expect(saves.previous()).toEqual({ state: newCompany(1), learnt: { done: ['shop'], over: true } });
    expect(createSaves(storage).load()).toEqual({ status: 'ok', state: newCompany(2) });
  });

  it('keeps one previous game: the one just left', () => {
    const storage = played();
    expect(replace(storage)).toBe(true);
    expect(createSaves(storage).previous()).toEqual(game(1));
  });

  /** Fails the write of that number, and every one after it for good when `dead`. */
  function failingAt(storage: ReturnType<typeof fakeStorage>, number: number, dead = false): SaveStorage {
    let writes = 0;
    return {
      ...storage,
      setItem(key, value) {
        writes += 1;
        if (writes === number || (dead && writes > number)) throw new DOMException('No', 'QuotaExceededError');
        storage.setItem(key, value);
      },
    };
  }

  it.each([
    ['the save', 1, packGame(game(5))], ['the copy', 2, packGame(game(5))], ['the new save', 3, packGame(game(5))],
    ['the save, with a broken copy', 1, BROKEN], ['moving the broken copy', 2, BROKEN],
    ['the copy, with a broken one', 3, BROKEN], ['the new save, with a broken copy', 4, BROKEN],
  ])('changes nothing when writing fails: %s', (_, number, backup) => {
    const storage = played(backup);
    const before = [...storage.all];
    expect(replace(failingAt(storage, number))).toBe(false);
    expect([...storage.all]).toEqual(before);
  });

  it('keeps the game being played when the storage stops taking anything half way', () => {
    const storage = played();
    expect(replace(failingAt(storage, 2, true))).toBe(false);
    expect(storage.all.get(SAVE_KEY)).toBe(text(1));
    expect(createSaves(storage).previous()).toEqual(game(5));
  });

  it.each([SAVE_KEY, BACKUP_KEY])('changes nothing when %s is not there after it was written', (dropped) => {
    const storage = played();
    const before = [...storage.all];
    const careless: SaveStorage = {
      ...storage, setItem: (key, value) => { if (key !== dropped) storage.setItem(key, value); },
    };
    expect(replace(careless)).toBe(false);
    expect([...storage.all]).toEqual(before);
  });

  it('changes nothing when there is no room for two games', () => {
    const storage = played(null);
    storage.room = text(1).length + 100;
    expect(replace(storage)).toBe(false);
    expect([...storage.all]).toEqual([[SAVE_KEY, text(9)]]);
  });

  it('changes nothing when the other game is too big to be kept', () => {
    const storage = played(null);
    const busy = makeSample('busy');
    storage.room = text(1).length + packGame(game(1)).length + 100;
    expect(createSaves(storage).replace(game(1), busy)).toBe(false);
    expect([...storage.all]).toEqual([[SAVE_KEY, text(9)]]);
  });

  it('is refused without a storage, and when every use of it throws', () => {
    const no = () => { throw new DOMException('No', 'SecurityError'); };
    expect(replace(null)).toBe(false);
    expect(replace({ getItem: no, setItem: no, removeItem: no })).toBe(false);
    expect(createSaves(null).previous()).toBeNull();
    expect(createSaves({ getItem: no, setItem: no, removeItem: no }).previous()).toBeNull();
  });

  it('never writes over a save that has no backup', () => {
    const storage = fakeStorage(0);
    storage.all.set(SAVE_KEY, BROKEN);
    const saves = createSaves(storage);
    saves.load();
    storage.room = Infinity;
    expect(saves.replace(game(1), newCompany(2))).toBe(false);
    expect([...storage.all]).toEqual([[SAVE_KEY, BROKEN]]);
  });
});

describe('the previous game and the copy of a broken save', () => {
  it.each([
    ['a broken save', BROKEN], ['not JSON', '{'], ['an old save as it was', text(5)],
    ['a game from a later version', JSON.stringify({ app: 'condo', format: 2 })],
  ])('does not take %s for a previous game, and keeps it elsewhere when one is opened', (_, backup) => {
    const storage = played(backup);
    expect(createSaves(storage).previous()).toBeNull();
    expect(replace(storage)).toBe(true);
    expect(storage.all.get(BROKEN_KEY)).toBe(backup);
    expect(createSaves(storage).previous()).toEqual(game(1));
  });

  it('keeps every broken copy, each in its place', () => {
    const storage = played(BROKEN);
    storage.all.set(BROKEN_KEY, 'an older one');
    expect(replace(storage)).toBe(true);
    storage.all.set(BACKUP_KEY, 'the latest');
    expect(replace(storage)).toBe(true);
    expect([BROKEN_KEY, `${BROKEN_KEY}.2`, `${BROKEN_KEY}.3`].map((key) => storage.all.get(key)))
      .toEqual(['an older one', BROKEN, 'the latest']);
    // The same one twice takes no second place.
    storage.all.set(BACKUP_KEY, BROKEN);
    expect(replace(storage)).toBe(true);
    expect([...storage.all.keys()].filter((key) => key.startsWith(BROKEN_KEY))).toHaveLength(3);
  });

  it.each<[string, (storage: ReturnType<typeof fakeStorage>) => void]>([
    ['a save cannot be used', (storage) => void createSaves(storage).load()],
    ['a game crashed', (storage) => createSaves(storage).setAside()],
  ])('makes room for the copy without losing the previous game when %s', (_, copy) => {
    const storage = played();
    storage.all.set(SAVE_KEY, BROKEN);
    copy(storage);
    expect(storage.all.get(BACKUP_KEY)).toBe(BROKEN);
    expect(storage.all.get(PREVIOUS_KEY)).toBe(packGame(game(5)));
    expect(createSaves(storage).previous()).toEqual(game(5));
    // A second look at the same broken save must not push the game out.
    copy(storage);
    expect(createSaves(storage).previous()).toEqual(game(5));
  });

  it('keeps both in a storage with room for nothing else', () => {
    const storage = played();
    storage.all.set(SAVE_KEY, BROKEN);
    storage.room = BROKEN.length + packGame(game(5)).length;
    const saves = createSaves(storage);
    expect(saves.load().status).toBe('broken');
    expect([...storage.all].sort()).toEqual([[BACKUP_KEY, BROKEN], [PREVIOUS_KEY, packGame(game(5))]]);
  });

  it('leaves both where they are when neither can be moved', () => {
    const storage = played();
    storage.all.set(SAVE_KEY, BROKEN);
    const before = [...storage.all];
    storage.room = 0;
    const saves = createSaves(storage);
    expect(saves.load().status).toBe('broken');
    storage.room = Infinity;
    expect(saves.write(newCompany(2))).toBe(false);
    expect([...storage.all]).toEqual(before);
  });
});
