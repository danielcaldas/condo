import { beforeAll, describe, expect, it } from 'vitest';
import type { Command, GameEvent } from '../src/contracts/api.ts';
import type { Complaint, Department, GameState, MeetingResponse, OwnerId, Task } from '../src/contracts/types.ts';
import { randomFrom } from '../src/rules/random.ts';
import { makeTask, makeWorker } from '../src/testing/make.ts';
import { makeMeeting, makeSample } from '../src/testing/samples.ts';
import { bestResponse, createBot, isCoping } from './bot.ts';
import { applyOverrides } from './overrides.ts';
import { playGame, realEngine } from './play.ts';
import type { GameResult } from './results.ts';
import { STRATEGIES, strategyByName } from './strategies.ts';

const DAY = 300;
const WEEK = 7 * DAY;

interface Moment { tick: number; command: Command; state: GameState }
interface Game { moments: Moment[]; events: GameEvent[]; pauses: number[]; departments: Set<string>; prices: Set<number>; stars: Department[][] }

/** Everything a player cannot see. Reading it is an error. */
function onlyVisible(state: GameState): GameState {
  return new Proxy(state, {
    get(target, key) {
      if (key === 'rng' || key === 'seed' || key === 'relapses' || key === 'nextId') throw new Error(`The bot looked at ${key}`);
      return Reflect.get(target, key) as unknown;
    },
  });
}

/** Plays with the real engine and notes when each command was sent and how long the player paused before it. */
function watch(name: string, seed: number, weeks: number): Game {
  const engine = realEngine();
  const state = engine.create(seed);
  const bot = createBot(strategyByName(name), seed);
  const game: Game = { moments: [], events: [], pauses: [], departments: new Set(), prices: new Set(), stars: [] };
  let freeSince: number | null = null;
  while (state.tick < weeks * WEEK && state.phase !== 'gameOver') {
    const { tick } = state;
    const inMeeting = state.meeting !== null;
    const commands = bot.act(onlyVisible(state));
    for (const command of commands) {
      game.moments.push({ tick, command, state });
      if (command.type === 'hire') {
        const { stars } = state.candidates.find(({ id }) => id === command.candidateId)!;
        game.stars.push((Object.keys(stars) as Department[]).filter((department) => stars[department] > 0));
      }
      if (inMeeting) continue;
      if (freeSince !== null) game.pauses.push(tick - freeSince);
      // A click is over at once; a task when the player is free again.
      freeSince = command.type === 'startTask' || command.type === 'chooseFirstShop' ? null : tick;
    }
    const wasBusy = state.player.job !== null || commands.some(({ type }) => type === 'startTask');
    game.events.push(...engine.advance(state, commands));
    if (wasBusy && !state.player.job) freeSince = state.tick;
    game.prices.add(state.autoPricePercent);
    // By the second day everybody hired in the morning has their departments.
    if (state.tick % DAY === 0) for (const { departments } of state.workers) game.departments.add(departments.join());
  }
  return game;
}

const types = (game: Game) => new Set(game.moments.map(({ command }) => command.type));

describe('the strategies', () => {
  const games = new Map<string, Game>();
  beforeAll(() => {
    for (const { name } of STRATEGIES) games.set(name, watch(name, 3, 12));
  }, 60_000);

  it('are the ones the spec asks for', () => {
    expect(STRATEGIES.map(({ name }) => name).sort()).toEqual([
      'mixed', 'mixed-110', 'mixed-120', 'mixed-140', 'mixed-60', 'mixed-80', 'mixed-90',
      'rush-cleaning', 'rush-maintenance', 'rush-office', 'solo',
    ]);
    expect(STRATEGIES.map(({ pricePercent }) => pricePercent).sort((a, b) => a - b))
      .toEqual([60, 80, 90, 100, 100, 100, 100, 100, 110, 120, 140]);
  });

  it('never send a command the engine refuses', () => {
    for (const { events } of games.values()) expect(events.filter(({ type }) => type === 'commandRejected')).toEqual([]);
  });

  it('solo has no staff', () => {
    const sent = types(games.get('solo')!);
    for (const type of ['hire', 'upgrade', 'specialize', 'setDepartments', 'assignWorker'] as const) expect(sent).not.toContain(type);
    expect(sent).toContain('startTask');
  });

  it.each(['cleaning', 'office', 'maintenance'] as const)('a rush to %s has people for that only', (department) => {
    let hired = 0;
    for (const seed of [1, 2, 3, 4]) {
      const game = watch(`rush-${department}`, seed, 10);
      hired += game.stars.length;
      for (const skills of game.stars) expect(skills).toContain(department);
      for (const departments of game.departments) expect(departments).toBe(department);
    }
    expect(hired).toBeGreaterThan(0);
  });

  it('mixed hires for every department and improves its people', () => {
    const game = games.get('mixed')!;
    expect(new Set(game.stars.flat())).toEqual(new Set(['office', 'cleaning', 'maintenance']));
    expect(types(game)).toContain('upgrade');
  });

  it.each(STRATEGIES.map(({ name, pricePercent }) => [name, pricePercent] as const))(
    '%s asks for %i%% of the suggestion, or for what nobody pays while it is full', (name, percent) => {
      // The first moments are at the 100% every company starts with.
      const allowed = new Set([100, percent, 300]);
      const { prices } = games.get(name)!;
      for (const price of prices) expect(allowed).toContain(price);
      expect(prices).toContain(percent);
    },
  );
});

describe('the human pause', () => {
  it('comes before everything the player does, after a task as well as after a click', () => {
    for (const name of ['solo', 'mixed']) {
      const { pauses } = watch(name, 5, 12);
      expect(pauses.length).toBeGreaterThan(100);
      // 1.5 s at 10 ticks a second. Longer ones are times without work.
      expect(Math.min(...pauses)).toBe(15);
      const busy = pauses.filter((pause) => pause <= 20);
      expect(new Set(busy)).toEqual(new Set([15, 16, 17, 18, 19, 20]));
    }
  });

  it('costs clock time: a day of ten-second tasks holds two at most', () => {
    const state = makeSample('early');
    state.tick = DAY;
    state.meeting = null;
    state.proposals = [];
    state.workers = [];
    state.buildings = state.buildings.slice(0, 1);
    const building = state.buildings[0]!;
    building.anger = 0;
    state.tasks = Array.from({ length: 5 }, (_, i) => makeTask({ kind: 'cleaning', id: `task-${9000 + i}`, buildingId: building.id, dueTick: 2 * DAY, baseSeconds: 10 }));
    state.player.job = null;
    state.player.movement = null;
    const engine = realEngine();
    const bot = createBot(strategyByName('solo'), 1);
    let done = 0;
    while (state.tick < 2 * DAY) {
      const events = engine.advance(state, bot.act(state));
      done += events.filter((event) => event.type === 'taskCompleted' && event.kind === 'cleaning').length;
    }
    expect(done).toBe(2);
  });
});

describe('one game', () => {
  it('is the same every time for one seed, and another for another seed', () => {
    const engine = realEngine();
    const mixed = strategyByName('mixed');
    const first = playGame(engine, mixed, 7, 8);
    // In between, to show that an engine carries nothing over.
    const other = playGame(engine, mixed, 8, 8);
    expect(playGame(engine, mixed, 7, 8)).toEqual(first);
    expect(playGame(realEngine(), mixed, 7, 8)).toEqual(first);
    expect({ ...other, seed: 7 }).not.toEqual(first);
  });

  it('writes down every week and what happened', () => {
    const events: GameEvent[] = [];
    const result = playGame(realEngine(), strategyByName('mixed'), 3, 10, (_state, _commands, happened) => void events.push(...happened));
    const count = (type: GameEvent['type']) => events.filter((event) => event.type === type).length;
    expect(result.weeks).toHaveLength(10);
    expect(result.weeks.map(({ profitCents }) => profitCents))
      .toEqual(events.flatMap((event) => (event.type === 'payday' ? [event.profitCents] : [])));
    // Every tick of the last week is accounted for.
    const { travel, work, other } = result.weeks[9]!.playerTicks;
    expect(travel + work + other).toBe(WEEK);
    expect(result.proposals.requested).toBe(count('proposalRequested'));
    // One building at the start.
    expect(result.weeks[9]!.buildings).toBe(1 + result.proposals.won - result.buildingsLost);
    expect(result.weeks[9]!.workers).toBe(result.hires - result.dismissals - result.workersQuit);
    expect(result.firstHireWeek).toBeLessThanOrEqual(10);
    expect(result.cashCents).toBe(result.weeks[9]!.cashCents);
  });
});

describe('the counts of a game', () => {
  it('follow the events, in a company that has trouble', () => {
    const events: GameEvent[] = [];
    let firstHire = 0;
    let dismissals = 0;
    const result = playGame(realEngine(), strategyByName('rush-cleaning'), 7, 30, (state, commands, happened) => {
      events.push(...happened);
      dismissals += commands.filter(({ type }) => type === 'dismiss').length;
      if (!firstHire && commands.some(({ type }) => type === 'hire')) firstHire = Math.floor((state.tick - 1) / WEEK) + 1;
    });
    const count = (test: (event: GameEvent) => boolean) => events.filter(test).length;
    const won = count((event) => event.type === 'meetingEnded' && event.won);
    const badlyAnswered = count((event) => event.type === 'meetingEnded' && !event.won);
    const lost = count((event) => event.type === 'buildingLost');
    // Otherwise this game shows nothing: choose another seed.
    expect(result.hires).toBeGreaterThan(1);
    expect(badlyAnswered).toBeGreaterThan(0);
    expect(won).toBeGreaterThan(0);
    expect(dismissals).toBeGreaterThan(0);

    expect(result.dismissals).toBe(dismissals);
    expect(result.meetings).toEqual({ called: count(({ type }) => type === 'meetingCalled'), won, lost });
    expect(result.buildingsLost).toBe(lost);
    expect(result.weeks.reduce((sum, week) => sum + week.meetings, 0)).toBe(result.meetings.called);
    expect(result.weeks.some(({ upset }) => upset > 0)).toBe(true);
    expect(result.weeks.some(({ late }) => late > 0)).toBe(true);
    expect(result.brokenPromises).toBe(count(({ type }) => type === 'promiseBroken'));
    expect(result.firstHireWeek).toBe(firstHire);
  });
});

describe('the counts of rich games', () => {
  const SEEDS = [1, 2, 3, 4, 5];
  const games = new Map<number, { result: GameResult; count: (...types: Command['type'][]) => number }>();
  beforeAll(() => {
    for (const seed of SEEDS) {
      const sent: string[] = [];
      const result = playGame(realEngine(), strategyByName('mixed'), seed, 30, (_state, commands) => void sent.push(...commands.map(({ type }) => type)));
      games.set(seed, { result, count: (...types) => sent.filter((type) => types.some((wanted) => wanted === type)).length });
    }
  }, 60_000);

  it.each(SEEDS)('have their shops, vehicles and training (seed %i)', (seed) => {
    const { result, count } = games.get(seed)!;
    expect(result.shopsBought).toBe(count('buyShop'));
    expect(result.weeks.at(-1)!.shops).toBe(1 + result.shopsBought);
    expect(result.vehicleLevel).toBe(count('upgradeVehicles'));
    expect(result.upgrades).toBe(count('upgrade', 'specialize'));
  });

  // In one game at least: which one is luck, and changes with every number of the balance.
  it.each(['buyShop', 'upgradeVehicles', 'upgrade'] as const)('%s happens', (type) => {
    expect([...games.values()].some(({ count }) => count(type) > 0)).toBe(true);
  });
});

describe('growth', () => {
  /** A company with this many buildings, of which some are upset. */
  function company(buildings: number, upset: number, anger = 30): GameState {
    const state = makeSample('early');
    const [model] = state.buildings;
    state.buildings = Array.from({ length: buildings }, (_, i) => ({ ...model!, id: `building-${9000 + i}`, anger: i < upset ? anger : 0 }));
    return state;
  }

  it('waits while more than one building in ten is upset', () => {
    expect(isCoping(company(9, 0))).toBe(true);
    expect(isCoping(company(9, 1))).toBe(false);
    expect(isCoping(company(10, 1))).toBe(true);
    expect(isCoping(company(20, 2))).toBe(true);
    expect(isCoping(company(20, 3))).toBe(false);
    // 30 is where a building stops bringing reputation.
    expect(isCoping(company(9, 9, 29))).toBe(true);
  });

  /** What a bot does in its first morning in a small company with nothing but a request to answer. */
  function morning(change: (state: GameState) => void): Command[] {
    const engine = realEngine();
    const state = engine.create(4);
    engine.advance(state, [{ type: 'chooseFirstShop', lotId: state.town.districts[0]!.lots.find(({ kind }) => kind === 'shop')!.id }]);
    state.tasks = [makeTask({ kind: 'proposal', proposalId: 'proposal-9000', dueTick: 4 * DAY })];
    state.cashCents = 0;
    change(state);
    const bot = createBot(strategyByName('mixed'), 4);
    const sent: Command[] = [];
    for (; state.tick < 100 && sent.length === 0; state.tick += 1) sent.push(...bot.act(state));
    return sent;
  }

  it('answers requests while things go well', () => {
    expect(morning(() => {})).toMatchObject([{ type: 'startTask' }]);
  });

  it('does not start what cannot be ready in time', () => {
    // 10 s of work, 12.5 s for a player who is just starting, and a second to spare or missing.
    const due = (tick: number) => morning((state) => { state.tasks[0]!.dueTick = state.tick + tick; });
    expect(due(135)).toHaveLength(1);
    expect(due(115)).toEqual([]);
  });

  it('leaves them alone while they do not', () => {
    expect(morning((state) => { state.buildings[0]!.anger = 30; })).toEqual([]);
  });

  it('leaves them alone when the work does not fit in a week', () => {
    expect(morning((state) => {
      state.buildings = Array.from({ length: 5 }, (_, i) => ({ ...state.buildings[0]!, id: `building-${9000 + i}` }));
    })).toEqual([]);
  });

  it('stops at the last building it would still cope with, sent offers counted', () => {
    // 36 s of work, 10 of pauses and 15 of walks each: three need 183 s of the 210, four 244.
    const small = (count: number, offers = 0) => morning((state) => {
      const [building] = state.buildings;
      const homes = state.town.districts[0]!.lots.filter(({ kind }) => kind === 'building');
      state.buildings = Array.from({ length: count }, (_, i) => ({ ...building!, id: `building-${9000 + i}` }));
      state.proposals = Array.from({ length: offers }, (_, i) => ({
        id: `proposal-${9100 + i}`, clientNameIndex: 0, lotId: homes[i]!.id, size: 'S', features: [], status: 'sent',
        expiresTick: 0, suggested: { management: 1, cleaning: 0, maintenance: 0, others: 0 },
        lines: { management: 1, cleaning: 0, maintenance: 0, others: 0 }, answerTick: DAY,
      }));
    }).length > 0;
    expect(small(2)).toBe(true);
    expect(small(3)).toBe(false);
    expect(small(2, 1)).toBe(false);
  });

  it('asks for what nobody pays when office workers would answer them anyway', () => {
    expect(morning((state) => {
      state.buildings[0]!.anger = 30;
      state.workers = [makeWorker({ departments: ['office', 'cleaning'], stars: { office: 1, cleaning: 1, maintenance: 0 } })];
    })).toEqual([{ type: 'setAutoPrice', percent: 300 }]);
  });
});

describe('the next task', () => {
  const HERE = 'building-9001';
  const THERE = 'building-9002';

  /** What the player starts first, standing at two buildings on one lot. Give what must lose first. */
  function chosen(tasks: Task[], change: (state: GameState) => void = () => {}): string | undefined {
    const engine = realEngine();
    const state = engine.create(4);
    engine.advance(state, [{ type: 'chooseFirstShop', lotId: state.town.districts[0]!.lots.find(({ kind }) => kind === 'shop')!.id }]);
    const [building] = state.buildings;
    state.buildings = [{ ...building!, id: HERE }, { ...building!, id: THERE }];
    state.player.pos = { ...state.town.districts[0]!.lots.find(({ id }) => id === building!.lotId)!.access };
    state.tick = 8 * DAY + 50;
    state.cashCents = 0;
    state.tasks = tasks;
    change(state);
    const bot = createBot(strategyByName('mixed'), 4);
    for (const end = state.tick + 100; state.tick < end; state.tick += 1) {
      const start = bot.act(state).find((command) => command.type === 'startTask');
      if (start) return start.taskId;
    }
    return undefined;
  }

  const task = (id: number, more: Partial<Task> & Pick<Task, 'kind'>) =>
    makeTask({ id: `task-${id}`, buildingId: HERE, dueTick: 7 * DAY, ...more });

  it('is the quicker of two that hurt the same', () => {
    // 8 s against 6 s, 2 anger a day each.
    expect(chosen([task(1, { kind: 'issue', issue: 'stuckDoor' }), task(2, { kind: 'issue', issue: 'deadLight' })])).toBe('task-2');
  });

  it('is what hurts more, if the time is not much longer', () => {
    // 6 s for 2 anger a day against 35 s for 15.
    expect(chosen([task(1, { kind: 'issue', issue: 'deadLight' }), task(2, { kind: 'issue', issue: 'powerFailure' })])).toBe('task-2');
  });

  it('is for the angrier of two buildings', () => {
    const list = [task(1, { kind: 'email' }), task(2, { kind: 'email', buildingId: THERE })];
    expect(chosen(list, (state) => { state.buildings[1]!.anger = 20; })).toBe('task-2');
  });

  it('is the one that is due sooner', () => {
    expect(chosen([task(1, { kind: 'email', dueTick: 11 * DAY }), task(2, { kind: 'email', dueTick: 10 * DAY })])).toBe('task-2');
  });

  it('is left to the staff if they cover it and there is time', () => {
    const soon = 10 * DAY;
    const list = (dueTick: number) => [
      task(1, { kind: 'issue', issue: 'leakingPipe', dueTick }), task(2, { kind: 'email', dueTick, buildingId: THERE }),
    ];
    const repairer = (state: GameState) => {
      state.workers = [makeWorker({ departments: ['maintenance'], stars: { office: 0, cleaning: 0, maintenance: 2 } })];
    };
    const away = (state: GameState) => {
      repairer(state);
      state.workers[0]!.absentToday = true;
    };
    // 5 anger in 18 s against 3 in 4 s and the way to the shop, weighed by the anger there.
    const angry = (more: (state: GameState) => void) => (state: GameState) => {
      state.buildings[0]!.anger = 60;
      state.buildings[1]!.anger = 0;
      more(state);
    };
    expect(chosen(list(soon), angry(() => {}))).toBe('task-1');
    expect(chosen(list(soon), angry(repairer))).toBe('task-2');
    expect(chosen(list(soon), angry(away))).toBe('task-1');
    // Late: no more waiting for them.
    expect(chosen(list(8 * DAY), angry(repairer))).toBe('task-1');
  });

  it('is the one that was promised', () => {
    const dueTick = 11 * DAY;
    expect(chosen([task(1, { kind: 'email', dueTick }), task(2, { kind: 'email', dueTick })], (state) => {
      state.promises = [{ buildingId: HERE, taskId: 'task-2', dueTick }];
    })).toBe('task-2');
  });

  it('is the bill that brings the power back', () => {
    const list = [
      task(1, { kind: 'bill' }), task(2, { kind: 'bill', utility: 'power' }),
      task(3, { kind: 'issue', issue: 'powerFailure', blockedBy: 'task-2' }),
    ];
    expect(chosen(list)).toBe('task-2');
  });

  it('is the meeting that is due first', () => {
    expect(chosen([
      task(1, { kind: 'meeting', dueTick: 10 * DAY }), task(2, { kind: 'meeting', dueTick: 9 * DAY, buildingId: THERE }),
    ])).toBe('task-2');
  });
});

describe('the bot has luck of its own', () => {
  /** The pauses of a player who does one thing after another. */
  function pauses(seed: number): number[] {
    const engine = realEngine();
    const state = engine.create(4);
    engine.advance(state, [{ type: 'chooseFirstShop', lotId: state.town.districts[0]!.lots.find(({ kind }) => kind === 'shop')!.id }]);
    state.cashCents = 0;
    state.tasks = [makeTask({ kind: 'email', buildingId: state.buildings[0]!.id, dueTick: 90 * DAY })];
    const bot = createBot(strategyByName('solo'), seed);
    const starts: number[] = [];
    // The engine does not run: each task is over at once.
    for (; starts.length < 30; state.tick += 1) if (bot.act(state).length > 0) starts.push(state.tick);
    return starts.slice(1).map((tick, i) => tick - starts[i]!);
  }

  it('that depends on the seed', () => {
    expect(pauses(7)).toEqual(pauses(7));
    expect(pauses(7)).not.toEqual(pauses(8));
  });

  it('and is not the luck of the game', () => {
    for (const stream of [7, ~7]) {
      const random = randomFrom(stream);
      // 1.5 to 2 s, in ticks.
      expect(pauses(7).slice(0, 29)).not.toEqual(Array.from({ length: 29 }, () => Math.round(15 + 5 * random()) + 1));
      const again = randomFrom(stream);
      expect(pauses(7).slice(0, 29)).not.toEqual(Array.from({ length: 29 }, () => Math.round(15 + 5 * again())));
    }
  });
});

describe('staff the fees no longer pay for', () => {
  /** What is sent on this day by a company with one small building and two people. */
  function sentOn(day: number, weeklyFeeCents: number): Command[] {
    const state = makeSample('early');
    state.tick = day * DAY + 1;
    state.meeting = null;
    state.player.job = null;
    state.player.movement = null;
    state.tasks = [];
    state.cashCents = 0;
    state.buildings = [{ ...state.buildings[0]!, weeklyFeeCents }];
    const stars = { office: 0, cleaning: 0, maintenance: 2 };
    state.workers = [
      makeWorker({ id: 'worker-9001', stars: { office: 1, cleaning: 1, maintenance: 0 }, departments: ['office', 'cleaning'] }),
      // Costs as much, and there is little to repair.
      makeWorker({ id: 'worker-9002', stars, departments: ['maintenance'] }),
    ];
    const sent = createBot(strategyByName('mixed'), 1).act(state);
    return sent.filter(({ type }) => type === 'dismiss');
  }

  it('go one at a time, the least useful first, on a Monday, when their week is paid', () => {
    expect(sentOn(7, 11_500)).toEqual([{ type: 'dismiss', workerId: 'worker-9002' }]);
  });

  it('stay on every other day, so that nobody is cheated of a wage', () => {
    for (const day of [8, 9, 10, 11, 12, 13]) expect(sentOn(day, 11_500)).toEqual([]);
  });

  it('stay when the fees cover the wages and the rent', () => {
    // 2 x (60 + 2 x 30) = 240, and 50 for the shop.
    expect(sentOn(7, 29_000)).toEqual([]);
    expect(sentOn(7, 28_900)).toHaveLength(1);
  });
});

describe('meetings', () => {
  // The table of spec section 8, read by hand. Evidence is worth -1 while the problem is open.
  it.each<[OwnerId, boolean, MeetingResponse]>([
    ['amelia', true, 'apologise'], ['amelia', false, 'apologise'],
    ['fonseca', true, 'evidence'], ['fonseca', false, 'promise'],
    ['vasconcelos', true, 'promise'], ['vasconcelos', false, 'promise'],
    ['cardoso', true, 'blame'], ['cardoso', false, 'blame'],
  ])('%s, solved %s: %s', (owner, resolved, response) => {
    expect(bestResponse({ owner, resolved })).toBe(response);
  });

  it('are mostly answered well, with one slip in ten', () => {
    const state = makeMeeting();
    const bot = createBot(strategyByName('solo'), 1);
    const complaint: Complaint = state.meeting!.complaints[state.meeting!.current]!;
    const best = bestResponse(complaint);
    const answers = Array.from({ length: 4000 }, () => {
      const [command] = bot.act(state);
      return command?.type === 'answerComplaint' ? command.response : null;
    });
    expect(answers).not.toContain(null);
    const slips = answers.filter((answer) => answer !== best);
    expect(slips.length / answers.length).toBeGreaterThan(0.08);
    expect(slips.length / answers.length).toBeLessThan(0.12);
    // Any of the three others.
    expect(new Set(slips).size).toBe(3);
  });

  it('go as badly as the number of slips says', () => {
    const state = makeMeeting();
    const best = bestResponse(state.meeting!.complaints[state.meeting!.current]!);
    const answersWith = (meetingSlip: number) => {
      applyOverrides({ HUMAN: { meetingSlip } });
      const bot = createBot(strategyByName('solo'), 1);
      return Array.from({ length: 50 }, () => bot.act(state)[0]).map((command) => (command as { response: MeetingResponse }).response === best);
    };
    try {
      expect(answersWith(1)).not.toContain(true);
      expect(answersWith(0)).not.toContain(false);
    } finally {
      applyOverrides({ HUMAN: { meetingSlip: 0.1 } });
    }
  });

  it('come before any other task', () => {
    const state = makeSample('busy');
    state.meeting = null;
    state.player.job = null;
    state.player.movement = null;
    state.tasks = state.tasks.filter(({ kind }) => kind !== 'meeting');
    const buildingId = state.buildings.at(-1)!.id;
    state.workers = [];
    state.cashCents = 0;
    const bot = createBot(strategyByName('solo'), 1);
    state.tasks.push(makeTask({ kind: 'meeting', id: 'task-9999', buildingId, dueTick: state.tick + 2 * DAY }));
    let command: Command | undefined;
    for (let i = 0; i < 100 && command?.type !== 'startTask'; i += 1, state.tick += 1) [command] = bot.act(state);
    expect(command).toEqual({ type: 'startTask', taskId: 'task-9999' });
  });
});
