// The engine shell: command checks, the clock, the hook order and the parts of Ctx. All game rules
// are in the modules.
//
// One advance:
//   1. Commands, in order. Each is checked against the state left by the one before it.
//   2. If the clock runs: every module's tick, then state.tick += 1.
//   3. If that tick starts a day: dayStarted, every dayStart, then every weekEnd if a payday has ended.
//   4. Every lateTick.
// Hooks of one kind run in the order the modules were given. The clock runs when the phase is
// 'running', the game is not paused and no meeting is open. This is checked once, after the
// commands: a hook that opens a meeting or ends the game lets the tick finish.
//
// Modules get one Ctx for the life of the engine. Its functions may be taken off it, but
// `ctx.state` must be read each time, and an engine must not be called from inside its own hooks.
import { CASH, TIME } from '../config/balance.ts';
import type { Command, Ctx, Engine, EngineModule, GameEvent, RejectReason } from '../contracts/api.ts';
import type { GameState, Id, Task } from '../contracts/types.ts';
import { nextRandom } from '../rules/random.ts';
import { dayOf, isClockRunning, weekdayOf } from '../rules/time.ts';
import { createBaseState, removeTasks } from './helpers.ts';

const SEEDS = 2 ** 32;

function isAllowed(state: GameState, type: Command['type']): boolean {
  if (state.phase === 'gameOver') return false;
  if (state.phase === 'choosingShop') return type === 'chooseFirstShop';
  if (state.paused) return type === 'setPaused';
  if (state.meeting) return type === 'answerComplaint' || type === 'meetingTimeout';
  return type !== 'chooseFirstShop' && type !== 'answerComplaint' && type !== 'meetingTimeout';
}

/**
 * Puts the engine together.
 *
 * `create` runs every module's create hook on a new base state; events from those hooks are dropped.
 *
 * Commands: `setPaused` is handled here. Any other allowed command is offered to each module in turn
 * until one returns a result; if none does it is rejected as 'notFound'. After a rejection the random
 * state and the events are put back, but a module must not change anything else before rejecting.
 * A command that moves the phase from 'choosingShop' to 'running' starts day 0 at once: dayStarted
 * and every dayStart, without weekEnd.
 *
 * `ctx.restart` is for commands. It fills the same state object with a new company, seeded from the
 * old random state, and runs the create hooks, whose events are kept. The player's skills go with them.
 */
export function createEngine(modules: readonly EngineModule[]): Engine {
  let events: GameEvent[] = [];

  const ctx: Ctx = {
    // Set before any hook can run.
    state: undefined as unknown as GameState,
    emit: (event) => void events.push(event),
    random: () => nextRandom(ctx.state),
    completeTask,
    restart,
  };

  function completeTask(task: Task, actorId: Id): void {
    const { state } = ctx;
    const done = state.tasks.find(({ id }) => id === task.id);
    if (!done) return;
    // The list grows while it is read, which follows chains of blocked tasks.
    const gone = [done.id];
    for (const blocker of gone) {
      for (const other of state.tasks) {
        if (other.blockedBy === blocker && !gone.includes(other.id)) gone.push(other.id);
      }
    }
    removeTasks(state, gone);
    ctx.emit({ type: 'taskCompleted', taskId: done.id, kind: done.kind, buildingId: done.buildingId, actorId });
    for (const module of modules) module.taskCompleted?.(ctx, done, actorId);
  }

  function runCreateHooks(): void {
    for (const module of modules) module.create?.(ctx);
  }

  function restart(carriedCents: number): void {
    const { state } = ctx;
    const fresh = createBaseState(Math.floor(nextRandom(state) * SEEDS), carriedCents);
    // What the player learnt is theirs, not the company's.
    fresh.player.skills = { ...state.player.skills };
    // Only unknown keys are deleted: deleting them all would leave a slow object behind.
    for (const key of Object.keys(state)) {
      if (!(key in fresh)) delete (state as unknown as Record<string, unknown>)[key];
    }
    Object.assign(state, fresh);
    runCreateHooks();
  }

  function startDay(day: number): void {
    ctx.emit({ type: 'dayStarted', day });
    for (const module of modules) module.dayStart?.(ctx, day);
  }

  function reject(command: Command, reason: RejectReason): void {
    ctx.emit({ type: 'commandRejected', command: command.type, reason });
  }

  function runCommand(command: Command): void {
    const { state } = ctx;
    if (!isAllowed(state, command.type)) return reject(command, 'notNow');
    if (command.type === 'setPaused') {
      state.paused = command.paused;
      return;
    }

    const { phase, rng } = state;
    const emitted = events.length;
    let result;
    for (const module of modules) {
      result = module.command?.(ctx, command);
      if (result) break;
    }
    if (!result?.ok) {
      state.rng = rng;
      events.length = emitted;
      return reject(command, result?.reason ?? 'notFound');
    }
    if (phase === 'choosingShop' && ctx.state.phase === 'running') startDay(dayOf(state.tick));
  }

  function tick(): void {
    const { state } = ctx;
    for (const module of modules) module.tick?.(ctx);
    state.tick += 1;
    if (state.tick % TIME.ticksPerDay === 0) {
      const day = dayOf(state.tick);
      startDay(day);
      if (weekdayOf(day - 1) === CASH.paydayWeekday) {
        for (const module of modules) module.weekEnd?.(ctx);
      }
    }
    for (const module of modules) module.lateTick?.(ctx);
  }

  function advance(state: GameState, commands: Command[]): GameEvent[] {
    events = [];
    ctx.state = state;
    for (const command of commands) runCommand(command);
    if (isClockRunning(state)) tick();
    return events;
  }

  return {
    create(seed, carriedCents) {
      events = [];
      ctx.state = createBaseState(seed, carriedCents);
      runCreateHooks();
      return ctx.state;
    },
    advance,
    step(state, commands) {
      const next = structuredClone(state);
      return { state: next, events: advance(next, commands) };
    },
  };
}
