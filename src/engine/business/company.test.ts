import { describe, expect, it } from 'vitest';
import type { Command, GameEvent } from '../../contracts/api.ts';
import type { GameState, Task } from '../../contracts/types.ts';
import { checkState } from '../../testing/check.ts';
import { weeklyWageCents } from '../../rules/money.ts';
import { coreModule } from '../core/index.ts';
import { createEngine } from '../engine.ts';
import { troubleModule } from '../trouble/index.ts';
import { businessModule } from './index.ts';
import { lotsOf } from './testing.ts';

const DAY = 300;

const shopChoice = (state: GameState): Command => ({ type: 'chooseFirstShop', lotId: lotsOf(state, 'shop')[0]!.id });

/**
 * The player takes proposals first, as they bring the growth, then whatever falls due soonest. A
 * meeting stops the clock until it is answered.
 */
function playerChoice(state: GameState): Command[] {
  if (state.meeting) return [{ type: 'answerComplaint', response: 'promise' }];
  if (state.player.job) return [];
  const rank = (task: Task) => (task.kind === 'proposal' ? 0 : 1);
  const [next] = state.tasks
    .filter((task) => task.assignee === null && task.blockedBy === null)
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

/** Plays a company until it is big enough to sell, sells it and plays the next one for a week. */
function play(seed: number) {
  const engine = createEngine([coreModule, troubleModule, businessModule]);
  const state = engine.create(seed);
  const events: GameEvent[] = [];
  const send = (...commands: Command[]) => events.push(...engine.advance(state, commands));
  send(shopChoice(state), { type: 'setAutoPrice', percent: 70 });

  const ready = () => state.town.districts.length > 1 && state.buildings.length >= 5;
  let ticks = 0;
  while (!ready() && state.phase === 'running' && ticks < 40 * 7 * DAY) {
    send(...hiring(state), ...playerChoice(state));
    ticks += 1;
    if (ticks % 101 === 0) checkState(state);
  }
  checkState(state);
  return { engine, state, events, send, ticks };
}

/** Plays on for this many ticks, checking the state now and then. */
function playOn({ state, send }: ReturnType<typeof play>, ticks: number): void {
  for (let i = 0; i < ticks; i += 1) {
    send(...hiring(state), ...playerChoice(state));
    if (i % 101 === 0) checkState(state);
  }
  checkState(state);
}

function wholeStory(seed: number) {
  const game = play(seed);
  const { engine, state, events, send } = game;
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
  return { state, events, grown, sale, sold, marketplace };
}

describe('a whole company, with core, trouble and business', () => {
  it.each([1, 3])('grows, hires, opens a district, is sold and starts again (seed %i)', (seed) => {
    const { state, events, grown, sale, sold, marketplace } = wholeStory(seed);
    const count = (type: GameEvent['type']) => events.filter((event) => event.type === type).length;

    expect(events.filter((event) => event.type === 'commandRejected')).toEqual([]);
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
