import { describe, expect, it } from 'vitest';
import type { Command, EngineModule, GameEvent } from '../../contracts/api.ts';
import type { GameState } from '../../contracts/types.ts';
import { isOnDuty } from '../../rules/work.ts';
import { checkState } from '../../testing/check.ts';
import { coreModule } from '../core/index.ts';
import { createEngine } from '../engine.ts';
import { addTask } from '../helpers.ts';
import { troubleModule } from '../trouble/index.ts';
import { businessModule } from './index.ts';
import { lotsOf } from './testing.ts';

const DAY = 300;
const WEEK = 7 * DAY;

/** Bills, emails and cleaning do not arrive by themselves yet: some of each, every day. */
const paperwork: EngineModule = {
  id: 'core',
  dayStart(ctx) {
    for (const { id: buildingId } of ctx.state.buildings) {
      for (const [kind, baseSeconds] of [['bill', 5], ['email', 4], ['cleaning', 10]] as const) {
        addTask(ctx, { kind, buildingId, baseSeconds, dueTick: ctx.state.tick + 7 * DAY });
      }
    }
  },
};

/** Whoever is free takes the first task they may, staff first. Automatic assignment is not there yet. */
function assignments(state: GameState): Command[] {
  const taken = new Set<string>();
  const open = () => state.tasks.filter(
    (task) => task.assignee === null && task.blockedBy === null && task.kind !== 'meeting' && !taken.has(task.id),
  );
  const commands: Command[] = [];
  for (const worker of state.workers) {
    if (worker.job || !isOnDuty(worker, state.tick)) continue;
    const task = open().find((entry) => entry.department && worker.departments.includes(entry.department));
    if (!task) continue;
    taken.add(task.id);
    commands.push({ type: 'assignWorker', workerId: worker.id, taskId: task.id });
  }
  const task = state.player.job ? undefined : open()[0];
  if (task) commands.push({ type: 'startTask', taskId: task.id });
  return commands;
}

/** What the company does early each day: on its second tick, as day 0 starts inside the first command. */
function management(state: GameState): Command[] {
  const day = Math.floor(state.tick / DAY);
  const commands: Command[] = [];
  // Mondays of the first three weeks: two more people.
  if (day % 7 === 0 && day < 21) {
    for (const { id } of state.candidates.slice(0, 2)) commands.push({ type: 'hire', candidateId: id });
  }
  const [first] = state.workers;
  // Fridays: everyone in on Saturday.
  if (day % 7 === 4) {
    for (const { id } of state.workers) commands.push({ type: 'callInWeekend', workerId: id, day: 'sat', on: true });
  }
  if (day === 8 && first) {
    commands.push({ type: 'upgrade', workerId: first.id, stat: 'speed' });
    commands.push({ type: 'setDepartments', workerId: first.id, departments: ['cleaning', 'office'] });
  }
  // Monday of the fourth week, with whatever they were doing left undone.
  if (day === 21 && first) commands.push({ type: 'dismiss', workerId: first.id });
  return commands;
}

function play(seed: number, weeks: number) {
  const engine = createEngine([coreModule, troubleModule, businessModule, paperwork]);
  const state = engine.create(seed);
  const events: GameEvent[] = engine.advance(state, [
    { type: 'chooseFirstShop', lotId: lotsOf(state, 'shop')[0]!.id },
  ]);
  // Payday is not written yet; this pays for the hiring.
  state.cashCents = 1_000_000;
  let absences = 0;
  while (state.tick < weeks * WEEK) {
    const commands = state.tick % DAY === 1 ? management(state) : [];
    // Management first; the rest of the tick's choices wait, so they never clash with it.
    events.push(...engine.advance(state, commands.length > 0 ? commands : assignments(state)));
    if (state.tick % DAY === 0) absences += state.workers.filter((worker) => worker.absentToday).length;
    if (state.tick % 97 === 0) checkState(state);
  }
  checkState(state);
  return { state, events, absences };
}

describe('several weeks of core, trouble and business', () => {
  it('keeps the state sound while people are hired, called in and dismissed, the same way for one seed', () => {
    const { state, events, absences } = play(7, 4);
    expect(events.filter((event) => event.type === 'commandRejected')).toEqual([]);
    // 6 hired and 1 dismissed.
    expect(state.workers).toHaveLength(5);
    expect(state.candidates).toHaveLength(6);
    expect(state.overtimeCents).toBeGreaterThan(0);
    expect(absences).toBeGreaterThan(0);
    expect(events.filter((event) => event.type === 'taskCompleted' && event.actorId !== 'player').length)
      .toBeGreaterThan(50);

    const again = play(7, 4);
    expect(again.state).toEqual(state);
    expect(again.events).toEqual(events);
  }, 30_000);
});
