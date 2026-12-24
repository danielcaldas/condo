import { describe, expect, it } from 'vitest';
import type { Command } from '../../contracts/api.ts';
import type { GameState } from '../../contracts/types.ts';
import { addBuildings, fakeTask, game } from './testkit.ts';

/**
 * Four weeks of a few buildings with unpaid power bills, with a called meeting, or else the oldest open task,
 * finished twice a day and every meeting answered with a promise. `reload` sends the state through JSON half way, as a save would.
 */
function playFourWeeks(seed: number, reload = false): { state: GameState; seen: Set<string> } {
  const play = game(seed);
  const buildings = addBuildings(play.state, 10, 'L');
  for (const { id } of buildings) {
    fakeTask(play.state, { kind: 'bill', buildingId: id, utility: 'power', dueTick: 0 });
  }
  let state = play.state;
  const seen = new Set<string>();
  for (let tick = 0; tick < 8400; tick += 1) {
    if (reload && tick === 4200) state = JSON.parse(JSON.stringify(state)) as GameState;
    const open = state.tasks.filter(({ blockedBy }) => blockedBy === null);
    const task = tick % 150 === 0 ? open.find(({ kind }) => kind === 'meeting') ?? open[0] : undefined;
    let command: Command[] = task ? [{ type: 'assignWorker', workerId: 'player', taskId: task.id }] : [];
    if (state.meeting) command = [{ type: 'answerComplaint', response: 'promise' }];
    const events = play.engine.advance(state, command);
    for (const event of events) seen.add(event.type);
    if (state.relapses.length > 0) seen.add('relapseScheduled');
  }
  return { state, seen };
}

describe('the trouble module', () => {
  it('gives the same game for the same seed, saved and loaded or not', () => {
    const first = playFourWeeks(7);
    expect([...first.seen]).toEqual(expect.arrayContaining(
      ['taskCreated', 'utilityCut', 'relapseScheduled', 'meetingCalled', 'meetingEnded'],
    ));
    expect(playFourWeeks(7).state).toEqual(first.state);
    expect(playFourWeeks(7, true).state).toStrictEqual(first.state);
    expect(playFourWeeks(8).state.tasks).not.toEqual(first.state.tasks);
  }, 30_000);
});
