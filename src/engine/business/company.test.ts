import { beforeAll, describe, expect, it } from 'vitest';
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

const isBigEnough = (state: GameState) => state.town.districts.length > 1 && state.buildings.length >= 5;

function wholeStory(seed: number) {
  const game = newGame(seed);
  const { engine, state, events, promised, send } = game;
  playOn(game, 40 * 7 * DAY, () => isBigEnough(state) || state.phase !== 'running');
  // How a company fares is luck: one that never gets this big has no second half.
  if (!isBigEnough(state)) return { state, events, promised, sequel: null };
  const grown = {
    workers: state.workers.length, cashCents: state.cashCents, profits: [...state.weeklyProfitCents], seed: state.seed,
  };
  const sale = engine.advance(state, [{ type: 'sellCompany' }]);
  events.push(...sale);
  checkState(state);
  const sold = structuredClone(state);
  send(shopChoice(state), { type: 'setAutoPrice', percent: 70 });
  const marketplace = state.candidates.length;
  playOn(game, 2 * 7 * DAY);
  return { state, events, promised, sequel: { grown, sale, sold, marketplace } };
}

describe('whole companies, with core, trouble and business', () => {
  const SEEDS = [1, 2, 3, 4, 5, 6];
  const stories = new Map<number, ReturnType<typeof wholeStory>>();
  beforeAll(() => {
    for (const seed of SEEDS) stories.set(seed, wholeStory(seed));
  }, 60_000);

  it.each(SEEDS)('take every command, and play the same way again (seed %i)', (seed) => {
    const { state, events } = stories.get(seed)!;
    expect(events.filter((event) => event.type === 'commandRejected')).toEqual([]);
    const again = wholeStory(seed);
    expect(again.state).toEqual(state);
    expect(again.events).toEqual(events);
  }, 30_000);

  it.each(SEEDS)('are sold for what they earn and start again, once big enough (seed %i)', (seed) => {
    const { state, events, sequel } = stories.get(seed)!;
    const sales = events.filter(({ type }) => type === 'companySold');
    if (!sequel) return expect(sales).toEqual([]);
    const { grown, sale, sold, marketplace } = sequel;
    expect(events).toContainEqual({ type: 'districtOpened', index: 1 });
    expect(grown.profits.length).toBeGreaterThan(1);

    // 8 times the average of the stored weeks.
    const value = Math.max(0, Math.round(8 * grown.profits.reduce((a, b) => a + b, 0) / grown.profits.length));
    expect(sale).toEqual([{ type: 'companySold', valueCents: value }]);
    expect(sales).toHaveLength(1);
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
  });

  // Each of these in one company at least: which one is luck, and changes with every number of the balance.
  it.each<[string, (story: ReturnType<typeof wholeStory>) => boolean]>([
    ['win a meeting', ({ events }) => events.some((event) => event.type === 'meetingEnded' && event.won)],
    ['keep a promise', ({ events, promised }) => events.some((event) => event.type === 'taskCompleted' && promised.has(event.taskId))],
    ['are sold with staff', ({ sequel }) => sequel !== null && sequel.grown.workers > 0],
    ['are sold for money', ({ sequel }) => sequel !== null && sequel.sale.some((event) => event.type === 'companySold' && event.valueCents > 0)],
  ])('%s', (_, happens) => {
    expect([...stories.values()].filter(happens).length).toBeGreaterThan(0);
  });
});
