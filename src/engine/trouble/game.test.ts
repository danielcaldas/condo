// Four weeks with the real core, trouble and business modules, for a company that copes: helpers
// take the routine work by automatic assignment and the player sees to meetings and inspections.
// The helpers down tools for a while, which is what brings the trouble.
import { describe, expect, it } from 'vitest';
import { MEETING } from '../../config/balance.ts';
import type { Command, GameEvent } from '../../contracts/api.ts';
import type { GameState, Size } from '../../contracts/types.ts';
import { checkState } from '../../testing/check.ts';
import { makeWorker } from '../../testing/make.ts';
import { businessModule } from '../business/index.ts';
import { coreModule } from '../core/index.ts';
import { createEngine } from '../engine.ts';
import { addBuilding, isLotFree } from '../helpers.ts';
import { possibleScore, troubleModule } from './index.ts';

const FOUR_WEEKS = 4 * 7 * 300;
/** Added to the starter building. */
const SIZES: Size[] = ['M', 'L', 'S', 'M', 'L'];
const HELPERS = 4;
const STRIKE = { from: 7 * 300, to: 16 * 300 };

/**
 * Promises whenever the meeting can still be won, and otherwise gives the owner's favourite answer.
 * The second meeting gets silence, so that one is lost.
 */
function answer(state: GameState, meetings: number): Command {
  if (meetings === 1) return { type: 'meetingTimeout' };
  const { complaints, current, score } = state.meeting!;
  const { owner } = complaints[current]!;
  const best = score + MEETING.scores[owner].promise + possibleScore(complaints.slice(current + 1));
  if (best >= complaints.length + 1) return { type: 'answerComplaint', response: 'promise' };
  const favourite = { amelia: 'apologise', fonseca: 'evidence', vasconcelos: 'promise', cardoso: 'blame' } as const;
  return { type: 'answerComplaint', response: favourite[owner] };
}

/**
 * The player goes to any called meeting, and otherwise inspects, or does the oldest open task.
 * A forgotten inspection is never done, which breaks its promise.
 */
function nextCommand(state: GameState, meetings: number, forgotten: Set<string>): Command | undefined {
  if (state.meeting) return answer(state, meetings);
  const open = state.tasks.filter(
    ({ id, blockedBy, assignee }) => blockedBy === null && assignee === null && !forgotten.has(id),
  );
  const current = state.tasks.find(({ id }) => id === state.player.job?.taskId);
  const meeting = open.find(({ kind }) => kind === 'meeting');
  if (meeting && current?.kind !== 'meeting') return { type: 'startTask', taskId: meeting.id };
  const next = open.find(({ kind }) => kind === 'inspection') ?? open[0];
  if (!state.player.job && next) return { type: 'startTask', taskId: next.id };
  return undefined;
}

function play(seed: number) {
  const engine = createEngine([coreModule, troubleModule, businessModule]);
  const state = engine.create(seed);
  const lots = () => state.town.districts[0]!.lots;
  engine.advance(state, [{ type: 'chooseFirstShop', lotId: lots().find(({ kind }) => kind === 'shop')!.id }]);
  for (const size of SIZES) {
    const lot = lots().find((entry) => entry.kind === 'building' && isLotFree(state, entry.id))!;
    addBuilding({ state, emit: () => {} }, { lotId: lot.id, size, weeklyFeeCents: 10_000 });
  }
  for (let i = 0; i < HELPERS; i += 1) {
    state.workers.push(makeWorker({ id: `helper-${i}`, pos: { ...state.player.pos }, speedLevel: 3 }));
  }
  // Their wages come to more than these fees, and this is not about money: none may quit.
  state.cashCents = 1_000_000;

  const seen = new Set<string>();
  const events: GameEvent[] = [];
  let meetings = 0;
  // The first inspection and every fourth one after it.
  const forgotten = new Set<string>();
  let inspections = 0;
  for (let step = 0; state.tick < FOUR_WEEKS; step += 1) {
    if (step > 2 * FOUR_WEEKS) throw new Error(`The clock is stuck at tick ${state.tick}`);
    const striking = state.tick >= STRIKE.from && state.tick < STRIKE.to;
    for (const worker of state.workers) {
      worker.departments = striking ? [] : ['office', 'cleaning', 'maintenance'];
    }
    const command = nextCommand(state, meetings, forgotten);
    const promised = state.promises.map(({ taskId }) => taskId);
    const emitted = engine.advance(state, command ? [command] : []);
    for (const event of emitted) {
      seen.add(event.type);
      if (event.type === 'commandRejected') throw new Error(`Rejected ${event.command}: ${event.reason}`);
      if (event.type === 'meetingEnded') {
        meetings += 1;
        seen.add(event.won ? 'won' : 'lost');
      }
      if (event.type === 'taskCreated' && event.kind === 'inspection') {
        seen.add('inspection');
        if (inspections++ % 4 === 0) forgotten.add(event.taskId);
      }
      if (event.type === 'taskCompleted' && promised.includes(event.taskId)) seen.add('promiseKept');
    }
    events.push(...emitted);
    const news = emitted.some(({ type }) => type.startsWith('meeting') || type.startsWith('promise'));
    if (news || state.meeting || step % 100 === 0) checkState(state);
  }
  checkState(state);
  return { state, events, seen };
}

const OUTCOMES = [
  'meetingCalled', 'won', 'lost', 'inspection', 'promiseKept', 'promiseBroken', 'buildingLost',
  'proposalRequested',
];

describe('weeks of the whole engine', () => {
  it.each([1, 2, 3])('keeps most buildings through meetings and promises, seed %i', (seed) => {
    const { state, seen } = play(seed);
    expect([...seen]).toEqual(expect.arrayContaining(OUTCOMES));
    expect(state.workers).toHaveLength(HELPERS);
    // Six at the start, and one meeting is thrown away.
    expect(state.buildings.length).toBeGreaterThanOrEqual(5);
  }, 60_000);

  it('gives the same game for the same seed', () => {
    const first = play(1);
    const again = play(1);
    expect(again.events).toEqual(first.events);
    expect(again.state).toStrictEqual(first.state);
  }, 60_000);
});
