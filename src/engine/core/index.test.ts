import { describe, expect, it } from 'vitest';
import type { Command, EngineModule, GameEvent, RejectReason } from '../../contracts/api.ts';
import type { GameState, Task, Worker } from '../../contracts/types.ts';
import { nextRandom } from '../../rules/random.ts';
import { createEngine } from '../engine.ts';
import { addTask, stopActor } from '../helpers.ts';
import { at, completed, game, recorder, taskOf } from './fixture.ts';
import { coreModule } from './index.ts';

/** A random state whose next draw passes the test. */
function rngDrawing(wanted: (draw: number) => boolean): number {
  let rng = 0;
  while (!wanted(nextRandom({ rng }))) rng += 1;
  return rng;
}

/** Whether the next two draws from this random state pass the test. */
function twoDraws(rng: number, wanted: (first: number, second: number) => boolean): boolean {
  const state = { rng };
  return wanted(nextRandom(state), nextRandom(state));
}

describe('a trip and a task, by hand', () => {
  it('walks 7 tiles in 18 ticks, cleans for 100 ticks and completes on the 118th', () => {
    const log: Task[] = [];
    const { state, task, start, run } = game([recorder(log)]);
    const cleaning = task('cleaning', 10);

    start(cleaning);
    expect(state.player.job)
      .toEqual({ taskId: cleaning.id, phase: 'travel', elapsedTicks: 1, totalTicks: 18, attempt: 1 });
    expect(state.player.movement).toMatchObject({ elapsedTicks: 1, totalTicks: 18 });
    expect(taskOf(state, cleaning.id)!.assignee).toBe('player');

    run(16);
    expect(state.player.job).toMatchObject({ phase: 'travel', elapsedTicks: 17 });
    expect(state.player.movement).toMatchObject({ elapsedTicks: 17 });

    run(1);
    expect(state.player.movement).toBeNull();
    expect(state.player.pos).toEqual(at(7));
    expect(state.player.job)
      .toEqual({ taskId: cleaning.id, phase: 'work', elapsedTicks: 0, totalTicks: 100, attempt: 1 });

    expect(run(99)).toEqual([]);
    expect(state.player.job).toMatchObject({ elapsedTicks: 99 });
    expect(run(1)).toEqual([{
      type: 'taskCompleted', taskId: cleaning.id, kind: 'cleaning', buildingId: cleaning.buildingId,
      actorId: 'player',
    }]);
    expect(state.tick).toBe(118);
    expect(state.tasks).toEqual([]);
    expect(state.player).toMatchObject({ pos: at(7), job: null, movement: null });
    expect(log).toHaveLength(1);
  });

  it.each([[1, 14], [2, 12]])('travels faster with vehicle level %i', (level, ticks) => {
    const { state, task, start } = game();
    state.vehicleLevel = level;
    start(task('cleaning', 10));
    expect(state.player.job).toMatchObject({ totalTicks: ticks });
  });

  it('teleports a worker on the way, after the tile of the departure shop', () => {
    const { state, task, worker, assign, run } = game();
    const ana = worker(2);
    assign(ana, task('cleaning', 10, { place: 'far' }));
    // 2 tiles to shop-a and 3 from shop-b: 5 tiles in 13 ticks.
    expect(ana.movement!.route).toEqual({
      path: [2, 1, 0, 30, 31, 32, 33].map(at), teleportAfter: 2, distance: 5,
    });
    expect(ana.movement).toMatchObject({ totalTicks: 13 });
    run(11);
    expect(ana.job!.phase).toBe('travel');
    run(1);
    expect(ana).toMatchObject({ pos: at(33), movement: null, job: { phase: 'work', totalTicks: 100 } });
    expect(state.player.pos).toEqual(at(0));
  });
});

describe('where the work is', () => {
  it('does paperwork at the nearest shop', () => {
    const { state, task, start, run } = game();
    state.player.pos = at(20);
    start(task('bill', 5, { buildingId: null }));
    expect(state.player.movement!.route).toMatchObject({ distance: 10, teleportAfter: null });
    run(24);
    expect(state.player).toMatchObject({ pos: at(30), job: { phase: 'work' } });
  });

  it.each([0, 30])('keeps a worker already in the shop at %i where they are', (x) => {
    const { task, worker, assign } = game();
    const ana = worker(x);
    assign(ana, task('email', 4));
    expect(ana).toMatchObject({ pos: at(x), movement: null, job: { phase: 'work', elapsedTicks: 1, totalTicks: 40 } });
  });

  it('picks the shop from the tile actually reached', () => {
    const { state, task, start, run } = game();
    start(task('cleaning', 10, { place: 'end' }));
    run(54);
    // 55 of 90 ticks over 36 tiles: x = 22, 8 tiles from shop-b and 22 from shop-a.
    start(task('bill', 5));
    expect(state.player.movement!.route).toMatchObject({ distance: 8 });
    expect(state.player.movement!.route.path[0]).toEqual(at(22));
    expect(state.player.movement!.route.path.at(-1)).toEqual(at(30));
  });

  it('puts a worker at the door when the teleport leaves nothing to walk', () => {
    const { state, task, worker, assign } = game();
    const district = state.town.districts[0]!;
    district.lots = district.lots.map((lot) => (lot.id === 'end' ? { ...lot, access: at(30) } : lot));
    const ana = worker(0);
    assign(ana, task('cleaning', 10, { place: 'end' }));
    // Work starts at once, so the command's own tick is already a tick of work.
    expect(ana).toMatchObject({ pos: at(30), movement: null, job: { phase: 'work', elapsedTicks: 1 } });
  });

  it('does inspections at the building, not at a shop', () => {
    const { state, task, start } = game();
    start(task('inspection', 10, { place: 'mid' }));
    expect(state.player.movement!.route.path.at(-1)).toEqual(at(12));
  });
});

describe('work time', () => {
  it('uses the worker who does it', () => {
    const { task, worker, assign } = game();
    const ana = worker(7, { stars: { office: 0, cleaning: 3, maintenance: 0 }, speedLevel: 5 });
    assign(ana, task('cleaning', 10));
    // 10 s × 0.8 for three stars, at twice the speed.
    expect(ana.job).toMatchObject({ phase: 'work', totalTicks: 40 });
  });

  it('is fixed when work starts', () => {
    const { task, worker, assign, run } = game();
    const ana = worker(7);
    const cleaning = task('cleaning', 10);
    assign(ana, cleaning);
    ana.speedLevel = 5;
    expect(completed(run(98))).toEqual([]);
    expect(ana.job!.totalTicks).toBe(100);
    expect(completed(run(1))).toEqual([[cleaning.id, ana.id]]);
  });

  // The player arrives at the end of the 18th tick, when the time is 18.
  it.each([[18, 100], [19, 50]])('takes a bill due at tick %i into account on arrival', (dueTick, ticks) => {
    const { state, task, start, run } = game();
    state.shops = [{ id: 'first', lotId: 'shop-a' }];
    state.player.pos = at(7);
    start(task('bill', 5, { dueTick }));
    run(17);
    expect(state.player.job).toMatchObject({ phase: 'work', totalTicks: ticks });
  });

  it.each([[50, 100], [51, 50]])('times work that starts at once at the present: bill due at %i', (dueTick, ticks) => {
    const { state, task, start } = game();
    state.tick = 50;
    start(task('bill', 5, { dueTick }));
    expect(state.player.job).toMatchObject({ phase: 'work', totalTicks: ticks });
  });

  it('halves the speed of work that starts as Saturday begins', () => {
    const { state, task, worker, assign, run } = game();
    state.tick = 5 * 300 - 18;
    const ana = worker(0);
    assign(ana, task('cleaning', 10));
    run(17);
    expect(state.tick).toBe(1500);
    expect(ana.job).toMatchObject({ phase: 'work', totalTicks: 200 });
  });
});

describe('the accuracy check', () => {
  /** A worker one tick from the end of a 50-tick bill, with 80% accuracy unless told otherwise. */
  function almostDone(more: Partial<Worker> = {}) {
    const set = game();
    const ana = set.worker(0, { accuracyLevel: 1, ...more });
    const bill = set.task('bill', 5);
    set.assign(ana, bill);
    const before = set.state.rng;
    set.run(48);
    expect(ana.job).toMatchObject({ elapsedTicks: 49, totalTicks: 50 });
    expect(set.state.rng).toBe(before);
    return { ...set, ana, bill };
  }

  it('repeats a failed task once, for the same time, and the second attempt succeeds', () => {
    const { state, ana, bill, run } = almostDone();
    state.rng = rngDrawing((draw) => draw >= 0.8);
    const oneDraw = { rng: state.rng };
    nextRandom(oneDraw);

    expect(run(1)).toEqual([{ type: 'taskFailed', taskId: bill.id, actorId: ana.id }]);
    expect(ana.job).toEqual({ taskId: bill.id, phase: 'work', elapsedTicks: 0, totalTicks: 50, attempt: 2 });
    expect(taskOf(state, bill.id)!.assignee).toBe(ana.id);
    expect(state.rng).toBe(oneDraw.rng);

    // Even a draw that would fail: the second attempt draws nothing.
    const failing = rngDrawing((draw) => draw >= 0.8);
    state.rng = failing;
    expect(run(49)).toEqual([]);
    expect(completed(run(1))).toEqual([[bill.id, ana.id]]);
    expect(state.rng).toBe(failing);
    expect(ana.job).toBeNull();
  });

  it('completes on a good draw', () => {
    const { state, ana, bill, run } = almostDone();
    state.rng = rngDrawing((draw) => draw < 0.8 && draw > 0.7);
    const events = run(1);
    expect(events.map(({ type }) => type)).toEqual(['taskCompleted']);
    expect(completed(events)).toEqual([[bill.id, ana.id]]);
  });

  const level3 = { accuracyLevel: 3 };
  const carefulLevel3 = { accuracyLevel: 3, trait: 'careful' as const };

  it.each<[string, number, number, string, Partial<Worker>]>([
    ['level 3', 0.8, 0.9, 'taskCompleted', level3],
    ['level 3', 0.9, 0.95, 'taskFailed', level3],
    ['careful level 3', 0.9, 0.95, 'taskCompleted', carefulLevel3],
    ['careful level 3', 0.95, 1, 'taskFailed', carefulLevel3],
  ])('%s, on a draw from %f to %f: %s', (_name, low, high, outcome, more) => {
    const { state, run } = almostDone(more);
    state.rng = rngDrawing((draw) => draw >= low && draw < high);
    expect(run(1).map(({ type }) => type)).toEqual([outcome]);
  });

  it('draws exactly once even for a worker who cannot fail', () => {
    const { state, ana, bill, run } = almostDone({ accuracyLevel: 5 });
    const oneDraw = { rng: state.rng };
    nextRandom(oneDraw);
    expect(completed(run(1))).toEqual([[bill.id, ana.id]]);
    expect(state.rng).toBe(oneDraw.rng);
  });

  // Work starts at once on Friday, so the first attempt ends during the tick 49 later.
  it.each([
    ['late on Friday', 1499],
    ['on the first tick of Saturday', 1500],
  ])('keeps the length of the second attempt after a failure %s', (_name, failingTick) => {
    const { state, task, worker, assign, run } = game();
    state.tick = failingTick - 49;
    const ana = worker(0, { accuracyLevel: 1 });
    const bill = task('bill', 5);
    assign(ana, bill);
    run(48);
    state.rng = rngDrawing((draw) => draw >= 0.8);
    expect(run(1)).toEqual(expect.arrayContaining([{ type: 'taskFailed', taskId: bill.id, actorId: ana.id }]));
    expect(state.tick).toBe(failingTick + 1);
    expect(ana.job).toMatchObject({ attempt: 2, totalTicks: 50 });
    expect(completed(run(49))).toEqual([]);
    expect(completed(run(1))).toEqual([[bill.id, ana.id]]);
  });

  it('never fails the player and draws nothing for them', () => {
    const { state, task, start, run } = game();
    state.rng = rngDrawing((draw) => draw > 0.99);
    const before = state.rng;
    const bill = task('bill', 5);
    start(bill);
    expect(completed(run(49))).toEqual([[bill.id, 'player']]);
    expect(state.rng).toBe(before);
  });
});

describe('meetings', () => {
  const meetings: EngineModule = {
    id: 'trouble',
    taskCompleted: (ctx, task) => {
      ctx.state.meeting = { buildingId: task.buildingId!, complaints: [], current: 0, score: 0 };
    },
  };

  it('complete on arrival, without a check', () => {
    const { state, task, start, run } = game([meetings]);
    const meeting = task('meeting', 0);
    const before = state.rng;
    start(meeting);
    expect(completed(run(16))).toEqual([]);
    expect(completed(run(1))).toEqual([[meeting.id, 'player']]);
    expect(state.player).toMatchObject({ pos: at(7), job: null, movement: null });
    expect(state.meeting).not.toBeNull();
    expect(state.rng).toBe(before);
  });

  it('complete at once for a player already at the door, which stops the clock', () => {
    const { state, task, start } = game([meetings]);
    state.player.pos = at(7);
    const meeting = task('meeting', 0);
    expect(completed(start(meeting))).toEqual([[meeting.id, 'player']]);
    expect(state.player.job).toBeNull();
    expect(state.tick).toBe(0);
  });
});

describe('changing tasks', () => {
  it('abandons the current task for a new one, losing its progress', () => {
    const { state, task, start, run } = game();
    const first = task('cleaning', 10);
    const second = task('cleaning', 10, { place: 'mid' });
    start(first);
    run(67);
    expect(state.player.job).toMatchObject({ phase: 'work', elapsedTicks: 50 });

    start(second);
    expect(taskOf(state, first.id)!.assignee).toBeNull();
    // From x = 7 to x = 12: 5 tiles, 12.5 ticks rounded up.
    expect(state.player.job)
      .toEqual({ taskId: second.id, phase: 'travel', elapsedTicks: 1, totalTicks: 13, attempt: 1 });

    start(first);
    run(30);
    // Still at x = 7, so work restarts at once: 31 ticks of it, not 50 + 31.
    expect(state.player.job).toMatchObject({ taskId: first.id, phase: 'work', elapsedTicks: 31, totalTicks: 100 });
    expect(taskOf(state, second.id)!.assignee).toBeNull();
  });

  it('continues from the road tile reached on the way', () => {
    const { state, task, start, run } = game();
    start(task('cleaning', 10));
    run(8);
    // 9 of 18 ticks over 7 tiles: 3.5 tiles.
    const next = task('cleaning', 10, { place: 'mid' });
    start(next);
    expect(state.player.movement!.route).toMatchObject({ distance: 9 });
    expect(state.player.movement!.route.path[0]).toEqual(at(3));
  });

  it('abandons on request', () => {
    const { engine, state, task, start } = game();
    const cleaning = task('cleaning', 10);
    start(cleaning);
    engine.advance(state, [{ type: 'abandonTask' }]);
    expect(state.player).toMatchObject({ job: null, movement: null, pos: at(0) });
    expect(taskOf(state, cleaning.id)!.assignee).toBeNull();
  });

  it('makes a busy worker drop their task, whatever their departments', () => {
    const { state, task, worker, assign, run } = game();
    const ana = worker(7, { departments: ['office'] });
    const first = task('cleaning', 10);
    const second = task('issue', 8);
    assign(ana, first);
    run(10);
    expect(assign(ana, second)).toEqual([]);
    expect(taskOf(state, first.id)!.assignee).toBeNull();
    expect(taskOf(state, second.id)!.assignee).toBe(ana.id);
    expect(ana.job).toEqual({ taskId: second.id, phase: 'work', elapsedTicks: 1, totalTicks: 80, attempt: 1 });
  });

  it('accepts a worker called in for Saturday', () => {
    const { state, task, worker, assign } = game();
    state.tick = 5 * 300;
    const ana = worker(7, { weekend: { sat: true, sun: false } });
    expect(assign(ana, task('cleaning', 10))).toEqual([]);
  });
});

describe('rejected commands change nothing', () => {
  interface Ids { mine: string; hers: string; blocked: string; open: string; meeting: string }

  /** Saturday, with the player and a worker both busy, so that a stray change would show. */
  function busy() {
    const { engine, state, task, worker, assign, start } = game();
    state.tick = 5 * 300;
    const ana = worker(0, { weekend: { sat: true, sun: true } });
    worker(3, { weekend: { sat: true, sun: true }, absentToday: true });
    worker(4);
    const mine = task('cleaning', 10);
    const hers = task('cleaning', 10, { place: 'far' });
    const open = task('cleaning', 10, { place: 'mid' });
    const blocked = task('issue', 8, { blockedBy: open.id });
    const meeting = task('meeting', 0);
    start(mine);
    assign(ana, hers);
    const ids: Ids = { mine: mine.id, hers: hers.id, blocked: blocked.id, open: open.id, meeting: meeting.id };
    return { engine, state, ids };
  }

  const startTask = (taskId: string): Command => ({ type: 'startTask', taskId });
  const assignWorker = (workerId: string, taskId: string): Command => ({ type: 'assignWorker', workerId, taskId });

  const cases: [string, RejectReason, (ids: Ids) => Command][] = [
    ['start an unknown task', 'notFound', () => startTask('task-999')],
    ['start a blocked task', 'taskBlocked', (ids) => startTask(ids.blocked)],
    ['start a task a worker has', 'taskTaken', (ids) => startTask(ids.hers)],
    ['start the current task again', 'taskTaken', (ids) => startTask(ids.mine)],
    ['assign an unknown worker', 'notFound', (ids) => assignWorker('worker-9', ids.open)],
    ['assign the player as a worker', 'notFound', (ids) => assignWorker('player', ids.open)],
    ['assign an unknown task', 'notFound', () => assignWorker('worker-1', 'task-999')],
    ['assign a meeting', 'playerOnly', (ids) => assignWorker('worker-1', ids.meeting)],
    ['assign a blocked task', 'taskBlocked', (ids) => assignWorker('worker-1', ids.blocked)],
    ['assign the player’s task', 'taskTaken', (ids) => assignWorker('worker-1', ids.mine)],
    ['assign a worker their own task', 'taskTaken', (ids) => assignWorker('worker-1', ids.hers)],
    ['assign an absent worker', 'workerOffDuty', (ids) => assignWorker('worker-2', ids.open)],
    ['assign a worker off for the weekend', 'workerOffDuty', (ids) => assignWorker('worker-3', ids.open)],
  ];

  it.each(cases)('%s: %s', (_name, reason, command) => {
    const { engine, state, ids } = busy();
    const sent = command(ids);
    const result = engine.step(state, [sent]);
    expect(result.events).toEqual([{ type: 'commandRejected', command: sent.type, reason }]);
    expect(result.state).toEqual(engine.step(state, []).state);
  });

  it('abandon with no task: notFound', () => {
    const { engine, state, worker } = game();
    worker(0);
    const result = engine.step(state, [{ type: 'abandonTask' }]);
    expect(result.events).toEqual([{ type: 'commandRejected', command: 'abandonTask', reason: 'notFound' }]);
    expect(result.state).toEqual(engine.step(state, []).state);
  });

  it('leaves commands of other modules alone', () => {
    const { engine, state } = game();
    expect(engine.advance(state, [{ type: 'upgradeVehicles' }]))
      .toEqual([{ type: 'commandRejected', command: 'upgradeVehicles', reason: 'notFound' }]);
  });
});

describe('workers in the same tick', () => {
  it('finish in the order of the workers list, events and draws alike', () => {
    const { engine, state, task, worker, run } = game();
    const ana = worker(0, { accuracyLevel: 1 });
    const bo = worker(0, { accuracyLevel: 1 });
    const first = task('bill', 5);
    const second = task('bill', 5);
    // Assigned, and the tasks created, in the other order.
    engine.advance(state, [
      { type: 'assignWorker', workerId: bo.id, taskId: first.id },
      { type: 'assignWorker', workerId: ana.id, taskId: second.id },
    ]);
    run(48);
    // The first draw fails and the one after it passes.
    let rng = 0;
    while (!twoDraws(rng, (a, b) => a >= 0.8 && b < 0.8)) rng += 1;
    state.rng = rng;
    expect(run(1)).toEqual([
      { type: 'taskFailed', taskId: second.id, actorId: ana.id },
      expect.objectContaining({ type: 'taskCompleted', taskId: first.id, actorId: bo.id }),
    ]);
  });

  it('lose no time when a hook dismisses the one who just finished', () => {
    const dismissing: EngineModule = {
      id: 'business',
      taskCompleted(ctx, _task, actorId) {
        const { state } = ctx;
        const done = state.workers.find(({ id }) => id === actorId)!;
        stopActor(state, done);
        state.workers = state.workers.filter((other) => other !== done);
      },
    };
    const { engine, state, task, worker, run } = game([dismissing]);
    const ana = worker(0);
    const bo = worker(7);
    const cy = worker(7);
    const bill = task('bill', 5);
    engine.advance(state, [
      { type: 'assignWorker', workerId: ana.id, taskId: bill.id },
      { type: 'assignWorker', workerId: bo.id, taskId: task('cleaning', 10).id },
      { type: 'assignWorker', workerId: cy.id, taskId: task('cleaning', 10).id },
    ]);
    expect(completed(run(49))).toEqual([[bill.id, ana.id]]);
    expect(state.workers.map(({ id }) => id)).toEqual([bo.id, cy.id]);
    expect(bo.job).toMatchObject({ elapsedTicks: 50 });
    expect(cy.job).toMatchObject({ elapsedTicks: 50 });
  });
});

describe('the duty check at the start of the weekend', () => {
  it.each<[number, RejectReason[]]>([
    [1499, []],
    [1500, ['workerOffDuty']],
  ])('at tick %i rejects for %j', (tick, reasons) => {
    const { state, task, worker, assign } = game();
    state.tick = tick;
    const ana = worker(7);
    const events = assign(ana, task('cleaning', 10));
    expect(events.flatMap((event) => (event.type === 'commandRejected' ? [event.reason] : []))).toEqual(reasons);
    expect(ana.job === null).toBe(reasons.length > 0);
  });
});

describe('workers finish what they began', () => {
  it.each<[string, (worker: Worker, state: GameState) => void]>([
    ['the weekend starts', () => {}],
    ['they are marked absent', (worker) => void (worker.absentToday = true)],
  ])('when %s', (_name, change) => {
    const { state, task, worker, assign, run } = game();
    state.tick = 5 * 300 - 10;
    const ana = worker(0);
    const cleaning = task('cleaning', 10);
    assign(ana, cleaning);
    change(ana, state);
    // 18 ticks of travel, then work at half speed if it starts on Saturday.
    expect(completed(run(216))).toEqual([]);
    expect(completed(run(1))).toEqual([[cleaning.id, ana.id]]);
  });
});

describe('a task that disappears under someone', () => {
  it('frees a player on the way when a worker completes the blocker', () => {
    const { state, task, worker, assign, start, run } = game();
    const ana = worker(0);
    const bill = task('bill', 5);
    const outage = task('issue', 8);
    assign(ana, bill);
    run(44);
    start(outage);
    outage.blockedBy = bill.id;
    const events = run(4);
    expect(completed(events)).toEqual([[bill.id, ana.id]]);
    expect(state.tasks).toEqual([]);
    // 5 of 18 ticks over 7 tiles: 1.9 tiles.
    expect(state.player).toMatchObject({ job: null, movement: null, pos: at(1) });
  });

  it('frees a worker on the way when the player completes the blocker, earlier in the tick', () => {
    const { state, task, worker, assign, start, run } = game();
    const ana = worker(0);
    const bill = task('bill', 5);
    const outage = task('issue', 8, { place: 'end' });
    start(bill);
    run(44);
    assign(ana, outage);
    outage.blockedBy = bill.id;
    const events = run(4);
    expect(completed(events)).toEqual([[bill.id, 'player']]);
    expect(state.tasks).toEqual([]);
    // 4 of 15 ticks over 6 tiles: 1.6 tiles, the first one after the teleport.
    expect(ana).toMatchObject({ job: null, movement: null, pos: at(31) });
  });
});

describe('someone walking without a job', () => {
  const stroll = () => ({
    route: { path: [7, 6, 5, 4, 3, 2, 1, 0].map(at), teleportAfter: null, distance: 7 },
    elapsedTicks: 0,
    totalTicks: 18,
  });

  it('keeps walking until they arrive', () => {
    const { worker, run } = game();
    const ana = worker(7);
    ana.movement = stroll();
    run(17);
    expect(ana.movement).toMatchObject({ elapsedTicks: 17 });
    expect(run(1)).toEqual([]);
    expect(ana).toMatchObject({ pos: at(0), movement: null, job: null });
  });

  it('can be sent to a task from where they are', () => {
    const { task, worker, assign, run } = game();
    const ana = worker(7);
    ana.movement = stroll();
    run(9);
    assign(ana, task('cleaning', 10));
    // 3.5 tiles walked leaves them at x = 4, 3 tiles from the building.
    expect(ana.movement!.route.path.map(({ x }) => x)).toEqual([4, 5, 6, 7]);
    expect(ana.job).toMatchObject({ phase: 'travel' });
  });
});

describe('determinism', () => {
  /** Ten tasks and three error-prone workers in a generated town. */
  const staff: EngineModule = {
    id: 'business',
    create(ctx) {
      const { state } = ctx;
      state.phase = 'running';
      const shops = state.town.districts[0]!.lots.filter((lot) => lot.kind === 'shop');
      state.shops = shops.map((lot, i) => ({ id: `shop-${i}`, lotId: lot.id }));
      for (let i = 0; i < 3; i += 1) {
        state.workers.push({
          id: `worker-${i}`, pos: { ...state.player.pos }, movement: null, job: null, nameIndex: i,
          stars: { office: 2, cleaning: 2, maintenance: 2 }, trait: null, speedLevel: 1, accuracyLevel: 1,
          specialty: null, departments: [], absentToday: false, weekend: { sat: false, sun: false },
        });
      }
      for (let i = 0; i < 10; i += 1) {
        const buildingId = state.buildings[0]!.id;
        addTask(ctx, { kind: i % 2 ? 'cleaning' : 'bill', baseSeconds: 1, dueTick: 10_000, buildingId });
      }
    },
  };

  function play(seed: number, throughJson: boolean) {
    const engine = createEngine([coreModule, staff]);
    let state = engine.create(seed);
    const events: GameEvent[] = [];
    for (let tick = 0; tick < 600; tick += 1) {
      const commands: Command[] = [];
      for (const worker of state.workers) {
        const open = state.tasks.find((task) => task.assignee === null);
        if (tick % 40 === 0 && !worker.job && open && !commands.length) {
          commands.push({ type: 'assignWorker', workerId: worker.id, taskId: open.id });
        }
      }
      if (throughJson) state = JSON.parse(JSON.stringify(state)) as GameState;
      events.push(...engine.advance(state, commands));
    }
    return { state, events };
  }

  it.each([1, 2, 3])('plays seed %i the same way twice, and through saves', (seed) => {
    const first = play(seed, false);
    expect(completed(first.events).length).toBeGreaterThan(5);
    expect(play(seed, false)).toEqual(first);
    expect(play(seed, true)).toEqual(first);
  }, 20_000);
});
