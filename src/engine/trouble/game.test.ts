// Several weeks with the real core, trouble and business modules: one person, far too many buildings.
import { describe, expect, it } from 'vitest';
import type { Command, GameEvent } from '../../contracts/api.ts';
import type { GameState, Size } from '../../contracts/types.ts';
import { checkState } from '../../testing/check.ts';
import { businessModule } from '../business/index.ts';
import { coreModule } from '../core/index.ts';
import { createEngine } from '../engine.ts';
import { addBuilding, isLotFree } from '../helpers.ts';
import { troubleModule } from './index.ts';

const SIZES: Size[] = ['S', 'M', 'L', 'S', 'M', 'L', 'S', 'M', 'L', 'S', 'M', 'L', 'S', 'M'];
const FOUR_WEEKS = 4 * 7 * 300;

/**
 * The player goes to any called meeting, and otherwise does the oldest open task. Meetings are
 * answered in turn with all promises, all apologies and silence.
 */
function nextCommand(state: GameState, meetings: number): Command | undefined {
  if (state.meeting) {
    if (meetings % 3 === 2) return { type: 'meetingTimeout' };
    return { type: 'answerComplaint', response: meetings % 3 === 0 ? 'promise' : 'apologise' };
  }
  const open = state.tasks.filter(({ blockedBy, assignee }) => blockedBy === null && assignee === null);
  const current = state.tasks.find(({ id }) => id === state.player.job?.taskId);
  const meeting = open.find(({ kind }) => kind === 'meeting');
  if (meeting && current?.kind !== 'meeting') return { type: 'startTask', taskId: meeting.id };
  if (!state.player.job && open[0]) return { type: 'startTask', taskId: open[0].id };
  return undefined;
}

function play(seed: number) {
  const engine = createEngine([coreModule, troubleModule, businessModule]);
  const state = engine.create(seed);
  const lots = () => state.town.districts[0]!.lots;
  engine.advance(state, [{ type: 'chooseFirstShop', lotId: lots().find(({ kind }) => kind === 'shop')!.id }]);
  for (const size of SIZES) {
    const lot = lots().find((entry) => entry.kind === 'building' && isLotFree(state, entry.id))!;
    addBuilding({ state, emit: () => {} }, { lotId: lot.id, size, weeklyFeeCents: 10_000 });
  }

  const seen = new Set<string>();
  const events: GameEvent[] = [];
  let meetings = 0;
  for (let step = 0; state.tick < FOUR_WEEKS; step += 1) {
    if (step > 2 * FOUR_WEEKS) throw new Error(`The clock is stuck at tick ${state.tick}`);
    const command = nextCommand(state, meetings);
    const promises = state.promises;
    const emitted = engine.advance(state, command ? [command] : []);
    for (const event of emitted) {
      seen.add(event.type);
      if (event.type === 'meetingEnded') {
        meetings += 1;
        seen.add(event.won ? 'won' : 'lost');
      }
      if (event.type === 'commandRejected') throw new Error(`Rejected ${event.command}: ${event.reason}`);
      if (event.type === 'taskCreated' && event.kind === 'inspection') seen.add('inspection');
      if (event.type === 'taskCompleted' && promises.some(({ taskId }) => taskId === event.taskId)) {
        seen.add('promiseKept');
      }
    }
    events.push(...emitted);
    const news = emitted.some(({ type }) => type.startsWith('meeting') || type.startsWith('promise'));
    if (news || state.meeting || step % 100 === 0) checkState(state);
  }
  checkState(state);
  return { state, events, seen };
}

describe('weeks of the whole engine', () => {
  it('keeps a sound state through meetings and promises, the same for the same seed', () => {
    const first = play(3);
    expect([...first.seen]).toEqual(expect.arrayContaining([
      'meetingCalled', 'won', 'lost', 'inspection', 'promiseKept', 'promiseBroken', 'buildingLost',
      'proposalRequested',
    ]));
    const again = play(3);
    expect(again.events).toEqual(first.events);
    expect(again.state).toStrictEqual(first.state);
  }, 60_000);
});
