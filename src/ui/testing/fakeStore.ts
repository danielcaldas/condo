/** A game without the app around it: a sample state run by the real engine, one tick at a time. */
import type { Command, GameEvent } from '../../contracts/api.ts';
import type { GameState } from '../../contracts/types.ts';
import type { GameStore } from '../../contracts/view.ts';
import { businessModule } from '../../engine/business/index.ts';
import { coreModule } from '../../engine/core/index.ts';
import { createEngine } from '../../engine/engine.ts';
import { whyNotFast } from '../../engine/forward.ts';
import { troubleModule } from '../../engine/trouble/index.ts';
import { makeSample, type SampleName } from '../../testing/samples.ts';

/** 'new' is a game that still has to choose its first shop. */
export type Start = SampleName | 'new';

const SEED = 7;

export interface FakeStore extends GameStore {
  /** Every command the interface sent, oldest first. */
  readonly sent: readonly Command[];
  /** Commands wait for the next tick, as in the app. While paused, a tick only runs commands. */
  tick(count?: number): GameEvent[];
  /** Changes the state in place, for a situation no sample has. */
  change(edit: (state: GameState) => void): void;
  load(start: Start | GameState): void;
  /** Announces events without the engine. The state stays as it is. */
  emit(...events: GameEvent[]): void;
}

export function createFakeStore(start: Start | GameState = 'early'): FakeStore {
  const engine = createEngine([coreModule, troubleModule, businessModule]);
  const listeners = new Set<() => void>();
  const eventListeners = new Set<(events: GameEvent[]) => void>();
  const sent: Command[] = [];
  let waiting: Command[] = [];
  let version = 0;
  let fast = false;
  let state = stateOf(start);

  function stateOf(from: Start | GameState): GameState {
    if (typeof from !== 'string') return from;
    return from === 'new' ? engine.create(SEED) : makeSample(from);
  }

  function tellAll(): void {
    for (const listener of listeners) listener();
  }

  function changed(): void {
    version += 1;
    if (whyNotFast(state)) fast = false;
    tellAll();
  }

  return {
    sent,
    getState: () => state,
    getVersion: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    onEvents(listener) {
      eventListeners.add(listener);
      return () => void eventListeners.delete(listener);
    },
    send(command) {
      fast = false;
      sent.push(command);
      waiting.push(command);
    },
    isFast: () => fast,
    setFast(on) {
      fast = on && !whyNotFast(state);
      tellAll();
    },
    tick(count = 1) {
      const all: GameEvent[] = [];
      for (let i = 0; i < count; i += 1) {
        const before = state.tick;
        const commands = waiting;
        waiting = [];
        const events = engine.advance(state, commands);
        all.push(...events);
        if (commands.length || state.tick !== before) changed();
        if (events.length) for (const listener of eventListeners) listener(events);
      }
      return all;
    },
    change(edit) {
      edit(state);
      changed();
    },
    load(from) {
      state = stateOf(from);
      waiting = [];
      changed();
    },
    emit(...events) {
      for (const listener of eventListeners) listener(events);
    },
  };
}
