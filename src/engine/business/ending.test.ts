import { describe, expect, it } from 'vitest';
import type { EngineModule, GameEvent } from '../../contracts/api.ts';
import { createEngine } from '../engine.ts';
import { loseBuilding } from '../helpers.ts';
import { businessModule } from './index.ts';
import {
  addWorker, company, expectRejected, fakeCore, lotsOf, manage, startDay,
} from './testing.ts';

const over = (events: GameEvent[]) => events.filter(({ type }) => type === 'gameOver');

/** A running company whose buildings are all lost by trouble at the hook the test asks for. */
function doomed(hook: 'tick' | 'dayStart') {
  const fate = { strike: false };
  const trouble: EngineModule = {
    id: 'trouble',
    [hook](ctx: Parameters<NonNullable<EngineModule['tick']>>[0]) {
      if (!fate.strike) return;
      for (const { id } of ctx.state.buildings) loseBuilding(ctx, id);
    },
  };
  const engine = createEngine([fakeCore(), trouble, businessModule]);
  const state = engine.create(1);
  const send = () => engine.advance(state, []);
  engine.advance(state, [{ type: 'chooseFirstShop', lotId: lotsOf(state, 'shop')[0]!.id }]);
  return { engine, state, send, fate };
}

describe('game over', () => {
  it.each([0, -1])('ends when the last building is lost with %i cents', (cash) => {
    const { state, send, fate } = doomed('tick');
    state.cashCents = cash;
    expect(over(send())).toEqual([]);
    fate.strike = true;
    const events = send();
    expect(over(events)).toEqual([{ type: 'gameOver' }]);
    expect(events.at(-1)).toEqual({ type: 'gameOver' });
    expect(state.phase).toBe('gameOver');
    expect(send()).toEqual([]);
  });

  it('goes on with no building and one cent', () => {
    const { state, send, fate } = doomed('tick');
    state.cashCents = 1;
    fate.strike = true;
    expect(over(send())).toEqual([]);
    expect(state.phase).toBe('running');
  });

  it('goes on with a building and no money', () => {
    const { state, send } = company();
    state.cashCents = -5_000;
    expect(over(send())).toEqual([]);
    expect(state.phase).toBe('running');
  });

  it('ends when a missed meeting takes the last building at the start of a day', () => {
    const game = doomed('dayStart');
    game.state.cashCents = 0;
    game.fate.strike = true;
    expect(over(startDay(game as unknown as Parameters<typeof startDay>[0], 1))).toHaveLength(1);
    expect(game.state.phase).toBe('gameOver');
  });

  // No building; the week's rent of 5,000 is all that happens.
  it.each([[5_000, 1], [5_001, 0]])('is decided after payday: %i cents and the rent', (cash, endings) => {
    const game = company();
    game.state.buildings = [];
    game.state.cashCents = cash;
    expect(over(game.send())).toEqual([]);
    const events = startDay(game, 7);
    expect(over(events)).toHaveLength(endings);
    expect(events.map(({ type }) => type).indexOf('payday')).toBeGreaterThan(-1);
    if (endings) expect(events.at(-1)).toEqual({ type: 'gameOver' });
  });

  it('ends when the last money is spent with no building', () => {
    const game = company();
    const { state, send } = game;
    state.buildings = [];
    state.cashCents = 40_000;
    expect(over(send({ type: 'upgradeVehicles' }))).toHaveLength(1);
  });
});

describe('selling the company', () => {
  function seller(profits: number[], cash: number, buildings = 5) {
    const game = company();
    manage(game.state, buildings);
    game.state.weeklyProfitCents = profits;
    game.state.cashCents = cash;
    return game;
  }

  function sell(game: ReturnType<typeof seller>) {
    return game.send({ type: 'sellCompany' });
  }

  it('needs five buildings', () => {
    expectRejected(seller([10_000], 1_000, 4), { type: 'sellCompany' }, 'tooFewBuildings');
  });

  it.each<[string, number[], number, number, number]>([
    // 110,001 / 4 = 27,500.25, times 8
    ['four weeks', [10_000, 20_000, 30_000, 50_001], 7_000, 220_002, 227_002],
    // 30,001 / 3 * 8 = 80,002.67
    ['three weeks, to the cent', [10_000, 10_000, 10_001], 0, 80_003, 80_003],
    ['one week', [12_000], 500, 96_000, 96_500],
    ['a loss and a gain', [-30_000, 50_000], 1_000, 80_000, 81_000],
    ['losses only', [-10_000, -20_000], 9_000, 0, 9_000],
    ['the first week', [], 9_000, 0, 9_000],
    ['negative cash the value covers', [10_000], -30_000, 80_000, 50_000],
    ['negative cash the value does not cover', [10_000], -100_000, 80_000, 0],
  ])('sells with %s', (_, profits, cash, value, carried) => {
    const game = seller(profits, cash);
    const events = sell(game);
    expect(events).toEqual([{ type: 'companySold', valueCents: value }]);
    expect(game.state.cashCents).toBe(carried);
    expect(game.state.phase).toBe('choosingShop');
  });

  it('leaves nothing of the old company', () => {
    const game = seller([10_000], 1_000);
    const { engine, state, send } = game;
    state.reputation = 80;
    state.vehicleLevel = 2;
    state.autoPricePercent = 90;
    addWorker(state);
    startDay(game, 7);
    expect(state.workers).toHaveLength(1);
    // Set after that payday, which clears them. Weekend pay still owed is not taken from the sale.
    state.overtimeCents = 100;
    state.weekCommissionCents = 100;
    state.weeklyProfitCents = [10_000];
    state.cashCents = 1_000;
    const old = state.seed;
    send({ type: 'sellCompany' });
    expect(state.seed).not.toBe(old);
    // Only what the player learnt goes along: level 3 is 80 points in each department.
    const fresh = structuredClone(engine.create(state.seed, 81_000));
    fresh.player.skills = { office: 80, cleaning: 80, maintenance: 80 };
    expect(state).toEqual(fresh);
  });

  it('starts over with a marketplace of its own on day 0', () => {
    const game = seller([10_000], 1_000);
    const { state, send } = game;
    startDay(game, 7);
    state.weeklyProfitCents = [10_000];
    sell(game);
    expect(state.candidates).toEqual([]);
    expect(state.tick).toBe(0);
    send({ type: 'chooseFirstShop', lotId: lotsOf(state, 'shop')[0]!.id });
    expect(state.candidates).toHaveLength(6);
    expect(state.tick).toBe(1);
    expect(state.phase).toBe('running');
  });

  it('can be done again, on the new company’s own figures', () => {
    const game = seller([50_000], 1_000);
    const { state, send } = game;
    sell(game);
    expectRejected(game, { type: 'sellCompany' }, 'notNow');
    send({ type: 'chooseFirstShop', lotId: lotsOf(state, 'shop')[0]!.id });
    expectRejected(game, { type: 'sellCompany' }, 'tooFewBuildings');
    manage(state, 5);
    expect(sell(game)).toEqual([{ type: 'companySold', valueCents: 0 }]);
    expect(state.cashCents).toBe(401_000);
  });
});
