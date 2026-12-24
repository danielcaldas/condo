import { describe, expect, it } from 'vitest';
import type { Feature, GameState, IssueType, Task } from '../../contracts/types.ts';
import { addBuildings, fakeInspection, fakeTask, game, issuesOf } from './testkit.ts';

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
function setup(size: 'S' | 'M' | 'L', features?: Feature[]) {
  const play = game();
  const [building] = addBuildings(play.state, 1, size, 'oldQuarter', features);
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

  it('cut both supplies for two unpaid bills', () => {
    const play = setup('S');
    const power = bill(play.state, play.id, 'power', THREE_DAYS);
    const water = bill(play.state, play.id, 'water', THREE_DAYS);
    const events = play.startDay(10);
    expect(issue(play.state, play.id, 'powerFailure')!.blockedBy).toBe(power.id);
    expect(issue(play.state, play.id, 'waterFailure')!.blockedBy).toBe(water.id);
    expect(events.filter((event) => event.type === 'utilityCut')).toEqual([
      { type: 'utilityCut', buildingId: play.id, utility: 'power' },
      { type: 'utilityCut', buildingId: play.id, utility: 'water' },
    ]);
  });

  it('cut again for a second unpaid bill once the first is paid', () => {
    const play = setup('S');
    const first = bill(play.state, play.id, 'power', THREE_DAYS);
    const second = bill(play.state, play.id, 'power', THREE_DAYS);
    const events = play.startDay(10);
    expect(events.filter((event) => event.type === 'utilityCut')).toHaveLength(1);
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure']);
    expect(issue(play.state, play.id, 'powerFailure')!.blockedBy).toBe(first.id);
    play.complete(first.id);
    expect(issuesOf(play.state, play.id)).toEqual([]);
    expect(play.startDay(11)).toContainEqual({ type: 'utilityCut', buildingId: play.id, utility: 'power' });
    expect(issue(play.state, play.id, 'powerFailure')!.blockedBy).toBe(second.id);
  });

  it('cut the supply although an inspection names the outage', () => {
    const play = setup('S');
    bill(play.state, play.id, 'power', THREE_DAYS);
    fakeInspection(play.state, play.id, 'powerFailure');
    expect(play.startDay(10)).toContainEqual({ type: 'utilityCut', buildingId: play.id, utility: 'power' });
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

  it('cut both, each for its own bill, when the water bill comes first in the list', () => {
    const play = setup('L');
    const water = bill(play.state, play.id, 'water', THREE_DAYS);
    const power = bill(play.state, play.id, 'power', THREE_DAYS);
    const events = play.startDay(10);
    expect(issuesOf(play.state, play.id)).toEqual(['waterFailure', 'powerFailure']);
    expect(issue(play.state, play.id, 'waterFailure')!.blockedBy).toBe(water.id);
    expect(issue(play.state, play.id, 'powerFailure')!.blockedBy).toBe(power.id);
    expect(events.filter((event) => event.type === 'utilityCut')).toHaveLength(2);
  });

  it('cut the water with the power in a medium building with a pump', () => {
    const play = setup('M', ['elevator', 'pump']);
    const unpaid = bill(play.state, play.id, 'power', THREE_DAYS);
    play.startDay(10);
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure', 'waterFailure']);
    // Cut together with the power, by the bill, not put right afterwards.
    expect(issue(play.state, play.id, 'waterFailure')!.blockedBy).toBe(unpaid.id);
    play.complete(unpaid.id);
    expect(play.state.tasks).toEqual([]);
  });

  it('cut the water again the next day if it is repaired during a power cut', () => {
    const play = setup('L');
    const unpaid = bill(play.state, play.id, 'power', THREE_DAYS);
    const water = fakeTask(play.state, { buildingId: play.id, issue: 'waterFailure' });
    play.startDay(10);
    play.complete(water.id);
    play.state.relapses = [];
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure']);
    const events = play.startDay(11);
    const power = issue(play.state, play.id, 'powerFailure')!;
    const off = issue(play.state, play.id, 'waterFailure')!;
    // Day 11 starts at tick 3300; a severe outage is due 1 day later.
    expect(off).toMatchObject({ blockedBy: power.id, baseSeconds: 35, createdTick: 3300, dueTick: 3600 });
    expect(events).toEqual([
      { type: 'dayStarted', day: 11 },
      { type: 'taskCreated', taskId: off.id, kind: 'issue', buildingId: play.id },
    ]);
    play.startDay(12);
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure', 'waterFailure']);
    play.complete(unpaid.id);
    expect(play.state.tasks).toEqual([]);
  });

  it('cut the water again if a water bill that came first is paid first', () => {
    const play = setup('L');
    const water = bill(play.state, play.id, 'water', THREE_DAYS);
    // Reaches 3 days overdue a day after the water bill.
    const power = bill(play.state, play.id, 'power', THREE_DAYS - 300);
    play.startDay(10);
    expect(issuesOf(play.state, play.id)).toEqual(['waterFailure']);
    play.startDay(11);
    play.complete(water.id);
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure']);
    const events = play.startDay(12);
    expect(issue(play.state, play.id, 'waterFailure')!.blockedBy)
      .toBe(issue(play.state, play.id, 'powerFailure')!.id);
    expect(events.map((event) => event.type)).toEqual(['dayStarted', 'taskCreated']);
    play.complete(power.id);
    expect(play.state.tasks).toEqual([]);
  });

  it.each([
    ['large', 'L', undefined],
    ['medium', 'M', ['elevator', 'pump']],
  ] as const)(
    'keep the water off in a %s pump building while the power has failed, until it is fixed',
    (_, size, features) => {
      const play = setup(size, features && [...features]);
      const power = fakeTask(play.state, { buildingId: play.id, issue: 'powerFailure' });
      play.startDay(10);
      expect(issue(play.state, play.id, 'waterFailure')!.blockedBy).toBe(power.id);
      play.complete(power.id);
      play.state.relapses = [];
      expect(issuesOf(play.state, play.id)).toEqual([]);
    },
  );

  it('cut the water for its own unpaid bill before cutting it for the power', () => {
    const play = setup('L');
    fakeTask(play.state, { buildingId: play.id, issue: 'powerFailure' });
    const unpaid = bill(play.state, play.id, 'water', THREE_DAYS);
    const events = play.startDay(10);
    expect(issue(play.state, play.id, 'waterFailure')!.blockedBy).toBe(unpaid.id);
    expect(events).toContainEqual({ type: 'utilityCut', buildingId: play.id, utility: 'water' });
  });

  it('take no notice of inspections that name an outage', () => {
    const play = setup('L');
    fakeInspection(play.state, play.id, 'powerFailure');
    play.startDay(10);
    expect(play.state.tasks).toHaveLength(1);
    fakeTask(play.state, { buildingId: play.id, issue: 'powerFailure' });
    fakeInspection(play.state, play.id, 'waterFailure');
    play.startDay(11);
    expect(play.state.tasks.filter((task) => task.kind === 'issue').map((task) => task.issue))
      .toEqual(['powerFailure', 'waterFailure']);
  });

  it('leave the water alone in a building without a pump', () => {
    const play = setup('S');
    bill(play.state, play.id, 'power', THREE_DAYS);
    play.startDay(10);
    play.startDay(11);
    expect(issuesOf(play.state, play.id)).toEqual(['powerFailure']);
  });
});
