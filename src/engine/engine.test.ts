import { describe, expect, it } from 'vitest';
import { START, TIME } from '../config/balance.ts';
import type { Command, CommandResult, Ctx, EngineModule, GameEvent } from '../contracts/api.ts';
import type { GameState, Meeting, Task } from '../contracts/types.ts';
import { nextRandom } from '../rules/random.ts';
import { makeWorker } from '../testing/make.ts';
import { createEngine } from './engine.ts';
import { addTask, createBaseState, stopActor } from './helpers.ts';

/** One of each command, so that a new command type has to be added here. */
const COMMANDS: { [Type in Command['type']]: Extract<Command, { type: Type }> } = {
  chooseFirstShop: { type: 'chooseFirstShop', lotId: 'lot-0-0' },
  startTask: { type: 'startTask', taskId: 'task-1' },
  abandonTask: { type: 'abandonTask' },
  assignWorker: { type: 'assignWorker', workerId: 'w', taskId: 'task-1' },
  setDepartments: { type: 'setDepartments', workerId: 'w', departments: [] },
  callInWeekend: { type: 'callInWeekend', workerId: 'w', day: 'sat', on: true },
  hire: { type: 'hire', candidateId: 'c' },
  dismiss: { type: 'dismiss', workerId: 'w' },
  upgrade: { type: 'upgrade', workerId: 'w', stat: 'speed' },
  specialize: { type: 'specialize', workerId: 'w', specialty: 'water' },
  setProposalPrice: {
    type: 'setProposalPrice', proposalId: 'p', lines: { management: 0, cleaning: 0, maintenance: 0, others: 0 },
  },
  setAutoPrice: { type: 'setAutoPrice', percent: 100 },
  buyShop: { type: 'buyShop', lotId: 'lot-0-1' },
  upgradeVehicles: { type: 'upgradeVehicles' },
  answerComplaint: { type: 'answerComplaint', response: 'apologise' },
  meetingTimeout: { type: 'meetingTimeout' },
  sellCompany: { type: 'sellCompany' },
  setPaused: { type: 'setPaused', paused: true },
};
const TYPES = Object.keys(COMMANDS) as Command['type'][];

const MEETING: Meeting = { buildingId: 'building-1', complaints: [], current: 0, score: 0 };
const OK: CommandResult = { ok: true };

/** Takes every command; choosing the shop starts the game, as the business module will. */
function accepting(seen: string[] = []): EngineModule {
  return {
    id: 'business',
    command(ctx, command) {
      seen.push(command.type);
      if (command.type === 'chooseFirstShop') ctx.state.phase = 'running';
      return OK;
    },
  };
}

/** Records every hook call as "module.hook", with the tick it ran at. */
function recorder(id: EngineModule['id'], log: string[]): EngineModule {
  const note = (ctx: Ctx, hook: string) => log.push(`${ctx.state.tick} ${id}.${hook}`);
  return {
    id,
    create: (ctx) => void note(ctx, 'create'),
    command: (ctx) => void note(ctx, 'command'),
    tick: (ctx) => void note(ctx, 'tick'),
    taskCompleted: (ctx) => void note(ctx, 'taskCompleted'),
    dayStart: (ctx, day) => void note(ctx, `dayStart(${day})`),
    weekEnd: (ctx) => void note(ctx, 'weekEnd'),
    lateTick: (ctx) => void note(ctx, 'lateTick'),
  };
}

const IDS = ['core', 'trouble', 'business'] as const;

function running(modules: EngineModule[]) {
  const engine = createEngine(modules);
  const state = engine.create(1);
  state.phase = 'running';
  return { engine, state };
}

/** Runs one command's hook body against a fresh running state. */
function inCommand(act: (ctx: Ctx) => void, others: EngineModule[] = []) {
  const { engine, state } = running([
    { id: 'core', command: (ctx) => (act(ctx), OK) },
    ...others,
  ]);
  return { engine, state, run: () => engine.advance(state, [COMMANDS.abandonTask]) };
}

describe('create', () => {
  it('builds the base state and runs the create hooks in order', () => {
    const log: string[] = [];
    const engine = createEngine(IDS.map((id) => recorder(id, log)));
    expect(engine.create(5)).toEqual(createBaseState(5));
    expect(log).toEqual(['0 core.create', '0 trouble.create', '0 business.create']);
    expect(engine.create(5, 99).cashCents).toBe(99);
    expect(engine.create(5).cashCents).toBe(START.cashCents);
  });

  it('lets create hooks change the state', () => {
    const engine = createEngine([{ id: 'core', create: (ctx) => void (ctx.state.cashCents = ctx.random()) }]);
    const state = engine.create(5);
    expect(state.cashCents).toBe(nextRandom(createBaseState(5)));
  });
});

describe('allowed commands', () => {
  const situations: { name: string; set(state: GameState): void; allowed: Command['type'][] }[] = [
    { name: 'choosing a shop', set: (s) => void (s.phase = 'choosingShop'), allowed: ['chooseFirstShop'] },
    { name: 'paused', set: (s) => void (s.paused = true), allowed: ['setPaused'] },
    {
      name: 'in a meeting', set: (s) => void (s.meeting = { ...MEETING }),
      allowed: ['answerComplaint', 'meetingTimeout'],
    },
    { name: 'game over', set: (s) => void (s.phase = 'gameOver'), allowed: [] },
    {
      name: 'running', set: () => {},
      allowed: TYPES.filter((t) => !['chooseFirstShop', 'answerComplaint', 'meetingTimeout'].includes(t)),
    },
  ];

  for (const { name, set, allowed } of situations) {
    it.each(TYPES)(`${name}: %s`, (type) => {
      const seen: string[] = [];
      const { engine, state } = running([accepting(seen)]);
      set(state);
      const before = structuredClone(state);
      const rejected = engine.advance(state, [COMMANDS[type]]).filter((e) => e.type === 'commandRejected');
      if (allowed.includes(type)) {
        expect(rejected).toEqual([]);
        // The engine handles the pause itself.
        expect(seen).toEqual(type === 'setPaused' ? [] : [type]);
      } else {
        expect(rejected).toEqual([{ type: 'commandRejected', command: type, reason: 'notNow' }]);
        expect(seen).toEqual([]);
        // Nothing but the clock, where it runs, moved.
        expect({ ...state, tick: before.tick }).toEqual(before);
      }
    });
  }

  it('stays paused when told to pause twice', () => {
    const { engine, state } = running([]);
    expect(engine.advance(state, [COMMANDS.setPaused, COMMANDS.setPaused])).toEqual([]);
    expect(state).toMatchObject({ paused: true, tick: 0 });
  });

  it('pauses and resumes the clock', () => {
    const { engine, state } = running([]);
    engine.advance(state, [{ type: 'setPaused', paused: true }]);
    engine.advance(state, []);
    expect(state).toMatchObject({ paused: true, tick: 0 });
    engine.advance(state, [{ type: 'setPaused', paused: false }]);
    expect(state).toMatchObject({ paused: false, tick: 1 });
  });
});

describe('commands', () => {
  it('does not offer a rejected command to the next module', () => {
    const seen: string[] = [];
    const refusing: EngineModule = { id: 'core', command: () => ({ ok: false, reason: 'taskTaken' }) };
    const { engine, state } = running([refusing, accepting(seen)]);
    expect(engine.advance(state, [COMMANDS.hire]))
      .toEqual([{ type: 'commandRejected', command: 'hire', reason: 'taskTaken' }]);
    expect(seen).toEqual([]);
  });

  it('goes to the modules in order until one claims it', () => {
    const log: string[] = [];
    const claiming: EngineModule = { ...recorder('trouble', log), command: () => (log.push('claimed'), OK) };
    const { engine, state } = running([recorder('core', log), claiming, recorder('business', log)]);
    log.length = 0;
    engine.advance(state, [COMMANDS.abandonTask]);
    expect(log.filter((entry) => /command|claimed/.test(entry))).toEqual(['0 core.command', 'claimed']);
  });

  it('rejects a command nobody claims as notFound', () => {
    const { engine, state } = running([{ id: 'core' }, { id: 'trouble', command: () => undefined }]);
    expect(engine.advance(state, [COMMANDS.hire]))
      .toEqual([{ type: 'commandRejected', command: 'hire', reason: 'notFound' }]);
  });

  it('leaves no trace of a rejected command: no random draw and no event', () => {
    const { engine, state } = running([{
      id: 'core',
      command(ctx) {
        ctx.random();
        ctx.emit({ type: 'gameOver' });
        return { ok: false, reason: 'notEnoughCash' };
      },
    }]);
    state.paused = false;
    const rng = state.rng;
    const events = engine.advance(state, [COMMANDS.hire, COMMANDS.dismiss]);
    expect(events).toEqual([
      { type: 'commandRejected', command: 'hire', reason: 'notEnoughCash' },
      { type: 'commandRejected', command: 'dismiss', reason: 'notEnoughCash' },
    ]);
    expect(state.rng).toBe(rng);
  });

  it('keeps what earlier commands did when a later one is rejected', () => {
    const { engine, state } = running([{
      id: 'core',
      command(ctx, command) {
        ctx.random();
        ctx.emit({ type: 'gameOver' });
        return command.type === 'hire' ? OK : { ok: false, reason: 'notFound' };
      },
    }]);
    const expected = { rng: state.rng };
    nextRandom(expected);
    const events = engine.advance(state, [COMMANDS.hire, COMMANDS.dismiss]);
    expect(events.map((e) => e.type)).toEqual(['gameOver', 'commandRejected']);
    expect(state.rng).toBe(expected.rng);
  });
});

describe('the clock', () => {
  it('runs commands, then tick, then lateTick', () => {
    const log: string[] = [];
    const { engine, state } = running(IDS.map((id) => recorder(id, log)));
    log.length = 0;
    engine.advance(state, [COMMANDS.hire]);
    expect(log.slice(0, 3)).toEqual(['0 core.command', '0 trouble.command', '0 business.command']);
    expect(log.slice(3)).toEqual([
      '0 core.tick', '0 trouble.tick', '0 business.tick',
      '1 core.lateTick', '1 trouble.lateTick', '1 business.lateTick',
    ]);
  });

  it.each([
    ['choosing a shop', (s: GameState) => void (s.phase = 'choosingShop')],
    ['paused', (s: GameState) => void (s.paused = true)],
    ['in a meeting', (s: GameState) => void (s.meeting = { ...MEETING })],
    ['game over', (s: GameState) => void (s.phase = 'gameOver')],
  ])('stands still and runs no time hooks when %s', (_, set) => {
    const log: string[] = [];
    const { engine, state } = running(IDS.map((id) => recorder(id, log)));
    set(state);
    log.length = 0;
    engine.advance(state, []);
    expect(state.tick).toBe(0);
    expect(log).toEqual([]);
  });

  it.each([
    ['a meeting opens', (s: GameState) => void (s.meeting = { ...MEETING })],
    ['the game ends', (s: GameState) => void (s.phase = 'gameOver')],
  ])('finishes the tick in which %s, then stops', (_, change) => {
    const log: string[] = [];
    const first: EngineModule = { id: 'core', tick: (ctx) => change(ctx.state) };
    const { engine, state } = running([first, recorder('trouble', log)]);
    state.tick = TIME.ticksPerDay - 1;
    log.length = 0;
    engine.advance(state, []);
    engine.advance(state, []);
    expect(state.tick).toBe(TIME.ticksPerDay);
    expect(log).toEqual(['299 trouble.tick', '300 trouble.dayStart(1)', '300 trouble.lateTick']);
  });

  it.each([
    ['the first day', 0, (s: GameState) => void (s.phase = 'choosingShop'), [COMMANDS.chooseFirstShop]],
    ['a rollover', 1, (s: GameState) => void (s.tick = TIME.ticksPerDay - 1), []],
  ])('announces %s before anything its dayStart hooks emit', (_, day, set, commands) => {
    const opener: EngineModule = {
      id: 'core', dayStart: (ctx) => ctx.emit({ type: 'districtOpened', index: 7 }),
    };
    const { engine, state } = running([opener, accepting()]);
    set(state);
    expect(engine.advance(state, commands))
      .toEqual([{ type: 'dayStarted', day }, { type: 'districtOpened', index: 7 }]);
  });

  it('ends a week on every Monday and on no other day', () => {
    const ended: number[] = [];
    const { engine, state } = running([{
      id: 'business', weekEnd: (ctx) => void ended.push(ctx.state.tick / TIME.ticksPerDay),
    }]);
    for (const day of [1, 6, 7, 8, 13, 14, 15, 21, 28]) {
      state.tick = day * TIME.ticksPerDay - 1;
      engine.advance(state, []);
    }
    expect(ended).toEqual([7, 14, 21, 28]);
  });

  it('still ends the week when a meeting opens in that tick', () => {
    let ended = 0;
    const { engine, state } = running([
      { id: 'trouble', dayStart: (ctx) => void (ctx.state.meeting = { ...MEETING }) },
      { id: 'business', weekEnd: () => void (ended += 1) },
    ]);
    state.tick = TIME.daysPerWeek * TIME.ticksPerDay - 1;
    engine.advance(state, []);
    expect(ended).toBe(1);
  });

  it('runs the hooks in order over seven days', () => {
    const log: string[] = [];
    const { engine, state } = running(IDS.map((id) => recorder(id, log)));
    log.length = 0;
    const events: GameEvent[] = [];
    for (let i = 0; i < 2100; i += 1) events.push(...engine.advance(state, []));

    const expected: string[] = [];
    const all = (tick: number, hook: string) => IDS.forEach((id) => expected.push(`${tick} ${id}.${hook}`));
    for (let tick = 1; tick <= 2100; tick += 1) {
      all(tick - 1, 'tick');
      if (tick % 300 === 0) all(tick, `dayStart(${tick / 300})`);
      if (tick === 2100) all(tick, 'weekEnd');
      all(tick, 'lateTick');
    }
    expect(state.tick).toBe(2100);
    expect(log).toEqual(expected);
    expect(events).toEqual([1, 2, 3, 4, 5, 6, 7].map((day) => ({ type: 'dayStarted', day })));
  });
});

describe('the first day', () => {
  const start = () => {
    const log: string[] = [];
    const recorders = IDS.map((id) => recorder(id, log));
    const engine = createEngine([...recorders, accepting()]);
    const state = engine.create(1);
    log.length = 0;
    return { engine, state, log };
  };

  it('starts as soon as the first shop is chosen, without a week ending', () => {
    const { engine, state, log } = start();
    const events = engine.advance(state, [COMMANDS.chooseFirstShop]);
    expect(events).toEqual([{ type: 'dayStarted', day: 0 }]);
    expect(log.filter((entry) => !entry.endsWith('command'))).toEqual([
      '0 core.dayStart(0)', '0 trouble.dayStart(0)', '0 business.dayStart(0)',
      '0 core.tick', '0 trouble.tick', '0 business.tick',
      '1 core.lateTick', '1 trouble.lateTick', '1 business.lateTick',
    ]);
  });

  it('has started for the next command of the same batch', () => {
    const { engine, state, log } = start();
    const events = engine.advance(state, [COMMANDS.chooseFirstShop, COMMANDS.hire]);
    expect(events.some((e) => e.type === 'commandRejected')).toBe(false);
    expect(log.indexOf('0 business.dayStart(0)')).toBeLessThan(log.lastIndexOf('0 core.command'));
  });

  it('does not start again with later commands', () => {
    const { engine, state } = start();
    engine.advance(state, [COMMANDS.chooseFirstShop]);
    expect(engine.advance(state, [COMMANDS.hire])).toEqual([]);
  });
});

describe('completeTask', () => {
  const spec = { kind: 'cleaning', buildingId: 'building-1', baseSeconds: 10, dueTick: 900 } as const;

  function setUp() {
    const completed: [string, string][] = [];
    const listeners = IDS.slice(1).map((id): EngineModule => ({
      id, taskCompleted: (_, task, actorId) => void completed.push([`${id} ${task.id}`, actorId]),
    }));
    let target: Task;
    const game = inCommand((ctx) => ctx.completeTask(target, 'player'), listeners);
    const ctx = { state: game.state, emit: () => {} };
    const add = (blockedBy: string | null = null) => addTask(ctx, { ...spec, blockedBy });
    const complete = (task: Task) => {
      target = task;
      return game.run();
    };
    return { ...game, completed, add, complete };
  }

  it('removes the task and the whole chain it blocks, announcing only the finished one', () => {
    const { state, completed, add, complete } = setUp();
    const first = add();
    const other = add();
    const third = add();
    const second = add(first.id);
    third.blockedBy = second.id;
    state.player.job = { taskId: first.id, phase: 'work', elapsedTicks: 9, totalTicks: 9, attempt: 1 };
    first.assignee = 'player';
    state.workers.push(makeWorker({
      id: 'w', pos: { ...state.player.pos },
      job: { taskId: third.id, phase: 'travel', elapsedTicks: 0, totalTicks: 9, attempt: 1 },
    }));

    const events = complete(first);

    expect(events).toEqual([{
      type: 'taskCompleted', taskId: first.id, kind: 'cleaning', buildingId: 'building-1', actorId: 'player',
    }]);
    expect(state.tasks).toEqual([other]);
    expect(state.player.job).toBeNull();
    expect(state.workers[0]!.job).toBeNull();
    expect(completed).toEqual([[`trouble ${first.id}`, 'player'], [`business ${first.id}`, 'player']]);
    // Hooks still see who did it.
    expect(first.assignee).toBe('player');
  });

  it('announces the task first, and shows hooks a list without it and what it blocked', () => {
    const left: string[][] = [];
    let target: Task;
    const listener: EngineModule = {
      id: 'trouble',
      taskCompleted(ctx) {
        left.push(ctx.state.tasks.map((task) => task.id));
        ctx.emit({ type: 'gameOver' });
      },
    };
    const { state, run } = inCommand((ctx) => ctx.completeTask(target, 'player'), [listener]);
    const add = (blockedBy: string | null = null) => addTask({ state, emit: () => {} }, { ...spec, blockedBy });
    target = add();
    const other = add();
    add(target.id);
    expect(run().map((event) => event.type)).toEqual(['taskCompleted', 'gameOver']);
    expect(left).toEqual([[other.id]]);
  });

  it('credits the actor it is given, and finds the task by its id', () => {
    const { state, completed, add, complete } = setUp();
    const task = add();
    task.assignee = 'worker-1';
    expect(complete(structuredClone(task))).toMatchObject([{ type: 'taskCompleted', actorId: 'player' }]);
    expect(completed).toEqual([[`trouble ${task.id}`, 'player'], [`business ${task.id}`, 'player']]);
    expect(state.tasks).toEqual([]);
  });

  it('does nothing for a task that is no longer there', () => {
    const { completed, add, complete } = setUp();
    const task = add();
    complete(task);
    completed.length = 0;
    expect(complete(task)).toEqual([]);
    expect(completed).toEqual([]);
  });

  it('can be called from a tick while looping over the tasks', () => {
    const { engine, state } = running([{
      id: 'core',
      tick(ctx) {
        for (const task of ctx.state.tasks) ctx.completeTask(task, 'player');
      },
    }]);
    addTask({ state, emit: () => {} }, spec);
    addTask({ state, emit: () => {} }, spec);
    const events = engine.advance(state, []);
    expect(events).toHaveLength(2);
    expect(state.tasks).toEqual([]);
  });
});

describe('ctx', () => {
  it('draws random numbers from the state', () => {
    const drawn: number[] = [];
    const { state, run } = inCommand((ctx) => void drawn.push(ctx.random(), ctx.random()));
    const copy = { rng: state.rng };
    run();
    expect(drawn).toEqual([nextRandom(copy), nextRandom(copy)]);
    expect(state.rng).toBe(copy.rng);
  });

  it('works when a module takes its functions apart', () => {
    const { run } = inCommand(({ emit, random, completeTask, state }) => {
      random();
      completeTask(addTask({ state, emit }, { kind: 'email', baseSeconds: 4, dueTick: 1 }), 'player');
    });
    expect(run().map((e) => e.type)).toEqual(['taskCreated', 'taskCompleted']);
  });
});

describe('restart', () => {
  function setUp(log: string[] = []) {
    const seen: GameState['phase'][] = [];
    const seller: EngineModule = {
      id: 'business',
      command(ctx, command) {
        seen.push(ctx.state.phase);
        if (command.type === 'sellCompany') ctx.restart(12_345);
        return OK;
      },
    };
    const engine = createEngine([recorder('core', log), seller]);
    const state = engine.create(1);
    state.phase = 'running';
    state.tick = 500;
    log.length = 0;
    return { engine, state, seen };
  }

  it('replaces the contents of the same state with a new company', () => {
    const log: string[] = [];
    const { engine, state } = setUp(log);
    state.shops.push({ id: 'shop-9', lotId: 'lot-0-0' });
    (state as unknown as Record<string, unknown>).leftover = true;
    const rng = { rng: state.rng };
    const seed = Math.floor(nextRandom(rng) * 2 ** 32);
    const town = state.town;

    engine.advance(state, [COMMANDS.sellCompany]);

    expect(state).toStrictEqual(createBaseState(seed, 12_345));
    expect(state.town).not.toBe(town);
    // The create hooks ran on the new company, and its clock is not running.
    expect(log).toEqual(['500 core.command', '0 core.create']);
  });

  it('keeps the events from before it and those of the create hooks, in order', () => {
    const seller: EngineModule = {
      id: 'business',
      create: (ctx) => void addTask(ctx, { kind: 'email', baseSeconds: 4, dueTick: 1 }),
      command(ctx, command) {
        const selling = command.type === 'sellCompany';
        ctx.emit(selling ? { type: 'companySold', valueCents: 1 } : { type: 'gameOver' });
        if (selling) ctx.restart(0);
        return OK;
      },
    };
    const { engine, state } = running([seller]);
    const events = engine.advance(state, [COMMANDS.hire, COMMANDS.sellCompany]);
    expect(events.map((event) => event.type)).toEqual(['gameOver', 'companySold', 'taskCreated']);
  });

  it('leaves the rest of the batch to the new company', () => {
    const { engine, state, seen } = setUp();
    const events = engine.advance(state, [COMMANDS.sellCompany, COMMANDS.hire, COMMANDS.chooseFirstShop]);
    expect(events).toEqual([{ type: 'commandRejected', command: 'hire', reason: 'notNow' }]);
    expect(seen).toEqual(['running', 'choosingShop']);
    expect(state.tick).toBe(0);
  });
});

/** Every hook that may draw random numbers does, and changes the state with what it draws. */
function busy(): EngineModule[] {
  const chaos: EngineModule = {
    id: 'core',
    create: (ctx) => void (ctx.state.autoPricePercent = Math.floor(ctx.random() * 100)),
    command(ctx, command) {
      // Rejection is decided before anything changes, as the engine requires. Only hiring is
      // rejected: the draw is put back, so a rejected start would be rejected for ever.
      if (command.type === 'hire' && ctx.random() < 0.5) return { ok: false, reason: 'invalidValue' };
      if (command.type === 'chooseFirstShop') ctx.state.phase = 'running';
      if (command.type === 'sellCompany') ctx.restart(ctx.state.cashCents);
      ctx.state.cashCents += Math.floor(ctx.random() * 100);
      return OK;
    },
    tick(ctx) {
      const { state } = ctx;
      if (ctx.random() < 0.1) {
        const blockedBy = ctx.random() < 0.3 ? state.tasks.at(-1)?.id ?? null : null;
        addTask(ctx, { kind: 'email', blockedBy, baseSeconds: 4, dueTick: state.tick + 100 });
      }
      const task = state.tasks[0];
      if (task && ctx.random() < 0.05) ctx.completeTask(task, 'player');
    },
    lateTick(ctx) {
      const task = ctx.state.tasks.find((candidate) => !candidate.assignee);
      if (!task || ctx.state.player.job) return void (ctx.random() < 0.02 && stopActor(ctx.state, ctx.state.player));
      task.assignee = 'player';
      ctx.state.player.job = { taskId: task.id, phase: 'work', elapsedTicks: 0, totalTicks: 9, attempt: 1 };
    },
  };
  const money: EngineModule = {
    id: 'business',
    dayStart: (ctx) => void (ctx.state.cashCents += Math.floor(ctx.random() * 1000)),
    weekEnd: (ctx) => void ctx.state.weeklyProfitCents.push(ctx.state.cashCents),
  };
  return [chaos, money];
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe('step', () => {
  /** The same commands for both paths: a start, some noise, and a sale that restarts early on. */
  function commandsAt(i: number): Command[] {
    if (i === 0) return [COMMANDS.chooseFirstShop];
    if (i === 100) return [COMMANDS.sellCompany, COMMANDS.chooseFirstShop];
    if (i % 97 === 0) return [COMMANDS.hire, COMMANDS.meetingTimeout];
    return [];
  }

  it('leaves its input untouched and matches advance over many ticks', () => {
    const fast = createEngine(busy());
    const pure = createEngine(busy());
    const advanced = fast.create(3);
    let stepped = pure.create(3);
    const fastEvents: GameEvent[][] = [];
    const pureEvents: GameEvent[][] = [];
    let alwaysCopied = true;

    // One assertion at the end: asserting on every tick was most of this test's time.
    for (let i = 0; i < 2400; i += 1) {
      const commands = deepFreeze(commandsAt(i));
      fastEvents.push(fast.advance(advanced, commands));
      const result = pure.step(deepFreeze(stepped), commands);
      alwaysCopied &&= result.state !== stepped;
      pureEvents.push(result.events);
      stepped = result.state;
      if (i % 100 === 0) expect(stepped).toStrictEqual(advanced);
    }

    expect(alwaysCopied).toBe(true);
    expect(pureEvents).toEqual(fastEvents);
    expect(stepped).toStrictEqual(advanced);
    expect(JSON.parse(JSON.stringify(advanced))).toStrictEqual(advanced);
    const events = fastEvents.flat();
    expect([...new Set(events.map((event) => event.type))].sort())
      .toEqual(['commandRejected', 'dayStarted', 'taskCompleted', 'taskCreated']);
    // Some hires were turned down and some were not.
    const hires = Array.from({ length: 2400 }, (_, i) => commandsAt(i)).flat().filter((c) => c.type === 'hire');
    const refused = events.filter((e) => e.type === 'commandRejected' && e.reason === 'invalidValue');
    expect(refused.length).toBeGreaterThan(0);
    expect(refused.length).toBeLessThan(hires.length);
    expect(advanced.weeklyProfitCents.length).toBeGreaterThan(0);
  });
});
