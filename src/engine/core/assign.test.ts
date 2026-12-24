import { describe, expect, it } from 'vitest';
import type { Command, EngineModule, GameEvent } from '../../contracts/api.ts';
import type { Department, GameState, IssueType, Worker } from '../../contracts/types.ts';
import { createEngine } from '../engine.ts';
import { at, completed, game } from './fixture.ts';
import { assignAndReturn } from './assign.ts';
import { coreModule, workModule } from './index.ts';

/** Travel, work and automatic assignment, with no task appearing by itself. */
const assigning: EngineModule = { ...workModule, lateTick: assignAndReturn };

const OFFICE: Department[] = ['office'];
const CLEANING: Department[] = ['cleaning'];
const MAINTENANCE: Department[] = ['maintenance'];
const ALL: Department[] = ['office', 'cleaning', 'maintenance'];

function setup(others: EngineModule[] = []) {
  const set = game(others, assigning);
  const issue = (type: IssueType, dueTick: number, place: 'near' | 'mid' | 'far' | 'end' = 'near') =>
    set.task('issue', 8, { issue: type, dueTick, place });
  return { ...set, issue };
}

const on = (worker: Worker) => worker.job?.taskId ?? null;

describe('who takes what', () => {
  it('only takes tasks of the departments a worker covers', () => {
    const { task, worker, run } = setup();
    const cleaning = task('cleaning', 10);
    const bill = task('bill', 5);
    const nobody = worker(0);
    const ana = worker(0, { departments: OFFICE });
    run(1);
    expect(on(nobody)).toBeNull();
    expect(on(ana)).toBe(bill.id);
    expect(cleaning.assignee).toBeNull();
    expect(bill.assignee).toBe(ana.id);
  });

  it('never takes an inspection or a meeting by itself', () => {
    const { task, worker, run } = setup();
    task('inspection', 10);
    task('meeting', 0);
    const ana = worker(0, { departments: ALL });
    run(5);
    expect(ana.job).toBeNull();
  });

  it('takes proposals as office work', () => {
    const { task, worker, run } = setup();
    const proposal = task('proposal', 10, { buildingId: null });
    const ana = worker(0, { departments: OFFICE });
    run(1);
    expect(on(ana)).toBe(proposal.id);
  });

  it('skips blocked tasks and tasks already taken', () => {
    const { task, worker, run, start, issue } = setup();
    const taken = task('cleaning', 10);
    const bill = task('bill', 5);
    const blocked = issue('powerFailure', 10);
    blocked.blockedBy = bill.id;
    start(taken);
    const ana = worker(0, { departments: ['cleaning', 'maintenance'] });
    run(3);
    expect(ana.job).toBeNull();
  });

  it('gives one task to the first of two workers in the list', () => {
    const { task, worker, run } = setup();
    const cleaning = task('cleaning', 10);
    const ana = worker(30, { departments: CLEANING });
    const bo = worker(0, { departments: CLEANING });
    run(1);
    // Bo is nearer, but Ana chooses first.
    expect([on(ana), on(bo)]).toEqual([cleaning.id, null]);
    expect(cleaning.assignee).toBe(ana.id);
  });

  it('gives two workers two different tasks', () => {
    const { task, worker, run } = setup();
    const first = task('cleaning', 10);
    const second = task('cleaning', 10);
    const ana = worker(0, { departments: CLEANING });
    const bo = worker(0, { departments: CLEANING });
    run(1);
    expect([on(ana), on(bo)]).toEqual([first.id, second.id]);
  });

  it('lets a later worker take what an earlier one could not', () => {
    const { task, worker, run } = setup();
    const bill = task('bill', 5);
    const cleaning = task('cleaning', 10);
    const ana = worker(0, { departments: CLEANING });
    const bo = worker(0, { departments: OFFICE });
    run(1);
    expect([on(ana), on(bo)]).toEqual([cleaning.id, bill.id]);
  });
});

describe('the order of choice', () => {
  const choiceOf = (worker: Worker, run: (ticks: number) => unknown) => {
    run(1);
    return on(worker);
  };

  it('takes a severe issue before an earlier deadline', () => {
    const { worker, run, issue } = setup();
    issue('leakingPipe', 500);
    const severe = issue('powerFailure', 900);
    expect(choiceOf(worker(0, { departments: MAINTENANCE }), run)).toBe(severe.id);
  });

  it('takes a far severe issue before a near task with the same deadline', () => {
    const { task, worker, run, issue } = setup();
    const severe = issue('powerFailure', 900, 'end');
    task('cleaning', 10, { dueTick: 900 });
    expect(choiceOf(worker(7, { departments: ALL }), run)).toBe(severe.id);
  });

  it('takes a severe issue that is not late before a late task', () => {
    const { state, task, worker, run, issue } = setup();
    state.tick = 1_000;
    task('cleaning', 10, { dueTick: 10 });
    const severe = issue('waterFailure', 1_500);
    expect(choiceOf(worker(0, { departments: ALL }), run)).toBe(severe.id);
  });

  it('gives no preference to a moderate issue over a minor one', () => {
    const { worker, run, issue } = setup();
    issue('leakingPipe', 900);
    const minor = issue('deadLight', 500);
    expect(choiceOf(worker(0, { departments: MAINTENANCE }), run)).toBe(minor.id);
  });

  it('takes a late task before one that is not, however close', () => {
    const { state, task, worker, run } = setup();
    state.tick = 1_000;
    task('cleaning', 10, { dueTick: 1_002 });
    const late = task('cleaning', 10, { dueTick: 1_001, place: 'end' });
    expect(choiceOf(worker(7, { departments: CLEANING }), run)).toBe(late.id);
  });

  it('takes the task late for longest', () => {
    const { state, task, worker, run } = setup();
    state.tick = 1_000;
    task('cleaning', 10, { dueTick: 900 });
    const older = task('cleaning', 10, { dueTick: 800, place: 'end' });
    expect(choiceOf(worker(7, { departments: CLEANING }), run)).toBe(older.id);
  });

  it('takes the earliest deadline before a nearer task', () => {
    const { task, worker, run } = setup();
    task('cleaning', 10, { dueTick: 901 });
    const sooner = task('cleaning', 10, { dueTick: 900, place: 'end' });
    expect(choiceOf(worker(7, { departments: CLEANING }), run)).toBe(sooner.id);
  });

  it('takes the nearest of equal deadlines, even if newer', () => {
    const { state, task, worker, run } = setup();
    task('cleaning', 10, { place: 'end' });
    state.tick = 5;
    const near = task('cleaning', 10, { place: 'mid' });
    expect(choiceOf(worker(10, { departments: CLEANING }), run)).toBe(near.id);
  });

  it('measures the route with the teleport, not the direct road', () => {
    const { task, worker, run } = setup();
    // From x = 2: mid is 10 tiles; far is 31 by road but 2 + 3 through the shops.
    task('cleaning', 10, { place: 'mid' });
    const far = task('cleaning', 10, { place: 'far' });
    expect(choiceOf(worker(2, { departments: CLEANING }), run)).toBe(far.id);
  });

  it('compares a shop for paperwork with a building for site work', () => {
    const { task, worker, run } = setup();
    // From x = 9: the shop is 9 tiles away, the building 2.
    task('bill', 5, { dueTick: 900 });
    const cleaning = task('cleaning', 10, { dueTick: 900 });
    expect(choiceOf(worker(9, { departments: ALL }), run)).toBe(cleaning.id);
  });

  it('prefers paperwork when the shop is nearer than the building', () => {
    const { task, worker, run } = setup();
    task('cleaning', 10, { dueTick: 900, place: 'mid' });
    const bill = task('bill', 5, { dueTick: 900 });
    expect(choiceOf(worker(1, { departments: ALL }), run)).toBe(bill.id);
  });

  it('takes the older of two at the same distance, whatever their order in the list', () => {
    const { state, task, worker, run } = setup();
    state.tick = 5;
    task('bill', 5, { dueTick: 900 });
    state.tick = 1;
    const older = task('bill', 5, { dueTick: 900 });
    expect(choiceOf(worker(0, { departments: OFFICE }), run)).toBe(older.id);
  });

  it('takes the first created of two made at the same moment', () => {
    const { task, worker, run } = setup();
    const first = task('cleaning', 10);
    task('cleaning', 10);
    expect(choiceOf(worker(0, { departments: CLEANING }), run)).toBe(first.id);
  });

  it('measures from the tile reached by someone walking back', () => {
    const { task, worker, run } = setup();
    const ana = worker(12, { departments: [] });
    // Walks back from mid (12) to shop-a (0): 30 ticks. After 25 of them they are at x = 2.
    run(26);
    expect(ana.movement).toMatchObject({ elapsedTicks: 25 });
    task('cleaning', 10, { place: 'mid' });
    const near = task('cleaning', 10, { place: 'near' });
    ana.departments = CLEANING;
    run(1);
    expect(on(ana)).toBe(near.id);
  });
});

describe('when workers are free', () => {
  it('reassigns a worker in the tick that frees them', () => {
    const { task, worker, run } = setup();
    const first = task('bill', 5);
    const second = task('bill', 5);
    const ana = worker(0, { departments: OFFICE });
    run(1);
    expect(on(ana)).toBe(first.id);
    expect(completed(run(49))).toEqual([]);
    expect(completed(run(1))).toEqual([[first.id, ana.id]]);
    expect(ana.job).toEqual({ taskId: second.id, phase: 'work', elapsedTicks: 0, totalTicks: 50, attempt: 1 });
  });

  it('lets a worker finish after their switches change, then follows the new ones', () => {
    const { task, worker, run } = setup();
    const cleaning = task('cleaning', 10);
    const ana = worker(7, { departments: CLEANING });
    run(1);
    const other = task('cleaning', 10);
    const bill = task('bill', 5);
    ana.departments = OFFICE;
    run(10);
    expect(on(ana)).toBe(cleaning.id);
    run(90);
    expect(other.assignee).toBeNull();
    expect(on(ana)).toBe(bill.id);
  });

  it('does not take the task of someone who is working', () => {
    const { task, worker, run } = setup();
    const cleaning = task('cleaning', 10);
    const ana = worker(7, { departments: CLEANING });
    run(1);
    const bo = worker(7, { departments: CLEANING });
    run(1);
    expect([on(ana), on(bo)]).toEqual([cleaning.id, null]);
  });

  it('interrupts someone walking back to a shop', () => {
    const { task, worker, run } = setup();
    const ana = worker(12, { departments: CLEANING });
    run(1);
    run(10);
    expect(ana.movement).toMatchObject({ elapsedTicks: 10 });
    const cleaning = task('cleaning', 10, { place: 'mid' });
    run(1);
    // 11 of 30 ticks over 12 tiles: 4.4 tiles, so the trip starts again from x = 8.
    expect(on(ana)).toBe(cleaning.id);
    expect(ana.movement!.route.path[0]).toEqual(at(8));
  });

  it.each<[string, (state: GameState) => void]>([
    ['a meeting opens', (state) => void (state.meeting = { buildingId: 'x', complaints: [], current: 0, score: 0 })],
    ['the game ends', (state) => void (state.phase = 'gameOver')],
  ])('assigns nothing in the tick when %s', (_name, happen) => {
    let now = false;
    const trouble: EngineModule = { id: 'trouble', tick: (ctx) => void (now && happen(ctx.state)) };
    const { task, worker, run } = setup([trouble]);
    task('cleaning', 10);
    const ana = worker(7, { departments: CLEANING });
    now = true;
    run(1);
    expect(ana.job).toBeNull();
  });
});

describe('walking back to a shop', () => {
  it.each([[12, 0, 30], [16, 30, 35]])('walks from %i to the nearest shop at %i by road', (from, to, ticks) => {
    const { worker, run } = setup();
    const ana = worker(from);
    run(1);
    expect(ana.job).toBeNull();
    expect(ana.movement).toMatchObject({ elapsedTicks: 0, totalTicks: ticks, route: { teleportAfter: null } });
    expect(ana.movement!.route.path.at(-1)).toEqual(at(to));
    run(ticks);
    expect(ana).toMatchObject({ pos: at(to), movement: null });
  });

  it.each([0, 30])('stays put in the shop at %i', (x) => {
    const { worker, run } = setup();
    const ana = worker(x);
    run(3);
    expect(ana).toMatchObject({ pos: at(x), movement: null });
  });

  it('starts after a task is done, when there is nothing else', () => {
    const { task, worker, run } = setup();
    task('cleaning', 10);
    const ana = worker(7, { departments: CLEANING });
    run(100);
    expect(ana.movement).toBeNull();
    run(1);
    expect(ana).toMatchObject({ job: null, movement: { elapsedTicks: 0, totalTicks: 18 } });
  });

  it.each<[string, Partial<Worker>, number]>([
    ['absent', { absentToday: true }, 0],
    ['off for the weekend', {}, 5 * 300],
  ])('walks back when %s, and takes nothing', (_name, more, tick) => {
    const { state, task, worker, run } = setup();
    state.tick = tick;
    task('cleaning', 10);
    const ana = worker(12, { departments: CLEANING, ...more });
    run(5);
    expect(ana.job).toBeNull();
    expect(ana.movement).toMatchObject({ elapsedTicks: 4 });
  });

  it('walks faster with the vehicle upgrade', () => {
    const { state, worker, run } = setup();
    state.vehicleLevel = 1;
    const ana = worker(12);
    run(1);
    // 12 tiles at 5 a second.
    expect(ana.movement).toMatchObject({ totalTicks: 24 });
  });

  it('uses a shop bought in the middle of the game, for walking back and for paperwork', () => {
    const { state, task, worker, run } = setup();
    state.shops = [{ id: 'first', lotId: 'shop-a' }];
    const ana = worker(0, { departments: [] });
    run(1);
    state.shops.push({ id: 'second', lotId: 'shop-b' });

    const bo = worker(33);
    run(1);
    expect(bo.movement!.route.path.at(-1)).toEqual(at(30));
    task('bill', 5, { buildingId: null });
    const cy = worker(33, { departments: OFFICE });
    run(1);
    expect(cy.movement!.route.path.at(-1)).toEqual(at(30));
    expect(ana.movement).toBeNull();
  });

  it('never moves the player', () => {
    const { state, run } = setup();
    state.player.pos = at(12);
    run(5);
    expect(state.player).toMatchObject({ pos: at(12), movement: null });
  });
});

describe('the weekend', () => {
  /** Whether someone given a new task at this moment takes it. */
  function takesAt(tick: number, weekend: Worker['weekend']) {
    const { state, task, worker, run } = setup();
    state.tick = tick - 1;
    const ana = worker(0, { departments: OFFICE, weekend });
    task('bill', 5);
    run(1);
    return ana.job !== null;
  }

  // Friday ends at tick 1500, Saturday at 1800, Sunday at 2100.
  it.each<[number, boolean, boolean, boolean]>([
    [1499, false, false, true],
    [1500, false, false, false],
    [1500, true, false, true],
    [1500, false, true, false],
    [1800, false, false, false],
    [1800, true, false, false],
    [1800, false, true, true],
    [2099, false, false, false],
    [2100, false, false, true],
  ])('at tick %i, called in sat %s and sun %s: %s', (tick, sat, sun, takes) => {
    expect(takesAt(tick, { sat, sun })).toBe(takes);
  });
});

describe('the same seed', () => {
  /** Staff for all departments in the generated town. */
  const staff: EngineModule = {
    id: 'business',
    create(ctx) {
      const { state } = ctx;
      state.phase = 'running';
      const shop = state.town.districts[0]!.lots.find((lot) => lot.kind === 'shop')!;
      state.shops = [{ id: 'shop', lotId: shop.id }];
      for (let i = 0; i < 3; i += 1) {
        state.workers.push({
          id: `worker-${i}`, pos: { ...state.player.pos }, movement: null, job: null, nameIndex: i,
          stars: { office: 2, cleaning: 2, maintenance: 2 }, trait: null, speedLevel: 1, accuracyLevel: 1,
          specialty: null, departments: ALL, absentToday: false, weekend: { sat: true, sun: false },
        });
      }
    },
  };

  function play(seed: number, throughJson = false) {
    const engine = createEngine([coreModule, staff]);
    let state = engine.create(seed);
    const events: GameEvent[] = [];
    const commands: Command[] = [];
    for (let tick = 0; tick < 2 * 2100; tick += 1) {
      if (throughJson && tick % 97 === 0) state = JSON.parse(JSON.stringify(state)) as GameState;
      events.push(...engine.advance(state, commands));
    }
    return { state, events };
  }

  it('gives the same game, also through saves', () => {
    const first = play(3);
    const kinds = new Set(completed(first.events).map(([id]) => id));
    expect(kinds.size).toBeGreaterThan(5);
    expect(play(3)).toEqual(first);
    expect(play(3, true)).toEqual(first);
    expect(play(4)).not.toEqual(first);
  }, 30_000);
});

