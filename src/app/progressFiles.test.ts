import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../contracts/types.ts';
import type { OtherGame, ReadGame } from '../contracts/view.ts';
import { makeMeeting, makeSample } from '../testing/samples.ts';
/** The busy sample as the game before version 2 wrote it. */
import versionOne from './fixtures/save-v1.json?raw';
import { createProgressFiles } from './progressFiles.ts';
import { BACKUP_KEY, createSaves, packGame, SAVE_KEY } from './saves.ts';
import { createGameStore, newCompany } from './store.ts';
import { fakeStorage, nextCommands } from './testing.ts';
import { createTutorialMemory, type Learnt } from './TutorialMemory.ts';

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const LEARNT: Learnt = { done: ['shop', 'bill'], over: false };

/** The parts as the app puts them together, `load` included. */
function app(state: GameState = newCompany(1), { sample = false, storage = fakeStorage() } = {}) {
  const store = createGameStore(state);
  const saves = sample ? null : createSaves(storage);
  const tutorial = sample ? null : createTutorialMemory(storage);
  const load = vi.fn(({ state: next, learnt }: OtherGame) => {
    store.replace(next);
    tutorial?.save(learnt as Learnt | null);
  });
  const files = createProgressFiles({ store, saves, tutorial, save: () => saves?.write(store.getState()), load });
  return { files, store, storage, saves, tutorial, load };
}

/** What a click on the link would download. */
function downloads() {
  const made: { name: string; blob: Blob; url: string }[] = [];
  const blobs = new Map<string, Blob>();
  const revoked: string[] = [];
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL(blob: Blob) {
      const url = `blob:${blobs.size}`;
      blobs.set(url, blob);
      return url;
    },
    revokeObjectURL: (url: string) => void revoked.push(url),
  }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) {
    expect(revoked).not.toContain(this.href);
    made.push({ name: this.download, blob: blobs.get(this.href)!, url: this.href });
  });
  return { made, revoked };
}

const fileOf = (content: string) => new File([content], 'game.json', { type: 'application/json' });

async function exported(game: ReturnType<typeof app>): Promise<string> {
  const { made } = downloads();
  game.files.exportGame();
  return made[0]!.blob.text();
}

async function readOk(files: ReturnType<typeof app>['files'], content: string): Promise<OtherGame> {
  const read = await files.read(fileOf(content));
  if (read.status !== 'ok') throw new Error(`The file did not open: ${read.problem}`);
  return read.game;
}

describe('saving to a file', () => {
  it('downloads the game as JSON, named after its week, and lets go of the address', async () => {
    vi.useFakeTimers();
    // Week 6 of 7 days of 300 ticks.
    const game = app(makeSample('busy'));
    game.tutorial!.save(LEARNT);
    const { made, revoked } = downloads();
    game.files.exportGame();
    expect(made.map(({ name }) => name)).toEqual(['condo-semana-6.json']);
    expect(made[0]!.blob.type).toBe('application/json');
    // Still there when the click has returned, for a browser that only fetches it then.
    expect(revoked).toEqual([]);
    vi.runAllTimers();
    expect(revoked).toEqual([made[0]!.url]);
    vi.useRealTimers();
    const file = JSON.parse(await made[0]!.blob.text()) as Record<string, unknown>;
    expect(file).toEqual({ app: 'condo', format: 1, game: makeSample('busy'), learnt: LEARNT });
  });

  it('includes what the player has just done, the game being paused', async () => {
    const state = makeSample('early');
    state.paused = true;
    const game = app(state);
    game.store.send({ type: 'setPaused', paused: false });
    const file = JSON.parse(await exported(game)) as { game: GameState };
    expect(file.game.paused).toBe(false);
  });

  it('works in a sample game, and after another tab took over', async () => {
    const sample = app(makeSample('busy'), { sample: true });
    expect(JSON.parse(await exported(sample))).toMatchObject({ app: 'condo', learnt: null });
    const game = app();
    window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY, newValue: '{}' }));
    expect(JSON.parse(await exported(game))).toMatchObject({ app: 'condo' });
  });
});

describe('reading a file', () => {
  /** Played long enough to hold walks, work, promises and the like. */
  function lived(): GameState {
    const store = createGameStore(makeSample('busy'));
    for (let i = 0; i < 3_000; i += 1) {
      nextCommands(store.getState()).forEach(store.send);
      store.tick();
    }
    return store.getState();
  }

  it.each<[string, () => GameState]>([
    ['a new company', () => newCompany(4)], ['a busy one', () => makeSample('busy')], ['a huge one', () => makeSample('huge')],
    ['a meeting', makeMeeting], ['one that was played', lived],
  ])('gives the same game that was saved, tutorial included: %s', { timeout: 60_000 }, async (_, make) => {
    const game = app(make());
    game.tutorial!.save(LEARNT);
    const other = await readOk(app().files, await exported(game));
    expect(JSON.stringify(other.state)).toBe(JSON.stringify(game.store.getState()));
    expect(other.learnt).toEqual(LEARNT);
  });

  it('opens a file with a version 1 game', async () => {
    const other = await readOk(app().files, JSON.stringify({ app: 'condo', format: 1, game: JSON.parse(versionOne), learnt: null }));
    expect([other.state.version, other.state.cashCents, other.state.buildings.length, other.state.workers.length])
      .toEqual([2, 305_000, 8, 6]);
    expect(other.learnt).toBeNull();
  });

  const good = () => ({ app: 'condo', format: 1, game: newCompany(2) as unknown, learnt: LEARNT as unknown });
  const changed = (change: object) => JSON.stringify({ ...good(), ...change });

  it.each<[string, string, Extract<ReadGame, { status: 'broken' }>['problem']]>([
    ['bad JSON', '{"app":"condo",', 'corrupt'],
    ['an empty file', '', 'corrupt'],
    ['null', 'null', 'corrupt'],
    ['a number', '7', 'corrupt'],
    ['text', '"condo"', 'corrupt'],
    ['a list', '[{"app":"condo"}]', 'corrupt'],
    ['another app', changed({ app: 'bakery' }), 'corrupt'],
    ['a game with nothing around it', JSON.stringify(newCompany(2)), 'corrupt'],
    ['an unknown format', changed({ format: 2 }), 'version'],
    ['no format', changed({ format: undefined }), 'version'],
    ['a future game', changed({ game: { ...newCompany(2), version: 3 } }), 'version'],
    ['no game', changed({ game: undefined }), 'corrupt'],
    ['a game that is text', changed({ game: 'all of it' }), 'corrupt'],
    ['a state that cannot be played', changed({ game: { ...newCompany(2), cashCents: 'lots' } }), 'corrupt'],
  ])('refuses %s, changing nothing', async (_, content, problem) => {
    const game = app();
    expect(await game.files.read(fileOf(content))).toEqual({ status: 'broken', problem });
    expect([...game.storage.all]).toEqual([]);
    expect(game.load).not.toHaveBeenCalled();
  });

  it.each<[string, (state: GameState, value: number) => void]>([
    ['reputation', (state, value) => { state.reputation = value; }],
    ['the office skill', (state, value) => { state.player.skills.office = value; }],
    ['the price of automatic proposals', (state, value) => { state.autoPricePercent = value; }],
  ])('refuses a number too big to be saved again, changing nothing: %s', async (_, set) => {
    const state = newCompany(2);
    set(state, 123_456.5);
    // JSON reads it as Infinity, and writes that as null: the save could not be opened.
    const content = changed({ game: state }).replace('123456.5', '1e999');
    expect(content).toContain('1e999');
    const game = app();
    expect(await game.files.read(fileOf(content))).toEqual({ status: 'broken', problem: 'corrupt' });
    expect([...game.storage.all]).toEqual([]);
    expect(game.load).not.toHaveBeenCalled();
  });

  it.each([
    ['text', 'everything'], ['a number', 3], ['missing', undefined], ['without its list', { over: true }],
    ['with a list that is not one', { done: 'shop', over: true }],
  ])('opens the game and forgets the tutorial when what was learnt is %s', async (_, learnt) => {
    const other = await readOk(app().files, changed({ learnt }));
    expect(other.learnt).toBeNull();
  });

  it('copies only what it knows', async () => {
    const state = makeSample('busy');
    const game = { ...state, cheat: 1, player: { ...state.player, cheat: 2 }, buildings: state.buildings.map((one) => ({ ...one, cheat: 3 })) };
    const content = changed({ game, learnt: { done: ['shop', 'dancing'], over: 'yes', cheat: 4 }, cheat: 5 })
      .replace('"cheat":1', '"cheat":1,"__proto__":{"polluted":true}');
    const other = await readOk(app().files, content);
    expect(JSON.stringify(other)).not.toMatch(/cheat|polluted|dancing/);
    expect(other).toEqual({ state, learnt: { done: ['shop'], over: false } });
    expect(Object.getPrototypeOf(other.state)).toBe(Object.prototype);
  });

  it('refuses a file over 20 MB without reading it', async () => {
    const big = fileOf(changed({}));
    Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 + 1, configurable: true });
    const text = vi.spyOn(big, 'text');
    expect(await app().files.read(big)).toEqual({ status: 'broken', problem: 'corrupt' });
    expect(text).not.toHaveBeenCalled();
    Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 });
    expect((await app().files.read(big)).status).toBe('ok');
  });

  it('says corrupt, and does not throw, when the file cannot be read', async () => {
    const gone = fileOf('{}');
    vi.spyOn(gone, 'text').mockRejectedValue(new DOMException('Gone', 'NotReadableError'));
    expect(await app().files.read(gone)).toEqual({ status: 'broken', problem: 'corrupt' });
  });
});

describe('opening another game', () => {
  const other = (seed: number, learnt: Learnt | null = null): OtherGame => ({ state: newCompany(seed), learnt });

  it('saves it and plays it, keeping this one and its tutorial to go back to', () => {
    const game = app(newCompany(1));
    game.tutorial!.save(LEARNT);
    expect(game.files.previous()).toBeNull();
    expect(game.files.open(other(2, { done: ['shop'], over: true }))).toBe(true);
    expect(game.store.getState().seed).toBe(2);
    expect(game.tutorial!.load()).toEqual({ done: ['shop'], over: true });
    expect(createSaves(game.storage).load()).toEqual({ status: 'ok', state: newCompany(2) });
    expect(game.files.previous()).toEqual({ state: newCompany(1), learnt: LEARNT });
  });

  it.each<[string, Learnt | null]>([['with a tutorial under way', LEARNT], ['with no tutorial memory', null]])(
    'goes back and forth between the two, three times, %s', (_, first) => {
      const game = app(newCompany(1));
      game.tutorial!.save(first);
      const second: Learnt = { done: ['cleaning'], over: true };
      expect(game.files.open(other(2, second))).toBe(true);
      const now = () => [game.store.getState().seed, game.tutorial!.load()];
      for (let round = 0; round < 3; round += 1) {
        expect(game.files.open(game.files.previous()!)).toBe(true);
        expect(now()).toEqual([1, first]);
        expect(game.files.open(game.files.previous()!)).toBe(true);
        expect(now()).toEqual([2, second]);
      }
    },
  );

  it('runs what the player had just asked for before keeping the game', () => {
    const state = makeSample('early');
    state.paused = true;
    const game = app(state);
    game.store.send({ type: 'setPaused', paused: false });
    expect(game.files.open(other(2))).toBe(true);
    expect(game.files.previous()!.state.paused).toBe(false);
  });

  function refused(game: ReturnType<typeof app>): void {
    const before = [...game.storage.all];
    const state = game.store.getState();
    expect(game.files.open(other(2))).toBe(false);
    expect(game.load).not.toHaveBeenCalled();
    expect(game.store.getState()).toBe(state);
    expect([...game.storage.all]).toEqual(before);
  }

  it('is refused, with nothing changed, when this one cannot be kept', () => {
    const full = app(newCompany(1), { storage: fakeStorage(10) });
    refused(full);
    const none = createProgressFiles({
      store: createGameStore(newCompany(1)), saves: createSaves(null), tutorial: createTutorialMemory(null),
      save: () => {}, load: () => { throw new Error('Loaded'); },
    });
    expect(none.open(other(2))).toBe(false);
  });

  it('is off in a sample game', () => {
    const sample = app(makeSample('busy'), { sample: true });
    expect(sample.files.whyNotOpen()).toBe('sample');
    expect(sample.files.previous()).toBeNull();
    refused(sample);
  });

  it('is off once another tab has saved a game of its own', () => {
    const game = app();
    game.saves!.write(newCompany(1));
    expect(game.files.whyNotOpen()).toBeNull();
    for (const event of [{ key: BACKUP_KEY, newValue: '{}' }, { key: SAVE_KEY, newValue: null }]) {
      window.dispatchEvent(new StorageEvent('storage', event));
    }
    expect(game.files.whyNotOpen()).toBeNull();
    window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY, newValue: '{}' }));
    expect(game.files.whyNotOpen()).toBe('otherTab');
    refused(game);
  });

  it('is refused after the engine broke', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const state = makeSample('busy');
    const game = app(state);
    state.tasks = null as never;
    game.store.send({ type: 'startTask', taskId: 'task-1' });
    game.store.flush();
    expect(game.store.getCrash()).not.toBeNull();
    refused(game);
  });

  it('keeps what the file said it was, whatever else is in the backup', () => {
    const game = app(newCompany(1));
    game.storage.all.set(BACKUP_KEY, packGame(other(7)));
    expect(game.files.previous()).toEqual(other(7));
  });
});
