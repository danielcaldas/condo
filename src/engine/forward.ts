/**
 * Idle moments can go by faster: the app then runs more of the same ticks in each second. No rule of the
 * game knows about it. Here is when it is allowed and what ends it, so that it never costs the player
 * something they would have handled at the normal speed.
 */
import { ISSUES, TIME } from '../config/balance.ts';
import type { GameEvent } from '../contracts/api.ts';
import type { GameState } from '../contracts/types.ts';
import { dayOf, weekdayOf } from '../rules/time.ts';
import { weekSums } from './business/payday.ts';

/** How many times faster. */
export const FAST_TIMES = 5;

/** The clock is stopped, there is work that nobody is doing, or today's payday would make everybody leave. */
export type SlowReason = 'stopped' | 'work' | 'wages';

/** The last day the player can still do something about the wages. */
const isPayday = (tick: number): boolean => weekdayOf(dayOf(tick)) === TIME.daysPerWeek - 1;

/** Why the game may not go faster now, or null when nothing waits for the player. */
export function whyNotFast(state: GameState): SlowReason | null {
  const { phase, paused, meeting, tasks, workers, tick, cashCents } = state;
  if (phase !== 'running' || paused || meeting) return 'stopped';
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
};

export const isTravelling = ({ player }: GameState): boolean => player.job?.phase === 'travel';

/** Whether something in these events, which led to this state, ends the hurry. */
function isNews(events: readonly GameEvent[], state: GameState): boolean {
  return events.some((event) => {
    if (event.type === 'taskCompleted') return event.actorId === state.player.id;
    if (event.type !== 'taskCreated') return NEWS[event.type];
    // One that a worker took at once is their business, unless it is severe.
    const task = state.tasks.find(({ id }) => id === event.taskId);
    return !!task?.issue && ISSUES[task.issue].severity === 'severe';
  });
}

/** Whether to go back to the normal speed after a tick. `wasTravelling` is about the player, before it. */
export const endsHurry = (events: readonly GameEvent[], state: GameState, wasTravelling: boolean): boolean =>
  whyNotFast(state) !== null || isNews(events, state) || (wasTravelling && !isTravelling(state));
