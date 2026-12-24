/**
 * The running game: it owns the state, lets the real engine change it, and tells everyone.
 *
 * What a listener can count on:
 * - Each step of the engine is announced by itself, before the next one runs: first `subscribe`,
 *   then `onEvents` with everything that happened in it, in order. `getState` is then the state that
 *   step left behind. After `companySold` the rest of the batch is about the new company, whose ids
 *   start again.
 * - It may send a command. That runs in a later step, never in the middle of this one.
 * - If it throws, the others are still told and the game goes on.
 */
import type { Command, GameEvent } from '../contracts/api.ts';
import type { GameState } from '../contracts/types.ts';
import type { GameStore } from '../contracts/view.ts';
import { businessModule } from '../engine/business/index.ts';
import { coreModule } from '../engine/core/index.ts';
import { createEngine } from '../engine/engine.ts';
import { endsHurry, isTravelling, whyNotFast } from '../engine/forward.ts';
import { troubleModule } from '../engine/trouble/index.ts';

const createGameEngine = () => createEngine([coreModule, troubleModule, businessModule]);

export const newCompany = (seed: number): GameState => createGameEngine().create(seed);

export interface AppStore extends GameStore {
  /** One step of game time. While the clock is stopped it only runs the commands that wait. */
  tick(): void;
  /** Runs the commands that wait, if any, without waiting for the next step. */
  flush(): void;
  /** Puts another game in the place of this one. Commands that waited were for the old one. */
  replace(state: GameState): void;
  /** What broke the engine, or null. The state can no longer be trusted, so nothing runs after it. */
  getCrash(): { error: unknown } | null;
}

const clockRuns = ({ phase, paused, meeting }: GameState): boolean => phase === 'running' && !paused && !meeting;

export function createGameStore(first: GameState): AppStore {
  const engine = createGameEngine();
  const listeners = new Set<() => void>();
  const eventListeners = new Set<(events: GameEvent[]) => void>();
  let state = first;
  let version = 0;
  let waiting: Command[] = [];
  let busy = false;
  let fast = false;
  let crash: { error: unknown } | null = null;

  function tell<T extends unknown[]>(all: ReadonlySet<(...args: T) => void>, ...args: T): void {
    for (const listener of [...all]) {
      try {
        listener(...args);
      } catch (error) {
        reportError(error);
      }
    }
  }

  function changed(): void {
    version += 1;
    tell(listeners);
  }

  function setFast(on: boolean): void {
    const next = on && !whyNotFast(state);
    if (next === fast) return;
    fast = next;
    // No new version: the game itself is the same.
    tell(listeners);
  }

  function tick(): void {
    // Busy: a listener asked for it. Steps never run inside one another.
    if (busy || crash) return;
    busy = true;
    try {
      const before = state.tick;
      const wasTravelling = isTravelling(state);
      const commands = waiting;
      waiting = [];
      let events: GameEvent[];
      try {
        events = engine.advance(state, commands);
      } catch (error) {
        console.error(error);
        crash = { error };
        return changed();
      }
      if (endsHurry(events, state, wasTravelling)) fast = false;
      if (commands.length > 0 || state.tick !== before) changed();
      if (events.length > 0) tell(eventListeners, events);
    } finally {
      busy = false;
    }
  }

  function flush(): void {
    if (waiting.length > 0) tick();
  }

  return {
    getState: () => state,
    getVersion: () => version,
    getCrash: () => crash,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    onEvents(listener) {
      eventListeners.add(listener);
      return () => void eventListeners.delete(listener);
    },
    isFast: () => fast,
    setFast,
    send(command) {
      setFast(false);
      waiting.push(command);
      // With the clock running the next step is less than 100 ms away, and an extra one would be game time
      // for free. Otherwise it runs at once, but after whoever is sending has finished.
      if (!clockRuns(state)) queueMicrotask(flush);
    },
    tick,
    flush,
    replace(next) {
      state = next;
      waiting = [];
      fast = false;
      changed();
    },
  };
}
