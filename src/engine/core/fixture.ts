// A hand-made town for the core tests: one straight road along y = 0, so that every distance is
// the difference of two x coordinates.
//
//   x:      0        7        12       30       33       36
//           shop-a   near     mid      shop-b   far      end
import type { Ctx, EngineModule, GameEvent } from '../../contracts/api.ts';
import type { GameState, Lot, Task, TaskKind, Tile, Worker } from '../../contracts/types.ts';
import { skillsAt } from '../../rules/skills.ts';
import { createEngine } from '../engine.ts';
import { addBuilding, addTask, type NewTask } from '../helpers.ts';
import { workModule } from './index.ts';

export const at = (x: number): Tile => ({ x, y: 0 });

const lot = (id: string, kind: Lot['kind'], x: number): Lot => ({ id, kind, tile: { x, y: 1 }, access: at(x) });

const LOTS: Lot[] = [
  lot('shop-a', 'shop', 0),
  lot('shop-b', 'shop', 30),
  lot('near', 'building', 7),
  lot('mid', 'building', 12),
  lot('far', 'building', 33),
  lot('end', 'building', 36),
];

export type Place = 'near' | 'mid' | 'far' | 'end';

/**
 * A running game in that town, with two shops, four buildings and the player in shop-a. By default
 * no task appears or is assigned by itself; pass `core` to have that too.
 */
export function game(others: EngineModule[] = [], core: EngineModule = workModule) {
  const engine = createEngine([core, ...others]);
  const state = engine.create(1);
  state.phase = 'running';
  state.town = {
    seed: 1,
    districts: [{
      index: 0, type: 'oldQuarter', origin: at(0),
      roads: Array.from({ length: 41 }, (_, x) => at(x)), lots: LOTS,
    }],
  };
  state.shops = [{ id: 'first', lotId: 'shop-a' }, { id: 'second', lotId: 'shop-b' }];
  state.buildings = [];
  state.player.pos = at(0);
  state.player.skills = skillsAt(3);
  const ctx = { state, emit: () => {} };
  for (const lotId of ['near', 'mid', 'far', 'end'] as const) {
    addBuilding(ctx, { lotId, size: 'S', weeklyFeeCents: 1_000 });
  }

  const building = (place: Place) => state.buildings.find(({ lotId }) => lotId === place)!.id;

  const task = (kind: TaskKind, baseSeconds: number, more: Partial<NewTask> & { place?: Place } = {}): Task => {
    const { place = 'near', ...spec } = more;
    return addTask(ctx, { kind, baseSeconds, dueTick: 100_000, buildingId: building(place), ...spec });
  };

  /** Two stars everywhere (time factor 1), level 1, no trait. */
  const worker = (x: number, more: Partial<Worker> = {}): Worker => {
    const added: Worker = {
      id: `worker-${state.workers.length + 1}`, pos: at(x), movement: null, job: null, nameIndex: 0,
      stars: { office: 2, cleaning: 2, maintenance: 2 }, trait: null, speedLevel: 1, accuracyLevel: 5,
      specialty: null, departments: [], absentToday: false, weekend: { sat: false, sun: false },
      ...more,
    };
    state.workers.push(added);
    return added;
  };

  /** Advances this many ticks without commands and returns their events. */
  const run = (ticks: number): GameEvent[] => {
    const events: GameEvent[] = [];
    for (let i = 0; i < ticks; i += 1) events.push(...engine.advance(state, []));
    return events;
  };

  const start = (target: Task) => engine.advance(state, [{ type: 'startTask', taskId: target.id }]);
  const assign = (to: Worker, target: Task) =>
    engine.advance(state, [{ type: 'assignWorker', workerId: to.id, taskId: target.id }]);

  return { engine, state, task, worker, run, start, assign };
}

export const completed = (events: GameEvent[]) =>
  events.flatMap((event) => (event.type === 'taskCompleted' ? [[event.taskId, event.actorId]] : []));

export const taskOf = (state: GameState, id: string) => state.tasks.find((task) => task.id === id);

/** A fake module that only records which tasks completed. */
export function recorder(log: Parameters<NonNullable<EngineModule['taskCompleted']>>[1][]): EngineModule {
  return { id: 'business', taskCompleted: (_ctx: Ctx, task) => void log.push(task) };
}
