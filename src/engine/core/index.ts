// Tasks: the commands that hand them out, each tick of travel and work, the tasks that appear and
// what free workers do by themselves.
//
// Within a tick each person finishes their whole tick before the next one starts: the player first,
// then the workers in list order. A completion that removes someone else's task can therefore differ
// from the spec's "travel, task progress, completions" by at most one tick of walking.
import type { Command, CommandResult, Ctx, EngineModule, RejectReason } from '../../contracts/api.ts';
import type { Id, Task, Worker } from '../../contracts/types.ts';
import { isOnDuty } from '../../rules/work.ts';
import { stopActor } from '../helpers.ts';
import { assignAndReturn } from './assign.ts';
import { advanceActor, startJob } from './jobs.ts';
import { dailyTasks, emailArrivals } from './routine.ts';

const OK: CommandResult = { ok: true };
const reject = (reason: RejectReason): CommandResult => ({ ok: false, reason });

/** The task with this id if someone may take it now, or why not. `worker` is null for the player. */
function takeable(ctx: Ctx, taskId: Id, worker: Worker | null): Task | RejectReason {
  const task = ctx.state.tasks.find(({ id }) => id === taskId);
  if (!task) return 'notFound';
  if (worker && task.kind === 'meeting') return 'playerOnly';
  if (task.blockedBy !== null) return 'taskBlocked';
  if (task.assignee !== null) return 'taskTaken';
  if (worker && !isOnDuty(worker, ctx.state.tick)) return 'workerOffDuty';
  return task;
}

function command(ctx: Ctx, sent: Command): CommandResult | undefined {
  const { state } = ctx;
  switch (sent.type) {
    case 'startTask': {
      const task = takeable(ctx, sent.taskId, null);
      if (typeof task === 'string') return reject(task);
      startJob(ctx, state.player, task);
      return OK;
    }
    case 'abandonTask':
      if (!state.player.job) return reject('notFound');
      stopActor(state, state.player);
      return OK;
    case 'assignWorker': {
      const worker = state.workers.find(({ id }) => id === sent.workerId);
      if (!worker) return reject('notFound');
      const task = takeable(ctx, sent.taskId, worker);
      if (typeof task === 'string') return reject(task);
      startJob(ctx, worker, task);
      return OK;
    }
    default:
      return undefined;
  }
}

function travelAndWork(ctx: Ctx): void {
  advanceActor(ctx, ctx.state.player);
  for (const worker of ctx.state.workers) advanceActor(ctx, worker);
}

/** The commands and what people do, without anything happening by itself. */
export const workModule: EngineModule = { id: 'core', command, tick: travelAndWork };

export const coreModule: EngineModule = {
  ...workModule,
  tick(ctx) {
    travelAndWork(ctx);
    emailArrivals(ctx);
  },
  dayStart: dailyTasks,
  lateTick: assignAndReturn,
};
