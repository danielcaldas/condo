import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../contracts/api.ts';
import type { GameState, IssueType, Job } from '../contracts/types.ts';
import { makeIssue, makeTask, makeWorker } from '../testing/make.ts';
import { makeMeeting, makeSample } from '../testing/samples.ts';
import { endsHurry, whyNotFast } from './forward.ts';

/** A company with nothing to do, on this weekday: 0 is Monday. */
function idle(weekday = 2): GameState {
  const state = makeSample('early');
  Object.assign(state, { tasks: [], workers: [], tick: weekday * 300 + 10, cashCents: 50_000 });
  Object.assign(state.player, { job: null, movement: null });
  return state;
}
const job = (phase: Job['phase']): Job => ({ taskId: 'task-1', phase, elapsedTicks: 3, totalTicks: 30, attempt: 1 });

describe('going faster is possible', () => {
  it('when there is nothing to do', () => {
    expect(whyNotFast(idle())).toBeNull();
  });

  it('while somebody is on every task, the player included', () => {
    const state = idle();
    state.player.job = job('work');
    state.workers = [makeWorker()];
    state.tasks = [makeTask({ kind: 'bill', assignee: 'player' }), makeTask({ kind: 'email', id: 'task-2', assignee: 'worker-1' })];
    expect(whyNotFast(state)).toBeNull();
  });

  it('while what is left waits for a task that somebody is on', () => {
    const state = idle();
    state.tasks = [makeTask({ kind: 'bill', assignee: 'player' }), makeIssue({ id: 'task-2', blockedBy: 'task-1' })];
    expect(whyNotFast(state)).toBeNull();
  });
});

describe('going faster is not possible', () => {
  it.each([
    ['paused', { paused: true }],
    ['choosing the shop', { phase: 'choosingShop' as const }],
    ['after the end', { phase: 'gameOver' as const }],
    ['in a meeting', { meeting: makeMeeting().meeting }],
  ])('%s', (_, change) => {
    expect(whyNotFast({ ...idle(), ...change })).toBe('stopped');
  });

  it('while nobody is on a task, however far its deadline and whoever else is busy', () => {
    const state = idle();
    state.workers = [makeWorker()];
    state.player.job = job('work');
    state.tasks = [makeTask({ kind: 'bill', assignee: 'player' }), makeTask({ kind: 'email', id: 'task-2' })];
    expect(whyNotFast(state)).toBe('work');
  });

  it('on the Sunday before a payday that would make the workers leave', () => {
    const sunday = idle(6);
    sunday.workers = [makeWorker()];
    sunday.buildings = [];
    // Rent of 50 euros for each shop, and the wage of a worker with four stars: 60 euros and 30 for each.
    const due = 5_000 * sunday.shops.length + 18_000;
    sunday.cashCents = due - 1;
    expect(whyNotFast(sunday)).toBe('wages');
    expect(whyNotFast({ ...sunday, cashCents: due })).toBeNull();
    // Nobody to lose.
    expect(whyNotFast({ ...sunday, cashCents: 0, workers: [] })).toBeNull();
    // There is still time, and commissions may come in.
    expect(whyNotFast({ ...sunday, tick: 6 * 300 - 1 })).toBeNull();
    expect(whyNotFast({ ...sunday, tick: 6 * 300 })).toBe('wages');
  });
});

describe('what ends it', () => {
  const ends = (events: GameEvent[], state = idle(), wasTravelling = false) => endsHurry(events, state, wasTravelling);

  it('is not a quiet tick, a new day or the work of others', () => {
    expect(ends([])).toBe(false);
    expect(ends([{ type: 'dayStarted', day: 3 }])).toBe(false);
    expect(ends([{ type: 'taskCompleted', taskId: 'x', kind: 'bill', buildingId: null, actorId: 'worker-1' }])).toBe(false);
    expect(ends([{ type: 'taskFailed', taskId: 'x', actorId: 'worker-1' }])).toBe(false);
  });

  it('is a task that nobody took', () => {
    const state = idle();
    state.tasks = [makeTask({ kind: 'email' })];
    expect(ends([{ type: 'taskCreated', taskId: 'task-1', kind: 'email', buildingId: null }], state)).toBe(true);
  });

  it.each<[IssueType, boolean]>([['stuckDoor', false], ['leakingPipe', false], ['powerFailure', true], ['fire', true]])(
    'is a severe issue even when a worker took it at once: %s', (issue, severe) => {
      const state = idle();
      state.tasks = [makeIssue({ issue, assignee: 'worker-1' })];
      expect(ends([{ type: 'taskCreated', taskId: 'task-1', kind: 'issue', buildingId: 'building-1' }], state)).toBe(severe);
    });

  it('is the end of what the player was doing', () => {
    expect(ends([{ type: 'taskCompleted', taskId: 'x', kind: 'bill', buildingId: null, actorId: 'player' }])).toBe(true);
  });

  it('is the arrival of the player, not the trip', () => {
    const state = idle();
    state.player.job = job('travel');
    expect(ends([], state, true)).toBe(false);
    state.player.job = job('work');
    expect(ends([], state, true)).toBe(true);
    expect(ends([], state, false)).toBe(false);
  });

  it.each<GameEvent>([
    { type: 'proposalRequested', proposalId: 'p' },
    { type: 'proposalExpired', proposalId: 'p' },
    { type: 'proposalAnswered', proposalId: 'p', won: false },
    { type: 'buildingGained', buildingId: 'b' },
    { type: 'buildingLost', buildingId: 'b' },
    { type: 'utilityCut', buildingId: 'b', utility: 'power' },
    { type: 'meetingCalled', buildingId: 'b' },
    { type: 'meetingEnded', buildingId: 'b', won: true, score: 5 },
    { type: 'promiseBroken', buildingId: 'b' },
    { type: 'districtOpened', index: 1 },
    { type: 'payday', profitCents: 5_000 },
    { type: 'workersQuit', count: 2 },
    { type: 'companySold', valueCents: 1 },
    { type: 'gameOver' },
    { type: 'commandRejected', command: 'hire', reason: 'notNow' },
  ])('is news: $type', (event) => {
    expect(ends([{ type: 'dayStarted', day: 3 }, event])).toBe(true);
  });
});
