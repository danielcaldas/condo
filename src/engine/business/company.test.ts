import { describe, expect, it } from 'vitest';
import { MEETING } from '../../config/balance.ts';
import type { Command, GameEvent } from '../../contracts/api.ts';
import type { GameState, Id, MeetingResponse, Task } from '../../contracts/types.ts';
import { checkState } from '../../testing/check.ts';
import { weeklyWageCents } from '../../rules/money.ts';
import { coreModule } from '../core/index.ts';
import { createEngine } from '../engine.ts';
import { possibleScore, troubleModule } from '../trouble/index.ts';
import { businessModule } from './index.ts';
import { lotsOf } from './testing.ts';

const DAY = 300;

const shopChoice = (state: GameState): Command => ({ type: 'chooseFirstShop', lotId: lotsOf(state, 'shop')[0]!.id });

/** A promise whenever the meeting can still be won after it, otherwise the owner's best answer. */
function answer(state: GameState): Command {
  const { complaints, current, score } = state.meeting!;
  const { owner, resolved } = complaints[current]!;
  const value = (response: MeetingResponse) => (
    response === 'evidence' && !resolved ? MEETING.openProblemEvidenceScore : MEETING.scores[owner][response]
  );
  const best = score + value('promise') + possibleScore(complaints.slice(current + 1));
  if (best >= complaints.length + MEETING.passMargin) return { type: 'answerComplaint', response: 'promise' };
  const responses = Object.keys(MEETING.scores[owner]) as MeetingResponse[];
  return { type: 'answerComplaint', response: responses.sort((a, b) => value(b) - value(a))[0]! };
}

/**
 * The player goes to a called meeting at once. Otherwise proposals come first, as they bring the
 * growth, then whatever falls due soonest. While `slacking`, only proposals get done, which is what
 * brings the first meeting.
 */
function playerChoice(state: GameState, slacking: boolean): Command[] {
  if (state.meeting) return [answer(state)];
  const open = state.tasks.filter((task) => task.assignee === null && task.blockedBy === null);
  const meeting = open.find((task) => task.kind === 'meeting');
  const busyWith = state.tasks.find((task) => task.id === state.player.job?.taskId);
  if (meeting && busyWith?.kind !== 'meeting') return [{ type: 'startTask', taskId: meeting.id }];
  if (state.player.job) return [];
  const rank = (task: Task) => (task.kind === 'proposal' ? 0 : 1);
  const [next] = open
    .filter((task) => !slacking || task.kind === 'proposal')
    .sort((a, b) => rank(a) - rank(b) || a.dueTick - b.dueTick);
  return next ? [{ type: 'startTask', taskId: next.id }] : [];
}

/** Each morning: take on the best candidate while the wages stay easy to pay. */
function hiring(state: GameState): Command[] {
  if (state.tick % DAY !== 1 || state.workers.length >= 2) return [];
  const [best] = [...state.candidates].sort((a, b) => weeklyWageCents(b) - weeklyWageCents(a));
  if (!best || state.cashCents < 3 * weeklyWageCents(best)) return [];
  return [{ type: 'hire', candidateId: best.id }];
}

/** A company and its player, who slacks until the first meeting is called and hires nobody till then. */
function newGame(seed: number) {
  const engine = createEngine([coreModule, troubleModule, businessModule]);
  const state = engine.create(seed);
  const events: GameEvent[] = [];
  /** The tasks of every promise made. */
  const promised = new Set<Id>();
  let slacking = true;
  const send = (...commands: Command[]) => {
    const emitted = engine.advance(state, commands);
    events.push(...emitted);
    for (const { taskId } of state.promises) promised.add(taskId);
    if (emitted.some(({ type }) => type === 'meetingCalled')) slacking = false;
    if (state.meeting || emitted.some(({ type }) => type.startsWith('meeting'))) checkState(state);
  };
  const turn = () => send(...(slacking ? [] : hiring(state)), ...playerChoice(state, slacking));
  send(shopChoice(state), { type: 'setAutoPrice', percent: 70 });
  return { engine, state, events, promised, send, turn };
}

/** Plays on until `done`, or for this many turns, checking the state now and then. */
function playOn({ state, turn }: ReturnType<typeof newGame>, turns: number, done = () => false): void {
  for (let i = 0; i < turns && !done(); i += 1) {
    turn();
    if (i % 101 === 0) checkState(state);
  }
  checkState(state);
}

function wholeStory(seed: number) {
  const game = newGame(seed);
  const { engine, state, events, promised, send } = game;
  // Until it is big enough to sell.
  playOn(game, 40 * 7 * DAY, () => state.town.districts.length > 1 && state.buildings.length >= 5);
  const grown = {
    buildings: state.buildings.length, workers: state.workers.length, cashCents: state.cashCents,
    profits: [...state.weeklyProfitCents], seed: state.seed,
  };
  const sale = engine.advance(state, [{ type: 'sellCompany' }]);
  events.push(...sale);
  checkState(state);
  const sold = structuredClone(state);
  send(shopChoice(state), { type: 'setAutoPrice', percent: 70 });
  const marketplace = state.candidates.length;
  playOn(game, 2 * 7 * DAY);
  return { state, events, promised, grown, sale, sold, marketplace };
}

describe('a whole company, with core, trouble and business', () => {
  it.each([1, 3])('grows, hires, opens a district, is sold and starts again (seed %i)', (seed) => {
    const { state, events, promised, grown, sale, sold, marketplace } = wholeStory(seed);
    const count = (type: GameEvent['type']) => events.filter((event) => event.type === type).length;

    expect(events.filter((event) => event.type === 'commandRejected')).toEqual([]);
    // A meeting was called, answered and won, with a promise that was then kept.
    expect(count('meetingCalled')).toBeGreaterThan(0);
    expect(events).toContainEqual(expect.objectContaining({ type: 'meetingEnded', won: true }));
    expect(promised.size).toBeGreaterThan(0);
    expect(events).toContainEqual(expect.objectContaining({
      type: 'taskCompleted', taskId: expect.toBeOneOf([...promised]),
    }));
    expect(grown.buildings).toBeGreaterThanOrEqual(5);
    expect(grown.workers).toBeGreaterThan(0);
    expect(events).toContainEqual({ type: 'districtOpened', index: 1 });
    expect(grown.profits.length).toBeGreaterThan(1);

    // 8 times the average of the stored weeks.
    const value = Math.max(0, Math.round(8 * grown.profits.reduce((a, b) => a + b, 0) / grown.profits.length));
    expect(value).toBeGreaterThan(0);
    expect(sale).toEqual([{ type: 'companySold', valueCents: value }]);
    expect(sold).toMatchObject({
      phase: 'choosingShop', cashCents: grown.cashCents + value, reputation: 50,
      shops: [], workers: [], tasks: [], weeklyProfitCents: [],
    });
    expect(sold.buildings).toHaveLength(1);
    expect(sold.town.districts).toHaveLength(1);
    expect(sold.seed).not.toBe(grown.seed);
    expect(marketplace).toBe(6);

    // The new company runs: it has had two paydays of its own.
    expect(state.phase).toBe('running');
    expect(state.weeklyProfitCents).toHaveLength(2);
    expect(count('companySold')).toBe(1);

    const again = wholeStory(seed);
    expect(again.state).toEqual(state);
    expect(again.events).toEqual(events);
  }, 30_000);
});
