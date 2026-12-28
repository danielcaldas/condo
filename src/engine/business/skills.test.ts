import { describe, expect, it } from 'vitest';
import type { EngineModule, GameEvent } from '../../contracts/api.ts';
import type { GameState, Id } from '../../contracts/types.ts';
import { coreModule } from '../core/index.ts';
import { createEngine } from '../engine.ts';
import { addTask, loseBuilding, type NewTask } from '../helpers.ts';
import { businessModule } from './index.ts';
import { addWorker, company, fakeCore, lotsOf, manage } from './testing.ts';

const skillUps = (events: GameEvent[]) => events.filter(({ type }) => type === 'skillUp');

/** A running company whose player has learnt nothing yet, as a new one. */
function beginner(others: EngineModule = fakeCore()) {
  const game = company(1, others);
  game.state.player.skills = { office: 0, cleaning: 0, maintenance: 0 };
  return game;
}

/** Adds a task that waits far from its deadline. */
function add(state: GameState, spec: Partial<NewTask> = {}): Id {
  return addTask({ state, emit: () => {} }, {
    kind: 'email', baseSeconds: 4, dueTick: 10_000, buildingId: state.buildings[0]!.id, ...spec,
  }).id;
}

/** Adds a task and lets the player finish it at once. */
function finish(game: ReturnType<typeof beginner>, spec: Partial<NewTask> = {}): GameEvent[] {
  return game.send({ type: 'startTask', taskId: add(game.state, spec) });
}

describe('learning', () => {
  it.each([
    ['email', 4, { office: 4, cleaning: 0, maintenance: 0 }],
    ['cleaning', 7, { office: 0, cleaning: 7, maintenance: 0 }],
    ['issue', 8, { office: 0, cleaning: 0, maintenance: 8 }],
  ] as const)('gives a point for each second of a finished %s, in its department', (kind, baseSeconds, skills) => {
    const game = beginner();
    finish(game, { kind, baseSeconds, issue: kind === 'issue' ? 'stuckDoor' : null });
    expect(game.state.player.skills).toEqual(skills);
  });

  it('adds to what is there', () => {
    const game = beginner();
    finish(game);
    finish(game);
    expect(game.state.player.skills.office).toBe(8);
  });

  // An overdue bill takes 10 s, but what is learnt is the task's own 5.
  it('gives an overdue bill the points of a bill on time', () => {
    const game = beginner();
    finish(game, { kind: 'bill', baseSeconds: 5, dueTick: 0, utility: null });
    expect(game.state.player.skills.office).toBe(5);
  });

  it.each(['inspection', 'meeting'] as const)('gives nothing for a task without a department: %s', (kind) => {
    const game = beginner();
    const events = finish(game, { kind, baseSeconds: 200 });
    expect(events.map(({ type }) => type)).toContain('taskCompleted');
    expect(game.state.player.skills).toEqual({ office: 0, cleaning: 0, maintenance: 0 });
    expect(skillUps(events)).toEqual([]);
  });

  it('gives nothing for what a worker finishes', () => {
    const worker: { id: Id; task: Id | null } = { id: '', task: null };
    const game = beginner({
      id: 'core',
      tick(ctx) {
        const task = ctx.state.tasks.find(({ id }) => id === worker.task);
        if (task) ctx.completeTask(task, worker.id);
      },
    });
    worker.id = addWorker(game.state).id;
    worker.task = add(game.state, { baseSeconds: 200 });
    const events = game.send();
    expect(events).toContainEqual(expect.objectContaining({ type: 'taskCompleted', actorId: worker.id }));
    expect(game.state.player.skills).toEqual({ office: 0, cleaning: 0, maintenance: 0 });
    expect(skillUps(events)).toEqual([]);
  });

  it('gives nothing for a task dropped halfway, and all of it once finished', () => {
    const game = beginner(coreModule);
    const id = add(game.state);
    game.send({ type: 'startTask', taskId: id });
    while (game.state.player.job!.phase !== 'work' || game.state.player.job!.elapsedTicks < 20) game.send();
    game.send({ type: 'abandonTask' });
    expect(game.state.player.job).toBeNull();
    expect(game.state.player.skills.office).toBe(0);

    game.send({ type: 'startTask', taskId: id });
    while (game.state.player.job) game.send();
    expect(game.state.player.skills.office).toBe(4);
  });

  // The words of the spec ask for a finished task of the player, whatever became of the building.
  it('counts the work even when the building is lost before the points are added', () => {
    const core = fakeCore();
    const engine = createEngine([
      core,
      { id: 'trouble', taskCompleted: (ctx, task) => loseBuilding(ctx, task.buildingId!) },
      businessModule,
    ]);
    const state = engine.create(1);
    engine.advance(state, [{ type: 'chooseFirstShop', lotId: lotsOf(state, 'shop')[0]!.id }]);
    const events = engine.advance(state, [{ type: 'startTask', taskId: add(state) }]);
    expect(events.map(({ type }) => type)).toContain('buildingLost');
    expect(state.player.skills.office).toBe(4);
  });
});

describe('a new level', () => {
  // Level 2 starts at 12 points and level 3 at 80.
  it('is announced once, at the task that reaches it', () => {
    const game = beginner();
    expect(skillUps(finish(game, { baseSeconds: 11 }))).toEqual([]);
    expect(skillUps(finish(game, { baseSeconds: 1 }))).toEqual([{ type: 'skillUp', department: 'office', level: 2 }]);
    expect(skillUps(finish(game, { baseSeconds: 1 }))).toEqual([]);
  });

  it('is announced once, with the last level, by a task that passes two thresholds', () => {
    const game = beginner();
    expect(skillUps(finish(game, { kind: 'cleaning', baseSeconds: 100 })))
      .toEqual([{ type: 'skillUp', department: 'cleaning', level: 3 }]);
  });
});

// Level 1 takes a quarter longer than the 4 s of an email, level 2 a tenth longer.
describe('the pace of a level', () => {
  it('holds for the task in hand, and the new one counts from the next', () => {
    const game = beginner(coreModule);
    game.state.player.skills.office = 8;
    const [first, second] = [add(game.state), add(game.state)];
    game.send({ type: 'startTask', taskId: first });
    while (game.state.player.job!.phase !== 'work') game.send();
    expect(game.state.player.job!.totalTicks).toBe(50);
    while (game.state.player.job) game.send();
    expect(game.state.player.skills.office).toBe(12);

    game.send({ type: 'startTask', taskId: second });
    expect(game.state.player.job).toMatchObject({ phase: 'work', totalTicks: 44 });
  });
});

describe('a sale', () => {
  it('keeps the skills, and a new company starts without any', () => {
    const game = beginner();
    finish(game, { baseSeconds: 15 });
    const before = game.state.player.skills;
    manage(game.state, 5);
    expect(game.send({ type: 'sellCompany' }).map(({ type }) => type)).toContain('companySold');
    expect(game.state.phase).toBe('choosingShop');
    expect(game.state.player.skills).toEqual({ office: 15, cleaning: 0, maintenance: 0 });
    // A copy: the old company's player is gone.
    expect(game.state.player.skills).not.toBe(before);
    expect(game.engine.create(2).player.skills).toEqual({ office: 0, cleaning: 0, maintenance: 0 });
  });
});
