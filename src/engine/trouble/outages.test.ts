import { describe, expect, it } from 'vitest';
import type { GameState, IssueType, Task } from '../../contracts/types.ts';
import { addBuildings, fakeTask, game, issuesOf } from './testkit.ts';

/** Day 10 starts at this tick. */
const DAY_10 = 3000;

function issue(state: GameState, buildingId: string, type: IssueType): Task | undefined {
  return state.tasks.find((task) => task.buildingId === buildingId && task.issue === type);
}

/** A bill that has been overdue for this many ticks when day 10 starts. */
function bill(state: GameState, buildingId: string, utility: Task['utility'], overdueTicks: number): Task {
  return fakeTask(state, {
    kind: 'bill', department: 'office', place: 'shop', buildingId, utility, dueTick: DAY_10 - overdueTicks,
  });
}

/** One building: large ones have a pump, small ones do not. */
function setup(size: 'S' | 'L') {
  const play = game();
  const [building] = addBuildings(play.state, 1, size);
  return { ...play, id: building!.id };
}

/** 3 days of 300 ticks. */
const THREE_DAYS = 900;

describe('unpaid power and water bills', () => {
  it('leave the supply alone at 2 days overdue', () => {
    const play = setup('S');
    bill(play.state, play.id, 'power', 600);
    const events = play.startDay(10);
    expect(issuesOf(play.state, play.id)).toEqual([]);
    expect(events.map((event) => event.type)).toEqual(['dayStarted']);
  });

  it('leave the supply alone one tick short of 3 days', () => {
    const play = setup('S');
    bill(play.state, play.id, 'power', THREE_DAYS - 1);
    play.startDay(10);
    expect(issuesOf(play.state, play.id)).toEqual([]);
  });

  it.each([
    ['power', 'powerFailure'],
    ['water', 'waterFailure'],
  ] as const)('cut the %s at 3 days overdue, with an outage blocked by the bill', (utility, outage) => {
    const play = setup('S');
    const unpaid = bill(play.state, play.id, utility, THREE_DAYS);
    const events = play.startDay(10);
    expect(issuesOf(play.state, play.id)).toEqual([outage]);
    const task = issue(play.state, play.id, outage)!;
    // Severe: 35 s of work, due 1 day after it was created.
    expect(task).toMatchObject({
      blockedBy: unpaid.id, baseSeconds: 35, createdTick: DAY_10, dueTick: DAY_10 + 300,
    });
    expect(events).toEqual([
      { type: 'dayStarted', day: 10 },
      { type: 'taskCreated', taskId: task.id, kind: 'issue', buildingId: play.id },
      { type: 'utilityCut', buildingId: play.id, utility },
    ]);
  });

  it('cut only at the start of a day', () => {
    const play = setup('S');
    // Becomes 3 days overdue in the middle of day 10.
    bill(play.state, play.id, 'power', THREE_DAYS - 150);
    play.startDay(10);
    for (let tick = 0; tick < 200; tick += 1) play.send();
    expect(issuesOf(play.state, play.id)).toEqual([]);
    play.startDay(11);
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure']);
  });

  it('cut once per bill', () => {
    const play = setup('S');
    bill(play.state, play.id, 'power', THREE_DAYS);
    play.startDay(10);
    for (const day of [11, 12, 13]) {
      expect(play.startDay(day).filter((event) => event.type === 'utilityCut')).toEqual([]);
    }
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure']);
  });

  it('do nothing for a bill that pays for a service', () => {
    const play = setup('L');
    bill(play.state, play.id, null, THREE_DAYS);
    play.startDay(10);
    expect(issuesOf(play.state, play.id)).toEqual([]);
  });

  it('cut each building for its own bill', () => {
    const play = game();
    const [first, second] = addBuildings(play.state, 2, 'S');
    bill(play.state, first!.id, 'power', THREE_DAYS);
    bill(play.state, second!.id, 'power', THREE_DAYS);
    play.startDay(10);
    expect(issuesOf(play.state, first!.id)).toEqual(['powerFailure']);
    expect(issuesOf(play.state, second!.id)).toEqual(['powerFailure']);
  });

  it('add no second outage while one is open, and cut again once that one is fixed', () => {
    const play = setup('S');
    const unpaid = bill(play.state, play.id, 'water', THREE_DAYS);
    const broken = fakeTask(play.state, { buildingId: play.id, issue: 'waterFailure' });
    const events = play.startDay(10);
    expect(events.map((event) => event.type)).toEqual(['dayStarted']);
    expect(issuesOf(play.state, play.id)).toEqual(['waterFailure']);
    expect(broken.blockedBy).toBeNull();

    play.complete(broken.id);
    play.state.relapses = [];
    expect(issuesOf(play.state, play.id)).toEqual([]);
    expect(play.startDay(11)).toContainEqual({ type: 'utilityCut', buildingId: play.id, utility: 'water' });
    expect(issue(play.state, play.id, 'waterFailure')!.blockedBy).toBe(unpaid.id);
  });

  it('give the supply back once paid', () => {
    const play = setup('S');
    const unpaid = bill(play.state, play.id, 'power', THREE_DAYS);
    play.startDay(10);
    play.complete(unpaid.id);
    expect(play.state.tasks).toEqual([]);
    play.startDay(11);
    expect(play.state.tasks).toEqual([]);
  });
});

describe('power and pumps', () => {
  it('cut the water too when a bill cuts the power, and paying clears both', () => {
    const play = setup('L');
    const unpaid = bill(play.state, play.id, 'power', THREE_DAYS);
    const events = play.startDay(10);
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure', 'waterFailure']);
    expect(issue(play.state, play.id, 'powerFailure')!.blockedBy).toBe(unpaid.id);
    expect(issue(play.state, play.id, 'waterFailure')).toMatchObject({
      blockedBy: unpaid.id, baseSeconds: 35, dueTick: DAY_10 + 300,
    });
    expect(events.filter((event) => event.type === 'utilityCut'))
      .toEqual([{ type: 'utilityCut', buildingId: play.id, utility: 'power' }]);
    play.complete(unpaid.id);
    expect(play.state.tasks).toEqual([]);
  });

  it('leave a water failure that was already open as it is', () => {
    const play = setup('L');
    const water = fakeTask(play.state, { buildingId: play.id, issue: 'waterFailure' });
    const before = structuredClone(water);
    const unpaid = bill(play.state, play.id, 'power', THREE_DAYS);
    play.startDay(10);
    expect(issuesOf(play.state, play.id)).toEqual(['waterFailure', 'powerFailure']);
    expect(issue(play.state, play.id, 'waterFailure')).toEqual(before);
    play.complete(unpaid.id);
    expect(play.state.tasks).toEqual([before]);
  });

  it('keep the water off for an unpaid water bill after the power bill is paid', () => {
    const play = setup('L');
    const power = bill(play.state, play.id, 'power', THREE_DAYS);
    const water = bill(play.state, play.id, 'water', THREE_DAYS);
    play.startDay(10);
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure', 'waterFailure']);
    play.complete(power.id);
    expect(issuesOf(play.state, play.id)).toEqual([]);
    play.startDay(11);
    expect(issue(play.state, play.id, 'waterFailure')!.blockedBy).toBe(water.id);
  });

  it('cut the water with a power failure that arrives, and fixing the power restores both', () => {
    const play = game();
    const buildings = addBuildings(play.state, 1000, 'L');
    let failures = 0;
    for (let tick = 0; tick < 300; tick += 1) {
      play.send();
      for (const { id } of buildings) {
        const power = issue(play.state, id, 'powerFailure');
        if (!power) continue;
        expect(issue(play.state, id, 'waterFailure')!.blockedBy).toBe(power.id);
        play.complete(power.id);
        expect(issue(play.state, id, 'powerFailure')).toBeUndefined();
        expect(issue(play.state, id, 'waterFailure')).toBeUndefined();
        failures += 1;
      }
      play.state.tasks = [];
      play.state.relapses = [];
    }
    expect(failures).toBeGreaterThan(5);
  }, 30_000);

  it('leave the water alone in a building without a pump', () => {
    const play = setup('S');
    bill(play.state, play.id, 'power', THREE_DAYS);
    play.startDay(10);
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure']);
  });
});
