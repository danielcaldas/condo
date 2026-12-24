/** Helpers for the tests of the app. */
import { vi } from 'vitest';
import type { Command } from '../contracts/api.ts';
import type { GameState } from '../contracts/types.ts';
import type { SaveStorage } from './saves.ts';

/** `room` is how many characters fit in all, keys not counted. */
export function fakeStorage(room = Infinity): SaveStorage & { all: Map<string, string>; room: number } {
  const all = new Map<string, string>();
  return {
    all,
    room,
    getItem: (key) => all.get(key) ?? null,
    setItem(key, text) {
      const others = [...all].reduce((sum, [name, { length }]) => sum + (name === key ? 0 : length), 0);
      if (others + text.length > this.room) throw new DOMException('Full', 'QuotaExceededError');
      all.set(key, text);
    },
    removeItem: (key) => void all.delete(key),
  };
}

/** Animation frames by hand. Restore the globals afterwards. */
export function fakeFrames() {
  let wanted = new Map<number, FrameRequestCallback>();
  let id = 0;
  let now = 5_000;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    wanted.set(id += 1, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (which: number) => void wanted.delete(which));
  return {
    /** Time goes by, then the browser draws a frame if someone asked for one. */
    frame(ms: number): void {
      now += ms;
      const callbacks = [...wanted.values()];
      wanted = new Map();
      for (const callback of callbacks) callback(now);
    },
    waiting: () => wanted.size,
  };
}

/** Hides or shows the tab. */
export function setHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

/** What a simple player does next. It only depends on the state. */
export function nextCommands(state: GameState): Command[] {
  const { phase, meeting, player, tasks, candidates, workers, cashCents, tick } = state;
  if (phase === 'choosingShop') {
    return [{ type: 'chooseFirstShop', lotId: state.town.districts[0]!.lots.find(({ kind }) => kind === 'shop')!.id }];
  }
  if (meeting) return [{ type: 'answerComplaint', response: (['promise', 'evidence', 'apologise'] as const)[meeting.current]! }];
  const commands: Command[] = [];
  if (!player.job) {
    const open = tasks.filter(({ assignee, blockedBy }) => !assignee && !blockedBy).sort((a, b) => a.dueTick - b.dueTick);
    if (open[0]) commands.push({ type: 'startTask', taskId: open[0].id });
  }
  const [candidate] = candidates;
  if (candidate && workers.length < 4 && cashCents > 60_000 && tick % 100 === 0) {
    commands.push({ type: 'hire', candidateId: candidate.id });
  }
  return commands;
}
