import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../contracts/types.ts';
import { coreModule } from '../engine/core/index.ts';
import { makeSample } from '../testing/samples.ts';
import { type Autosave, type SaveTrouble, startAutosave } from './autosave.ts';
import { SAVE_KEY } from './saves.ts';
import { createGameStore, newCompany } from './store.ts';
import { setHidden } from './testing.ts';

let works: boolean;
let written: GameState[];
let trouble: ReturnType<typeof vi.fn<(trouble: SaveTrouble) => void>>;
let running: Autosave | null;

const saves = {
  load: () => ({ status: 'none' }) as const,
  setAside() {},
  previous: () => null,
  replace: () => false,
  write(state: GameState) {
    written.push(structuredClone(state));
    return works;
  },
};
function begin(state = makeSample('early'), isSaved = true) {
  const store = createGameStore(state);
  running = startAutosave(store, saves, isSaved, trouble);
  return store;
}
const toNextDay = ({ getState, tick }: ReturnType<typeof createGameStore>) => {
  do tick(); while (getState().tick % 300 !== 0);
};

beforeEach(() => {
  works = true;
  written = [];
  trouble = vi.fn();
});
afterEach(() => {
  running?.stop();
  setHidden(false);
  vi.restoreAllMocks();
});

describe('saving by itself', () => {
  it('saves at every new day, with the day already begun, and not in between', () => {
    const store = begin();
    toNextDay(store);
    expect(written).toEqual([store.getState()]);
    toNextDay(store);
    expect(written).toHaveLength(2);
    expect(written[1]!.tick - written[0]!.tick).toBe(300);
  });

  it('saves a new company at once, and one that was loaded only when it changes', () => {
    begin(newCompany(4), false);
    expect(written).toEqual([newCompany(4)]);
    running!.stop();
    begin(newCompany(4), true);
    expect(written).toHaveLength(1);
  });

  it('saves when the tab is hidden, with the last command in it', () => {
    const store = begin();
    store.tick();
    store.send({ type: 'setPaused', paused: true });
    setHidden(true);
    expect(written).toHaveLength(1);
    expect(written[0]!.paused).toBe(true);
    setHidden(false);
    expect(written).toHaveLength(1);
  });

  it('saves nothing when the tab is shown', () => {
    const store = begin();
    store.tick();
    setHidden(false);
    expect(written).toEqual([]);
  });

  it('saves when the page goes away', () => {
    const store = begin();
    store.tick();
    window.dispatchEvent(new Event('pagehide'));
    expect(written).toEqual([store.getState()]);
  });

  it('writes nothing when nothing changed, so an idle tab does not undo what another one saved', () => {
    const store = begin();
    setHidden(true);
    window.dispatchEvent(new Event('pagehide'));
    expect(written).toEqual([]);
    store.tick();
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pagehide'));
    expect(written).toHaveLength(1);
  });

  it('says once that saving fails, and keeps trying', () => {
    works = false;
    const store = begin(newCompany(4), false);
    expect(trouble.mock.calls).toEqual([['unsaved']]);
    store.replace(makeSample('early'));
    toNextDay(store);
    works = true;
    toNextDay(store);
    expect(written).toHaveLength(3);
    expect(trouble).toHaveBeenCalledTimes(1);
  });

  it('gives way to another tab that saves its game, and says so once', () => {
    const store = begin();
    const elsewhere = (key: string | null, newValue: string | null) =>
      window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
    // Not a save: another key, or everything cleared.
    elsewhere('other', 'x');
    elsewhere(SAVE_KEY, null);
    elsewhere(null, null);
    toNextDay(store);
    expect(written).toHaveLength(1);
    expect(trouble).not.toHaveBeenCalled();

    elsewhere(SAVE_KEY, '{}');
    elsewhere(SAVE_KEY, '{}');
    expect(trouble.mock.calls).toEqual([['otherTab']]);
    toNextDay(store);
    setHidden(true);
    window.dispatchEvent(new Event('pagehide'));
    running!.save();
    expect(written).toHaveLength(1);
  });

  it('never saves a game that crashed', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = begin();
    vi.spyOn(coreModule, 'tick').mockImplementation(() => { throw new Error('bug'); });
    store.tick();
    setHidden(true);
    expect(written).toEqual([]);
  });

  it('stops', () => {
    const store = begin();
    running!.stop();
    toNextDay(store);
    setHidden(true);
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY, newValue: '{}' }));
    expect(written).toEqual([]);
    expect(trouble).not.toHaveBeenCalled();
  });
});
