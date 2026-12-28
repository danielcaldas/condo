import { describe, expect, it } from 'vitest';
import type { Command, GameEvent } from '../../contracts/api.ts';
import type { GameState } from '../../contracts/types.ts';
import { checkState } from '../../testing/check.ts';
import { coreModule } from '../core/index.ts';
import { createEngine } from '../engine.ts';
import { troubleModule } from '../trouble/index.ts';
import { businessModule } from './index.ts';
import { lotsOf } from './testing.ts';

const DAY = 300;
const WEEK = 7 * DAY;

/** The player, who is never assigned anything, takes the first task left over. */
function playerChoice(state: GameState): Command[] {
  if (state.player.job) return [];
  const task = state.tasks.find((entry) => entry.assignee === null && entry.blockedBy === null);
  return task ? [{ type: 'startTask', taskId: task.id }] : [];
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
  const engine = createEngine([coreModule, troubleModule, businessModule]);
  const state = engine.create(seed);
  const events: GameEvent[] = engine.advance(state, [
    { type: 'chooseFirstShop', lotId: lotsOf(state, 'shop')[0]!.id },
  ]);
  // Plenty, so that nobody quits: this is about what people do.
  state.cashCents = 1_000_000;
  let absences = 0;
  let weekendPay = 0;
  while (state.tick < weeks * WEEK) {
    const commands = state.tick % DAY === 1 ? management(state) : [];
    events.push(...engine.advance(state, [...commands, ...playerChoice(state)]));
    if (state.tick % DAY === 0) absences += state.workers.filter((worker) => worker.absentToday).length;
    // What is owed on the last tick before payday.
    if (state.tick % WEEK === WEEK - 1) weekendPay += state.overtimeCents;
    if (state.tick % 97 === 0) checkState(state);
  }
  checkState(state);
  return { state, events, absences, weekendPay };
}

describe('several weeks of core, trouble and business', () => {
  it('keeps the state sound while people are hired, called in and dismissed, the same way for one seed', () => {
    const { state, events, absences, weekendPay } = play(7, 4);
    expect(events.filter((event) => event.type === 'commandRejected')).toEqual([]);
    // 6 hired and 1 dismissed.
    expect(state.workers).toHaveLength(5);
    expect(state.candidates).toHaveLength(6);
    expect(weekendPay).toBeGreaterThan(0);
    expect(events.filter((event) => event.type === 'payday')).toHaveLength(4);
    expect(absences).toBeGreaterThan(0);
    // No command assigns a worker: whatever they finished, they took by themselves.
    const byStaff = events.filter((event) => event.type === 'taskCompleted' && event.actorId !== 'player');
    // One small building makes 5.7 tasks a week: 2 bills, 1 email, 2 cleanings and 0.7 issues.
    expect(byStaff.length).toBeGreaterThan(28);
    expect(byStaff.map((event) => 'kind' in event && event.kind))
      .toEqual(expect.arrayContaining(['bill', 'email', 'cleaning', 'issue']));

    // The player, with what is left over, learns on the way, and the same way again.
    expect(events.filter((event) => event.type === 'skillUp').length).toBeGreaterThan(0);
    expect(state.player.skills).not.toEqual({ office: 0, cleaning: 0, maintenance: 0 });

    const again = play(7, 4);
    expect(again.state).toEqual(state);
    expect(again.events).toEqual(events);
  });
});
