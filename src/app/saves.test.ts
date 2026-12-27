import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../contracts/types.ts';
import { makeMeeting, makeSample } from '../testing/samples.ts';
/** The busy sample as the game before version 2 wrote it. */
import versionOne from './fixtures/save-v1.json?raw';
import { BACKUP_KEY, browserStorage, createSaves, SAVE_KEY } from './saves.ts';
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
