// Small fakes for testing the trouble module through createEngine.
import { TIME } from '../../config/balance.ts';
import type { Command, EngineModule, GameEvent } from '../../contracts/api.ts';
import type { Building, DistrictType, Feature, GameState, IssueType, Size, Task, Worker } from '../../contracts/types.ts';
import { skillsAt } from '../../rules/skills.ts';
import { createEngine } from '../engine.ts';
import { removeTasks } from '../helpers.ts';
import { troubleModule } from './index.ts';

export const FEATURES: Record<Size, Feature[]> = {
  S: [],
  M: ['elevator'],
  L: ['elevator', 'pump', 'alarm'],
};

/**
 * Stands in for core: `assignWorker` finishes the task at once, by that worker or by 'player'.
 */
const fakeCore: EngineModule = {
  id: 'core',
  command(ctx, command) {
    if (command.type !== 'assignWorker') return undefined;
    const task = ctx.state.tasks.find(({ id }) => id === command.taskId);
    if (!task) return { ok: false, reason: 'notFound' };
    ctx.completeTask(task, command.workerId);
    return { ok: true };
  },
};

/** A running game with no buildings, tasks or relapses. `before` runs ahead of trouble. */
export function game(seed = 1, before: EngineModule[] = []) {
  const engine = createEngine([fakeCore, ...before, troubleModule]);
  const state = engine.create(seed);
  state.phase = 'running';
  state.player.skills = skillsAt(3);
  state.buildings = [];

  const send = (...commands: Command[]): GameEvent[] => engine.advance(state, commands);

  return {
    engine,
    state,
    send,
    /** Finishes a task, and lets one tick pass. */
    complete: (taskId: string, actorId = 'player') => send({ type: 'assignWorker', workerId: actorId, taskId }),
    /** Jumps to the last tick before this day and lets it pass, which runs dayStart. */
    startDay(day: number): GameEvent[] {
      state.tick = day * TIME.ticksPerDay - 1;
      return send();
    },
  };
}

export function addBuildings(
  state: GameState, count: number, size: Size, district: DistrictType = 'oldQuarter',
  features: Feature[] = FEATURES[size],
): Building[] {
  const town = state.town.districts[0]!;
  town.type = district;
  const lot = town.lots.find(({ kind }) => kind === 'building')!;
  const added = Array.from({ length: count }, (): Building => {
    const number = state.nextId++;
    return {
      id: `b-${number}`,
      nameIndex: number,
      lotId: lot.id,
      size,
      features: [...features],
      weeklyFeeCents: 10_000,
      anger: 0,
      angerLog: [],
    };
  });
  state.buildings.push(...added);
  return added;
}

export function fakeTask(state: GameState, spec: Partial<Task>): Task {
  const task: Task = {
    id: `fake-${state.nextId++}`,
    kind: 'issue',
    department: 'maintenance',
    place: 'site',
    buildingId: null,
    proposalId: null,
    issue: null,
    utility: null,
    baseSeconds: 1,
    createdTick: state.tick,
    dueTick: state.tick + 100_000,
    blockedBy: null,
    assignee: null,
    ...spec,
  };
  state.tasks.push(task);
  return task;
}

/** A follow-up visit about an issue: it names the issue but is not one. */
export function fakeInspection(state: GameState, buildingId: string, issue: IssueType): Task {
  return fakeTask(state, { kind: 'inspection', department: null, buildingId, issue });
}

export function fakeWorker(state: GameState, spec: Partial<Worker> & { maintenance: number }): Worker {
  const { maintenance, ...rest } = spec;
  const worker: Worker = {
    id: `worker-${state.nextId++}`,
    nameIndex: 0,
    stars: { office: 1, cleaning: 1, maintenance },
    trait: null,
    pos: { x: 0, y: 0 },
    movement: null,
    job: null,
    speedLevel: 1,
    accuracyLevel: 1,
    specialty: null,
    departments: ['maintenance'],
    absentToday: false,
    weekend: { sat: true, sun: true },
    ...rest,
  };
  state.workers.push(worker);
  return worker;
}

export function issuesOf(state: GameState, buildingId: string): IssueType[] {
  return state.tasks
    .filter((task) => task.kind === 'issue' && task.buildingId === buildingId)
    .map((task) => task.issue!);
}

/**
 * Lets `ticks` ticks pass and returns every issue that arrived by itself (not blocked by another).
 * Each one is cleared at once, so it never gets in the way of the next; tasks in `keep` stay.
 */
export function collectArrivals(
  play: ReturnType<typeof game>, ticks: number, keep: Task[] = [],
): Task[] {
  const kept = new Set(keep.map((task) => task.id));
  const arrived: Task[] = [];
  for (let i = 0; i < ticks; i += 1) {
    play.send();
    if (play.state.tasks.length === kept.size) continue;
    const fresh = play.state.tasks.filter((task) => !kept.has(task.id));
    arrived.push(...fresh.filter((task) => task.blockedBy === null));
    removeTasks(play.state, fresh.map((task) => task.id));
  }
  return arrived;
}

/** At least `count` arrivals. Gives up, instead of looping for ever, if none come. */
export function collectAtLeast(play: ReturnType<typeof game>, count: number): Task[] {
  const arrived: Task[] = [];
  while (arrived.length < count) {
    const more = collectArrivals(play, 100);
    if (more.length === 0) throw new Error(`No arrivals after ${arrived.length}`);
    arrived.push(...more);
  }
  return arrived;
}
