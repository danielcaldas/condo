import { describe, expect, it } from 'vitest';
import type { EngineModule, GameEvent } from '../../contracts/api.ts';
import type { GameState, Size, Task, Worker } from '../../contracts/types.ts';
import { addTask, loseBuilding } from '../helpers.ts';
import { createEngine } from '../engine.ts';
import { businessModule } from './index.ts';
import {
  addWorker, company, fakeCore, lotsOf, manage, startDay,
} from './testing.ts';

/** Weekly wages: 6,000 plus 3,000 a star. */
const FOUR_STARS = { office: 1, cleaning: 2, maintenance: 1 }; // 18,000
const THREE_STARS = { office: 3, cleaning: 0, maintenance: 0 }; // 15,000

type Game = ReturnType<typeof company>;

const moneyEvents = (events: GameEvent[]) =>
  events.filter(({ type }) => type === 'payday' || type === 'workersQuit');

function repair(state: GameState, buildingId: string): Task {
  return addTask({ state, emit: () => {} }, { kind: 'majorRepair', buildingId, baseSeconds: 10, dueTick: 100_000 });
}

/** The starter building, with a fee the test can type. */
function setFee(state: GameState, index: number, fee: number, size: Size = 'S'): string {
  const building = state.buildings[index]!;
  building.weeklyFeeCents = fee;
  building.size = size;
  return building.id;
}

describe('major repair commission', () => {
  it.each([['S', 8_000], ['M', 20_000], ['L', 50_000]] as const)(
    'pays the commission of a %s building into cash at once', (size, cents) => {
      const { state, send } = company();
      const task = repair(state, setFee(state, 0, 11_500, size));
      send({ type: 'startTask', taskId: task.id });
      expect(state.cashCents).toBe(50_000 + cents);
      expect(state.weekCommissionCents).toBe(cents);
    },
  );

  it('pays it whoever does the task', () => {
    let taskId = '';
    const byWorker: EngineModule = {
      id: 'core',
      tick(ctx) {
        const task = ctx.state.tasks.find(({ id }) => id === taskId);
        if (task) ctx.completeTask(task, ctx.state.workers[0]!.id);
      },
    };
    const { state, send } = company(1, byWorker);
    addWorker(state);
    taskId = repair(state, state.buildings[0]!.id).id;
    send();
    expect(state.cashCents).toBe(58_000);
    expect(state.weekCommissionCents).toBe(8_000);
  });

  it('pays nothing for other tasks', () => {
    const { state, send } = company();
    const task = addTask({ state, emit: () => {} }, {
      kind: 'cleaning', buildingId: state.buildings[0]!.id, baseSeconds: 10, dueTick: 100_000,
    });
    send({ type: 'startTask', taskId: task.id });
    expect(state.cashCents).toBe(50_000);
    expect(state.weekCommissionCents).toBe(0);
  });

  it('pays nothing when the building is lost by an earlier module in the same completion', () => {
    const losing: EngineModule = { id: 'trouble', taskCompleted: (ctx, task) => loseBuilding(ctx, task.buildingId!) };
    const engine = createEngine([fakeCore(), losing, businessModule]);
    const state = engine.create(1);
    engine.advance(state, [{ type: 'chooseFirstShop', lotId: lotsOf(state, 'shop')[0]!.id }]);
    const task = repair(state, state.buildings[0]!.id);
    engine.advance(state, [{ type: 'startTask', taskId: task.id }]);
    expect(state.buildings).toEqual([]);
    expect(state.cashCents).toBe(50_000);
    expect(state.weekCommissionCents).toBe(0);
  });
});

describe('payday', () => {
  /*
   * One week by hand. Starting cash 100,000.
   *   Buildings: starter S 11,500 + M 23,000 + L 44,500          = fees         79,000
   *   Workers: four stars 18,000 + three stars 15,000            = wages        33,000
   *   Weekend: the four-star one on Sunday, 1.5 * 18,000 / 5 = 5,400
   *            the three-star one on Saturday, 1.5 * 15,000 / 5 = 4,500 = pay    9,900
   *   Shops: two at 5,000                                        = rent         10,000
   *   Commissions: a repair of the M (20,000) and one of the L (50,000)         70,000
   *
   * Cash:   100,000 + 70,000 during the week = 170,000
   *         170,000 + 79,000 - 33,000 - 9,900 - 10,000 = 196,100
   * Profit: 79,000 + 70,000 - 33,000 - 9,900 - 10,000 = 96,100
   * Reputation: anger 0 and 29 are calm, 30 is not: 50 + 2 * 0.5 = 51
   */
  function workedWeek(): Game & { events: GameEvent[] } {
    const game = company();
    const { state, send } = game;
    state.cashCents = 100_000 + 150_000;
    send({ type: 'buyShop', lotId: lotsOf(state, 'shop')[1]!.id });
    manage(state, 3);
    const [, medium, large] = [
      setFee(state, 0, 11_500), setFee(state, 1, 23_000, 'M'), setFee(state, 2, 44_500, 'L'),
    ];
    state.buildings[1]!.anger = 29;
    state.buildings[2]!.anger = 30;
    const first = addWorker(state, { stars: FOUR_STARS });
    const second = addWorker(state, { stars: THREE_STARS });
    send(
      { type: 'callInWeekend', workerId: first.id, day: 'sun', on: true },
      { type: 'callInWeekend', workerId: second.id, day: 'sat', on: true },
    );
    const tasks = [repair(state, medium!), repair(state, large!)];
    send(...tasks.map((task) => ({ type: 'startTask' as const, taskId: task.id })));
    expect(state.cashCents).toBe(170_000);
    for (let day = 1; day <= 6; day += 1) {
      expect(moneyEvents(startDay(game, day))).toEqual([]);
    }
    expect(state.overtimeCents).toBe(9_900);
    return { ...game, events: startDay(game, 7) };
  }

  it('settles a week worked out by hand', () => {
    const { state, events } = workedWeek();
    expect(moneyEvents(events)).toEqual([{ type: 'payday', profitCents: 96_100 }]);
    expect(state.cashCents).toBe(196_100);
    expect(state.weeklyProfitCents).toEqual([96_100]);
    expect(state.overtimeCents).toBe(0);
    expect(state.weekCommissionCents).toBe(0);
    expect(state.reputation).toBe(51);
    expect(state.workers).toHaveLength(2);
  });

  it('keeps the profits of the last four weeks, the latest last', () => {
    const game = company();
    const { state, send } = game;
    setFee(state, 0, 11_500);
    // Fee 11,500 less rent 5,000 is 6,500; week n adds n repairs of 8,000.
    for (let week = 1; week <= 6; week += 1) {
      for (let n = 0; n < week; n += 1) {
        send({ type: 'startTask', taskId: repair(state, state.buildings[0]!.id).id });
      }
      startDay(game, week * 7);
    }
    expect(state.weeklyProfitCents).toEqual([30_500, 38_500, 46_500, 54_500]);
    // 50,000 at the start, six weeks of 6,500 and 21 repairs.
    expect(state.cashCents).toBe(257_000);
  });

  it('charges whole weeks: what is held on payday pays or is paid in full, what has gone does neither', () => {
    const game = company();
    const { state, send } = game;
    state.cashCents = 500_000;
    setFee(state, 0, 11_500);
    manage(state, 2);
    setFee(state, 1, 23_000);
    const leaving = addWorker(state, { stars: THREE_STARS });
    startDay(game, 4);
    // Friday: one building lost and another won, a shop bought, one person out and one in.
    loseBuilding({ state, emit: () => {} }, state.buildings[1]!.id);
    manage(state, 2);
    setFee(state, 1, 44_500);
    state.candidates = [{ id: 'candidate-late', nameIndex: 1, stars: FOUR_STARS, trait: null }];
    send(
      { type: 'dismiss', workerId: leaving.id },
      { type: 'hire', candidateId: 'candidate-late' },
      { type: 'buyShop', lotId: lotsOf(state, 'shop')[1]!.id },
    );
    // 500,000 less the hire (18,000) and the shop (150,000).
    expect(state.cashCents).toBe(332_000);
    const events = startDay(game, 7);
    // 11,500 + 44,500 - 18,000 - 10,000
    expect(moneyEvents(events)).toEqual([{ type: 'payday', profitCents: 28_000 }]);
    expect(state.cashCents).toBe(360_000);
  });

  it('pays the full wage of a worker who is absent', () => {
    const game = company();
    const { state } = game;
    setFee(state, 0, 11_500);
    for (let i = 0; i < 100; i += 1) addWorker(state, { stars: FOUR_STARS });
    state.cashCents = 2_000_000;
    const events = startDay(game, 7);
    // Some of the hundred stay away that Monday.
    expect(state.workers.some((worker) => worker.absentToday)).toBe(true);
    // 11,500 - 100 x 18,000 - 5,000
    expect(moneyEvents(events)).toEqual([{ type: 'payday', profitCents: -1_793_500 }]);
  });

  it('takes the fee of a building that has called a meeting', () => {
    const game = company();
    const { state } = game;
    const building = setFee(state, 0, 11_500);
    state.buildings[0]!.anger = 100;
    addTask({ state, emit: () => {} }, { kind: 'meeting', buildingId: building, baseSeconds: 0, dueTick: 100_000 });
    expect(moneyEvents(startDay(game, 7))).toEqual([{ type: 'payday', profitCents: 6_500 }]);
  });

  it('adds reputation for calm buildings even when cash ends below zero', () => {
    const game = company();
    addWorker(game.state, { stars: FOUR_STARS });
    game.state.cashCents = 0;
    expect(moneyEvents(startDay(game, 7)).map(({ type }) => type)).toEqual(['payday', 'workersQuit']);
    expect(game.state.reputation).toBe(50.5);
  });

  it('opens a district on the day after the payday that earns the reputation for it', () => {
    const game = company();
    const { state } = game;
    manage(state, 4);
    state.reputation = 54.5;
    expect(startDay(game, 7).map(({ type }) => type)).not.toContain('districtOpened');
    expect(state.reputation).toBe(56.5);
    expect(startDay(game, 8)).toContainEqual({ type: 'districtOpened', index: 1 });
  });

  it('comes after the day’s districts, absences and marketplace', () => {
    const game = company();
    const { state } = game;
    manage(state, 4);
    state.reputation = 55;
    // They hold 34 of the 40 names, and will all quit.
    for (let nameIndex = 0; nameIndex < 34; nameIndex += 1) addWorker(state, { nameIndex, absentToday: true });
    state.cashCents = 0;
    const staff = state.workers;
    const types = startDay(game, 7).map(({ type }) => type);

    expect(types).toContain('workersQuit');
    expect(types.indexOf('districtOpened')).toBeGreaterThan(-1);
    expect(types.indexOf('districtOpened')).toBeLessThan(types.indexOf('payday'));
    // Monday's draw reached them while they were still employed.
    expect(staff.some((worker) => !worker.absentToday)).toBe(true);
    // And the marketplace kept clear of their names: the six that were free.
    expect(state.candidates.map(({ nameIndex }) => nameIndex).sort()).toEqual([34, 35, 36, 37, 38, 39]);
  });

  it('does not take reputation above 100', () => {
    const game = company();
    manage(game.state, 3);
    game.state.reputation = 99.5;
    startDay(game, 7);
    expect(game.state.reputation).toBe(100);
  });
});

describe('when payday leaves no money', () => {
  /** One building at 11,500, one shop and one worker at 18,000: the week costs 11,500. */
  function broke(cash: number) {
    const game = company();
    setFee(game.state, 0, 11_500);
    const worker = addWorker(game.state, { stars: FOUR_STARS });
    game.state.cashCents = cash;
    return { ...game, worker };
  }

  it('keeps the workers at exactly zero', () => {
    const game = broke(11_500);
    expect(moneyEvents(startDay(game, 7))).toEqual([{ type: 'payday', profitCents: -11_500 }]);
    expect(game.state.cashCents).toBe(0);
    expect(game.state.workers).toHaveLength(1);
  });

  it('loses every worker one cent below zero, after payday', () => {
    const game = broke(11_499);
    addWorker(game.state, { stars: FOUR_STARS });
    game.state.cashCents = 29_499;
    const before = game.state.workers;
    const events = startDay(game, 7);
    expect(moneyEvents(events)).toEqual([
      { type: 'payday', profitCents: -29_500 },
      { type: 'workersQuit', count: 2 },
    ]);
    expect(game.state.cashCents).toBe(-1);
    expect(game.state.workers).toEqual([]);
    // A new array, so that a loop over the old one skips nobody.
    expect(before).toHaveLength(2);
  });

  it('says nothing when there was nobody to quit', () => {
    const game = company();
    game.state.cashCents = -100_000;
    expect(moneyEvents(startDay(game, 7)).map(({ type }) => type)).toEqual(['payday']);
  });

  it('frees the tasks of workers who quit while travelling and while working', () => {
    const game = broke(0);
    const { state } = game;
    const other = addWorker(state, { stars: FOUR_STARS });
    const [walking, working] = [repair(state, state.buildings[0]!.id), repair(state, state.buildings[0]!.id)];
    const give = (worker: Worker, task: Task, phase: 'travel' | 'work') => {
      task.assignee = worker.id;
      worker.job = { taskId: task.id, phase, elapsedTicks: 1, totalTicks: 100, attempt: 1 };
    };
    give(game.worker, walking, 'travel');
    const here = game.worker.pos;
    game.worker.movement = {
      route: { path: [here, here], teleportAfter: null, distance: 1 }, elapsedTicks: 1, totalTicks: 100,
    };
    give(other, working, 'work');
    startDay(game, 7);
    expect(state.workers).toEqual([]);
    expect(state.tasks.filter(({ kind }) => kind === 'majorRepair').map(({ assignee }) => assignee))
      .toEqual([null, null]);
  });

});
