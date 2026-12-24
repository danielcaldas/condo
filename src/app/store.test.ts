import { act, render } from '@testing-library/react';
import { createElement, useSyncExternalStore } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '../contracts/api.ts';
import type { GameState } from '../contracts/types.ts';
import { coreModule } from '../engine/core/index.ts';
import { lotById } from '../engine/helpers.ts';
import { makeTask } from '../testing/make.ts';
import { makeMeeting, makeSample } from '../testing/samples.ts';
import { createGameStore, newCompany } from './store.ts';

const shopLot = (state: GameState) => state.town.districts[0]!.lots.find(({ kind }) => kind === 'shop')!.id;
const types = (events: GameEvent[]) => events.map(({ type }) => type);
/** Lets commands that run at once do so. */
const settle = () => Promise.resolve();

afterEach(() => vi.restoreAllMocks());

describe('the store', () => {
  it('moves the game on by one tick and says so', () => {
    const state = makeSample('early');
    const { tick } = state;
    const store = createGameStore(state);
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.tick();
    expect(store.getState().tick).toBe(tick + 1);
    expect(store.getVersion()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    store.tick();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('runs commands with the next tick, in the order they came', () => {
    const store = createGameStore(makeSample('early'));
    const heard: GameEvent[][] = [];
    store.onEvents((events) => heard.push(events));
    store.send({ type: 'startTask', taskId: 'nope' });
    store.send({ type: 'hire', candidateId: 'nope' });
    expect(heard).toEqual([]);
    store.tick();
    expect(heard[0]!.slice(0, 2)).toEqual([
      { type: 'commandRejected', command: 'startTask', reason: 'notFound' },
      { type: 'commandRejected', command: 'hire', reason: 'notFound' },
    ]);
  });

  it('gives no extra time to a command sent while the clock runs', async () => {
    const store = createGameStore(makeSample('early'));
    const { tick } = store.getState();
    store.send({ type: 'abandonTask' });
    await settle();
    expect(store.getState().tick).toBe(tick);
  });

  it('says nothing while the clock is stopped and nobody asks for anything', () => {
    const store = createGameStore({ ...makeSample('early'), paused: true });
    const listener = vi.fn();
    store.subscribe(listener);
    store.tick();
    expect(listener).not.toHaveBeenCalled();
    expect(store.getVersion()).toBe(0);
  });
});

describe('commands while the clock is stopped', () => {
  it('reach the engine without a tick: before the first shop', async () => {
    const store = createGameStore(newCompany(7));
    store.send({ type: 'chooseFirstShop', lotId: shopLot(store.getState()) });
    // Not in the middle of what the sender is doing.
    expect(store.getState().phase).toBe('choosingShop');
    await settle();
    expect(store.getState().phase).toBe('running');
  });

  it('reach the engine without a tick: while paused', async () => {
    const store = createGameStore({ ...makeSample('early'), paused: true });
    const heard: GameEvent[] = [];
    store.onEvents((events) => heard.push(...events));
    store.send({ type: 'abandonTask' });
    await settle();
    expect(heard).toEqual([{ type: 'commandRejected', command: 'abandonTask', reason: 'notNow' }]);
    store.send({ type: 'setPaused', paused: false });
    await settle();
    expect(store.getState().paused).toBe(false);
  });

  it('reach the engine without a tick: in a meeting', async () => {
    const store = createGameStore(makeMeeting());
    store.send({ type: 'answerComplaint', response: 'apologise' });
    await settle();
    expect(store.getState().meeting!.current).toBe(1);
  });

  it('each run once', async () => {
    const store = createGameStore(makeMeeting());
    store.send({ type: 'answerComplaint', response: 'apologise' });
    store.send({ type: 'answerComplaint', response: 'apologise' });
    await settle();
    expect(store.getState().meeting!.current).toBe(2);
  });
});

describe('flush', () => {
  it('runs what waits at once, and nothing when nothing waits', () => {
    const store = createGameStore(makeSample('early'));
    const { tick } = store.getState();
    store.flush();
    expect(store.getState().tick).toBe(tick);
    store.send({ type: 'setPaused', paused: true });
    store.flush();
    expect(store.getState().paused).toBe(true);
  });
});

describe('listeners', () => {
  it('hear of the change first, then of all its events in one batch, with the state it left', () => {
    const store = createGameStore(newCompany(7));
    const heard: string[] = [];
    store.onEvents((events) => heard.push(`${types(events)[0]} at ${store.getState().tick}, version ${store.getVersion()}`));
    store.subscribe(() => heard.push(`change ${store.getVersion()}`));
    store.send({ type: 'chooseFirstShop', lotId: shopLot(store.getState()) });
    store.tick();
    expect(heard).toEqual(['change 1', 'dayStarted at 1, version 1']);
  });

  it('may send a command, which runs after everyone has heard this step', async () => {
    const store = createGameStore(newCompany(7));
    const heard: string[] = [];
    store.onEvents((events) => {
      heard.push(`first ${types(events)[0]}`);
      if (events.some(({ type }) => type === 'dayStarted')) {
        store.send({ type: 'startTask', taskId: 'nope' });
        store.flush();
        store.tick();
      }
    });
    store.onEvents((events) => heard.push(`second ${types(events)[0]}`));
    store.send({ type: 'chooseFirstShop', lotId: shopLot(store.getState()) });
    store.tick();
    expect(heard).toEqual(['first dayStarted', 'second dayStarted']);
    expect(store.getState().tick).toBe(1);
    store.tick();
    expect(heard.slice(2)).toEqual(['first commandRejected', 'second commandRejected']);
  });

  it('may send a command that stops the clock, and then another', async () => {
    const store = createGameStore(makeSample('early'));
    const rejected: GameEvent[] = [];
    store.onEvents((events) => rejected.push(...events.filter(({ type }) => type === 'commandRejected')));
    const stop = store.subscribe(() => {
      stop();
      store.send({ type: 'setPaused', paused: true });
    });
    store.tick();
    store.tick();
    expect(store.getState().paused).toBe(true);
    const again = store.subscribe(() => {
      again();
      store.send({ type: 'abandonTask' });
    });
    store.send({ type: 'setPaused', paused: true });
    await settle();
    await settle();
    expect(rejected).toEqual([{ type: 'commandRejected', command: 'abandonTask', reason: 'notNow' }]);
  });

  it('that come back while they are told are not told twice', () => {
    const store = createGameStore(makeSample('early'));
    let heard = 0;
    let stop = store.subscribe(again);
    function again() {
      heard += 1;
      if (heard > 5) return;
      stop();
      stop = store.subscribe(() => again());
    }
    store.tick();
    expect(heard).toBe(1);
  });

  it('do not take the others down when they fail', () => {
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    const store = createGameStore(makeSample('early'));
    const other = vi.fn();
    store.subscribe(() => { throw new Error('mine'); });
    store.subscribe(other);
    store.tick();
    store.tick();
    expect(other).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenCalledWith(new Error('mine'));
    vi.unstubAllGlobals();
  });

  it('get a sale in one batch: what came before it, the sale, then the new company', () => {
    const state = makeSample('huge');
    const store = createGameStore(state);
    const { seed } = state;
    const batches: GameEvent[][] = [];
    store.onEvents((events) => batches.push(events));
    const lotId = shopLot(state);
    store.send({ type: 'startTask', taskId: 'nope' });
    store.send({ type: 'sellCompany' });
    store.send({ type: 'chooseFirstShop', lotId });
    store.tick();
    expect(batches).toHaveLength(1);
    expect(types(batches[0]!).slice(0, 4)).toEqual(['commandRejected', 'companySold', 'dayStarted', 'taskCreated']);
    expect(store.getState().seed).not.toBe(seed);
    // The ids after the sale are those of the state everyone sees now.
    const created = batches[0]!.flatMap((event) => (event.type === 'taskCreated' ? [event.taskId] : []));
    expect(store.getState().tasks.map(({ id }) => id)).toEqual(created);
  });
});

describe('replace', () => {
  it('puts in another game, tells everyone, and drops commands meant for the old one', () => {
    const store = createGameStore(makeSample('early'));
    const listener = vi.fn();
    store.subscribe(listener);
    store.send({ type: 'setPaused', paused: true });
    const next = makeSample('busy');
    store.replace(next);
    expect(store.getState()).toBe(next);
    expect(listener).toHaveBeenCalledTimes(1);
    store.tick();
    expect(next.paused).toBe(false);
  });
});

describe('an engine that fails', () => {
  it('stops for good and tells everyone', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = createGameStore(makeSample('early'));
    const listener = vi.fn();
    store.subscribe(listener);
    const broken = vi.spyOn(coreModule, 'tick').mockImplementation(() => { throw new Error('bug'); });
    store.tick();
    expect(store.getCrash()).toEqual({ error: new Error('bug') });
    expect(listener).toHaveBeenCalledTimes(1);
    store.tick();
    expect(broken).toHaveBeenCalledTimes(1);
  });
});

describe('with React', () => {
  it('renders once for several ticks of the same frame', () => {
    const store = createGameStore(makeSample('early'));
    const drawn: number[] = [];
    function Clock() {
      useSyncExternalStore(store.subscribe, store.getVersion);
      drawn.push(store.getState().tick);
      return null;
    }
    const { tick } = store.getState();
    render(createElement(Clock));
    act(() => {
      for (let i = 0; i < 5; i += 1) store.tick();
    });
    expect(drawn).toEqual([tick, tick + 5]);
  });
});

describe('a new company', () => {
  it('has the seed it was given, and still has to choose a shop', () => {
    expect(newCompany(41)).toMatchObject({ seed: 41, tick: 0, phase: 'choosingShop' });
  });
});

describe('going faster', () => {
  /** Nothing to do, on a Wednesday morning. */
  function idle(change: (state: GameState) => void = () => {}): GameState {
    const state = makeSample('early');
    Object.assign(state, { tasks: [], workers: [], tick: 2 * 300 + 10 });
    Object.assign(state.player, { job: null, movement: null });
    change(state);
    return state;
  }
  function hurried(state: GameState) {
    const store = createGameStore(state);
    store.setFast(true);
    expect(store.isFast()).toBe(true);
    return store;
  }

  it('is off until asked for, and can be ended', () => {
    const store = createGameStore(idle());
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.isFast()).toBe(false);
    store.setFast(true);
    expect(store.isFast()).toBe(true);
    store.setFast(true);
    expect(listener).toHaveBeenCalledTimes(1);
    store.setFast(false);
    expect(store.isFast()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    // The game itself is the same, so there is nothing to save.
    expect(store.getVersion()).toBe(0);
  });

  it('is refused while something waits for the player', () => {
    for (const change of [
      (state: GameState) => { state.tasks = [makeTask({ kind: 'bill', dueTick: 9_999 })]; },
      (state: GameState) => { state.paused = true; },
    ]) {
      const store = createGameStore(idle(change));
      store.setFast(true);
      expect(store.isFast()).toBe(false);
    }
  });

  it('ends with the very tick that brings work, before anybody is told of it', () => {
    const store = hurried(idle());
    const heard: boolean[] = [];
    store.onEvents((events) => { if (types(events).includes('taskCreated')) heard.push(store.isFast()); });
    let before = 0;
    while (store.isFast() && before < 5_000) {
      expect(store.getState().tasks.filter(({ assignee }) => !assignee)).toEqual([]);
      store.tick();
      before += 1;
    }
    expect(before).toBeGreaterThan(1);
    expect(store.getState().tasks.some(({ assignee }) => !assignee)).toBe(true);
    expect(heard).toEqual([false]);
  });

  it('ends with any command, at once', () => {
    const store = hurried(idle());
    const listener = vi.fn();
    store.subscribe(listener);
    store.send({ type: 'setAutoPrice', percent: 100 });
    expect(store.isFast()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('goes on when the player arrives, and ends when the work is done', () => {
    const state = idle();
    const [building] = state.buildings;
    state.player.pos = { ...lotById(state, state.shops[0]!.lotId).access };
    state.tasks = [makeTask({ kind: 'inspection', buildingId: building!.id, dueTick: 9_999 })];
    const store = createGameStore(state);
    store.send({ type: 'startTask', taskId: 'task-1' });
    store.tick();
    store.setFast(true);
    const phases = new Set<string | undefined>();
    for (let i = 0; i < 1_000 && store.isFast(); i += 1) {
      phases.add(state.player.job?.phase);
      store.tick();
    }
    expect([...phases]).toEqual(['travel', 'work']);
    expect(store.isFast()).toBe(false);
    expect(state.player.job).toBeNull();
  });

  it('does not outlive its company', () => {
    const store = hurried(idle());
    store.replace(newCompany(7));
    expect(store.isFast()).toBe(false);
  });
});
