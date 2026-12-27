/**
 * Idle moments can go by faster: the app then runs more of the same ticks in each second. No rule of the
 * game knows about it. Here is when it is allowed and what ends it, so that it never costs the player
 * something they would have handled at the normal speed.
 */
import { CASH } from '../config/balance.ts';
import type { GameEvent } from '../contracts/api.ts';
import type { GameState } from '../contracts/types.ts';
import { isSevere } from '../rules/tasks.ts';
import { dayOf, isClockRunning, weekdayOf } from '../rules/time.ts';
import { weekSums } from './business/payday.ts';

/** How many times faster. */
export const FAST_TIMES = 5;

/** The clock is stopped, there is work that nobody is doing, or today's payday would make everybody leave. */
export type SlowReason = 'stopped' | 'work' | 'wages';

/** The last day the player can still do something about the wages. */
const isPayday = (tick: number): boolean => weekdayOf(dayOf(tick)) === CASH.paydayWeekday;

/** Why the game may not go faster now, or null when nothing waits for the player. */
export function whyNotFast(state: GameState): SlowReason | null {
  const { tasks, workers, tick, cashCents } = state;
  if (!isClockRunning(state)) return 'stopped';
  if (tasks.some(({ assignee, blockedBy }) => !assignee && !blockedBy)) return 'work';
  if (workers.length > 0 && isPayday(tick) && cashCents + weekSums(state).due < 0) return 'wages';
  return null;
}

/** News the player may want to act on, even when no task waits for them. */
const NEWS: Record<Exclude<GameEvent['type'], 'taskCreated' | 'taskCompleted'>, boolean> = {
  commandRejected: true,
  dayStarted: false,
  taskFailed: false,
  utilityCut: true,
  meetingCalled: true,
  meetingEnded: true,
  promiseBroken: true,
  proposalRequested: true,
  proposalExpired: true,
  proposalAnswered: true,
  buildingGained: true,
  buildingLost: true,
  districtOpened: true,
  // The candidates of the week come with it.
  payday: true,
  workersQuit: true,
  companySold: true,
  gameOver: true,
  // The player did the hiring.
  workerHired: false,
  // It comes with a task of the player, which ends the hurry by itself.
  skillUp: false,
};

/** Whether something in these events, which led to this state, ends the hurry. */
function isNews(events: readonly GameEvent[], state: GameState): boolean {
  return events.some((event) => {
    if (event.type === 'taskCompleted') return event.actorId === state.player.id;
    if (event.type !== 'taskCreated') return NEWS[event.type];
    // One that a worker took at once is their business, unless it is severe.
    const task = state.tasks.find(({ id }) => id === event.taskId);
    return !!task && isSevere(task);
  });
}

/**
 * Whether to go back to the normal speed after a tick. Not when the player arrives: the work starts by itself.
 */
export const endsHurry = (events: readonly GameEvent[], state: GameState): boolean =>
  whyNotFast(state) !== null || isNews(events, state);
